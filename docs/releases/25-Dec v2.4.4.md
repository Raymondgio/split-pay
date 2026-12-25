# Split Pay 2.4.4 (25 Dec 2026)

## Changed
- Added [THREAT-MODEL.md](../../THREAT-MODEL.md) documenting Split Pay's security boundaries and trust assumptions.
- Invite links (`#/join` and `#/slot`) now show a **"Join this group?"** confirmation screen before joining or claiming a slot. People already in the group still open it directly.
- Hardened the Rust money core and rebuilt `core.wasm`: enabled release overflow checks, checked integer math, rejected negative/overflow/unbalanced inputs, bounded receipt item/OCR work, fixed Unicode `x` splitting, and updated `serde` (`1.0.230`) and `serde_json` (`1.0.157`).
- Hardened `core.js`, `model.js`, `media.js`, `sync.js`, and `app.js`: isolated cross-group IDs and malformed documents, bounded repeating expenses and sync retries, neutralized CSV formula injection, replaced unfiltered `...input` spread in expense drafts with an allowlist, added balance-error states, added PIN retry cooldown, and wiped local cache/photos across tabs on log-out or account switch.

## Checked
- JS syntax check (`app/web/*.js`, 8 files), Rust money tests (47 passed), JS model tests (27 passed), built WASM core tests (10 passed).
- Browser tests with the pretend Firebase (`?fake`): full app smoke test plus 3-account verification of `#/join` and `#/slot` confirmation, cancel, invalid code, explicit join/claim, and existing-member redirect with zero app errors.

## Firebase rules
No change. (Phase 2 `firestore.rules` hardening is deferred until Firebase Console access is available.)
