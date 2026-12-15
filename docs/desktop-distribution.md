# Desktop distribution

Redlibe has two desktop entry points. The browser launcher starts the bundled server and opens the system browser. The [Tauri application](../desktop/tauri/README.md) opens a dedicated window and closes its bundled server on exit. A server executable by itself is intended for operators.

Open the browser launcher again to return to the running instance. Repeated launches share the same port and do not start another server. Use `redlib-desktop --saved` to open the library directly or `redlib-desktop --stop` to stop that profile’s launcher and local server. Closing a browser tab leaves the launcher running.

## Local data and upgrades

| System | Configuration directory |
| --- | --- |
| Linux | `$XDG_CONFIG_HOME/redlibe` or `~/.config/redlibe` |
| macOS | `~/Library/Application Support/redlibe` |
| Windows | `%APPDATA%\redlibe` |

Both entry points create a configuration file and session secret on first use and reuse them on subsequent launches. The server listens on loopback and prefers port 18080. If another process already uses that port, a different port may be selected. Browser storage belongs to the origin. A new port or switching between a browser and the dedicated window can present an empty library. Use Saved → Manage device bookmarks to transfer the list. Retain the existing config directory on upgrades.

The launcher never needs to inspect other browsers. Use an authorized deployment for Reddit features. Keep operator credentials out of the bundle.

## Packaging

The source-tag release workflow builds the server and launcher. The manually dispatched desktop workflow prepares a matching sidecar, generates icons from the repository logo, aligns the package version with Cargo.toml and builds a draft bundle. Configured runner targets are Linux and Windows on x86-64 and ARM64, Intel Mac, and Apple silicon. The Windows ARM64 Tauri installer uses NSIS. This matrix records build intent. It is not proof of a successfully signed release.

Before distributing a version, verify the [signing configuration](ci-signing-secrets.md), package identity, notarization where applicable, clean installation, launch without a terminal, update from a previous version and removal. Confirm the previous library still opens after restart. Check a second launch, occupied port, closed application, failed sidecar, offline startup and provider outage. Confirm no background server survives closing a packaged window. Test each architecture independently.

On Linux, run `python3 tests/desktop/launcher.py target/release/redlib-desktop "$(git rev-parse HEAD)"` after building both binaries from a clean checkout. The test also accepts the path to the extracted `Redlibe` launcher. It reserves the preferred port, simulates the browser opener, checks Saved and Settings, verifies the second launch, and checks that the server stops and restarts with the same session secret.

See the [current evidence](READINESS.md) for what has been exercised locally.
