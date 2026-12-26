# AGENTS.md: Split Pay

Instructions for any AI coding agent (Codex, Antigravity, Cursor, Claude Code, Gemini, Copilot...).
Read this file first, then [docs/HANDOFF.md](docs/HANDOFF.md) for the latest state and open items.
Design (architecture, database, UI rules): [docs/DESIGN.md](docs/DESIGN.md). Update it when any of these change.
Project memory (decisions and facts saved across AI sessions): [docs/PROJECT-MEMORY.md](docs/PROJECT-MEMORY.md).

## What this is

A personal expense-splitting app (groups, expenses, five split methods, balances, settle up).
Installable web app (PWA) with a Rust money core compiled to WebAssembly, and Firebase Firestore as the one shared database.
Owner: Raymond ("Ray"). Live at https://raymondgio.github.io/split-pay/ . Separate from his other project VION: never read or write `C:\Claude\VION`.

## Stack and layout

| Path | What it is |
|---|---|
| `app/web/` | The whole app, plain JS, no framework, no build step. Published as-is to GitHub Pages |
| `app/web/app.js` | All screens and actions. `APP_VERSION` constant lives here |
| `app/web/sync.js` | Firebase log-in, Firestore listeners and writes, invite links, photos |
| `app/web/model.js` | Pure logic (no Firebase), unit tested |
| `app/web/media.js` | On-device storage, photos (900 px WebP, up to 3 per item), share picture |
| `app/web/core.js` + `core.wasm` | Loads the Rust core. `core.wasm` is built, never edit by hand |
| `app/web/sw.js` | Service worker. `CACHE` name (e.g. `split-pay-v14`) must be bumped on every release |
| `app/web/firebase-config.js` | Public Firebase web config (project `split-pay-5cf1a`, free Spark plan) |
| `app/core/src/lib.rs` | Rust: splits, balances, simplify debts, currency conversion, plus tests |
| `app/dev/` | `fake-firebase.js` (pretend Firebase in localStorage) and `model.test.mjs` |
| `firestore.rules` | Security rules. Not deployed by CI: Ray pastes them into the Firebase console |
| `docs/` | Design and decisions (`08-central-db.md` = 2.0 data design), `releases/` notes, `design/` mockups |

Data (2.0+): `groups2/{gid}` with sub-collections `items` and `photos`; every person is an account; pending people are invite "slots". Firestore only (Cloud Storage needs the paid Blaze plan).

## Build, test, run

- Unit tests (JS model): `node app/dev/model.test.mjs`
- Built core test (runs `app/web/core.wasm` through `core.js`): `node app/dev/core.test.mjs` (rebuild the wasm first after Rust changes)
- Rust tests: `cargo test --manifest-path app/core/Cargo.toml`
- After changing Rust: `app/build.ps1` (tests, then builds `wasm32-unknown-unknown` and copies to `app/web/core.wasm`)
- Run locally: serve `app/` over HTTP, e.g. `python -m http.server 8767 --directory app`, then open `http://localhost:8767/web/?fake` to use the pretend Firebase. Two tabs = two phones. `fakeVerify('a@b.co')` marks an email as verified.
- CI: every pull request runs `.github/workflows/test.yml` (JS syntax check, Rust and JS tests). Merge only when it is green.
- Deploy: every push to `main` runs `.github/workflows/pages.yml` (the same tests, then publish `app/web` to GitHub Pages). A failed test keeps the old live app.

## Release checklist (one per push to main)

1. Bump `APP_VERSION` in `app/web/app.js` and `CACHE` in `app/web/sw.js`.
2. Add a release note `docs/releases/dd-Mmm vX.Y.Z.md` (e.g. `09-Dec v2.3.0.md`): what changed, what was checked, whether Firebase rules changed.
3. Update `docs/HANDOFF.md` (live version, open items) and this repo's `README.md` if the status changed.
4. If `firestore.rules` changed, tell Ray he must publish it in the Firebase console.

## How Ray wants to work (follow these)

- Reply in simple English (Ray may write in Indonesian). Ask one question at a time, with options and a recommendation.
- For any screen change: show a mockup or wireframe first, write code only after Ray approves it.
- Push to `main` only after Ray says go. Prefer a branch and pull request for review.
- Never use Ray's real account for tests; use the fake Firebase or test accounts.
- Don't set up new connectors or services until Ray says go.
- Keep changes small and surgical. Keep the free plan in mind: Firestore 1 GiB stored, 50k reads, 20k writes, 20k deletes a day.

## Never commit

- `_private/` (reference screenshots from another app's video, kept on Ray's PC only; already in `.gitignore`).
- Secrets, passwords, personal emails or real user data.
- Copied name, logo or artwork of the reference app. Split Pay uses its own name, icon and colours (Style A, "Ink & Lime").

## Windows notes (Ray's PC)

- Local folder: `C:\Claude\split-pay`. PowerShell: use full paths (a relative path once emptied `sw.js`), and write commit messages to a file and use `git commit -F`.
