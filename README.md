# Redlibe

Redlibe is a web and desktop reader for Reddit discussions. Start with a topic, follow a community and find a post again in Saved. A server needs working provider access for live discussions. Account actions need an enabled, authorized Reddit sign-in.

[First visit](#first-visit) · [Self-hosting](docs/self-hosting.md) · [Desktop builds](docs/desktop-distribution.md) · [Accounts and storage](#accounts-and-storage) · [API](#api) · [Releases](https://github.com/snapetech-org/redlibe/releases) · [Contribute](#contributing)

Try the same discussion in a browser and the desktop reader. Save it, reopen Saved and check which account or device holds that state. If live discussions are empty, verify provider connectivity before clearing local data.

<a href="docs/readme/saved.webp"><img src="docs/readme/saved.webp" width="100%" alt="Redlibe Saved view filtered by the workshop tag with three matching posts" /></a>

[View Saved on a phone](docs/readme/mobile.webp)

## First visit

1. Open **Explore**, enter a topic such as gardening and choose a community.
2. Choose **Follow** as a guest to add it to Home in this browser. **Join on Reddit** changes the connected account.
3. Use **Latest** for recent posts or **Catch up** for a shorter selection. Expand related discussions or choose **Why this post?** to see the ranking reasons.
4. Select **Save** on a post. Open **Saved** to search, tag and export device bookmarks. The separate **Save on Reddit** button updates your Reddit account.
5. Open **You** to change the text size, appearance, activity history, media and offline options. The interface is available in 34 languages and follows your browser unless you pick one. Translations are machine drafts, so corrections are welcome. Reddit posts and comments are not translated.

[Reading and account guide](features.md) · [Hosting](docs/self-hosting.md) · [Desktop](docs/desktop-distribution.md) · [Readiness and remaining checks](docs/READINESS.md)

## Accounts and storage

Sign-in uses Reddit OAuth, or an existing browser session imported over SSH from a Firefox or LibreWolf profile on a machine you control. Redlibe stores encrypted session data in a browser cookie. The operator holds the encryption secret and handles requests. Use a trusted instance and a separate browser profile on shared computers.

Bookmarks on the device, optional server bookmarks and Reddit saves have separate controls. Offline mode stores the application shell and makes guest bookmark links searchable. Opening an original discussion needs a connection. Export your bookmarks before switching browsers or hosts.

## Why this fork exists

See [what Redlib would need before Redlibe could retire](docs/FORK_RETIREMENT.md).

## API

| Method | Route | Purpose |
| --- | --- | --- |
| GET | `/api/v1/r/{sub}` | Community listing |
| GET | `/api/v1/r/{sub}/comments/{id}` | Discussion |
| GET | `/api/v1/me` | Connected account |
| POST | `/api/v1/vote` | Vote, remove vote or downvote |

API callers may provide their own bearer token. Browser-session votes require the current X-CSRF-Token. HTML and personal API responses use private or no-store caching.

## Development

Use Rust with Cargo, a C compiler and a working system trust store. Build both binaries from the repository root.

```sh
cargo build --locked --bins
REDLIB_REQUIRE_REGISTERED_ACCESS=on ./target/debug/redlib --address 127.0.0.1 --port 8080
```

[Settings](http://127.0.0.1:8080/settings) and [Saved](http://127.0.0.1:8080/saved) work without credentials. The registered-only setting keeps live requests disabled until an operator configures approved access. Direct binaries without that setting retain the existing guest backend when no registration is configured. Compose enables registered-only operation by default.

To try the reading and account paths without live access, use the [disposable browser tests](tests/ui/README.md). The production server has no demo account switch.

## Contributing

Include a regression test with behavioral changes. See [the release checklist](docs/READINESS.md) for the difference between local checks and live qualification.

## Security scanning

Run scripts/security-scan-local.sh for local Semgrep Community Edition and applicable Trivy scans. Manually dispatched GitHub Actions workflows run these scans only on private ephemeral JIT runners. CodeQL is allowed. See [the scanning guide](docs/security-scanning.md) for offline setup and updates. Run scripts/install-security-hooks.sh once to enable the staged Semgrep pre-commit hook.

## Credits

- Upstream [Redlib](https://github.com/redlib-org/redlib) by Matthew Esposito and contributors
- Original [Libreddit](https://github.com/libreddit/libreddit) by spikecodes

## License

AGPL-3.0-only — same as upstream Redlib.

---
