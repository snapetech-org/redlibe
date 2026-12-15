//! Authentication subsystem for redlib-extended.
//!
//! Only per-browser OAuth sessions identify website visitors.
//! API callers may separately supply their own authorization header.
//!
//! Session cookies are encrypted with AES-256-GCM. The key is derived via
//! HKDF-SHA256 from `REDLIB_SESSION_SECRET`. No server-side DB required.

#![allow(clippy::cmp_owned)]

use std::collections::HashMap;
use std::sync::LazyLock;

use askama::Template;

use aes_gcm::{
	aead::{Aead, AeadCore, KeyInit},
	Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose, Engine as _};
use cookie::{Cookie, SameSite};
use hkdf::Hkdf;
use hyper::{Body, Method, Request, Response};
use rand::RngCore;
use serde::Deserialize;
use serde::Serialize;
use sha2::Sha256;
use time::{Duration, OffsetDateTime};
use uuid::Uuid;

use crate::client;
use crate::config::CONFIG;
use crate::server::{RequestExt, ResponseExt};
use crate::utils::{redirect, template, Preferences};

// ----- Login page template -----

#[derive(Template)]
#[template(path = "login.html")]
struct LoginPage<'a> {
	prefs: Preferences,
	url: String,
	error: Option<&'a str>,
	enabled: bool,
	return_to: String,
}

const MAX_BODY_SIZE: usize = 16 * 1024;

/// Ephemeral 32-byte key used when `REDLIB_SESSION_SECRET` is not configured.
/// Sessions encrypted with this key do NOT survive server restarts.
static EPHEMERAL_SESSION_KEY: LazyLock<[u8; 32]> = LazyLock::new(|| {
	eprintln!(
		"WARNING [redlib-extended]: REDLIB_SESSION_SECRET is not set. \
		Using a random ephemeral key — all sessions will be invalidated on restart. \
		Set REDLIB_SESSION_SECRET to a 32+ byte random string for persistent sessions."
	);
	let mut key = [0u8; 32];
	rand::rngs::OsRng.fill_bytes(&mut key);
	key
});

// Cookie names - use __Host- prefix for enhanced security when HTTPS is enabled
pub fn session_cookie_name() -> &'static str {
	if secure_cookies() {
		"__Host-rl_session"
	} else {
		"rl_session"
	}
}

/// Cookie to track which account is active (stores username).
pub fn active_session_cookie_name() -> &'static str {
	if secure_cookies() {
		"__Host-rl_active"
	} else {
		"rl_active"
	}
}

pub fn csrf_cookie_name() -> &'static str {
	if secure_cookies() {
		"__Host-rl_oauth_state"
	} else {
		"rl_oauth_state"
	}
}

pub fn subscriptions_cookie_name() -> &'static str {
	if secure_cookies() {
		"__Host-reddit_subscriptions"
	} else {
		"reddit_subscriptions"
	}
}

/// Reddit OAuth scopes requested during the user login flow.
const OAUTH_SCOPES: &str = "identity read vote subscribe mysubreddits history save submit edit privatemessages";

// ----- Session data -----

/// Serializable session payload, stored AES-256-GCM encrypted in `rl_session` cookie.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionData {
	/// Reddit OAuth access token (short-lived, ~1 hour).
	pub access_token: String,
	/// Reddit OAuth refresh token (long-lived; used to get new access tokens).
	pub refresh_token: String,
	/// Authenticated Reddit username.
	pub username: String,
	/// Unix timestamp at which the access token expires.
	pub expires_at: i64,
	/// Per-session CSRF token embedded in HTML forms to prevent CSRF attacks.
	pub csrf_token: String,
	#[serde(default)]
	pub safety_controls: bool,
}

/// Serializable session vault — holds multiple user sessions for account switching.
/// Stored AES-256-GCM encrypted in `rl_session` cookie.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionVault {
	/// List of session data for all accounts.
	pub sessions: Vec<SessionData>,
}

impl SessionVault {
	pub fn new() -> Self {
		Self { sessions: Vec::new() }
	}

