# Redlibe desktop bundle

The packaged window starts its bundled Redlibe server on loopback and closes the child process when the app exits. Development and packaging need the Tauri 2 platform dependencies and Node.js. From the repository root on a Unix build host, run the following.

```sh
target="$(rustc -vV | awk '/^host:/ { print $2 }')"
cargo build --locked --release --bin redlib --target "$target"
mkdir -p desktop/tauri/src-tauri/binaries
cp "target/$target/release/redlib" "desktop/tauri/src-tauri/binaries/redlib-$target"
cd desktop/tauri
node prepare.cjs
npm install --ignore-scripts --no-audit --no-fund
npm run tauri -- icon ../../static/logo.png
npm run tauri -- build --target "$target"
```

Windows uses the same target naming convention with .exe for the sidecar. The build uses the backend version and the app’s existing logo. Generated icons, bundled binaries and build outputs are disposable. Do not package an operator OAuth secret. Signing, real-device startup, data retention and upgrade tests are separate release steps.
