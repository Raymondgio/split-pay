# Split Pay 2.4.10 (31 Dec 2026)

## Changed
- **Compact Group main page (`#/g/{gid}`):** combined Back, group title (`h2.gtop-title`, 20 px) + subtitle, and Group settings into a single `48px` top bar (`.gtop`).
- **Collapsible balance card (`.gsum`):** keeps **all owe/owed lines visible by default** with a tap-to-minimize toggle (`gbal-toggle`, persisted locally per group in `S.settings.balMin` with zero Firestore writes), and places the lime `Settle up` pill top-right inside the card.
- **Strict 1-row action bar (`.gbar`):** replaced the 2-row wrapped pills and clipped filter row with a single non-wrapping row (`Balances`, `Totals`, `Filter`, `More ▾`).
- **On-demand filter strip & native bottom sheets:** slim `.gfilt-bar` with `Clear ×` appears only when a filter is active; `Filter` opens `#group-filter-sheet` (`Show` chips with `aria-pressed`, full-width `Category` `<select>`, live `Show N items` count, `Reset`); `More ▾` opens `#group-more-sheet` (monochrome SVG icons for `Whiteboard`, `Share summary`, `Export CSV`).
- Added pure `activeGroupFilterCount(f)` helper in `app/web/model.js` plus 2 new unit and UX contract tests in `app/dev/model.test.mjs`.

## Checked
- CI suite: JS syntax (`app/web/*.js`, 8 files), Rust tests (47 passed), JS model tests (44 passed), built WASM core tests (10 passed), and OSV-Scanner (`app/core/Cargo.lock`, 11 packages: 0 issues).
- Three-account Playwright mobile verification (`390x844` and `360x800`, `?fake`) in both Dark and Light themes (0 console/page/CSP errors, 0 native dialogs): all balances expanded by default, minimize shrinks height (`56px` saved) and persists across navigation and reload, `.gbar` stays strictly 1 row with zero overflow at both widths (idle and with `Filter · 2` active), Filter sheet live count/Reset/Escape/Clear ×, More sheet actions, empty group, and Light theme sweep.
- `impeccable detect --json app/web/index.html app/web/styles.css app/web/app.js`: zero new antipatterns (only pre-existing intentional `Space Grotesk` warning).

## Firebase rules
No changes in 2.4.10 (`balMin` stays local on each phone; zero extra Firestore reads/writes).
Reminder: if not already published for `2.4.7`, Raymond still needs to paste and Publish `firestore.rules` in Firebase Console (`Firestore -> Rules`).
