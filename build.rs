use std::process::Command;

fn main() {
	for path in ["src/", "static/", "templates/", ".git/HEAD", ".git/refs/heads"] {
		if std::path::Path::new(path).exists() {
			println!("cargo:rerun-if-changed={path}");
		}
	}
	println!("cargo:rerun-if-env-changed=REDLIBE_REVISION");
	let rev = std::env::var("REDLIBE_REVISION").ok().or_else(|| {
		let output = Command::new("git").args(["rev-parse", "HEAD"]).output().ok()?;
		output.status.success().then(|| String::from_utf8_lossy(&output.stdout).trim().to_owned())
	});
	let hash = rev
		.filter(|s| matches!(s.len(), 40 | 64) && s.bytes().all(|c| c.is_ascii_hexdigit()))
		.unwrap_or_else(|| "dev".into());
	println!("cargo:rustc-env=GIT_HASH={hash}");
}
