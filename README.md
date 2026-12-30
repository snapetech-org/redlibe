# Redlibe

<p align="center">
  <a href="https://github.com/snapetech-org/redlibe/actions/workflows/release-build.yml"><img src="https://github.com/snapetech-org/redlibe/actions/workflows/release-build.yml/badge.svg" alt="Release build status"></a>
  <a href="https://github.com/snapetech-org/redlibe/releases/latest"><img src="https://img.shields.io/github/v/release/snapetech-org/redlibe?sort=date&amp;label=version&amp;color=007ec6" alt="Latest release"></a>
  <a href="https://github.com/snapetech-org/redlibe/releases"><img src="https://img.shields.io/github/downloads/snapetech-org/redlibe/total?color=007ec6" alt="Release downloads"></a>
  <br>
  <a href="https://github.com/snapetech-org/redlibe/releases/latest"><img src="https://img.shields.io/badge/Linux-x64%20%2B%20ARM64-32699b?logo=linux&amp;logoColor=white" alt="Linux x64 + ARM64"></a>
  <a href="https://github.com/snapetech-org/redlibe/releases/latest"><img src="https://img.shields.io/badge/macOS-Intel%20%2B%20Apple%20silicon-555b66?logo=apple&amp;logoColor=white" alt="macOS Intel + Apple silicon"></a>
  <a href="https://github.com/snapetech-org/redlibe/releases/latest"><img src="https://img.shields.io/badge/Windows-x64%20%2B%20ARM64-0078D4" alt="Windows x64 + ARM64"></a>
  <a href="flake.nix"><img src="https://img.shields.io/badge/nix-flake-5267a3?logo=nixos&amp;logoColor=white" alt="nix flake"></a>
  <br>
  <a href="compose.yaml"><img src="https://img.shields.io/badge/docker-compose-007ec6?logo=docker&amp;logoColor=white" alt="docker compose"></a>
  <a href="https://github.com/redlib-org/redlib"><img src="https://img.shields.io/badge/base-Redlib-873aac" alt="base Redlib"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-de5a32" alt="license AGPL-3.0"></a>
  <a href="https://github.com/snapetech-org/redlibe/issues"><img src="https://img.shields.io/badge/support-issues-5865F2?logo=github&amp;logoColor=white" alt="support issues"></a>
</p>

Redlibe is a web and desktop reader for Reddit discussions. Start with a topic, follow a community and find a post again in Saved. A server needs working provider access for live discussions. Account actions need an enabled, authorized Reddit sign-in.

<table>
<tr>
<td width="76%" align="center" valign="top"><a href="docs/readme/find-community.png"><img src="docs/readme/find-community.png" alt="Redlibe community search and topic shortcuts in Explore" width="100%" /></a><br /><sub>Explore communities</sub></td>
<td width="24%" align="center" valign="top"><a href="docs/readme/device-bookmarks.png"><img src="docs/readme/device-bookmarks.png" alt="Redlibe Saved tab on a phone with local bookmark search" width="100%" /></a><br /><sub>Saved on mobile</sub></td>
</tr>
</table>

<p align="center"><a href="docs/readme/appearance.png"><img src="docs/readme/appearance.png" alt="Redlibe appearance, theme, text and layout preferences" width="630" /></a></p>

## First visit

1. Open **Explore**, enter a topic such as gardening and choose a community.
2. Choose **Follow** as a guest to add it to Home in this browser. **Join on Reddit** changes the connected account.
3. Use **Latest** for recent posts or **Catch up** for a shorter selection. Expand related discussions or choose **Why this post?** to see the ranking reasons.
4. Select **Save** on a post. Open **Saved** to search, tag and export device bookmarks. The separate **Save on Reddit** button updates your Reddit account.
5. Open **You** to change the text size, appearance, activity history, media and offline options. The interface is available in 34 languages and follows your browser unless you pick one. Translations are machine drafts, so corrections are welcome. Reddit posts and comments are not translated.

[Reading and account guide](features.md) · [Hosting](docs/self-hosting.md) · [Desktop](docs/desktop-distribution.md) · [Readiness and remaining checks](docs/READINESS.md)

<table>
<tr>
<td width="50%" align="center" valign="top"><a href="docs/readme/custom-feeds.png"><img src="docs/readme/custom-feeds.png" alt="Combine communities into a named feed in Redlibe" width="100%" /></a><br /><sub>Custom feeds</sub></td>
<td width="50%" align="center" valign="top"><a href="docs/readme/manage-bookmarks.png"><img src="docs/readme/manage-bookmarks.png" alt="Device bookmark export and import options" width="100%" /></a><br /><sub>Manage bookmarks</sub></td>
</tr>
</table>

## Development

Use Rust with Cargo, a C compiler and a working system trust store. Build both binaries from the repository root.

```sh
cargo build --locked --bins
REDLIB_REQUIRE_REGISTERED_ACCESS=on ./target/debug/redlib --address 127.0.0.1 --port 8080
```

[Settings](http://127.0.0.1:8080/settings) and [Saved](http://127.0.0.1:8080/saved) work without credentials. The registered-only setting keeps live requests disabled until an operator configures approved access. Direct binaries without that setting retain the existing guest backend when no registration is configured. Compose enables registered-only operation by default.

To try the reading and account paths without live access, use the [disposable browser tests](tests/ui/README.md). The production server has no demo account switch.

## Accounts and storage

Sign-in uses Reddit OAuth, or an existing browser session imported over SSH from a Firefox or LibreWolf profile on a machine you control. Redlibe stores encrypted session data in a browser cookie. The operator holds the encryption secret and handles requests. Use a trusted instance and a separate browser profile on shared computers.

Bookmarks on the device, optional server bookmarks and Reddit saves have separate controls. Offline mode stores the application shell and makes guest bookmark links searchable. Opening an original discussion needs a connection. Export your bookmarks before switching browsers or hosts.

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/v1/r/{sub}` | Community listing |
| GET | `/api/v1/r/{sub}/comments/{id}` | Discussion |
| GET | `/api/v1/me` | Connected account |
| POST | `/api/v1/vote` | Vote, remove vote or downvote |

API callers may provide their own bearer token. Browser-session votes require the current X-CSRF-Token. HTML and personal API responses use private or no-store caching.

## Contributing

Include a regression test with behavioral changes. See [the release checklist](docs/READINESS.md) for the difference between local checks and live qualification.

## License

AGPL-3.0-only — same as upstream Redlib.

---

## Why this fork exists

See [what Redlib would need before Redlibe could retire](docs/FORK_RETIREMENT.md).

## Credits

- Upstream [Redlib](https://github.com/redlib-org/redlib) by Matthew Esposito and contributors
- Original [Libreddit](https://github.com/libreddit/libreddit) by spikecodes

## Security scanning

Run scripts/security-scan-local.sh for local Semgrep Community Edition and applicable Trivy scans. Manually dispatched GitHub Actions workflows run these scans only on private ephemeral JIT runners. CodeQL is allowed. See docs/security-scanning.md for offline setup and updates. Run scripts/install-security-hooks.sh once to enable the staged Semgrep pre-commit hook.
