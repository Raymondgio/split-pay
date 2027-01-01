# Split Pay v2.5.1 (1 Jan 2027)

Passwordless 1-tap Google Sign-In, collapsible semantic Email & Password fallback, in-app browser recovery, pre-filled onboarding, and auth reliability fixes.

## What changed

- **1-tap Google Sign-In (`app/web/sync.js`, `app/web/app.js`, `app/web/styles.css`):**
  - Added `logInWithGoogle()` using `GoogleAuthProvider` with `prompt: 'select_account'` (safe on shared phones) and `signInWithPopup`.
  - Exposed cleaned `name` and `provider` on `sync.user`, and showed `· Google` in Account for Google users.
  - Updated `vGate()` so `Continue with Google` is primary (high contrast in both Dark and Light themes) and Google accounts skip the email verification banner.
- **Collapsible Email & Password fallback (`app/web/app.js`, `app/web/styles.css`):**
  - Tucked Email & Password behind `Use email and password` (`aria-expanded`) as a semantic `<form id="auth-form">`.
  - Simplified signup to a single password field (no confirm-password duplicate), added a `44px` `Show`/`Hide` toggle (`aria-pressed`), proper `autocomplete`/`enterkeyhint`/`required` attributes, `role="alert"` error boxes, and error clearing on input.
  - Bumped `.input` font size to `16px` (prevents iOS Safari zoom on focus) and standalone `.link` buttons to `min-height: 44px` with an `.inline` variant.
- **In-app browser recovery & CSP (`app/web/model.js`, `app/web/app.js`, `app/web/index.html`):**
  - Added pure helpers `isInAppBrowser(ua)` and `suggestDisplayName(name)` in `model.js`.
  - Embedded in-app browsers (Instagram, Facebook, Line, TikTok, Snapchat, WhatsApp, MicroMessenger, `; wv)`) show a calm hint to open in Chrome or Safari and auto-expand the email form.
  - Handled popup close silently and auto-expanded the email fallback on `auth/popup-blocked`, `auth/operation-not-allowed`, `auth/unauthorized-domain`, and `auth/account-exists-with-different-credential`.
  - Added `https://apis.google.com` to `script-src` and `frame-src 'self' https://split-pay-5cf1a.firebaseapp.com https://accounts.google.com` to the CSP meta tag, keeping `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and no `'unsafe-inline'` in `script-src`.
- **Pre-filled onboarding & Ponytail reliability fixes (`app/web/sync.js`, `app/web/app.js`):**
  - Wrapped onboarding in semantic `<form id="ob-form">`, pre-filled once from Google `displayName` (cleaned and capped at 30 chars), guarded offline submissions, and kept `Log out` inline on one line.
  - Awaited `fs.setDoc(...)` inside `setProfile()` before updating `sync.profile` and `raw.profiles`, and guarded `setView()` with `!ui.obBusy` so friends never see `"Someone"` when a save fails.
  - Made `signOut()` and `doSignOut()` offline-safe so local listeners, IndexedDB `state`, and cached photos always clear even if Firebase fails to load offline (fixes Forgot PIN deadlock).
  - Reset stale auth/onboarding state and pending `ui.nameTimer` / `wbTimer` in `resetUiTransient()`, removed dead `warm()` and `ui.afterLogin`, added shared `busy` locking across Google and Email sign-in, and updated 4 stale `"email and password"` prompts (`vLockSetup`, PIN lockout, `forgot-pin`, `sign-out`).
- **Tests, mock & docs (`app/dev/fake-firebase.js`, `app/dev/model.test.mjs`, docs):**
  - Added `GoogleAuthProvider` and `signInWithPopup` mocks to `fake-firebase.js` (reusing `uid` on matching email and marking `verified: true`).
  - Added unit tests for `isInAppBrowser` / `suggestDisplayName` and static contract checks for CSP, `sync.js`, `app.js`, and `styles.css`.
  - Bumped `APP_VERSION` to `2.5.1` and service worker `CACHE` to `split-pay-v25`. Updated `docs/HANDOFF.md`, `docs/DESIGN.md`, and `README.md`.

## What was checked

- JS module syntax check (`app/web/*.js`, `app/dev/*.js/.mjs`): 8/8 passed
- JS model tests (`node app/dev/model.test.mjs`): 54/54 passed
- Built WASM core test (`node app/dev/core.test.mjs`): 10/10 passed
- Rust tests (`cargo test --locked --manifest-path app/core/Cargo.toml`): 47/47 passed
- OSV-Scanner (`app/core/Cargo.lock`): 0 issues found (11 packages)
- Playwright mobile check (`390x844` Dark and `360x800` Light on `?fake`): 1-tap Google gate, silent popup cancel, disabled-provider error + auto-expanded fallback, `Show`/`Hide` toggle, pre-filled onboarding + inline `Log out` + Google badge (no verify banner), existing email user reusing `uid` and keeping group, in-app browser hint + auto-expanded signup form, and offline Forgot PIN logout clearing IndexedDB `state` all passed

## Firebase rules & console setup

- No changes to `firestore.rules` and no changes to `app/core/` (Rust/WASM).
- **One-time Firebase Console step:** `Raymondgio` must enable **Google** under Authentication -> Sign-in method and confirm `raymondgio.github.io` is in Authorized domains on `split-pay-5cf1a` before live Google sign-in activates. Until then, Email & Password expands automatically.
- Reminder: `Raymondgio` still needs to publish the hardened `firestore.rules` from `2.4.7` in the Firebase console when ready.
