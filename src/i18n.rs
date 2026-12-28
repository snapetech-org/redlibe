//! Interface translations.
//!
//! English source text is the message key. `static/locales/<code>.json` maps each key to its
//! translation; anything missing falls back to English. Reddit content is never translated.
//! Run `UPDATE_LOCALES=1 cargo test --lib i18n` after changing interface text.

use hyper::{header, Body, Request, Response};
use rust_embed::RustEmbed;
use std::{collections::HashMap, fmt::Display, sync::LazyLock};

#[derive(RustEmbed)]
#[folder = "static/locales/"]
#[include = "*.json"]
struct LocaleAssets;

pub struct Language {
	pub code: &'static str,
	pub name: &'static str,
	pub english: &'static str,
}

const fn language(code: &'static str, name: &'static str, english: &'static str) -> Language {
	Language { code, name, english }
}

pub static LANGUAGES: &[Language] = &[
	language("en", "English", "English"),
	language("ar", "العربية", "Arabic"),
	language("az", "Azərbaycanca", "Azerbaijani"),
	language("bg", "Български", "Bulgarian"),
	language("bn", "বাংলা", "Bengali"),
	language("cs", "Čeština", "Czech"),
	language("da", "Dansk", "Danish"),
	language("de", "Deutsch", "German"),
	language("es", "Español", "Spanish"),
	language("fa", "فارسی", "Persian"),
	language("fr", "Français", "French"),
	language("he", "עברית", "Hebrew"),
	language("hi", "हिन्दी", "Hindi"),
	language("hu", "Magyar", "Hungarian"),
	language("id", "Bahasa Indonesia", "Indonesian"),
	language("it", "Italiano", "Italian"),
	language("ja", "日本語", "Japanese"),
	language("kk", "Қазақша", "Kazakh"),
	language("ko", "한국어", "Korean"),
	language("ms", "Bahasa Melayu", "Malay"),
	language("nb", "Norsk bokmål", "Norwegian Bokmål"),
	language("nl", "Nederlands", "Dutch"),
	language("pl", "Polski", "Polish"),
	language("pt-BR", "Português (Brasil)", "Brazilian Portuguese"),
	language("pt-PT", "Português (Portugal)", "European Portuguese"),
	language("ru", "Русский", "Russian"),
	language("sv", "Svenska", "Swedish"),
	language("th", "ไทย", "Thai"),
	language("tr", "Türkçe", "Turkish"),
	language("uk", "Українська", "Ukrainian"),
	language("uz", "Oʻzbekcha", "Uzbek"),
	language("vi", "Tiếng Việt", "Vietnamese"),
	language("zh-Hans", "简体中文", "Chinese (Simplified)"),
	language("zh-Hant", "繁體中文", "Chinese (Traditional)"),
];

/// Values rendered from code (sort orders, setting choices) rather than written in a template.
#[cfg(test)]
const DYNAMIC_KEYS: &[&str] = &[
	"Hot",
	"New",
	"Top",
	"Rising",
	"Controversial",
	"Hour",
	"Day",
	"Week",
	"Month",
	"Year",
	"All",
	"Card",
	"Clean",
	"Compact",
	"Default",
	"Small",
	"Large",
	"Confidence",
	"Old",
	"Best",
	"Medium",
	"Worst",
	"Popular",
	"Relevance",
	"Comments",
	"Overview",
	"Submitted",
	"Saved",
	"Upvoted",
	"Hidden",
	"System",
];

type Catalog = HashMap<String, String>;

static CATALOGS: LazyLock<HashMap<&'static str, Catalog>> = LazyLock::new(|| {
	LANGUAGES
		.iter()
		.filter(|l| l.code != "en")
		.filter_map(|l| {
			let file = LocaleAssets::get(&format!("{}.json", l.code))?;
			Some((l.code, serde_json::from_slice(&file.data).ok()?))
		})
		.collect()
});

static SCRIPT_KEYS: LazyLock<Vec<String>> = LazyLock::new(|| {
	LocaleAssets::get("scripts.json")
		.and_then(|file| serde_json::from_slice(&file.data).ok())
		.unwrap_or_default()
});

tokio::task_local! {
	/// Language of the request being handled. Set once by the server.
	pub static LANGUAGE: &'static str;
}

/// Match a BCP 47 tag to a language we ship.
pub fn resolve(tag: &str) -> Option<&'static str> {
	let tag = tag.trim().replace('_', "-").to_ascii_lowercase();
	if let Some(exact) = LANGUAGES.iter().find(|l| l.code.eq_ignore_ascii_case(&tag)) {
		return Some(exact.code);
	}
	let base = tag.split('-').next().unwrap_or_default();
	match base {
		"zh" => Some(if tag.split('-').any(|p| matches!(p, "hant" | "tw" | "hk" | "mo")) {
			"zh-Hant"
		} else {
			"zh-Hans"
		}),
		"pt" => Some("pt-BR"),
		"no" | "nn" => Some("nb"),
		"iw" => Some("he"),
		"in" => Some("id"),
		_ => LANGUAGES.iter().find(|l| l.code == base).map(|l| l.code),
	}
}

