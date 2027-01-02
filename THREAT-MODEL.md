# Threat model: Split Pay
<!-- threat-model-format: 1 -->

## System
Split Pay is an installable personal expense-splitting PWA (`app/web/`) with a Rust money core compiled to WebAssembly (`app/core/` -> `app/web/core.wasm`) and Firebase Auth + Cloud Firestore as the single shared backend (`firestore.rules`, Spark free plan: 1 GiB storage, 50k reads, 20k writes, 20k deletes/day).
It is operated by the repository owner (Raymond) and published statically to GitHub Pages from `app/web/`.
Non-shipping files: `app/dev/` (local fake Firebase and JS unit tests), `docs/`, and `app/*.ps1` local build helpers.

## Principals
- P1 Unauthenticated internet user: anyone who reaches the public GitHub Pages site or Firebase project endpoints (`firebase-config.js` is public). Controls: HTTP requests, auth signup/login/reset attempts, URL hashes, public Firestore reads. Trusted for: nothing.
- P2 Signed-in non-member (unverified or verified account): any registered Firebase Google or Email/Password account not in a target group's `memberUids`. Controls: own `profiles/{uid}`, own `users/{uid}/**`, creation of new groups, join/claim attempts with invite/slot codes, linking Google via `linkWithPopup`. Trusted for: managing their own profile and own groups.
- P3 Group member (non-owner): an account listed in `groups2/{gid}.memberUids` with `uid != ownerUid`. Controls: group settings edits, invite slots they create, expenses, payments, receipt photos, whiteboard text, leaving the group. Trusted for: adding/editing shared expenses, payments, and group settings within that group.
- P4 Group owner: the account matching `groups2/{gid}.ownerUid`. Controls: all P3 inputs plus managing all group slots and deleting the group in the UI. Trusted for: administering that group.
- P5 Local device user / repository maintainer: person with physical access to a phone/browser (potentially shared after sign-out or while App Lock is enabled) or GitHub maintainer pushing to `main` / pasting `firestore.rules` into the Firebase Console. Controls: local IndexedDB/localStorage, PIN/biometric unlock, GitHub PRs/merges. Trusted for: maintaining the repo and publishing rules (maintainer); local device access is untrusted for prior signed-out accounts.

## Assets
- A1 Group financial integrity: accurate expenses, payments, splits, and net balances (`groups2/{gid}/items`). Tampering changes who owes whom.
- A2 Group membership & slot identity: `memberUids`, `pastUids`, `claims`, and pending invite slots (`groups2/{gid}`). Takeover assigns another person's expenses or grants unauthorized group access.
- A3 Private user data & media: receipt/bank-transfer photos (`groups2/{gid}/photos`, local IndexedDB `splitpay.photos`), private invite hints (`users/{uid}/hints`), online backups (`users/{uid}/backups`), and profile data (`profiles/{uid}`).
- A4 Free-plan availability & quota: Firebase Spark limits (1 GiB storage, 50k reads / 20k writes / 20k deletes per day). Exhaustion blocks all users from reading or saving data.
- A5 Client execution integrity: browser session, Firebase Auth token, and exported files (CSV, JSON backups, shared images).

## Wanted
- W1 Cross-group or unauthorized data access or group/slot takeover by P1, P2, or P3. Where: S1, S2. Why: groups and pending invite balances must stay isolated to authorized members.
- W2 Manipulation of group balances, expense math, or group deletion beyond intended permissions. Where: S1, S3, S4. Why: wrong balances or unauthorized deletion corrupts real money settlements.
- W3 Client-side script execution (XSS), unsafe media rendering, or formula injection in exported spreadsheets from shared group text/photos. Where: S3, S4. Why: other group members control shared strings and photos.
- W4 Cross-account data exposure on a shared device after sign-out or account switch. Where: S2, S3, S4. Why: sign-out is expected to wipe offline copies for the next user.
- W5 Storage or write-quota exhaustion against the shared Spark plan by P1/P2/P3. Where: S1, S2. Why: the app shares one free-tier Firestore project.
- W6 Memory safety, panic/abort, or integer overflow in Rust/WASM parsing and money calculations on untrusted receipt or synced item input. Where: S4. Why: WASM panics break balance calculation for the group.

## Not wanted
- N1 Exposure of Firebase web config keys (`apiKey`, `projectId`, `appId`) in `app/web/firebase-config.js`.
  Reason: accepted risk (public project identifiers by design; access control lives in `firestore.rules`). Source: `app/web/firebase-config.js`.
- N2 Security weaknesses confined solely to `app/dev/` (`fake-firebase.js`, test scripts) that cannot trigger on production hosts.
  Reason: does not ship (GitHub Pages publishes `app/web/` only, and `FAKE` activates only on `localhost`/`127.0.0.1` with `?fake`). Source: `.github/workflows/pages.yml`, `app/web/sync.js`.