	pub fn add(&mut self, session: SessionData) {
		// Remove any existing session for the same username
		self.sessions.retain(|s| s.username != session.username);
		self.sessions.push(session);
	}

	pub fn remove(&mut self, username: &str) {
		self.sessions.retain(|s| s.username != username);
	}

	pub fn get(&self, username: &str) -> Option<&SessionData> {
		self.sessions.iter().find(|s| s.username == username)
	}

	pub fn active_session(&self) -> Option<&SessionData> {
		self.sessions.first()
	}

	pub fn usenames(&self) -> Vec<String> {
		self.sessions.iter().map(|s| s.username.clone()).collect()
	}
}

impl Default for SessionVault {
	fn default() -> Self {
		Self::new()
	}
}

// ----- Auth context -----

/// Resolved per-request authentication context.
///
/// Created by `AuthContext::from_request()` at the top of any handler that
/// needs to know who the caller is.
#[derive(Debug, Clone)]
pub enum AuthContext {
	/// A logged-in Reddit user with a real OAuth access token.
	UserSession(SessionData),
	/// A raw bearer token provided via `REDLIB_RAW_TOKEN` env var.
	RawBearer(String),
	/// Anonymous — no credentials; falls through to the spoofed `OAUTH_CLIENT`.
	Anonymous,
}

impl AuthContext {
	pub fn from_request(req: &Request<Body>) -> Self {
		let vault = request_vault(req);
		let active = req.cookie(active_session_cookie_name());
		// Never silently select a different account when the active one expires.
		let session = match active {
			Some(name) => vault.get(name.value()),
			None => vault.active_session(),
		};
		session
			.filter(|s| s.expires_at > OffsetDateTime::now_utc().unix_timestamp() || !s.refresh_token.is_empty())
			.cloned()
			.map(Self::UserSession)
			.unwrap_or(Self::Anonymous)
	}

	/// Return all usernames in the session vault (for account switching UI).
	pub fn all_usernames(req: &Request<Body>) -> Vec<String> {
		if let Some(cookie) = req.cookie(session_cookie_name()) {
			if let Some(vault) = decrypt_vault(cookie.value()) {
				return vault.usenames();
			}
		}
		Vec::new()
	}

	/// Return the active username from the cookie (for display).
	pub fn active_username(req: &Request<Body>) -> Option<String> {
		if let Some(cookie) = req.cookie(session_cookie_name()) {
			if let Some(vault) = decrypt_vault(cookie.value()) {
				// Check active cookie first
				if let Some(active) = req.cookie(active_session_cookie_name()) {
					let active_str = active.value();
					if vault.get(active_str).is_some() {
						return Some(active_str.to_string());
					}
				}
				// Default to first session
				return vault.active_session().map(|s| s.username.clone());
			}
		}
		None
	}

	/// Return the bearer token for authenticated Reddit API calls, if any.
	pub fn bearer_token(&self) -> Option<&str> {
		match self {
			AuthContext::UserSession(s) => Some(&s.access_token),
			AuthContext::RawBearer(t) => Some(t.as_str()),
			AuthContext::Anonymous => None,
		}
	}

	/// Return the logged-in username, if any.
	pub fn username(&self) -> Option<&str> {
		match self {
			AuthContext::UserSession(s) => Some(s.username.as_str()),
			_ => None,
		}
	}

	/// Return the CSRF token for form embedding. Empty string when anonymous.
	pub fn csrf_token(&self) -> String {
		match self {
			AuthContext::UserSession(s) => s.csrf_token.clone(),
			_ => String::new(),
		}
	}

	/// Whether there is an active authenticated session (user or raw token).
	pub fn is_authenticated(&self) -> bool {
		!matches!(self, AuthContext::Anonymous)
	}

	/// Return a reference to the session data when the context is a user session.
	/// Used by the client layer to refresh the access token on 401 and return updated session to set cookie.
	pub fn session_data(&self) -> Option<&SessionData> {
		match self {
			AuthContext::UserSession(s) => Some(s),
			_ => None,
		}
	}
}

// ----- Session encryption / decryption -----

