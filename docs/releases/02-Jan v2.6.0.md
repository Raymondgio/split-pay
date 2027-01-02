# Split Pay v2.6.0 (2 Jan 2027)

Single-phase release combining the Split by Items upgrade, accurate inline Offline & Sync status pill, local pure-JS Group QR sheet, Style A Ink & Lime Trip Settlement Recap PNG, Account `Link Google account`, and documentation updates.

## What changed

- **Split by Items upgrade (`app/web/app.js`, `app/web/model.js`, `app/web/styles.css`):**
  - Replaced the single receipt banner on Add expense with a 2-button grid: `Scan receipt` (photo read on phone) and `Type items` (no camera needed).
  - Kept the `Items` method tab visible in `Adjust split` even before scanning, jumping straight into receipt item entry.
  - Added `Save & add another` inside the Add item sheet and fixed manual entry auto-total sync so adding item 2+ keeps the expected total updated until edited manually (plus a 1-tap `Match items total` chip when totals differ).
  - Upgraded the `Service, tax and total` sheet with a UI-only `Prices already include tax & service` switch (zero `firestore.rules` or Rust/WASM changes), `inputmode="text"` manual inputs alongside 1-tap quick-fill chips for Service (`0%`, `5%`, `7%`, `10%`) and Tax (`0%`, `PB1 10%`, `PPN 11%`, `PPN 12%`), and manual Discount and Rounding fields active even when tax-inclusive is on.
  - Added `parseReceiptCharge()` in `model.js` to handle custom `%` (including comma/dot decimals like `7.5%` or `7,5%`) and flat money amounts with strict validation.
  - Added `Split remaining equally` on `Who had what` to assign all remaining unassigned items across the group in one tap.
- **Offline & Sync status pill (`app/web/model.js`, `app/web/sync.js`, `app/web/app.js`, `app/web/styles.css`):**
  - Added `syncBannerState()` pure helper and an inline `.sync-pill` (`role="status" aria-live="polite"`) under the header on Groups, Group, Friends, Activity, and Account. Hidden whenever online with zero pending writes.
  - Enabled `{ includeMetadataChanges: true }` on Firestore `groups` and `items` listeners and tracked `doc.metadata.hasPendingWrites` plus `window` `online`/`offline` events so offline edits stay counted accurately after hitting the local cache.
- **Local Group QR sheet & Trip Recap PNG (`app/web/qr.js`, `app/web/media.js`, `app/web/sw.js`, `app/web/app.js`):**
  - Added pure-JS zero-dependency `app/web/qr.js` (ISO/IEC 18004, Byte mode, EC level M, versions 1-10, up to 213 UTF-8 bytes) and cached it in `sw.js` so private invite links never leave the device.
  - Rendered inside a native `<dialog id="qr-sheet" closedby="any">` bottom sheet with a guaranteed `#FFFFFF` 4-module quiet zone in both Dark and Light themes, plus `Copy link` and `Share link`. Accessible from Add group members, Group settings, and the solo-member group card.
  - Upgraded `summaryImage()` in `media.js` into an Ink & Lime Trip Settlement Recap PNG (total spent, items, people, top 3 categories with lime bars, who pays whom, and optional payment details guarded by `recapPayInfo()` so details appear only when opted in and someone owes you). Added `Share recap picture` to Group `More`.
- **Account Link Google (`app/web/sync.js`, `app/web/app.js`, `app/dev/fake-firebase.js`):**
  - Tracked `sync.user.providers` array alongside `provider` and added `linkWithGoogle()` using `linkWithPopup()` (no Unlink button to prevent accidental lockout).
  - Updated Account to show linked methods (for example `Google · Password`) and added `Link Google account` for password-only users with friendly error handling (`auth/credential-already-in-use`, `auth/provider-already-linked`, `auth/requires-recent-login`).
  - Extended `fake-firebase.js` with multi-provider `linkWithPopup`, `{ includeMetadataChanges }` snapshot support, and `window.fakeSetPending()`.
- **Release & docs:**
  - Bumped `APP_VERSION` to `2.6.0` and service worker `CACHE` to `split-pay-v26`.
  - Updated `THREAT-MODEL.md`, `docs/DESIGN.md`, `docs/HANDOFF.md`, `docs/PROJECT-MEMORY.md`, and `README.md`. Removed the published `firestore.rules` (2.4.7) item from Open items.

## What was checked

- JS syntax check (`node --check` on `app/web/*.js`, `app/dev/*.js`, `app/dev/*.mjs`): passed.
- `node app/dev/model.test.mjs`: 59 tests passed.
- `node app/dev/core.test.mjs`: 10 tests passed.
- `cargo test --locked --manifest-path app/core/Cargo.toml`: 47 passed, 0 failed.
- `osv-scanner scan source -r .`: No issues found (11 crates in `app/core/Cargo.lock`).
- Independent `jsqr` QR decode proof: 11/11 payloads across versions 1-10 (up to 213 UTF-8 bytes, including a 103-byte join URL and a 126-byte slot URL) decoded byte-for-byte after the N3 sliding-window penalty cleanup.
- Playwright end-to-end verification (fake Firebase, two tabs sharing `localStorage`, Dark 390x844 and Light 360x800, zero console/page errors, zero horizontal overflow):
  - Split by Items: 2-button entry grid, `Items` tab in `Adjust split` (6 tabs fit on 1 row at 360 px with no clipping), `Save & add another`, auto-synced total, UI-only tax-inclusive switch, Service/Tax presets (`5%`, `PB1 10%`), manual custom `7.5%` and flat `12500`, invalid `10abc%` rejected, `Split remaining equally`, and saved 3 expenses.
  - Offline & Sync pill: auto-hidden online after the 3-second `All changes synced` state, showed `Offline. Changes will save...`, `Offline. 2 changes waiting to sync.`, `Syncing 2 changes...`, and `All changes synced`.
  - Local Group QR sheet: `#FFFFFF` quiet zone verified in Dark and Light, live rendered SVG decoded byte-for-byte with `jsqr`, `Copy link` toast verified, Escape dismissal verified.
  - Trip Recap PNG: exported 1080x1146 PNG with total spent, items, people, top 3 categories with lime bars, who pays whom, and opted-in `Pay to:` details.
  - Account Link Google: tested `auth/credential-already-in-use` error path, then linked successfully while preserving `uid` and group membership, showing `Google · Password` and `Linked` with no `Unlink` button and no `Verify your email` banner.
- Visual inspection of all 6 screenshots (Dark tax/service sheet, Dark offline pill, Dark and Light QR sheets, Trip Recap PNG, Light linked Account): passed with no layout or contrast issues.

## Firebase rules & console setup

- No changes to `firestore.rules` and no changes to `app/core/` (Rust/WASM).
- Hardened `firestore.rules` (2.4.7) are already published on `split-pay-5cf1a`.
- **Remaining Firebase Console step:** `Raymondgio` must enable **Google** under Authentication -> Sign-in method and confirm `raymondgio.github.io` is in Authorized domains on `split-pay-5cf1a` before live Google Sign-In and `Link Google account` activate.