## Validation
- V1 Every finding must name the principal (`P1`–`P5`), concrete input/request, crossed control or missing check, file and line numbers read in source, and concrete impact on an asset (`A1`–`A5`).
- V2 Repository verification commands (for post-fix regression checks, not executed during static unit review): `node app/dev/model.test.mjs`, `node app/dev/core.test.mjs`, `cargo test --locked --manifest-path app/core/Cargo.toml`.

## Surfaces
### S1 Firestore Security Rules
- paths: `firestore.rules` (hardened 2.4.7 rules published to `split-pay-5cf1a`)
- reached by: P1, P2, P3, P4
- input: Firestore `get`/`list`/`create`/`update`/`delete` requests (`request.auth`, `request.resource.data`, document paths)
- invariants:
  - I1 Profile `get` requires sign-in, `list` is denied, and `create`/`update` require `me() == uid`, keys in `['name', 'color', 'updatedAt']`, name 1–30 chars, hex color `#RRGGBB`, and server timestamp. Enforced: `firestore.rules` `match /profiles/{uid}`.
  - I2 Private user data allows only owner-scoped `users/{userId}/hints/{slotId}` (`<= 60` chars), `backups/{backupId}` (`parts` 1..20, `size` 0..16,000,000), and `backups/{backupId}/parts/{partId}` (`0..19`, `data <= 850,000`); the `/{document=**}` wildcard is removed. Enforced: `firestore.rules` `match /users/{userId}`.
  - I3 Reading a group and reading/writing/deleting its `items` and `photos` require membership in `groups2/{gid}.memberUids`; edits on deleted groups and creates/updates of items or photos in deleted groups are denied. `photos/{photoId}` are write-once raster base64 WebP/JPEG/PNG data URLs (`30..250,000` chars) with `by == me()` and non-reserved IDs. Enforced: `firestore.rules` `isMember`, `canCreateItem`, `canUpdateItem`, `canCreatePhoto`.
  - I4 Group creation enforces `gid` regex (`16..64` safe chars), `slots == {}`, `pastUids == []`, `deleted == false`, and no update-only helper fields. Joining via group or slot link requires `old.deleted == false`, matching `inviteCode` or unrevoked unclaimed `slots[s].code`, a fresh `joins[me()]` with `request.time`, and adding only `me()`. Departed members (`pastUids`) must write `leftAt[me()] == request.time` on leave, cannot claim slots, and can rejoin via the group link only when `inviteRotatedAt > leftAt[me()]`. Enforced: `firestore.rules` `isValidGroupCreate`, `groupJoinOk`, `slotJoinOk`, `canRejoin`, `leaveOk`, `leaveLeftAtOk`.
  - I5 Group soft-delete, `inviteCode` reset (`resetInviteOk`), and slot `purge` are owner-only; slot `revoke`, `rotate`, and `link` require slot creator or group owner (`canManage`); `addFriendOk` requires a distinct live `via` group shared by caller and target and blocks `pastUids`; total slots per group are capped at 50. Accepted design (Finding #40 simple path): `slots[s].code` remains readable by current group members. Enforced: `firestore.rules` `memberEditOk`, `slotChangeOk`, `canManage`, `resetInviteOk`, `addFriendOk`.
  - I6 Items enforce strict `expense`/`payment` key allowlists, non-reserved `itemId`, `groupId == gid`, integer `amount` in `1..1e15`, 3-letter uppercase `currency`, `ids` subset of `people(g)` (1–50 entries), `payment` `from != to` and `ids.size() == 2`, validated `receipt`/`input`/`photos` bounds (bracket access `r['service']`), immutable `createdBy`/`kind`/`groupId`/`createdAt`, single-`grp(gid)` evaluation under Firestore's 1,000-expression cap, and no hard delete. Enforced: `firestore.rules` `canCreateItem`, `canUpdateItem`, `itemOk`, `match /items/{itemId}`.
  - I7 `meta/app` and legacy 1.x `groups/{groupId}/**` are read-only (1.x restricted to members). Enforced: `firestore.rules` `match /meta/app`, `match /groups/{groupId}`.
- sinks: Firestore document reads, writes, updates, and deletes across all collections.

### S2 Firebase Sync, Auth & Service Worker
- paths: `app/web/sync.js`, `app/web/firebase-config.js`, `app/web/sw.js`
- reached by: P1, P2, P3, P4
- input: Firebase Auth state (Google Sign-In `signInWithPopup`, `linkWithPopup`, and Email/Password), Firestore snapshots (`groups2`, `items`, `profiles`, `hints`, `photos`, including metadata-only pending write events), invite/slot route parameters, Service Worker `fetch` requests
- invariants:
  - I8 Local fake Firebase module loads only when `location.hostname` is `localhost` or `127.0.0.1` and `?fake` is present. Enforced: `app/web/sync.js` `FAKE`.
  - I9 Service Worker caches only `GET` requests for `self.location.host` (including `qr.js`), Google Fonts, and `www.gstatic.com/firebasejs/`, excluding `/__/` auth paths and live Firestore API calls. Enforced: `app/web/sw.js` `fetch` event listener.
  - I10 Signing out stops Firestore snapshot listeners, calls `auth.signOut`, terminates Firestore, and clears Firestore IndexedDB persistence (and clears local app data offline even if Firebase fails to load). Google linking preserves the existing `uid` and intentionally omits unlink to prevent accidental lockout. Enforced: `app/web/sync.js` `signOut`, `linkWithGoogle`.
- sinks: Firestore writes/deletes (`setDoc`, `updateDoc`, `deleteDoc`), dynamic ES imports from `gstatic.com`, Google OAuth popups (`accounts.google.com`, `apis.google.com`), IndexedDB persistence, Service Worker Cache API.

### S3 Web Client UI, Rendering, Export & App Lock
- paths: `app/web/index.html`, `app/web/app.js`, `app/web/model.js`, `app/web/qr.js`, `app/web/styles.css`, `app/web/manifest.webmanifest`
- reached by: P1, P2, P3, P4, P5
- input: Synced Firestore fields (group/profile names, descriptions, notes, whiteboards, categories, receipt items, photo URLs), URL hash routes, user form inputs, PIN/WebAuthn inputs
- invariants:
  - I11 Shared strings interpolated into HTML are escaped via `esc()`, currency codes checked via `safeCur()`, QR SVG labels escaped via `escAttr()`, and image URLs checked via `photoSrc()`. Private group invite URLs are encoded locally in `app/web/qr.js` and never sent to external QR APIs. Local payment details are included in Remind messages and trip recap PNGs only when opted in and someone owes `me`. Enforced: `app/web/model.js` `esc`, `safeCur`, `photoSrc`, `buildRemindText`, `recapPayInfo`; `app/web/qr.js` `qrSvg`.
  - I12 Viewing/editing an item deleted remotely returns the user to the group and refuses to save over it. Enforced: `app/web/model.js` `viewState`; `app/web/app.js` `leaveDeleted`, `save-expense`, `save-payment`.
  - I13 Local App Lock PIN is derived with PBKDF2-SHA256 (150,000 iterations) and a 16-byte random salt. Enforced: `app/web/app.js` `hashPin`, `lock-on`.
- sinks: `$app.innerHTML`, `mailto:` links, CSV export (`groupCsv`), JSON backup export (`backupText`), Web Share API / file download, WebAuthn API.

### S4 On-Device Media, Receipt OCR & Rust/WASM Money Core
- paths: `app/web/media.js`, `app/web/ocr.js`, `app/web/core.js`, `app/core/src/**`, `app/core/Cargo.toml`
- reached by: P2, P3, P4, P5
- input: Camera/gallery image files, synced photo data URLs, OCR output text, JSON requests over JS/WASM FFI (`sp_alloc`/`sp_call`/`sp_free`)
- invariants:
  - I14 Money splits and balances use exact integer math (no floating point); `balances()` rejects expenses whose paid sum does not equal shares sum. Enforced: `app/core/src/lib.rs` `split`, `balances`.
  - I15 Receipt validation caps input text (`MAX_TEXT = 20_000`), lines (`MAX_LINES = 400`), items (`MAX_ITEMS = 200`), and amounts (`CAP = 1e15`), rejecting negative item/charge totals. Enforced: `app/core/src/receipt.rs` `validate`; `app/core/src/receipt_text.rs` `parse_text`.
  - I16 OCR runs on-device via self-hosted Tesseract.js; uploaded photos are re-encoded and shrunk to `<= 200_000` chars. Enforced: `app/web/ocr.js` `getWorker`; `app/web/media.js` `compressImage`, `shrinkDataUrl`.
- sinks: Canvas decoding/encoding, IndexedDB (`splitpay` `kv`/`photos`), WASM linear memory FFI, Tesseract Web Worker.

### S5 Build, CI/CD & Release Tooling
- paths: `.github/workflows/**`, `app/*.ps1`
- reached by: P5 (and PR authors via `pull_request`)
- input: GitHub PRs, pushes to `main`, local Rust/WASM build invocations
- invariants:
  - I17 PR test workflow runs with `contents: read` only; GitHub Pages deployment runs only on `main` pushes or manual dispatch after `test.yml` passes. Enforced: `.github/workflows/test.yml`, `.github/workflows/pages.yml`.
- sinks: GitHub Actions commands, GitHub Pages artifact upload/deploy.

## Global invariants
- G1 Firestore is the single source of truth; client-side validation and UI hiding do not substitute for `firestore.rules` enforcement. Enforced: `firestore.rules`, `app/web/sync.js`.
- G2 Deployment runs on a public static host (GitHub Pages) plus a single shared Firebase Spark project (deployment fact from `AGENTS.md`, `docs/HANDOFF.md`, `.github/workflows/pages.yml`).