/// Derive a 32-byte AES-256-GCM key from `REDLIB_SESSION_SECRET` via HKDF-SHA256.
///
/// If `REDLIB_SESSION_SECRET` is not set, falls back to a per-process ephemeral
/// random key (sessions will not survive restarts — a warning is printed once).
fn session_key() -> [u8; 32] {
	match CONFIG.session_secret.as_deref().filter(|s| !s.is_empty()) {
		Some(secret) => {
			let hk = Hkdf::<Sha256>::new(None, secret.as_bytes());
			let mut key = [0u8; 32];
			hk.expand(b"redlib-session-v1", &mut key).expect("HKDF expand failed");
			key
		}
		None => *EPHEMERAL_SESSION_KEY,
	}
}

/// Encrypt `SessionData` to a base64 string suitable for a cookie value.
///
/// Wire format: `base64(nonce_12_bytes || aes_gcm_ciphertext)`
pub fn encrypt_session(data: &SessionData) -> Option<String> {
	let key_bytes = session_key();
	let cipher = Aes256Gcm::new_from_slice(&key_bytes).ok()?;

	let nonce = Aes256Gcm::generate_nonce(rand::rngs::OsRng);

	let plaintext = serde_json::to_vec(data).ok()?;
	let ciphertext = cipher.encrypt(&nonce, plaintext.as_ref()).ok()?;

	let mut combined = nonce.to_vec();
	combined.extend_from_slice(&ciphertext);

	Some(general_purpose::STANDARD.encode(combined))
}

/// Decrypt and deserialize a base64 session cookie value.
/// Returns `None` on any decryption or parse failure (invalid key, tampered data, etc.)
pub fn decrypt_session(encoded: &str) -> Option<SessionData> {
	let combined = general_purpose::STANDARD.decode(encoded).ok()?;
	if combined.len() < 12 {
		return None;
	}
	let (nonce_bytes, ciphertext) = combined.split_at(12);
	let key_bytes = session_key();
	let cipher = Aes256Gcm::new_from_slice(&key_bytes).ok()?;
	let nonce = Nonce::from_slice(nonce_bytes);
	let plaintext = cipher.decrypt(nonce, ciphertext).ok()?;
	serde_json::from_slice(&plaintext).ok()
}

/// Encrypt `SessionVault` to a base64 string suitable for a cookie value.
pub fn encrypt_vault(vault: &SessionVault) -> Option<String> {
	let key_bytes = session_key();
	let cipher = Aes256Gcm::new_from_slice(&key_bytes).ok()?;

	let nonce = Aes256Gcm::generate_nonce(rand::rngs::OsRng);

	let plaintext = serde_json::to_vec(vault).ok()?;
	let ciphertext = cipher.encrypt(&nonce, plaintext.as_ref()).ok()?;

	let mut combined = nonce.to_vec();
	combined.extend_from_slice(&ciphertext);

	Some(general_purpose::STANDARD.encode(combined))
}

/// Decrypt and deserialize a base64 session vault cookie value.
pub fn decrypt_vault(encoded: &str) -> Option<SessionVault> {
	let combined = general_purpose::STANDARD.decode(encoded).ok()?;
	if combined.len() < 12 {
		return None;
	}
	let (nonce_bytes, ciphertext) = combined.split_at(12);
	let key_bytes = session_key();
	let cipher = Aes256Gcm::new_from_slice(&key_bytes).ok()?;
	let nonce = Nonce::from_slice(nonce_bytes);
	let plaintext = cipher.decrypt(nonce, ciphertext).ok()?;
	serde_json::from_slice(&plaintext).ok()
}

fn request_vault(req: &Request<Body>) -> SessionVault {
	req.cookie(session_cookie_name()).and_then(|c| decrypt_vault(c.value())).unwrap_or_default()
}

