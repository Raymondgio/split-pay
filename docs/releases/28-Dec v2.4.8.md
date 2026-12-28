# Split Pay 2.4.8 (28 Dec 2026)

## Changed
- **Friend Detail (`#/friend/{uid}`):** tappable `Friends` rows with chevrons; friend hero with net balance per currency; shared groups sorted unsettled-first with one-tap `Remind` and `Settle up` pre-fill (`From`, `To`, `Amount`, `Currency`); shared expenses and payments list across live groups with tap-to-view; direct-reload guard and explicit Back to `#/friends`.
- **Settled groups drawer (`#/`):** collapses settled groups with history into a native `<details class="settled-box">` disclosure (`Settled groups (N)`) with progressive `::details-content` motion (respecting `prefers-reduced-motion`) while keeping empty new groups and balance-error groups active; remembers open/closed state across renders.
- **Group & Activity filters:** horizontal filter chips (`All`, `Involved`, `Paid by me`, `Payments` on groups; `All`, `Involved`, `Payments` on activity) with `aria-pressed`, inline Category / Group `<select>`, and honest empty states with `Clear filter`.
- **Duplicate expense:** `Duplicate expense` button on Expense View (`#/expense/view`) that clones the expense into Add expense (`date` reset to today, `repeat` reset to `none`, 0 photos, departed members pruned) and replaces `/view` in history so Save and Close return cleanly.
- **Per-group Default split:** local-only `Default split` `<select>` in Group settings (`Equal`, `Exact`, `%`, `Shares` with `'1'` pre-filled, `Adjust`, or matching saved split presets); applied on new expenses and group switching (`x-group`); stale preset entries cleaned when a preset is deleted; resets transient filter/drawer state on sign-out/account switch.
- Added pure tested helpers in `app/web/model.js` (`friendItems`, `filterGroupItems`, `filterActivity`, `splitSettledGroups`, `DEFAULT_SPLIT_METHODS`, `applyGroupDefault`, `cleanGroupDefaults`) and 6 unit tests + UX contract checks in `app/dev/model.test.mjs`.

## Checked
- CI suite: JS syntax (`app/web/*.js`, 8 files), Rust tests (47 passed), JS model tests (36 passed), built WASM core tests (10 passed).
- Two-account Playwright mobile verification (`390×844`, `?fake`) in both Dark and Light themes (`scrollWidth <= 390` on all visited screens, 0 native dialogs, 0 CSP violations, 0 console/page errors): Friend Detail + reload/Back + Settle up pre-fill, Settled groups drawer, Duplicate expense Save/Close, Group & Activity filters + Clear filter, Default split (`shares`, `percent`, `x-group`, distinct preset + delete fallback), and Light theme sweep.
- `impeccable detect --json app/web/index.html app/web/styles.css app/web/app.js`: zero new antipatterns (only pre-existing intentional `Space Grotesk` warning).

## Firebase rules
No changes in 2.4.8 (default splits stay local on each phone; zero extra Firestore reads/writes).
Reminder: if not already done for `2.4.7`, Raymond still needs to paste and Publish `firestore.rules` in Firebase Console (`Firestore -> Rules`).
