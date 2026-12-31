# Split Pay v2.4.12 (31 Dec 2026)

Phase B release: interactive Totals drill-downs, Overall spending across all groups, local-only WhatsApp payment details, and live Settle-Up preview with `Full`/`Half` chips.

## What changed

- **Group Totals drill-downs (`app/web/app.js`, `app/web/styles.css`):**
  - **By category** rows are now tappable buttons that open the group filtered to that category (with a short toast when the selected period was narrower than All time).
  - **By member** rows route your own row to your items in that group and joined friends to `#/friend/{uid}`. Pending invite slots and departed members stay non-interactive rows so tapping them never bounces back to Friends.
  - Added a 1-tap `View all time` chip when the chosen period has no expenses.
- **Overall spending (`#/totals`, `app/web/model.js`, `app/web/app.js`):**
  - Extended `totalsBreakdown()` in the same single pass with `byGroup` (`Object.create(null)`, sorted by share desc, spent desc, id asc), avoiding duplicate FX loops.
  - Extracted shared `totalsFx()` and `renderMonthChart()` helpers reused by both Group Totals and Overall spending.
  - Added secondary `Spending ›` pill on the Groups home hero (only when live expenses exist) and an **Overall spending** row under Account.
  - Shows subtitle `Across all groups · expenses only, excludes payments`, `This month` / `Last month` / `All time` periods, multi-currency `Show all in <currency>` conversion with missing-rate fallback, 4 responsive stat cards (`clamp(14px, 4.2vw, 17px)`), tappable **By category** (opens `#/search` filtered to Expenses + category), tappable **By group** (opens `#/g/{gid}/totals`), and an interactive 6-month `Your share by month` chart.
- **Local-only Payment details (`#/account/payinfo`, `app/web/model.js`, `app/web/app.js`):**
  - Added `cleanPayInfo()` and `buildRemindText()` pure helpers in `model.js`.
  - Stored locally on this phone inside `S.settings.payInfo` (max 240 chars, debounced save with blur/navigation flush, wiped cleanly on log out and account switch, zero Firestore writes).
  - Added Account row **Payment details** with textarea, live character counter, `Include in Remind messages` switch, live WhatsApp preview, and a `Copy details` button (Async Clipboard API with live `role="status"` feedback).
  - Updated `Remind` to append payment details **only** when someone owes you (`to === S.me`) and the switch is on.
- **Live Settle-Up preview (`app/web/model.js`, `app/web/app.js`, `app/web/styles.css`):**
  - Added `pairDebt()` returning `{ owed, reverse }` safely for a given currency.
  - Added optional `excludePaymentId` parameter to `groupReq()` and `groupBalResult()` so editing an existing payment previews the balance excluding itself.
  - Added `Full` chip (when `owed > 0`) and `Half` chip (only when `owed >= 2`), plus a live `role="status"` `#pay-preview` box covering settled up, remaining balance, overpayment, reverse-debt warning, and no open balance.
  - Wired `p-amount` to update both Quick Math and `#pay-preview` live, and `p-cur` to re-render chips and preview when switching currencies.
- **Housekeeping & cache:**
  - Bumped `APP_VERSION` to `2.4.12` and service worker `CACHE` to `split-pay-v24`.
  - Updated `docs/DESIGN.md`, `docs/HANDOFF.md`, `docs/PROJECT-MEMORY.md` (including Ray's standing rule to never auto-delete fork branches), and `README.md`.

## What was checked

- JS module syntax check (`app/web/*.js`): 8/8 passed
- Rust tests (`cargo test --locked --manifest-path app/core/Cargo.toml`): 47/47 passed
- JS model tests (`node app/dev/model.test.mjs`): 52/52 passed (4 new Phase B suites)
- Built WASM core test (`node app/dev/core.test.mjs`): 10/10 passed
- OSV-Scanner (`osv-scanner scan source -r .`): 0 issues found (11 Rust crates)
- Impeccable detector (`impeccable detect --json`): 0 new findings (only pre-existing `Space Grotesk` warning on `app/web/index.html`)
- Playwright mobile check (`390x844` Dark and `360x800` Light on `?fake`, 2 accounts + pending slot + 2 groups): passed with 0 console/page/CSP errors, 0 native dialogs, 0 horizontal overflow

## Firebase rules

- No changes to `firestore.rules` and no changes to `app/core/` (Rust/WASM). Zero extra Firestore reads or writes.
- Reminder: Ray still needs to publish the hardened `firestore.rules` from `2.4.7` in the Firebase console when ready.