fn persist_vault(res: &mut Response<Body>, vault: &SessionVault) -> Result<(), String> {
	if vault.sessions.is_empty() {
		res.remove_cookie(session_cookie_name().to_owned());
		return Ok(());
	}
	let data = encrypt_vault(vault)
		.filter(|s| s.len() <= 3800)
		.ok_or("Account storage is full. Remove an account before adding another.")?;
	res.insert_cookie(
		Cookie::build((session_cookie_name(), data))
			.path("/")
			.http_only(true)
			.secure(secure_cookies())
			.same_site(SameSite::Lax)
			.max_age(Duration::weeks(4))
			.into(),
	);
	Ok(())
}

fn activate(res: &mut Response<Body>, name: &str) {
	if name.is_empty() {
		res.remove_cookie(active_session_cookie_name().to_string());
	} else {
		res.insert_cookie(
			Cookie::build((active_session_cookie_name(), name.to_owned()))
				.path("/")
				.http_only(true)
				.secure(secure_cookies())
				.same_site(SameSite::Lax)
				.max_age(Duration::weeks(4))
				.into(),
		);
	}
}

fn sub_key(index: usize) -> String {
	if index == 0 {
		subscriptions_cookie_name().to_owned()
	} else {
		format!("{}{index}", subscriptions_cookie_name())
	}
}

pub fn account_subscriptions(req: &Request<Body>) -> Vec<String> {
	(0..32)
		.map_while(|i| req.cookie(&sub_key(i)).map(|v| v.value().to_owned()))
		.flat_map(|part| part.split('+').filter(|v| !v.is_empty()).map(str::to_owned).collect::<Vec<_>>())
		.collect()
}

pub fn store_subscriptions(req: &Request<Body>, res: &mut Response<Body>, names: &[String]) {
	let mut chunks = Vec::new();
	let mut chunk = String::new();
	for name in names {
		if chunk.len() + name.len() + 1 > 3650 {
			chunks.push(std::mem::take(&mut chunk));
		}
		if !chunk.is_empty() {
			chunk.push('+');
		}
		chunk.push_str(name);
	}
	if !chunk.is_empty() {
		chunks.push(chunk);
	}
	for i in chunks.len()..32 {
		if req.cookie(&sub_key(i)).is_none() {
			break;
		}
		res.remove_cookie(sub_key(i));
	}
	for (i, value) in chunks.into_iter().enumerate() {
		res.insert_cookie(
			Cookie::build((sub_key(i), value))
				.path("/")
				.secure(secure_cookies())
				.http_only(true)
				.same_site(SameSite::Lax)
				.max_age(Duration::weeks(4))
				.into(),
		);
	}
}

/// Returns `true` when the `Secure` cookie attribute should be set.
///
/// Enable via `REDLIB_SECURE_COOKIES=on` (recommended for HTTPS deployments).
/// Defaults to `false` to avoid breaking plain-HTTP local setups.
pub fn secure_cookies() -> bool {
	CONFIG
		.secure_cookies
		.as_deref()
		.map(|v| v.eq_ignore_ascii_case("on") || v == "1" || v.eq_ignore_ascii_case("true"))
		.unwrap_or(false)
}

/// The response layer merges a refreshed session into the original vault.
pub fn update_session_cookie(response: &mut Response<Body>, data: &SessionData) {
	response.extensions_mut().insert(data.clone());
}

pub fn commit_refresh(response: &mut Response<Body>, headers: &hyper::HeaderMap) {
	let Some(data) = response.extensions_mut().remove::<SessionData>() else { return };
	let Some(mut vault) = headers
		.get(hyper::header::COOKIE)
		.and_then(|h| h.to_str().ok())
		.and_then(|s| s.split(';').filter_map(|item| Cookie::parse(item.trim()).ok()).find(|c| c.name() == session_cookie_name()))
		.and_then(|c| decrypt_vault(c.value()))
	else {
		return;
	};
	if let Some(item) = vault.sessions.iter_mut().find(|s| s.username == data.username && s.csrf_token == data.csrf_token) {
		*item = data;
		if persist_vault(response, &vault).is_err() {
			log::warn!("Could not save refreshed session");
		}
	}
}

// ----- CSRF helpers -----

