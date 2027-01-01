# Split Pay: handoff (state on 1 Jan 2027)

Short summary for a new chat. Read this instead of the old conversation. Agent rules: [../AGENTS.md](../AGENTS.md). Saved decisions: [PROJECT-MEMORY.md](PROJECT-MEMORY.md).

## Where things are
- Code: `C:\Claude\split-pay` (GitHub `Raymondgio/split-pay`, branch `main`). Live: https://raymondgio.github.io/split-pay/
- Live version: **2.5.1** once its PR is merged (offline cache `split-pay-v25`, receipt reader cache `split-pay-ocr-tess7.0.0`). Push = GitHub Actions `test` + `deploy`. Receipt scan design: `docs/09-receipt-scan.md`.
- Backend: Firebase project `split-pay-5cf1a`, free Spark plan, Firestore only (Cloud Storage needs paid Blaze). Google Sign-In (once enabled in Firebase Console) + Email/Password auth.
- Main files: `app/web/app.js` (screens, actions), `sync.js` (Firestore), `model.js` (pure logic, tested), `media.js` (photos), `styles.css`, `sw.js`, `firestore.rules`.
- Release notes: `docs/releases/"dd-Mmm vX.Y.Z.md"`, one per push. 2.0 design: `docs/08-central-db.md`.

