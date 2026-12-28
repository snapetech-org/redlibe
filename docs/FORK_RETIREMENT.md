# What Redlib needs before Redlibe can disappear

**Last checked: December 28, 2026.**

Redlibe is a fork of [Redlib](https://github.com/redlib-org/redlib), a private, read-only way to view Reddit. We wanted to
sign in, take part, and save things. Read-only is the point of Redlib for many
people, so these features may never belong there.

If you only want to read Reddit privately, use Redlib. A separate supported app
that added these features would let us retire the fork.

## How this was checked

We compared Redlibe [`b055c84`](https://github.com/snapetech-org/redlibe/commit/b055c84c5596) (0.37.1) with Redlib
[`ba116c1`](https://github.com/redlib-org/redlib/commit/ba116c1186f6) (0.40.0, its latest release and newest commit). We
compared every page address each app answers, then searched both for each feature.
Redlib has no address that Redlibe lacks. Redlibe adds 72. We did not test
against live Reddit accounts, and Redlibe's own [release checklist](READINESS.md)
still advises against general distribution.

## The gates

| What a replacement must provide                                                | Does Redlib have it?                                                                                                                                |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sign in with your Reddit account,** and switch between accounts.             | **No.** It only signs in to Reddit anonymously, on the server's behalf. [Requested in #64](https://github.com/redlib-org/redlib/issues/64).         |
| **Take part:** vote, comment, post, edit, report, and block.                   | **No.** Read-only.                                                                                                                                  |
| **Inbox** for messages and replies.                                            | **No.** Not present.                                                                                                                                |
| **Save posts** on the device, the server, or Reddit, with tags and search.     | **No.** [Requested in #38](https://github.com/redlib-org/redlib/issues/38), still open.                                                             |
| **A feed you control:** catch up, custom channels, and muting by word or site. | **Partly.** You can subscribe to communities and hide some. There are no channels or word filters.                                                  |
| **Explore** to find communities by topic.                                      | **Partly.** It has search, but no topic page.                                                                                                       |
| **Read bookmarks offline.**                                                    | **No.** Not present.                                                                                                                                |
| **Keyboard shortcuts.**                                                        | **No.** [Requested in #404](https://github.com/redlib-org/redlib/issues/404), still open.                                                           |
| **Works with screen readers.** Controls have spoken labels.                    | **No.** We found no `aria-label` in its templates or scripts. Redlibe has them in 11 files, though it still needs testing with real screen readers. |
| **Server metrics** for people who host it.                                     | **No.** Not present.                                                                                                                                |
| **Move your data.** Subscriptions, settings, and bookmarks come with you.      | **Partly.** Settings and subscriptions use the same kind of cookies. Bookmarks can be exported as JSON, but Redlib has nowhere to put them.         |

## Languages

Redlib is English only. Redlibe's interface is available in 34 languages,
including right-to-left Arabic, Persian and Hebrew. The translations are
machine drafts that native speakers have not reviewed, and Reddit content stays
in its original language.

A replacement would need translations of the whole interface in the same
languages.

## Keeping this page current

Check each gate against the parent's current code or release before changing its
answer, and update the date, revision, and language counts at the same time.
