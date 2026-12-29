# Split Pay 2.4.9 (29 Dec 2026)

## Changed
- **Totals (`#/g/{gid}/totals`):** added `Show all in <currency>` `role="switch"` toggle using the existing Rust WASM `core.convert` helper and `fxFor()` (with missing-rate fallback banner), plus a **By member** breakdown showing each person's avatar, share total, proportional bar, `Paid` total, and `% of group`.
- **Friends (`#/friends`):** brand-new friends with zero shared expenses stay visible in the active list (`no expenses`), friends in balance-error groups stay active (`Balance error`), and settled friends with past history collapse into a native `<details id="settled-friends" class="settled-box">` disclosure (`Settled friends (N)`) that remembers its open state across renders.
- **Search (`#/search`):** added `type="search"` with an inline Clear `×` button (`search-clear`), horizontal filter chips (`All`, `Expenses`, `Payments`), Group and Category `<select>` filters, filter-only browsing with empty text, preserved query and filters across `/view` round-trips, non-focus-stealing filter updates (`searchSkipFocus`), and `Clear filters` empty state.
- **Activity unread dot (`nav.tabs` & `#/activity`):** local-only `S.settings.activitySeenAt` initialized on first `groupsReady` sync; shows a high-contrast `--pos` dot on the Activity tab (`aria-label="Activity (N new)"`) when friends add or update items; clears immediately on opening Activity while showing subtle `New` badges on unread remote rows during that visit.
- **Add expense Quick fill (`#/expense`):** extracted shared `cloneExpenseToDraft` helper (reused by `Duplicate expense` and `Quick fill`); shows up to 4 deduplicated recent expenses for the selected group, updating live when switching groups (`x-group`) and resetting date to today, repeat to `none`, and photos to `[]`.
- Added pure tested helpers in `app/web/model.js` (`totalsBreakdown`, `splitSettledFriends`, `filterSearchItems`, `unreadActivityCount`, `recentTemplates`) and 6 unit tests + UX contract checks in `app/dev/model.test.mjs`.

## Checked
- CI suite: JS syntax (`app/web/*.js`, 8 files), Rust tests (47 passed), JS model tests (42 passed), built WASM core tests (10 passed).
- Three-account Playwright mobile verification (`390×844`, `?fake`) in both Dark and Light themes (`scrollWidth <= 390` on every visited screen, 0 native dialogs, 0 CSP violations, 0 console/page errors): Totals By member + missing-rate fallback + Rust WASM FX conversion, Activity unread dot + `New` badge + reload persistence, Settled friends drawer + `no expenses` active friend, Search filter-only + preserved state across `/view` + clear controls, Quick fill dedupe/cap/group-switch/pre-fill, and Light theme sweep.
- `impeccable detect --json app/web/index.html app/web/styles.css app/web/app.js`: zero new antipatterns (only pre-existing intentional `Space Grotesk` warning).

## Firebase rules
No changes in 2.4.9 (unread state and filters stay local on each phone; zero extra Firestore reads/writes).
Reminder: if not already published for `2.4.7`, Raymond still needs to paste and Publish `firestore.rules` in Firebase Console (`Firestore -> Rules`).
