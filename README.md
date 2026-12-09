# Split Pay

A personal expense-splitting app: same features as the app in the reference video, no ads, no paywall, fully customisable. Delivered as an **installable web app with a Rust core** (first planned as an Android `.apk`; see [docs/03-requirements.md](docs/03-requirements.md)). Live at `https://raymondgio.github.io/split-pay/`.

This project is **separate from VION**. Nothing here reads from or writes to `C:\Claude\VION`.

## Status

Current: **version 2.0, one central database** (built 07 Dec 2026): Firebase is the only source of truth, every person is an account, every phone sees the same data. Since 2.1 (08 Dec 2026) people join with one group link (shared by WhatsApp, by email from your own mail app, or to contacts picked on Android), and new accounts verify their email. Groups only (no non-group expenses); the Friends tab lists accounts you share a group with. Fresh start: 1.x data is kept as an online backup you can download from Account. Design: [docs/08-central-db.md](docs/08-central-db.md).

Before: version 1.2, phase 7 (sync with friends), each phone with its own copy, merged afterwards ([docs/07-sync-plan.md](docs/07-sync-plan.md)). Notifications are parked.

History: requirements signed off 15 Nov 2026; design finished 16 Nov 2026 (Style A, icon 1); first working build 16 Nov 2026. See [app/README.md](app/README.md).

Version 1.1 (17 Nov 2026) — all of buckets A and B are built and tested on the PC:

- Version 1: onboarding, groups, members, add / edit / delete expense, five split methods, one or several payers, six currencies with rounding, balances, simplify debts, settle up, Friends, Activity, Account, dark and light theme, share summary as text or picture, non-group expenses, backup and restore, offline support, home-screen icon.
- Version 1.5: totals and charts, export to spreadsheet (CSV), search, repeating expenses, receipt photos, whiteboard, trip dates, conversion with typed exchange rates, app lock with PIN, own categories, saved people presets.

Not done or not verified yet:
- Renamed from "Split Pro" to **Split Pay** on 17 Nov 2026.
- Putting it on a phone: host = GitHub Pages from `github.com/Raymondgio/split-pay` (17 Nov 2026), live at `https://raymondgio.github.io/split-pay/`. Steps in [app/README.md](app/README.md).
- Only testable on a phone: the share sheet to WhatsApp, the camera for receipt photos, fingerprint unlock.
- Exchange rates are typed by hand; nothing is fetched from the internet.
- Bucket C: sync, log-in and online backup are built (version 1.2); notifications and comments are not. Not yet tested with two real accounts on two phones.

## For AI coding agents

Start with [AGENTS.md](AGENTS.md) (works with Codex, Antigravity, Cursor, Claude Code), then [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/PROJECT-MEMORY.md](docs/PROJECT-MEMORY.md).

## Files

| File | What it is |
|---|---|
| [AGENTS.md](AGENTS.md) | Instructions for any AI coding agent (`CLAUDE.md` and `GEMINI.md` point to it) |
| [docs/HANDOFF.md](docs/HANDOFF.md) | Start here: live version, open items, how Raymond works |
| [docs/PROJECT-MEMORY.md](docs/PROJECT-MEMORY.md) | Decisions log and facts saved by AI sessions |
| [app/](app/) | The app itself: Rust core and web screens ([app/README.md](app/README.md)) |
| [firestore.rules](firestore.rules) | 2.0 rules: who may read or change groups, invites, expenses and backups (paste into the Firebase console and Publish) |
| [.github/workflows/pages.yml](.github/workflows/pages.yml) | Publishes `app/web` to GitHub Pages on every push to `main` |
| [docs/01-app-analysis.md](docs/01-app-analysis.md) | What the reference video shows: screens, features, gaps |
| [docs/02-roadmap.md](docs/02-roadmap.md) | The 7 phases from idea to `.apk` |
| [docs/03-requirements.md](docs/03-requirements.md) | Decisions from the interview (filled one answer at a time) |
| [docs/04-apk-findings.md](docs/04-apk-findings.md) | What the reference APK shows: how it is built, extra features |
| [docs/05-design.md](docs/05-design.md) | Chosen style (A, Ink & Lime), colours, screen list |
| [docs/06-data-model.md](docs/06-data-model.md) | How data is stored, and the rules for money and splits |
| [docs/07-sync-plan.md](docs/07-sync-plan.md) | Phase 7: Firebase sync, log-in, online backup, shared photos |
| [docs/08-central-db.md](docs/08-central-db.md) | 2.0 design: one central database, accounts and invite slots |
| [docs/design/](docs/design/) | Mock-up pages; `screenshots/mockups/` (style and icon options), `screenshots/app/` (the built app) |
| [docs/releases/](docs/releases/) | One note per push, named `dd-Mmm vX.Y.Z` (e.g. `07-Dec v1.2.1`): what changed and what was checked |
| `_private/reference-screens/` | 14 screenshots taken from the video. On this PC only, never in git |

## One rule

Split Pay uses its own name, icon and colours. Features and flows can match the reference app; its name, logo and artwork are not copied.
