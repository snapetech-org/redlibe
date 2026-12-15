# Hosting Redlibe

Use a clean checkout of the revision you reviewed. The Compose service builds the Rust server, templates and assets together using Cargo.lock. It listens on the host loopback interface. Its health check opens Settings so a provider outage cannot trigger a restart loop.

## Local evaluation

With Docker and Compose v2.24 or later, run these commands from the checkout.

```sh
export REDLIBE_REVISION="$(git rev-parse HEAD)"
docker compose config --quiet
docker compose up --build -d
curl -fsS http://127.0.0.1:8080/info.json
```

Compare the git_commit field with REDLIBE_REVISION. Open [Saved](http://127.0.0.1:8080/saved) and [Settings](http://127.0.0.1:8080/settings). The local tag uses the supplied revision. The tag identifies your build, and does not imply that a registry image exists. Rebuild on a reviewed revision for each upgrade. Keep the same host, port and browser profile to retain device data. Export device bookmarks before moving.

## Access modes

Compose requires registered access by default. Without credentials, feeds will be unavailable and local features will keep working. Set only variables for which the deployment has provider approval. Use private server configuration outside version control. Never bundle credentials in an installer or client script.

| Setting | Purpose |
| --- | --- |
| REDLIB_REQUIRE_REGISTERED_ACCESS=on | Fail closed for feeds when the registration is missing or unavailable. Set this explicitly for a direct binary deployment too. |
| REDLIB_OAUTH_CLIENT_ID and REDLIB_OAUTH_CLIENT_SECRET | Operator credentials for the registered app-only grant. |
| REDLIB_USER_AGENT | Identify this installation and provide its operator contact. |
| REDLIB_OAUTH_REDIRECT_URI | Leave unset for read-only use. For accounts use the exact public origin and /auth/callback approved by the provider. |
| REDLIB_SESSION_SECRET | Stable, private random secret of at least 32 bytes. Changing it signs users out. |
| REDLIB_SECURE_COOKIES=on | Use for HTTPS sites. Set up TLS on the public reverse proxy. |
| REDLIB_ENABLE_LOCAL_STATE=on and REDLIB_DB_PATH | Optional Reader bookmarks, channels and mutes. Supply a writable, protected volume for the database and its journal, owned by UID 10001. |

For HTTPS forward the original Host header. Use a dedicated origin for Redlibe because the optional service worker covers its root. Disable shared caching on all HTML and account endpoints. Use a clean browser profile to confirm that two users cannot see one another’s feeds or saves. Guests and signed-in people on a shared computer should use separate OS or browser profiles. Device storage and settings are accessible to anyone who controls that profile.

## Before wider use

Verify provider authorization for the exact deployment, including distribution, scopes and storage. Confirm the selected release builds on your target architecture. Test sign-in, refusal, expiry, switching, opt-out, upgrade and rollback against a disposable test account and a database backup. The browser checks in [tests/ui](../tests/ui/README.md) run locally without provider access.