/// Validate the CSRF token submitted in a POST form body against the session.
/// For `Anonymous` / `RawBearer`, CSRF is not applicable — returns `Ok(())`.
pub fn validate_csrf_token(auth: &AuthContext, submitted: &str) -> Result<(), String> {
	if let AuthContext::UserSession(session) = auth {
		if submitted != session.csrf_token {
			return Err("CSRF token mismatch — request rejected".to_string());
		}
	}
	Ok(())
}

// ----- OAuth routes -----

fn has_required_scopes(grant: &str) -> bool {
	OAUTH_SCOPES.split_ascii_whitespace().all(|required| grant.split_ascii_whitespace().any(|scope| scope == required || scope == "*"))
}

pub fn oauth_available() -> bool {
	[&CONFIG.oauth_client_id, &CONFIG.oauth_client_secret, &CONFIG.oauth_redirect_uri]
		.iter()
		.all(|s| s.as_deref().is_some_and(|v| !v.trim().is_empty() && !v.eq_ignore_ascii_case("placeholder")))
}

fn login_response(req: &Request<Body>, error: Option<&str>, return_to: &str) -> Response<Body> {
	template(&LoginPage {
		prefs: Preferences::new(req),
		url: "/login".to_owned(),
		error,
		enabled: oauth_available(),
		return_to: crate::vote::safe_return_to(return_to).to_owned(),
	})
}

pub async fn login_page(req: Request<Body>) -> Result<Response<Body>, String> {
	let target = crate::utils::param(&req.uri().to_string(), "return_to").unwrap_or_else(|| "/".into());
	Ok(login_response(&req, None, &target))
}

pub async fn login_reddit(mut req: Request<Body>) -> Result<Response<Body>, String> {
	if !oauth_available() {
		return Ok(login_response(&req, Some("Sign-in is unavailable on this server."), "/"));
	}
	let client_id = CONFIG.oauth_client_id.as_deref().unwrap_or_default();
	let redirect_uri = CONFIG.oauth_redirect_uri.as_deref().unwrap_or_default();
	let body = hyper::body::to_bytes(req.body_mut()).await.map_err(|e| e.to_string())?;
	if body.len() > MAX_BODY_SIZE {
		return Err("Request too large".to_owned());
	}
	let safety = url::form_urlencoded::parse(&body).any(|(k,v)| k == "safety" && v == "on");
	let scopes = if safety { format!("{OAUTH_SCOPES} report account") } else { OAUTH_SCOPES.to_owned() };
	let back = url::form_urlencoded::parse(&body)
		.find(|(k, _)| k == "return_to")
		.map(|(_, v)| v.into_owned())
		.unwrap_or_default();
	let back = crate::vote::safe_return_to(&back);
	// CSRF state token — stored in a short-lived cookie, compared on callback
	let state = Uuid::new_v4().to_string();

	let authorize_url = format!(
		"https://www.reddit.com/api/v1/authorize?client_id={client_id}&response_type=code&state={state}&redirect_uri={redirect_uri}&duration=permanent&scope={scopes}",
		client_id = percent_encoding::utf8_percent_encode(&client_id, percent_encoding::NON_ALPHANUMERIC),
		state = &state,
		redirect_uri = percent_encoding::utf8_percent_encode(&redirect_uri, percent_encoding::NON_ALPHANUMERIC),
		scopes = percent_encoding::utf8_percent_encode(&scopes, percent_encoding::NON_ALPHANUMERIC),
	);

	let mut response = redirect(&authorize_url);
	response.insert_cookie(
		Cookie::build((
			csrf_cookie_name(),
			format!("{state}.{}", general_purpose::URL_SAFE_NO_PAD.encode(if back.len() < 1800 { back } else { "/" })),
		))
		.path("/")
		.http_only(true)
		.secure(secure_cookies())
		.same_site(SameSite::Lax)
		// Expire the CSRF cookie after 10 minutes — enough time to complete login
		.expires(OffsetDateTime::now_utc() + Duration::minutes(10))
		.into(),
	);
	Ok(response)
}

