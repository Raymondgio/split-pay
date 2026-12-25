# 24-Dec v2.4.2

Prepared on branch `fix/reload-group-page` on 24 Dec 2026 · Group reload fix, Payment view mode, and detailed Recent Activity

## What changed in the app

- **Stay on the group page on reload.** Reloading on `#/g/<gid>` (or its sub-pages such as Balances) now waits for the initial Firestore groups snapshot instead of bouncing back to Groups, and avoids flashing onboarding for returning users while groups load.
- **Tap a payment to view it, read-only.** Payment rows now open `#/payment/view` (matching Expense view mode from 2.4.1): From, To, date, group, amount, note, and photos (tap a photo for the viewer). The pencil button opens `Edit payment`; saving returns to the updated details screen, and deleting returns to the group page. Photo edits stay consistent across save and cancel.
- **Detailed Recent Activity.** Recent Activity is now built from synced expenses and payments plus local group events (with pure helpers in `app/web/model.js`), so every row works across devices and shows your personal impact (`You paid … · You get back …`, `Total … · You owe …`, `You paid …`, `You received …`, `No balance`, `Not involved`, or muted deleted items). Active rows open their read-only view screen on tap.
- Read-only `/view` screens refresh live when another member updates the item.
- Offline cache renamed to `split-pay-v14`.

## Checked before pushing

- `cargo test --locked --manifest-path app/core/Cargo.toml`: 44 passed. `node app/dev/model.test.mjs`: 16 passed. `node app/dev/core.test.mjs`: 9 passed.
- On the pretend Firebase (`?fake`), two concurrent accounts (`Tester` and `Juju`): verified group reload on `#/g/<gid>` and `#/g/<gid>/bal`, payment view mode (tap → read-only → Edit payment → save back to view → delete back to group), detailed Recent Activity from both accounts' perspectives including muted deleted payment and tap-to-view, with no console errors.
- Not checked on a real phone: real-phone tests from earlier releases are still open (see HANDOFF.md).

No Firebase rules change.
