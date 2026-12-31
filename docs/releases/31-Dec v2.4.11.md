# Split Pay 2.4.11 (31 Dec 2026)

## Changed
- **Quick Math in amount and split inputs (`app/web/model.js`, `app/web/app.js`, `app/web/styles.css`):**
  - Added pure `evalMoneyExpr(raw, decimals)` (no `eval()` or `Function()`), matching Rust `parse_amount` separator rules (`120.000` = `120000`, `1.11` = `1.11`), keeping leading `0.`/`0,` as decimal fractions (e.g. `0.5*100000` = `50000`), rounding half-up with epsilon safety, and enforcing max length `80`, max bracket/unary depth `8`, no divide-by-zero, no negatives, and `<= 1e15` smallest units.
  - Added a 5-column `44px` minimum operator bar (`.math-bar`: `+`, `−`, `×`, `÷`, `=`) with explicit `aria-label`s and a full-width `.math-readout` (`aria-live="polite"`) below on Add/Edit expense, Adjust split (`exact`/`adjust`/`multi`), and Record/Edit payment.
  - Kept `=` neutral (subtle `--pos` border/text when ready) so `Save expense` stays the single primary CTA. Incomplete expressions mid-typing show calm muted text; invalid or incomplete expressions block Save on both expenses and payments.
  - Preserved touch focus on operator taps (`pointerdown` `preventDefault()`), supported IME-safe `Enter` commit (`!e.isComposing`), and normalized evaluated `vals` and `payAmts` strings with `toInput()` before persisting `input` to Firestore.
- **Unified Filter sheets on Activity & Search + Search in group (`app/web/model.js`, `app/web/app.js`, `app/web/styles.css`):**
  - Added `activeActivityFilterCount()` and `activeSearchFilterCount()` in `model.js`.
  - Extracted shared `filterBarHtml()` and `filterSheetHtml()` helpers used by Group (`gfilter`), Activity (`afilter`), and Search (`sfilter`).
  - Replaced inline filter chip rows on Recent activity and Search with compact `.top .gbtn` Filter pills (`Filter` / `Filter · N`), slim active filter bars with `Clear ×`, and native `<dialog>` bottom sheets.
  - Registered `afilter` and `sfilter` in `mountModal()`, added `.top .gbtn { flex: none; min-height: 40px; padding: 0 12px; }`, ensured `16px` font size on `#search-box`, and guarded Search autofocus while any dialog is open.
  - Added **Search in group** as the first row of Group `More ▾`, routing directly to `#/search` pre-filtered to that group.
- **Housekeeping & offline cache:**
  - Bumped `APP_VERSION` to `2.4.11` and `CACHE` in `app/web/sw.js` to `split-pay-v23`.
  - Synced `docs/PROJECT-MEMORY.md` from `2.4.3` to `2.4.11`, and updated `docs/DESIGN.md`, `docs/HANDOFF.md`, and `README.md`.

## Checked
- JS syntax (`for f in app/web/*.js; do node --input-type=module --check < "$f"`): 8/8 clean.
- `cargo test --locked --manifest-path app/core/Cargo.toml`: 47/47 passed.
- `node app/dev/model.test.mjs`: 48/48 passed (4 new Phase A suites).
- `node app/dev/core.test.mjs`: 10/10 passed.
- `osv-scanner scan source -r .`: 0 issues (11 Cargo crates).
- `impeccable detect --json app/web/index.html app/web/styles.css app/web/app.js`: 0 new antipatterns (only pre-existing `Space Grotesk` warning on `app/web/index.html`).
- Playwright mobile checks (`?fake`, 2 accounts, 2 groups, `390x844` Dark and `360x800` Light): operator tap preserves focus, `120.000*1.11` shows `= IDR 133,200` and `.eq.ready`, incomplete `120000+` stays calm muted, `=` and `Enter` commit formulas, `100/0` and invalid `Adjust` math block Save, direct Save evaluates expressions and normalizes `input.vals`, Payment Quick Math saves `100000/2`, Activity/Search Filter sheets (`Filter · N`, active bar, `Reset`, `Clear ×`, `Escape`, no autofocus theft on `sfilter`, compact `.top .gbtn`), `Search in group` focuses `#search-box` pre-filtered to the group; 0 console/page/CSP errors, 0 native dialogs, 0 horizontal overflow. Screenshots visually inspected.

## Firebase rules
No change. Reminder: the hardened 2.4.7 `firestore.rules` still need manual publish in Firebase Console -> Firestore Database -> Rules if not yet published.
