# 08-Dec v2.2.0

Pushed: 8 Dec 2026 · Live at `https://raymondgio.github.io/split-pay/` · Photos on payments, up to 3 photos, smaller photos, and storage cleanup (decided with Raymond on 8 Dec)

## What changed in the app

- **Payments (settle up) can have photos**, for example the bank transfer screenshot.
- **Up to 3 photos** on every expense and payment. The form shows a photo strip: **Add** opens the phone's camera or gallery, **×** removes a photo. At 3 of 3 the Add tile disappears.
- **Photo viewer**: tap a photo to open it full screen. With 2 or 3 photos: swipe, or use ‹ ›. **Share** sends the picture (e.g. to WhatsApp). Tap the photo to close.
- **Lists** show the number of photos (📷 2). When all of an item's photos are older than 12 months: "photo removed (12+ months)".
- **Smaller photos**: 900 px, WebP where the phone can save it (JPEG otherwise), quality 0.6. Test results: a plain bank-transfer screenshot is about 7 KB online; a busy 1080×2000 picture full of colour noise (worst case) about 147 KB. Older bigger photos are shrunk before upload (at most about 150 KB).
- **Storage cleanup** (keeps the free 1 GiB from filling up):
  - removing a photo from an item deletes it online;
  - deleting an expense or payment deletes its photos online;
  - photos older than 12 months are deleted online by the app of whichever member opens the group first (no server needed). A phone that already has a copy keeps showing it.
- Expenses from 2.1 with one receipt photo show it as photo 1; nothing is lost.
- Offline cache renamed to `split-pay-v10`.

## Housekeeping (later push, same day, docs only)

- Added `docs/HANDOFF.md`: a one-page summary of where Split Pay stands (versions, open items, working rules, how to test), so a new chat or a Claude Project coordinator can start from it. App unchanged, version stays 2.2.0.

## Firebase rules: publish needed

`firestore.rules` changed: members of a group may now **delete** that group's photos (before: nobody could). Until it is published, the app still works; deletes are refused quietly and tried again on a later start.

Publish: Firebase console → Firestore → Rules → paste the whole `firestore.rules` → Publish.

## Free-plan numbers (for planning)

- Firestore free plan: 1 GiB stored, 50,000 reads a day, 20,000 writes a day, 20,000 deletes a day.
- Planning split (Claude's suggestion, not a Firebase limit): about 200 MB for groups and expenses, about 800 MB for photos.
- At 50–80 KB per camera photo that is about 10,000 photos; screenshots are much smaller.

## Checked (PC, pretend Firebase, phone-size screen)

- Payment with 3 photos → 3 of 3, Add gone, note shown; removed one → 2 of 3; saved: 2 photo records online, WebP, each linked to the payment.
- Nico's phone: payment shows "📷 2", both photos open; viewer ‹ › and swipe work; tap closes.
- Nico removed one photo → deleted online; deleted the payment → the other photo deleted online.
- An expense with a photo from Nov 2025 → photo deleted online after start-up, list shows "photo removed (12+ months)", the copy already on the phone still shows.
- A 2.1-style expense (one `photoId`) → shows as photo 1; added 2 more → saved as 3 photos, the old field is gone.
- No console errors. Syntax check passed; 13 unit tests passed (1 new: photo list, 3-photo cap, 12-month cutoff).

## Not checked

- Real phones: camera/gallery picker, WebP on iPhone (falls back to JPEG if not supported), swipe feel, Share.
- The real Firebase rules engine (no Java for the emulator).

## Known, not changed

- The 12-month cleanup runs only when a member opens the group; a group nobody opens keeps old photos.
- Any member can delete a group's photos (same trust level as editing its expenses).
- Photos open from the expense or payment form, not straight from the list.
