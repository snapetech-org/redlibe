use std::{collections::HashMap, sync::atomic::Ordering, time::Duration};

use crate::client::{CLIENT, OAUTH_CLIENT, OAUTH_IS_ROLLING_OVER, OAUTH_RATELIMIT_REMAINING};
use base64::{engine::general_purpose, Engine as _};
use hyper::{client, Body, Method, Request};
use log::{info, trace, warn};
use serde_json::json;
use tegen::tegen::TextGenerator;
use tokio::time::{error::Elapsed, timeout};

const REDDIT_ANDROID_OAUTH_CLIENT_ID: &str = "ohXpoqrZYub1kg";

const AUTH_ENDPOINT: &str = "https://www.reddit.com";

const OAUTH_TIMEOUT: Duration = Duration::from_secs(5);

// Response from OAuth backend authentication
#[derive(Debug, Clone)]
pub struct OauthResponse {
	pub token: String,
	pub expires_in: u64,
	pub additional_headers: HashMap<String, String>,
}

// Trait for OAuth backend implementations
trait OauthBackend: Send + Sync {
	fn authenticate(&mut self) -> impl std::future::Future<Output = Result<OauthResponse, AuthError>> + Send;
	fn user_agent(&self) -> &str;
	fn get_headers(&self) -> HashMap<String, String>;
}

// OAuth backend implementations
#[derive(Debug, Clone)]
pub(crate) enum OauthBackendImpl {
	Registered,
	MobileSpoof(MobileSpoofAuth),
	GenericWeb(GenericWebAuth),
}

impl OauthBackend for OauthBackendImpl {
	async fn authenticate(&mut self) -> Result<OauthResponse, AuthError> {
		match self {
			OauthBackendImpl::Registered => registered_access().await,
			OauthBackendImpl::MobileSpoof(backend) => backend.authenticate().await,
			OauthBackendImpl::GenericWeb(backend) => backend.authenticate().await,
		}
	}

	fn user_agent(&self) -> &str {
		match self {
			OauthBackendImpl::Registered => concat!("Redlibe/", env!("CARGO_PKG_VERSION")),
			OauthBackendImpl::MobileSpoof(backend) => backend.user_agent(),
			OauthBackendImpl::GenericWeb(backend) => backend.user_agent(),
		}
	}

	fn get_headers(&self) -> HashMap<String, String> {
		match self {
			OauthBackendImpl::Registered => HashMap::from([("User-Agent".into(), crate::config::get_user_agent())]),
			OauthBackendImpl::MobileSpoof(backend) => backend.get_headers(),
			OauthBackendImpl::GenericWeb(backend) => backend.get_headers(),
		}
	}
}

/// App-only OAuth for operators with registered guest read access.
async fn registered_access() -> Result<OauthResponse, AuthError> {
	let config = &crate::config::CONFIG;
	let unavailable = || AuthError::Field((serde_json::Value::Null, "registered access"));
	let id = config.oauth_client_id.as_deref().filter(|v| !v.trim().is_empty()).ok_or_else(unavailable)?;
	let secret = config.oauth_client_secret.as_deref().filter(|v| !v.trim().is_empty()).ok_or_else(unavailable)?;
	let basic = general_purpose::STANDARD.encode(format!("{id}:{secret}"));
	let request = Request::builder()
		.method(Method::POST)
		.uri("https://www.reddit.com/api/v1/access_token")
		.header("Authorization", format!("Basic {basic}"))
		.header("User-Agent", crate::config::get_user_agent())
		.header("Content-Type", "application/x-www-form-urlencoded")
		.body(Body::from("grant_type=client_credentials"))
		.map_err(|_| unavailable())?;
	let response = CLIENT.request(request).await?;
	if !response.status().is_success() {
		return Err(unavailable());
	}
	let value: serde_json::Value = serde_json::from_slice(&hyper::body::to_bytes(response.into_body()).await?)?;
	Ok(OauthResponse {
		token: value["access_token"].as_str().filter(|v| !v.is_empty()).ok_or_else(unavailable)?.into(),
		expires_in: value["expires_in"].as_u64().unwrap_or(3600),
		additional_headers: HashMap::new(),
	})
}