fn from_accept_language(value: &str) -> &'static str {
	let mut choices: Vec<(f32, &str)> = value
		.split(',')
		.filter_map(|part| {
			let mut fields = part.split(';');
			let tag = fields.next()?.trim();
			let quality = fields.find_map(|f| f.trim().strip_prefix("q=")?.parse().ok()).unwrap_or(1.0);
			(quality > 0.0).then_some((quality, tag))
		})
		.collect();
	choices.sort_by(|a, b| b.0.total_cmp(&a.0));
	choices.into_iter().find_map(|(_, tag)| resolve(tag)).unwrap_or("en")
}

/// The saved choice, then the operator's default, then the browser's preferred language.
pub fn from_request(req: &Request<Body>) -> &'static str {
	resolve(&crate::utils::setting(req, "language"))
		.unwrap_or_else(|| req.headers().get(header::ACCEPT_LANGUAGE).and_then(|v| v.to_str().ok()).map_or("en", from_accept_language))
}

pub fn current() -> &'static str {
	LANGUAGE.try_with(|l| *l).unwrap_or("en")
}

pub fn direction_of(code: &str) -> &'static str {
	if matches!(code, "ar" | "fa" | "he") {
		"rtl"
	} else {
		"ltr"
	}
}

pub fn direction() -> &'static str {
	direction_of(current())
}

/// Translate interface text for the current request.
pub fn t(key: &str) -> String {
	CATALOGS.get(current()).and_then(|c| c.get(key)).map_or(key, String::as_str).to_string()
}

fn fill(key: &str, values: &[&dyn Display]) -> String {
	let message = t(key);
	let mut out = String::with_capacity(message.len() + 16);
	let mut rest = message.as_str();
	// One pass, so braces inside a value are never treated as another placeholder.
	while let Some(at) = rest.find('{') {
		out.push_str(&rest[..at]);
		let tail = &rest[at..];
		let slot = values.iter().enumerate().find(|(i, _)| tail.starts_with(&format!("{{{i}}}")));
		if let Some((i, value)) = slot {
			out.push_str(&value.to_string());
			rest = &tail[format!("{{{i}}}").len()..];
		} else {
			out.push('{');
			rest = &tail[1..];
		}
	}
	out + rest
}

/// Translate text with one value, written `{0}`.
pub fn t1(key: &str, a: impl Display) -> String {
	fill(key, &[&a])
}

/// Translate text with two values, written `{0}` and `{1}`.
pub fn t2(key: &str, a: impl Display, b: impl Display) -> String {
	fill(key, &[&a, &b])
}

fn attribute(value: &str) -> String {
	value.replace('&', "&amp;").replace('"', "&quot;").replace('<', "&lt;").replace('>', "&gt;")
}

/// Translate a sentence with an inline link, written `<a0>…</a0>`. Returns HTML.
pub fn link1(key: &str, href: &str) -> String {
	t(key).replace("<a0>", &format!("<a href=\"{}\">", attribute(href))).replace("</a0>", "</a>")
}

/// Translate a sentence with two inline links. Returns HTML.
pub fn link2(key: &str, first: &str, second: &str) -> String {
	link1(key, first).replace("<a1>", &format!("<a href=\"{}\">", attribute(second))).replace("</a1>", "</a>")
}

/// Capitalize and translate a sort order or setting choice.
pub fn choice(value: &str) -> String {
	let mut chars = value.chars();
	let label = chars.next().map_or_else(String::new, |c| c.to_uppercase().collect::<String>() + chars.as_str());
	t(&label)
}

