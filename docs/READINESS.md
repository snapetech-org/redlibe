# Redlibe release checklist

Updated 15 December 2026. This checklist supersedes the older feature comparison and implementation assessment.

**Release decision** — Continue local and supervised testing. Hold general distribution until the provider, installation and accessibility checks below have evidence.

## What is covered

| Experience | Current implementation | Evidence |
| --- | --- | --- |
| First visit | Guest search, community results, follow and undo, Home, Explore, Saved and You | Chromium journey on sample discussions. Home widths of 320, 360, 390, 768, 800, 801, 820, 1024, 1280 and 1440 CSS pixels. |
| Reading | Latest, Catch up, ranking reasons, related posts, local mutes, unread filtering, thread and Reader return | Browser checks for empty Reader, guest unread, thread exit and preserved Research view. Check grouping with a real repeated story. |
| Bookmarks | Browser, optional server and Reddit sources, older results, explicit device copies, tags and JSON backup | A 400-bookmark migration with a duplicate, repeated reloads, quota refusal, an isolated SQLite database and paged sample account results. |
| Profile and privacy | Optional OAuth, account switching, permission checks, scoped sessions, history controls and restricted instance metadata | Unit tests for vault refresh, account switching, incomplete grants, 425 names in subscription cookies, metadata formats and per-profile history clearing. No live provider grant. |
| Participation | Markdown editing, comments, text and link posts, voting, saving, reporting, blocking, inbox and private replies | Local fixtures accept specific payloads and refuse others. Browser checks cover success and denial, draft recovery and closed discussions. Production behavior is unverified. |
| Media and access | Gallery controls, keyboard return, sharing, 34 interface languages (machine-drafted, no native review) and browser offline mode | Chromium checks on fixture content with production headers. Offline tests disconnect the browser after worker installation and inspect the cache. No signed-in responses are added to the offline cache. |
| Installation | Compose and container recipes build this checkout. Desktop workflows include Intel and Apple silicon Mac, Windows and Linux targets. | Linux launcher passed loopback page, occupied port, repeated launch, stop, restart and secret reuse checks with a simulated browser opener. Workflow YAML parsed. No installer, Docker build or production release was run. |

## Repeatable checks

Run the [isolated UI suite](../tests/ui/README.md) and the following local checks. The excluded groups include live provider checks and are not qualified by this run.

```sh
cargo build --locked --bins
cargo test --locked --lib -- --skip client:: --skip oauth:: --skip subreddit::test_fetching --skip subreddit::test_gated --skip user::test_fetching --skip utils::test_fetching
```

## Before opening access

1. **Deployment owner** — Confirm authorization for standalone and hosted use, reads, writes and permitted retention. A client ID alone does not establish authorization. Keep sign-in disabled on read-only deployments. See [hosting](self-hosting.md).
2. **Operator** — Upgrade older instances before reuse. Earlier code serialized operator configuration with instance metadata. If those responses may have been accessible to others, restrict access, revoke exposed credentials, rotate the application and session secrets, and reauthorize affected accounts. Review logs and caches. No production instance was inspected or changed.
3. **Account testing** — Use an approved community and two disposable accounts. Check consent refusal, 0, 1 and 125 subscriptions, account changes in two tabs, expired and revoked access, full inbox and saved pagination, duplicate submission protection and persisted read-back after each write. Test accepted reports or blocks only with appropriate test accounts and coordination.
4. **Accessibility and devices** — Test NVDA, VoiceOver and TalkBack with keyboard and touch. Check 200% browser zoom, large system text, high contrast, reduced motion, reading order and progress after Back. Test install, removal and cold offline launch on iOS Safari and Android Chrome. Review translations with speakers. Translation coverage is limited to navigation, search and selected reading labels.
5. **Packaging** — Build the exact revision, verify its identity, sign and test fresh installs and upgrades for each advertised platform. Check container startup and volume persistence. Repeat the occupied-port check on each packaged desktop. See [desktop distribution](desktop-distribution.md).
6. **First-time study** — Ask ten new readers to find advice about growing basil, add the group to Home, save a useful discussion and retrieve it the next day. Record wrong turns, assistance and where they expect the save to live. Proposed target is at least nine unassisted completions. Investigate every accessibility blocker separately.

## Deliberate boundaries

The optional offline experience is a guest link library. Content downloads and private-message caching are excluded. The deployment owner must resolve permitted content storage before expanding it. Browser cookies and local storage are finite, and clearing them can disconnect Reader data. Use separate browser profiles on shared devices. Full application translation, public hosting, a signed updater and physical-device certification remain open.