#[derive(Debug, Clone)]
pub struct Oauth {
	pub(crate) headers_map: HashMap<String, String>,
	expires_in: u64,
	pub(crate) backend: OauthBackendImpl,
}

impl Oauth {
	/// Create a new OAuth client
	pub(crate) async fn new() -> Self {
		if std::env::var("REDLIB_SKIP_ANONYMOUS_OAUTH").is_ok_and(|v| v == "1" || v.eq_ignore_ascii_case("true")) {
			warn!("[⚠️] Skipping anonymous OAuth client creation; account/session auth remains available");
			let backend = OauthBackendImpl::GenericWeb(GenericWebAuth::new());
			return Self {
				headers_map: backend.get_headers(),
				expires_in: u64::MAX,
				backend,
			};
		}

		// A configured provider must never silently change its authentication method.
		if crate::config::CONFIG.oauth_client_id.is_some() || std::env::var("REDLIB_REQUIRE_REGISTERED_ACCESS").as_deref() == Ok("on") {
			let backend = OauthBackendImpl::Registered;
			if let Ok(Ok(client)) = Self::new_with_timeout_with_backend(backend.clone()).await {
				return client;
			}
			warn!("Registered feed access is unavailable. Saved and Settings remain available.");
			return Self {
				backend,
				headers_map: HashMap::new(),
				expires_in: 180,
			};
		}
		// Existing deployments without a registration retain their current read backend.
		let backend = OauthBackendImpl::GenericWeb(GenericWebAuth::new());
		if let Ok(Ok(client)) = Self::new_with_timeout_with_backend(backend.clone()).await {
			return client;
		}
		warn!("Feed access is unavailable. Retrying in one minute.");
		Self {
			backend,
			headers_map: HashMap::new(),
			expires_in: 180,
		}
	}

	async fn new_with_timeout_with_backend(mut backend: OauthBackendImpl) -> Result<Result<Self, AuthError>, Elapsed> {
		timeout(OAUTH_TIMEOUT, async move {
			let response = backend.authenticate().await?;

			// Build headers_map from backend headers + Authorization header
			let mut headers_map = backend.get_headers();
			headers_map.insert("Authorization".to_owned(), format!("Bearer {}", response.token));
			headers_map.extend(response.additional_headers);

			Ok(Self {
				headers_map,
				expires_in: response.expires_in,
				backend,
			})
		})
		.await
	}

	pub fn user_agent(&self) -> &str {
		self.backend.user_agent()
	}
}