pub async fn oauth_callback(req: Request<Body>) -> Result<Response<Body>, String> {
	let client_id = CONFIG.oauth_client_id.clone().ok_or("REDLIB_OAUTH_CLIENT_ID is not configured")?;
	let client_secret = CONFIG.oauth_client_secret.clone().ok_or("REDLIB_OAUTH_CLIENT_SECRET is not configured")?;
	let redirect_uri = CONFIG.oauth_redirect_uri.clone().ok_or("REDLIB_OAUTH_REDIRECT_URI is not configured")?;

	// Parse query parameters from the callback URL
	let query = req.uri().query().unwrap_or("");
	let params: HashMap<String, String> = url::form_urlencoded::parse(query.as_bytes()).map(|(k, v)| (k.into_owned(), v.into_owned())).collect();

	let stored = req.cookie(csrf_cookie_name());
	let (expected, encoded) = stored.as_ref().and_then(|c| c.value().split_once('.')).unwrap_or_default();
	if expected.is_empty() || params.get("state").map(String::as_str) != Some(expected) {
		return Ok(login_response(&req, Some("This sign-in link has expired. Please try again."), "/"));
	}
	let back = general_purpose::URL_SAFE_NO_PAD
		.decode(encoded)
		.ok()
		.and_then(|b| String::from_utf8(b).ok())
		.unwrap_or_default();
	let back = crate::vote::safe_return_to(&back);
	let Some(code) = params.get("code") else {
		let mut res = redirect(back);
		res.remove_cookie(csrf_cookie_name().to_owned());
		return Ok(res);
	};
	let Ok(tokens) = exchange_code(&client_id, &client_secret, code, &redirect_uri).await else {
		return Ok(login_response(&req, Some("Reddit couldn’t complete sign-in. Try again or continue reading."), back));
	};
	if !has_required_scopes(&tokens.scope) {
		return Ok(login_response(&req, Some("Reddit did not grant all requested permissions. Continue as a guest or try again."), back));
	}
	let Ok(username) = fetch_username(&tokens.access_token).await else {
		return Ok(login_response(&req, Some("Reddit couldn’t confirm the account. Try again."), back));
	};
	let expires_at = OffsetDateTime::now_utc().unix_timestamp() + tokens.expires_in as i64;

	let session = SessionData {
		access_token: tokens.access_token,
		refresh_token: tokens.refresh_token,
		username,
		expires_at,
		csrf_token: Uuid::new_v4().to_string(),
		safety_controls: ["account","report"].iter().all(|required| tokens.scope.split_ascii_whitespace().any(|s| s == *required)),
	};

	let mut vault = request_vault(&req);
	vault.add(session.clone());
	let mut response = redirect(back);
	if let Err(message) = persist_vault(&mut response, &vault) {
		return Ok(login_response(&req, Some(&message), back));
	}
	crate::settings::expire_activity(&req, &mut response);
	response.remove_cookie("rl_csrf".into());
	activate(&mut response, &session.username);
	let subscriptions = client::fetch_subscribed_subreddits(&AuthContext::UserSession(session)).await.unwrap_or_default();
	store_subscriptions(&req, &mut response, &subscriptions);
	response.remove_cookie(csrf_cookie_name().to_owned());
	Ok(response)
}

pub async fn account_action(mut req: Request<Body>) -> Result<Response<Body>, String> {
	let auth = AuthContext::from_request(&req);
	let current = auth.username().ok_or("Sign in first.")?;
	let mut vault = request_vault(&req);
	let bytes = hyper::body::to_bytes(req.body_mut()).await.map_err(|e| e.to_string())?;
	if bytes.len() > MAX_BODY_SIZE {
		return Err("Request too large".into());
	}
	let form: HashMap<_, _> = url::form_urlencoded::parse(&bytes).into_owned().collect();
	validate_csrf_token(&auth, form.get("csrf_token").map(String::as_str).unwrap_or_default())?;
	let mut res = redirect("/");
	if req.uri().path() == "/action/sync_subscriptions" {
		let names = client::fetch_subscribed_subreddits(&auth).await?;
		store_subscriptions(&req, &mut res, &names);
		return Ok(res);
	}
	let target = if req.uri().path() == "/logout" {
		current
	} else {
		form.get("username").ok_or("Choose an account.")?
	};
	if vault.get(target).is_none() {
		return Err("This account has signed out.".into());
	}
	let next = if req.uri().path() == "/auth/switch" {
		Some(target)
	} else {
		vault.remove(target);
		persist_vault(&mut res, &vault)?;
		if current == target {
			vault.active_session().map(|s| s.username.as_str())
		} else {
			Some(current)
		}
	};
	activate(&mut res, next.unwrap_or_default());
	if next != Some(current) {
		crate::settings::expire_activity(&req, &mut res);
		res.remove_cookie("rl_csrf".into());
		let names = if let Some(session) = next.and_then(|name| vault.get(name)) {
			client::fetch_subscribed_subreddits(&AuthContext::UserSession(session.clone())).await.unwrap_or_default()
		} else {
			vec![]
		};
		store_subscriptions(&req, &mut res, &names);
	}
	Ok(res)
}

