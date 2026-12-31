# Split Pay

A personal expense-splitting app: same features as the app in the reference video, no ads, no paywall, fully customisable. Delivered as an **installable web app with a Rust core** (first planned as an Android `.apk`; see [docs/03-requirements.md](docs/03-requirements.md)). Live at `https://raymondgio.github.io/split-pay/`.

This project is **separate from VION**. Nothing here reads from or writes to `C:\Claude\VION`.

## Status

Current: **version 2.4.12** (31 Dec 2026). Details and open items: [docs/HANDOFF.md](docs/HANDOFF.md).

- Firebase (Firestore) is the only source of truth: every person is an account and every phone sees the same data. Design: [docs/08-central-db.md](docs/08-central-db.md).
- Groups with one invite link, email verification, five split methods, several payers, six currencies, balances, simplify debts, settle up, Friends and detailed Activity.
- Up to 3 photos on expenses and payments.
- Tap an expense or payment to view read-only details (including who paid and who is in the split, by name).
- Scan a receipt on the phone and split it by item. Design: [docs/09-receipt-scan.md](docs/09-receipt-scan.md).

Not built: notifications and comments. Not yet verified on real phones: see [docs/HANDOFF.md](docs/HANDOFF.md).

One note per release, with what changed and what was checked: [docs/releases/](docs/releases/).

## For AI coding agents

Start with [AGENTS.md](AGENTS.md) (works with Codex, Antigravity, Cursor, Claude Code), then [docs/HANDOFF.md](docs/HANDOFF.md) and [docs/PROJECT-MEMORY.md](docs/PROJECT-MEMORY.md).

## Files

| File | What it is |
|---|---|
| [AGENTS.md](AGENTS.md) | Instructions for any AI coding agent (`CLAUDE.md` and `GEMINI.md` point to it) |
| [THREAT-MODEL.md](THREAT-MODEL.md) | Security threat model and trust boundaries |
| [docs/DESIGN.md](docs/DESIGN.md) | **New contributor? Start with this:** architecture, database diagram, who can see the data, UI rules |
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
| [docs/07-sync-plan.md](docs/07-sync-plan.md) | History: the 1.x sync plan, replaced by 2.0 |
| [docs/08-central-db.md](docs/08-central-db.md) | 2.0 design: one central database, accounts and invite slots |
| [docs/09-receipt-scan.md](docs/09-receipt-scan.md) | Receipt scan and split by item |
| [docs/design/](docs/design/) | Mock-up pages; `screenshots/mockups/` (style and icon options), `screenshots/app/` (the built app) |
| [docs/releases/](docs/releases/) | One note per push, named `dd-Mmm vX.Y.Z` (e.g. `07-Dec v1.2.1`): what changed and what was checked |
| `_private/reference-screens/` | 14 screenshots taken from the video. On this PC only, never in git |

## One rule

Split Pay uses its own name, icon and colours. Features and flows can match the reference app; its name, logo and artwork are not copied.