#[derive(Debug)]
enum AuthError {
	Hyper(hyper::Error),
	SerdeDeserialize(serde_json::Error),
	Field((serde_json::Value, &'static str)),
}

impl From<hyper::Error> for AuthError {
	fn from(err: hyper::Error) -> Self {
		AuthError::Hyper(err)
	}
}

impl From<serde_json::Error> for AuthError {
	fn from(err: serde_json::Error) -> Self {
		AuthError::SerdeDeserialize(err)
	}
}

pub async fn token_daemon() {
	// Monitor for refreshing token
	loop {
		// Get expiry time - be sure to not hold the read lock
		let expires_in = { OAUTH_CLIENT.load_full().expires_in };

		// sleep for the expiry time minus 2 minutes
		if expires_in == u64::MAX {
			return;
		}
		let duration = Duration::from_secs(expires_in.saturating_sub(120).max(30));

		info!("[⏳] Waiting for {duration:?} seconds before refreshing OAuth token...");

		tokio::time::sleep(duration).await;

		info!("[⌛] {duration:?} Elapsed! Refreshing OAuth token...");

		// Refresh token - in its own scope
		{
			force_refresh_token().await;
		}
	}
}

pub async fn force_refresh_token() {
	if OAUTH_IS_ROLLING_OVER.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_err() {
		trace!("Skipping refresh token roll over, already in progress");
		return;
	}

	trace!("Rolling over refresh token. Current rate limit: {}", OAUTH_RATELIMIT_REMAINING.load(Ordering::SeqCst));
	let new_client = Oauth::new().await;
	OAUTH_CLIENT.swap(new_client.into());
	OAUTH_RATELIMIT_REMAINING.store(99, Ordering::SeqCst);
	OAUTH_IS_ROLLING_OVER.store(false, Ordering::SeqCst);
}

#[derive(Debug, Clone, Default)]
struct Device {
	oauth_id: String,
	initial_headers: HashMap<String, String>,
	headers: HashMap<String, String>,
	user_agent: String,
}

// MobileSpoofAuth backend - spoofs an Android mobile device
#[derive(Debug, Clone)]
pub struct MobileSpoofAuth {
	device: Device,
	additional_headers: HashMap<String, String>,
}

impl MobileSpoofAuth {
	fn new() -> Self {
		Self {
			device: Device::new(),
			additional_headers: HashMap::new(),
		}
	}
}

impl OauthBackend for MobileSpoofAuth {
	async fn authenticate(&mut self) -> Result<OauthResponse, AuthError> {
		// Construct URL for OAuth token
		let url = format!("{AUTH_ENDPOINT}/auth/v2/oauth/access-token/loid");
		let mut builder = Request::builder().method(Method::POST).uri(&url);

		// Add headers from spoofed client
		for (key, value) in &self.device.initial_headers {
			builder = builder.header(key, value);
		}
		// Set up HTTP Basic Auth - basically just the const OAuth ID's with no password,
		// Base64-encoded. https://en.wikipedia.org/wiki/Basic_access_authentication
		// This could be constant, but I don't think it's worth it. OAuth ID's can change
		// over time and we want to be flexible.
		let auth = general_purpose::STANDARD.encode(format!("{}:", self.device.oauth_id));
		builder = builder.header("Authorization", format!("Basic {auth}"));

		// Set JSON body. I couldn't tell you what this means. But that's what the client sends
		let json = json!({
				"scopes": ["*","email", "pii"]
		});
		let body = Body::from(json.to_string());

		// Build request
		let request = builder.body(body).unwrap();

		// Send request
		let client: &std::sync::LazyLock<client::Client<_, Body>> = &CLIENT;
		let resp = client.request(request).await?;

		trace!("Received response with status {} and length {:?}", resp.status(), resp.headers().get("content-length"));

		// Parse headers - loid header _should_ be saved sent on subsequent token refreshes.
		// Technically it's not needed, but it's easy for Reddit API to check for this.
		// It's some kind of header that uniquely identifies the device.
		// Not worried about the privacy implications, since this is randomly changed
		// and really only as privacy-concerning as the OAuth token itself.
		if let Some(header) = resp.headers().get("x-reddit-loid").and_then(|h| h.to_str().ok()) {
			self.additional_headers.insert("x-reddit-loid".to_owned(), header.to_string());
		}

		// Same with x-reddit-session
		if let Some(header) = resp.headers().get("x-reddit-session").and_then(|h| h.to_str().ok()) {
			self.additional_headers.insert("x-reddit-session".to_owned(), header.to_string());
		}

		trace!("Serializing response...");

		// Serialize response
		let body_bytes = hyper::body::to_bytes(resp.into_body()).await?;
		let json: serde_json::Value = serde_json::from_slice(&body_bytes).map_err(AuthError::SerdeDeserialize)?;

		trace!("Accessing relevant fields...");

		// Save token and expiry
		let token = json
			.get("access_token")
			.ok_or_else(|| AuthError::Field((json.clone(), "access_token")))?
			.as_str()
			.ok_or_else(|| AuthError::Field((json.clone(), "access_token: as_str")))?
			.to_string();
		let expires_in = json
			.get("expires_in")
			.ok_or_else(|| AuthError::Field((json.clone(), "expires_in")))?
			.as_u64()
			.ok_or_else(|| AuthError::Field((json.clone(), "expires_in: as_u64")))?;

		Ok(OauthResponse {
			token,
			expires_in,
			additional_headers: self.additional_headers.clone(),
		})
	}

	fn user_agent(&self) -> &str {
		&self.device.user_agent
	}

	fn get_headers(&self) -> HashMap<String, String> {
		let mut headers = self.device.headers.clone();
		headers.extend(self.additional_headers.clone());
		headers
	}
}

// GenericWebAuth backend - simple web-based authentication
#[derive(Debug, Clone)]
pub struct GenericWebAuth {
	device_id: String,
	user_agent: String,
	additional_headers: HashMap<String, String>,
}

impl GenericWebAuth {
	fn new() -> Self {
		// Generate random 20-character alphanumeric device_id
		let device_id: String = (0..20)
			.map(|_| {
				let idx = fastrand::usize(..62);
				let chars = b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
				chars[idx] as char
			})
			.collect();

		info!("[🔄] Using GenericWebAuth with device_id: \"{device_id}\"");

		Self {
			device_id,
			user_agent: crate::config::get_user_agent(),
			additional_headers: HashMap::new(),
		}
	}
}

impl OauthBackend for GenericWebAuth {
	async fn authenticate(&mut self) -> Result<OauthResponse, AuthError> {
		// Construct URL for OAuth token
		let url = "https://www.reddit.com/api/v1/access_token";
		let mut builder = Request::builder().method(Method::POST).uri(url);

		// Add minimal headers
		builder = builder.header("Host", "www.reddit.com");
		builder = builder.header("User-Agent", &self.user_agent);
		builder = builder.header("Accept", "*/*");
		builder = builder.header("Accept-Language", "en-US,en;q=0.5");
		// builder = builder.header("Accept-Encoding", "gzip, deflate, br, zstd");
		builder = builder.header("Authorization", "Basic M1hmQkpXbGlIdnFBQ25YcmZJWWxMdzo=");
		builder = builder.header("Content-Type", "application/x-www-form-urlencoded");
		builder = builder.header("Sec-GPC", "1");
		builder = builder.header("Connection", "keep-alive");

		// Set up form body
		let body_str = format!("grant_type=https%3A%2F%2Foauth.reddit.com%2Fgrants%2Finstalled_client&device_id={}", self.device_id);
		let body = Body::from(body_str);

		// Build request
		let request = builder.body(body).unwrap();

		// Send request
		let client: &std::sync::LazyLock<client::Client<_, Body>> = &CLIENT;
		let resp = client.request(request).await?;

		trace!("Received response with status {} and length {:?}", resp.status(), resp.headers().get("content-length"));

		// Parse headers - loid header _should_ be saved sent on subsequent token refreshes.
		// Technically it's not needed, but it's easy for Reddit API to check for this.
		// It's some kind of header that uniquely identifies the device.
		// Not worried about the privacy implications, since this is randomly changed
		// and really only as privacy-concerning as the OAuth token itself.
		if let Some(header) = resp.headers().get("x-reddit-loid").and_then(|h| h.to_str().ok()) {
			self.additional_headers.insert("x-reddit-loid".to_owned(), header.to_string());
		}

		// Same with x-reddit-session
		if let Some(header) = resp.headers().get("x-reddit-session").and_then(|h| h.to_str().ok()) {
			self.additional_headers.insert("x-reddit-session".to_owned(), header.to_string());
		}

		trace!("Serializing GenericWebAuth response...");

		// Serialize response
		let body_bytes = hyper::body::to_bytes(resp.into_body()).await?;
		let json: serde_json::Value = serde_json::from_slice(&body_bytes).map_err(AuthError::SerdeDeserialize)?;

		trace!("Accessing relevant fields...");

		// Parse response - access_token, token_type, device_id, expires_in, scope
		let token = json
			.get("access_token")
			.ok_or_else(|| AuthError::Field((json.clone(), "access_token")))?
			.as_str()
			.ok_or_else(|| AuthError::Field((json.clone(), "access_token: as_str")))?
			.to_string();
		let expires_in = json
			.get("expires_in")
			.ok_or_else(|| AuthError::Field((json.clone(), "expires_in")))?
			.as_u64()
			.ok_or_else(|| AuthError::Field((json.clone(), "expires_in: as_u64")))?;

		info!("Guest access ready for {expires_in} seconds");

		// Insert a few necessary headers
		self.additional_headers.insert("Origin".to_owned(), "https://www.reddit.com".to_owned());
		self.additional_headers.insert("User-Agent".to_owned(), self.user_agent.to_owned());

		Ok(OauthResponse {
			token,
			expires_in,
			additional_headers: self.additional_headers.clone(),
		})
	}

	fn user_agent(&self) -> &str {
		&self.user_agent
	}

	fn get_headers(&self) -> HashMap<String, String> {
		self.additional_headers.clone()
	}
}

impl Device {
	fn android() -> Self {
		// Generate uuid
		let uuid = uuid::Uuid::new_v4().to_string();

		// Always present as Firefox regardless of which anonymous backend is active.
		let spoofed_ua = crate::config::get_user_agent();

		let qos = fastrand::u32(1000..=100_000);
		let qos: f32 = qos as f32 / 1000.0;
		let qos = format!("{qos:.3}");

		let codecs = TextGenerator::new().generate("available-codecs=video/avc, video/hevc{, video/x-vnd.on2.vp9|}");

		// Android device headers — UA is overridden to Firefox; the rest of the
		// Android-specific headers are kept so the token acquisition request looks
		// like a normal Android client session.
		let headers: HashMap<String, String> = HashMap::from([
			("User-Agent".into(), spoofed_ua.clone()),
			("x-reddit-retry".into(), "algo=no-retries".into()),
			("x-reddit-compression".into(), "1".into()),
			("x-reddit-qos".into(), qos),
			("x-reddit-media-codecs".into(), codecs),
			("Content-Type".into(), "application/json; charset=UTF-8".into()),
			("client-vendor-id".into(), uuid.clone()),
			("X-Reddit-Device-Id".into(), uuid.clone()),
		]);

		info!("[🔄] Spoofing Android client (UA→Firefox)");

		Self {
			oauth_id: REDDIT_ANDROID_OAUTH_CLIENT_ID.to_string(),
			headers: headers.clone(),
			initial_headers: headers,
			user_agent: spoofed_ua,
		}
	}
	fn new() -> Self {
		// See https://github.com/redlib-org/redlib/issues/8
		Self::android()
	}
}

#[tokio::test(flavor = "multi_thread")]
async fn test_mobile_spoof_backend() {
	// Test MobileSpoofAuth backend specifically
	let mut backend = MobileSpoofAuth::new();
	let response = backend.authenticate().await;
	assert!(response.is_ok());
	let response = response.unwrap();
	assert!(!response.token.is_empty());
	assert!(response.expires_in > 0);
	assert!(!backend.user_agent().is_empty());
	assert!(!backend.get_headers().is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn test_generic_web_backend() {
	// Test GenericWebAuth backend specifically
	let mut backend = GenericWebAuth::new();
	let response = backend.authenticate().await;
	assert!(response.is_ok());
	let response = response.unwrap();
	assert!(!response.token.is_empty());
	assert!(response.expires_in > 0);
	assert!(!backend.user_agent().is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn test_oauth_client() {
	// Integration test - tests the overall Oauth client
	assert!(OAUTH_CLIENT.load_full().headers_map.contains_key("Authorization"));
}

#[tokio::test(flavor = "multi_thread")]
async fn test_oauth_client_refresh() {
	force_refresh_token().await;
}

#[tokio::test(flavor = "multi_thread")]
async fn test_oauth_token_exists() {
	let client = OAUTH_CLIENT.load_full();
	let auth_header = client.headers_map.get("Authorization").unwrap();
	assert!(auth_header.starts_with("Bearer "));
}

#[tokio::test(flavor = "multi_thread")]
async fn test_oauth_headers_len() {
	assert!(OAUTH_CLIENT.load_full().headers_map.len() >= 3);
}

#[test]
fn test_creating_device() {
	Device::new();
}

#[test]
fn test_creating_backends() {
	// Test that both backends can be created
	MobileSpoofAuth::new();
	GenericWebAuth::new();
}
