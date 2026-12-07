# 07-Dec v2.0.1

Not pushed yet · Will be live at `https://raymondgio.github.io/split-pay/` · Fixes from a QA review of 2.0.0 against the published Firebase rules

## What changed in the app

- **Long group names no longer fail.** The name field allowed 40 characters, but the rules accept at most 30. A group named with 31 to 40 characters was refused by Firebase and never appeared. The field now stops at 30, and the app also cuts longer names to 30.
- **Re-opening an invite link for a group you are already in** now opens the group. Before, on a fresh app start, the app could try to join again before your groups had loaded, and showed "This invite link was not accepted".
- Offline cache renamed to `split-pay-v8`.

No change to `firestore.rules`, so nothing to publish in the Firebase console.

## Checked

- Rules are live (published 7 Dec, no error in the console).
- The live site served 2.0.0, and Firebase refused reads by someone not logged in (403).
- Every write the app makes was compared with the rule that must allow it:
  - profile;
  - group create, settings, delete;
  - invite add, remove, "This is…";
  - add friend, leave;
  - group link and invite link joins;
  - expenses, payments, photos, hints, backups.
- Only the two problems above were found.
- On the PC with the pretend Firebase: both fixes work (a 34-character name is saved as 30 characters; re-opening Bali's link opens Bali). No console errors. Syntax check and 12 unit tests passed.

## Not checked

- The real Firebase rules engine: needs Java for the local emulator, not installed on this PC.
- Real phones: Raymond tests on 8 Dec.

## Known, not changed

- The rules let any member of a group delete it; the app shows Delete only to the owner. Tightening this means publishing the rules again; left for later.