// ----- Reddit API helpers -----

#[derive(Debug, Deserialize)]
struct TokenResponse {
	#[serde(default)]
	scope: String,
	access_token: String,
	refresh_token: String,
	expires_in: u64,
}

/// Exchange an authorization code for a Reddit access + refresh token pair.
async fn exchange_code(client_id: &str, client_secret: &str, code: &str, redirect_uri: &str) -> Result<TokenResponse, String> {
	let credentials = general_purpose::STANDARD.encode(format!("{client_id}:{client_secret}"));
	let body_str = format!(
		"grant_type=authorization_code&code={}&redirect_uri={}",
		percent_encoding::utf8_percent_encode(code, percent_encoding::NON_ALPHANUMERIC),
		percent_encoding::utf8_percent_encode(redirect_uri, percent_encoding::NON_ALPHANUMERIC),
	);

	let request = Request::builder()
		.method(Method::POST)
		.uri("https://www.reddit.com/api/v1/access_token")
		.header("Authorization", format!("Basic {credentials}"))
		.header("Content-Type", "application/x-www-form-urlencoded")
		.header("User-Agent", crate::config::get_user_agent())
		.body(Body::from(body_str))
		.map_err(|e| e.to_string())?;

	let client = &crate::client::CLIENT;
	let resp = client.request(request).await.map_err(|e| e.to_string())?;

	if !resp.status().is_success() {
		let status = resp.status();
		log::warn!("OAuth token exchange failed with {status}");
		return Err("Authentication failed — could not obtain access token from Reddit".to_string());
	}

	let bytes = hyper::body::to_bytes(resp.into_body()).await.map_err(|e| e.to_string())?;
	serde_json::from_slice::<TokenResponse>(&bytes).map_err(|_| {
		log::error!("OAuth token exchange: failed to parse Reddit token response");
		"Authentication failed — unexpected response from Reddit".to_string()
	})
}

/// Fetch the authenticated user's Reddit username via `/api/v1/me`.
async fn fetch_username(access_token: &str) -> Result<String, String> {
	let request = Request::builder()
		.method(Method::GET)
		.uri("https://oauth.reddit.com/api/v1/me")
		.header("Authorization", format!("Bearer {access_token}"))
		.header("User-Agent", crate::config::get_user_agent())
		.body(Body::empty())
		.map_err(|e| e.to_string())?;

	let client = &crate::client::CLIENT;
	let resp = client.request(request).await.map_err(|e| e.to_string())?;
	let bytes = hyper::body::to_bytes(resp.into_body()).await.map_err(|e| e.to_string())?;
	let json: serde_json::Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;

	json["name"]
		.as_str()
		.map(|s| s.to_string())
		.ok_or_else(|| "Could not read 'name' field from /api/v1/me response".to_string())
}