/// `/i18n.js`: the messages the browser scripts need, in the visitor's language.
pub async fn script(_req: Request<Body>) -> Result<Response<Body>, String> {
	let lang = current();
	let messages: HashMap<&str, &str> = CATALOGS.get(lang).map_or_else(HashMap::new, |catalog| {
		SCRIPT_KEYS.iter().filter_map(|k| Some((k.as_str(), catalog.get(k)?.as_str()))).collect()
	});
	let body = format!(
		"window.redlibeLanguage={};\nwindow.redlibeMessages={};\n{}",
		serde_json::json!(lang),
		serde_json::json!(messages),
		include_str!("../static/i18n.js")
	);
	Response::builder()
		.status(200)
		.header("content-type", "text/javascript; charset=utf-8")
		.header("cache-control", "private, no-cache")
		.header("vary", "Accept-Language, Cookie")
		.body(body.into())
		.map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
	use super::*;
	use regex::Regex;
	use std::{collections::BTreeSet, fs, path::Path};

	fn literals(dir: &str, extension: &str, pattern: &str) -> BTreeSet<String> {
		let pattern = Regex::new(pattern).unwrap();
		let mut found = BTreeSet::new();
		let mut pending = vec![Path::new(env!("CARGO_MANIFEST_DIR")).join(dir)];
		while let Some(path) = pending.pop() {
			for entry in fs::read_dir(path).unwrap().flatten() {
				let path = entry.path();
				if path.is_dir() {
					pending.push(path);
				} else if path.extension().is_some_and(|e| e == extension) && !path.ends_with("src/i18n.rs") {
					let source = fs::read_to_string(&path).unwrap();
					for hit in pattern.captures_iter(&source) {
						found.insert(serde_json::from_str::<String>(&format!("\"{}\"", &hit[1])).unwrap());
					}
				}
			}
		}
		found
	}

	fn tokens(text: &str) -> Vec<String> {
		let mut found: Vec<String> = Regex::new(r"\{\d\}|</?a\d>").unwrap().find_iter(text).map(|m| m.as_str().to_string()).collect();
		found.sort();
		found
	}

	#[test]
	fn catalogs_match_the_interface_text() {
		const CALL: &str = r#"i18n::(?:t|t1|t2|link1|link2)\(\s*"((?:[^"\\]|\\.)*)""#;
		let mut scripts = literals("static", "js", r#"\bT\(\s*"((?:[^"\\]|\\.)*)""#);
		scripts.extend(literals("static", "html", r"data-i18n>([^<]+)<"));
		scripts.extend(literals("static", "html", r#"data-i18n-label aria-label="([^"]+)""#));
		let mut keys = literals("templates", "html", CALL);
		keys.extend(literals("src", "rs", CALL));
		keys.extend(literals(
			"src",
			"rs",
			r#"\b(?:(?:error|info)\(\s*req,|login_response\(\s*&req,\s*Some\()\s*"((?:[^"\\]|\\.)*)""#,
		));
		keys.extend(scripts.iter().cloned());
		keys.extend(DYNAMIC_KEYS.iter().map(ToString::to_string));

		let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("static/locales");
		if std::env::var_os("UPDATE_LOCALES").is_some() {
			let source: std::collections::BTreeMap<_, _> = keys.iter().map(|k| (k, k)).collect();
			fs::write(folder.join("en.json"), serde_json::to_string_pretty(&source).unwrap() + "\n").unwrap();
			fs::write(folder.join("scripts.json"), serde_json::to_string_pretty(&scripts).unwrap() + "\n").unwrap();
		}
		let read = |name: &str| fs::read_to_string(folder.join(name)).unwrap();
		let source: Catalog = serde_json::from_str(&read("en.json")).unwrap();
		assert_eq!(source.keys().cloned().collect::<BTreeSet<_>>(), keys, "run UPDATE_LOCALES=1 cargo test --lib i18n");
		assert_eq!(serde_json::from_str::<BTreeSet<String>>(&read("scripts.json")).unwrap(), scripts);

		for language in LANGUAGES.iter().filter(|l| l.code != "en") {
			let catalog: Catalog = serde_json::from_str(&read(&format!("{}.json", language.code))).unwrap();
			for (key, text) in &catalog {
				assert!(keys.contains(key), "{}: unused message {key:?}", language.code);
				assert!(!text.trim().is_empty(), "{}: empty {key:?}", language.code);
				assert_eq!(tokens(text), tokens(key), "{}: {key:?}", language.code);
			}
			let missing: Vec<_> = keys.iter().filter(|k| !catalog.contains_key(*k)).collect();
			assert!(missing.is_empty(), "{}: untranslated {missing:?}", language.code);
		}
	}

	#[test]
	fn languages_resolve_from_browser_tags() {
		assert_eq!(resolve("pt-PT"), Some("pt-PT"));
		assert_eq!(resolve("pt"), Some("pt-BR"));
		assert_eq!(resolve("zh-TW"), Some("zh-Hant"));
		assert_eq!(resolve("zh-CN"), Some("zh-Hans"));
		assert_eq!(resolve("no"), Some("nb"));
		assert_eq!(resolve("de-AT"), Some("de"));
		assert_eq!(resolve(""), None);
		assert_eq!(from_accept_language("xx, fa;q=0.4, pl;q=0.9"), "pl");
		assert_eq!(from_accept_language("*"), "en");
	}

	#[tokio::test]
	async fn text_uses_the_request_language_and_keeps_values_verbatim() {
		assert_eq!(t("Settings"), "Settings");
		LANGUAGE
			.scope("fa", async {
				assert_ne!(t("Home"), "Home");
				assert_eq!(direction(), "rtl");
				assert_eq!(t("not a message"), "not a message");
			})
			.await;
		assert_eq!(t2("{0} and {1}", "{1}", "b"), "{1} and b");
		assert_eq!(link1("See <a0>this</a0>", "/a?b=\"c\"&d"), "See <a href=\"/a?b=&quot;c&quot;&amp;d\">this</a>");
	}
}
