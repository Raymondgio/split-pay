# 23-Dec v2.4.1

Pushed to main on 23 Dec 2026 · Expense view mode (mockup approved by Raymond on 23 Dec)

## What changed in the app

- **Tap an expense to view it, read-only.** Expense rows used to open the edit form straight away. They now open a details screen: category, description, date, total, note and repeat when set, plus the photos (tap a photo for the viewer).
- **Who paid, and who shares it, by name.** The details screen lists every payer and every person in the split with their amount, so nobody has to guess who the "2 people" are. Your own row reads "You (name)"; pending invites keep their "pending" label.
- **Edit stays one tap away.** The pencil button opens the existing edit form unchanged, and saving returns to the details screen with the new values. Delete expense stays inside the edit form, and after deleting you land back on the group page.
- Receipt expenses show a "Receipt items" row on the details screen, opening the existing receipt screens.
- Offline cache renamed to `split-pay-v13`.

## Checked before pushing

- `cargo test` in `app/core`: 44 passed. `node app/dev/model.test.mjs`: 13 passed. `node app/dev/core.test.mjs`: 9 passed.
- On the pretend Firebase (`?fake`), two tabs as two accounts: created a group and an expense, joined the second account by invite link, then verified tap expense = view with both names and amounts, pencil = edit form, save = back to the updated view, with no console errors.
- Not checked on a real phone: real-phone tests from earlier releases are still open (see HANDOFF.md).

No Firebase rules change.