/// Refresh an expired access token using the stored refresh token.
/// Returns `(new_access_token, new_expires_at_unix_timestamp)`.
pub async fn refresh_access_token(refresh_token: &str) -> Result<(String, i64), String> {
	let client_id = CONFIG.oauth_client_id.clone().ok_or("REDLIB_OAUTH_CLIENT_ID not configured")?;
	let client_secret = CONFIG.oauth_client_secret.clone().ok_or("REDLIB_OAUTH_CLIENT_SECRET not configured")?;

	let credentials = general_purpose::STANDARD.encode(format!("{client_id}:{client_secret}"));
	let body_str = format!(
		"grant_type=refresh_token&refresh_token={}",
		percent_encoding::utf8_percent_encode(refresh_token, percent_encoding::NON_ALPHANUMERIC),
	);

	let request = Request::builder()
		.method(Method::POST)
		.uri("https://www.reddit.com/api/v1/access_token")
		.header("Authorization", format!("Basic {credentials}"))
		.header("Content-Type", "application/x-www-form-urlencoded")
		.header("User-Agent", crate::config::get_user_agent())
		.body(Body::from(body_str))
		.map_err(|e| e.to_string())?;

	let client = &crate::client::CLIENT;
	let resp = client.request(request).await.map_err(|e| e.to_string())?;
	let bytes = hyper::body::to_bytes(resp.into_body()).await.map_err(|e| e.to_string())?;
	let json: serde_json::Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;

	let new_token = json["access_token"].as_str().ok_or("Missing access_token in refresh response")?.to_string();
	let expires_in = json["expires_in"].as_i64().unwrap_or(3600);
	let expires_at = OffsetDateTime::now_utc().unix_timestamp() + expires_in;

	Ok((new_token, expires_at))
}

#[cfg(test)]
mod account_tests {
	use super::*;
	#[test]
	fn incomplete_grants_are_not_active_sessions() {
		assert!(has_required_scopes(OAUTH_SCOPES));
		assert!(!has_required_scopes(&OAUTH_SCOPES.replace(" edit", "")));
		assert!(!has_required_scopes(&OAUTH_SCOPES.replace(" subscribe", "")));
		assert!(!has_required_scopes(""));
	}

	fn account(name: &str) -> SessionData {
		SessionData {
			username: name.into(),
			access_token: "initial".into(),
			refresh_token: "test".into(),
			expires_at: 0,
			csrf_token: format!("test-{name}"),
			safety_controls: false,
		}
	}

	fn request() -> Request<Body> {
		let mut vault = SessionVault::new();
		vault.add(account("first"));
		vault.add(account("second"));
		Request::builder()
			.header(
				"cookie",
				format!("{}={}; {}=second", session_cookie_name(), encrypt_vault(&vault).unwrap(), active_session_cookie_name()),
			)
			.body(Body::empty())
			.unwrap()
	}

	#[test]
	fn refresh_keeps_both_accounts() {
		let req = request();
		let mut data = AuthContext::from_request(&req).session_data().unwrap().clone();
		assert_eq!(data.username, "second");
		data.access_token = "changed".into();
		let mut res = Response::new(Body::empty());
		update_session_cookie(&mut res, &data);
		commit_refresh(&mut res, req.headers());
		let cookie = res.headers()["set-cookie"].to_str().unwrap().split(';').next().unwrap();
		let vault = decrypt_vault(cookie.split_once('=').unwrap().1).unwrap();
		assert_eq!(vault.get("first").unwrap().access_token, "initial");
		assert_eq!(vault.get("second").unwrap().access_token, "changed");
	}

	#[tokio::test]
	async fn switch_requires_valid_csrf() {
		let mut req = request();
		*req.uri_mut() = "/auth/switch".parse().unwrap();
		*req.body_mut() = Body::from("username=first");
		assert!(account_action(req).await.is_err());
	}

	#[test]
	fn subscriptions_cross_cookie_boundaries() {
		let names = (0..425).map(|i| format!("community{i}")).collect::<Vec<_>>();
		let mut res = Response::new(Body::empty());
		store_subscriptions(&request(), &mut res, &names);
		let cookies = res
			.headers()
			.get_all("set-cookie")
			.iter()
			.map(|s| s.to_str().unwrap().split(';').next().unwrap())
			.collect::<Vec<_>>()
			.join("; ");
		let req = Request::builder().header("cookie", cookies).body(Body::empty()).unwrap();
		assert_eq!(account_subscriptions(&req), names);
	}
}
