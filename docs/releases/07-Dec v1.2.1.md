# 07-Dec v1.2.1

Pushed: 7 Dec 2026 · Live at `https://raymondgio.github.io/split-pay/` · Commits `071500f`, `00d6490`

## What changed in the app

- Screens move instead of jumping: opening a group or balances slides in from the right, going back slides out to the right.
- Add expense, payment, new group and search slide up from the bottom and slide down when closed.
- Switching tabs fades; the bottom menu and the + button stay still.
- Buttons shrink slightly while pressed, list rows dim, the toast message slides up.
- Phones with "reduce motion" on get no animation. Browsers without View Transitions just switch screens as before.
- Offline cache renamed to `split-pay-v5`, so phones fetch the new files.

## Project housekeeping (no change to the app)

- Folder renamed from `C:\Claude\Split Pay` to `C:\Claude\split-pay`, same as the GitHub repo.
- `docs/design/screenshots/` split into `mockups/` (style and icon options) and `app/` (the built app).
- Screenshots from the reference video moved to `_private/` (on the PC only, never in git).
- READMEs brought up to date: version 1.2 / phase 7, email + password log-in.

## Checked

- Rust: 21 tests passed; rebuilt `core.wasm` is identical to the one in git.
- Transitions: direction logic and fast double taps tested in the browser preview; no new console errors.
- Not checked: the slides on real screens with data (needs a log-in), and on a phone.
