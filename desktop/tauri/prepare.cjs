// Keep desktop marketing versions aligned with the locked backend at the release tag.
const fs = require("node:fs");
const path = require("node:path");
process.chdir(__dirname);
const read = file => fs.readFileSync(file, "utf8");
const version = read("../../Cargo.toml").match(/^version\s*=\s*"([^"]+)"/m)?.[1];
if (!version || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw Error("Missing backend version");
for (const file of ["package.json", "src-tauri/tauri.conf.json", "src-tauri/Cargo.toml"]) {
	const value = read(file);
	const updated = value.replace(/^((?:\s*"version":\s*|version\s*=\s*)")[^"]+"/m, (_,prefix) => prefix + version + '"');
	if (value !== updated) fs.writeFileSync(path.resolve(file), updated);
}
