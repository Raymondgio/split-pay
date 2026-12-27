# Split Pay 2.4.6 (26 Dec 2026)

## Changed
- **Phase 1 (security):**
  - Added a Content Security Policy `<meta>` tag in `app/web/index.html` covering app scripts, WASM, Google Fonts, Firebase Auth/Firestore endpoints, and service worker (`object-src 'none'`, `base-uri 'self'`, `form-action 'self'`).
  - Replaced the plaintext browser `prompt()` used to turn off the app lock with a masked Ink & Lime `<dialog>` bottom sheet (`#pin-off-sheet`, `type="password" inputmode="numeric"`), keeping the existing wrong-try cooldown and showing errors inline.
- **Phase 2 (UX, layout, and accessibility):**
  - Upgraded **Scan receipt** (`#scan-sheet`) and **Edit / Add item** (`#receipt-sheet`) to native modal `<dialog>` sheets matching **Who paid?**, with Escape dismiss and Safari backdrop-click fallback.
  - Replaced raw **From** / **To** `<select>` dropdowns on **Record payment** with a native `<dialog>` person picker (`#person-sheet`) showing **You (name)** first, avatars, `pending` tags, a lime checkmark, and automatic swap when picking the opposite person.
  - Changed the main container to `<main id="app">`, added `role="status" aria-live="polite" aria-atomic="true"` to `#toast`, bound form labels with `<label for="...">`, expanded `:focus-visible` outlines, applied `tabular-nums` to numeric/money readouts, and fixed the Account footer to read `1 expense` when singular.
  - Wrapped the group action bar (`.chips.wrap`) so **Export** stays visible on 390 px screens, increased `.page.sheet` bottom clearance so **Delete** sits above the sticky Save bar, and raised touch targets (`.icon-btn` 44×44 px, `.chip` 40 px min-height, `.ph-x` 44×44 px hit box).

## Checked
- JS syntax check (`app/web/*.js`, 8 files), Rust money tests (47 passed), JS model tests (29 passed, including Phase 1 & 2 security/a11y contract checks), built WASM core tests (10 passed).
- `impeccable detect --json --changed`: zero new antipatterns (only the intentional `Space Grotesk` font warning).
- Two-account Playwright test at `390×844` in `?fake` mode: verified CSP load, `<main id="app">`, live `#toast`, wrapped **Export** chip, 44×44 `.icon-btn`, **Delete** clearance above the sticky Save bar, unified `<dialog>` sheets + `Escape` dismiss, Payment **From** / **To** auto-swap, singular `1 expense`, and masked PIN-off cooldown + `Enter` submit with zero CSP violations, console/page errors, or native `prompt()` calls.

## Firebase rules
No change.