## Versions this week
- 2.0.0 / 2.0.1 (7–8 Dec): one central Firestore DB (`groups2/{gid}` + `items`, `photos`), accounts, group link.
- 2.1.0: group = name + type only; "only one here" card; Add group members (email via own mail app, Android contact picker, share link, add friends from your groups); email verification card.
- 2.2.0: up to 3 photos on expenses and payments (`photos: [{id, at}]`, old `photoId` = photo 1); viewer with swipe and Share; 900 px WebP; photos deleted online when removed, when the item is deleted, and after 12 months.
- 2.3.0 (9 Dec): Select all / Deselect all on Adjust split; pending invites not charged by default; "You (name)" first; Done disabled when nobody is ticked.
- 2.4.0 (11 Dec, PR #3): Scan receipt (Tesseract.js on the phone + Rust text parser), check/edit items, who had what, split by receipt items; amounts like "45.000" read right.
- 2.4.1 (23 Dec): expense view mode — tap an expense for read-only details with who paid and who shares it by name; the pencil opens the existing edit form; photos open from the view.
- 2.4.2 (24 Dec): stay on group page on reload; payment view mode (tap a payment for read-only details, pencil opens Edit payment); detailed Recent Activity built from synced expenses and payments plus local group events, showing personal paid/owed/received amounts and tap-to-view.
- 2.4.3 (25 Dec): shared text is always shown as plain text (`esc`, `photoSrc` in `model.js`); items deleted while open send you back to the group; repeat copies show as added.
- 2.4.4 (25 Dec): security hardening across Rust/WASM (`core.wasm`, `serde`/`serde_json` patch), `core.js`, `model.js`, `media.js`, `sync.js`, and `app.js` (safe CSV export, bounded repeats/retries, full sign-out/account-switch wipe, PIN cooldown, allowlisted expense drafts); `#/join` and `#/slot` invite confirmation screen; added `THREAT-MODEL.md`.
- 2.4.5 (26 Dec): Ink & Lime "Who paid?" bottom sheet (`<dialog>`) from Add expense and Adjust split with You first, avatars, pending tags, and Multiple people; Recent Activity shows a muted `Paid by … · Total …` line when payer differs from creator/editor or multiple people paid.
- 2.4.6 (26 Dec): Content Security Policy `<meta>` tag; masked `<dialog>` PIN-off sheet replacing plaintext `prompt()`; unified `<dialog>` sheets for Scan receipt, Edit/Add item, and Payment From/To picker (with auto-swap); `<main id="app">`, live `#toast`, `<label for>` bindings, expanded `:focus-visible`, `tabular-nums`, wrapped group action bar, `Delete` clearance, 44 px touch targets, and singular `1 expense` footer.
- 2.4.7 (27 Dec): hardened `firestore.rules` verified with 70/70 real Firestore Emulator assertions (explicit `users/{uid}` subcollections, owner-only group delete & link reset, `leftAt` + `pastUids` rejoin gating, slot `rotate`/`purge`, write-once raster `photos`, strict item schemas, receipt `r['service']` + 1,000-expression optimization); owner/creator **Reset link** UI; replaced all 11 native browser popups with Ink & Lime `<dialog>` sheets; upgraded Photo Viewer to `<dialog>`; ARIA switches/tabs/checkboxes/bars, Whiteboard live counter, `1 category` singular, and code hygiene.
- 2.4.8 (28 Dec): Friend Detail (`#/friend/{uid}`) with net balance, unsettled-first group cards, `Remind`/`Settle up` pre-fill, and shared items; `Settled groups` `<details>` drawer keeping empty/error groups active; Group & Activity filters (`aria-pressed` chips + inline `<select>` + `Clear filter`); `Duplicate expense` on Expense View; local-only per-group Default split (`exact`/`percent`/`shares`/`adjust` or saved presets).
- 2.4.9 (29 Dec): Totals By member breakdown and currency conversion toggle (using existing Rust core convert); collapsible Settled friends drawer keeping brand-new/error friends active; Search filters (All/Expenses/Payments, group, category, clear button) with preserved state across item views; local per-phone Activity unread dot and New badges; 1-tap recent Quick fill chips on Add expense.
- 2.4.10 (31 Dec): Compact Group main page (`#/g/{gid}`): 48px header with title, subtitle, and settings; collapsible balance card showing all owe/owed lines by default with local tap-to-minimize toggle (`balMin`) and inline `Settle up`; strictly 1-row `Balances`/`Totals`/`Filter`/`More ▾` bar; on-demand filter strip and native `<dialog>` Filter/More bottom sheets.
- 2.4.11 (31 Dec): Quick Math (`evalMoneyExpr`, no `eval()`) with a 5-column 44px operator bar and full-width readout on Expense, Split (`exact`/`adjust`/`multi`), and Payment inputs (calm incomplete state, invalid math blocked on Save, normalized plain strings stored); unified native `<dialog>` Filter sheets and active filter bars on Activity and Search; **Search in group** in Group `More ▾`; `PROJECT-MEMORY.md` synced through 2.4.11.
- 2.5.0 (31 Dec): Interactive Totals drill-downs on Group Totals (By category filters group expenses; By member routes to your items or Friend Detail, keeping pending invites and departed members non-clickable); Overall spending (`#/totals`) from Groups hero and Account with `This month`/`Last month`/`All time`, empty-period shortcut, FX toggle, tappable categories/groups, and 6-month `Your share` chart; local-only Payment details (`#/account/payinfo`, max 240 chars, opt-in Remind attachment only when someone owes you, cleared on logout); live Settle-Up preview (settled, remaining, overpay, reverse debt) with `Full`/`Half` chips and edit exclusion.
- 2.5.1 (1 Jan): 1-tap Google Sign-In (`GoogleAuthProvider` with `prompt: 'select_account'` + `signInWithPopup`, CSP updated), collapsible semantic `<form>` Email & Password fallback (single password field with `44px` `Show`/`Hide` toggle, `16px` inputs, `44px` links), in-app browser hint & error auto-expand, pre-filled onboarding (`suggestDisplayName`), and auth reliability fixes (offline-safe logout / Forgot PIN, awaited `setProfile`, `resetUiTransient` cleanup, removed dead `warm()`/`afterLogin`, updated stale lock/sign-out copy).

## Open items
- **Raymond must enable Google Sign-In (2.5.1)** in Firebase Console -> Authentication -> Sign-in method -> enable **Google**, and confirm `raymondgio.github.io` is in Authorized domains (no `firestore.rules` change required for Google Sign-In; Email & Password expands automatically until enabled).
- **Raymond must publish the hardened `firestore.rules` (2.4.7)** in Firebase Console → Firestore → Rules → paste whole file → Publish (needed for the new server rules and **Reset link** buttons to work live; also covers 2.2 photo deletes).
- Receipt scan accuracy: clean restaurant bills are near perfect; crumpled, small or blue-ink receipts need manual edits (3 real receipts tested 12-14 Dec). Next idea: Gemini as main reader through a Rust Worker (needs Google AI Pro + API key, only after Raymond says go); Tesseract stays as offline fallback. The reader is swappable.
- Real-phone tests not done yet: verify email (spam?), mail app invite, Android contact picker, camera/gallery, WebP on iPhone, swipe, Share.
- Known gap: 12-month photo cleanup runs only when a member opens the group; Finding #40 simple path leaves pending slot codes readable by current group members.

## How we work (Raymond)
- English replies. Ask questions one at a time with options and a recommendation. Show a wireframe before any change. Push only after Raymond says so. Never use his real account.
- Free-plan numbers: Firestore 1 GiB stored, 50k reads, 20k writes, 20k deletes a day. "800 MB for photos" is Claude's suggestion, not a Firebase limit.

## Testing on this PC
- `python -m http.server 8767 --bind 127.0.0.1 --directory C:\Claude\split-pay\app` → `http://localhost:8767/web/?fake` = pretend Firebase in localStorage; two tabs = two phones.
- In test tabs: `document.startViewTransition = undefined;`. `fakeVerify('a@b.co')` marks an email verified.
- Unit tests: `node app/dev/model.test.mjs` (54 tests), `node app/dev/core.test.mjs` (10, built wasm), `cargo test` in `app/core` (47). `gh` is not installed; check CI via the public GitHub API.
- PowerShell: use full paths with `[IO.File]` (a relative path once emptied `sw.js`); write commit messages to a file and use `git commit -F`.
