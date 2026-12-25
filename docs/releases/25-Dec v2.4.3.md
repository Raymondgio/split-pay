# Split Pay 2.4.3 (25 Dec 2026)

## Changed
- Safety: everything written by other people is now shown as plain text.
- If someone deletes a payment or expense while you have it open, you go back to the group with a short note, instead of seeing an empty edit form. Saving an edit no longer brings a deleted item back.
- A new copy of a repeating expense shows as "added", not "updated".

## Checked
- Model, core and Rust tests; syntax check.
- Browser test with the pretend Firebase: hostile text in shared fields on every main screen, deletes while viewing and editing.

## Firebase rules
No change.
