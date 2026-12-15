# 11-Dec v2.4.0

Pushed to main on 15 Dec 2026 (PR #3, Raymond said go) · Scan a receipt and split it by item (mockup approved by Raymond on 11 Dec)

## What changed in the app

- **Scan receipt** card on a new expense: take a photo or pick one from the gallery, or "Type the items instead". The photo is read **on the phone** with Tesseract.js (free, offline, the photo is not sent anywhere). The first scan downloads the reader once (about 5 MB); it stays cached across app updates.
- **Check items** screen: every line read from the receipt, editable (name, qty, price each, line total), "+ Add item", delete, and a "Service, tax and total" sheet (amount or %, discount, rounding, total on receipt). Lines the reader wasn't sure about show under "Not clear" with "Add as item" or ✕.
- Banner: green when the items add up to the receipt total; orange when money is missing or too much, when the total couldn't be read, or when the items don't match the printed subtotal.
- **Who had what**: name chips per item ("All" for shared), running total per person. Service, tax and discount are shared in proportion to what each person had (Rust core, exact to the last rupiah).
- The expense saves with split "by receipt items" and exact shares; the items stay on the expense and can be edited later. The receipt photo is kept as photo 1.
- Real phone photo (Ray's coffee-shop receipt, shadow and dotted zeros): lighting is evened out before reading; phone numbers and postcodes are no longer read as prices; "Subtota!" and "PBT" misreads are understood; prices misread by a dotted zero (59,060 for 59,000) are repaired using the printed subtotal, and the banner says so. Service and tax that cannot be read are worked out from the total when usual rates (service 5% or 10%, tax 10% or 11%) fit exactly. Result: 7 of 7 items found, 6 prices right, service and PB1 right; Onion Rings read 13,000 instead of 19,000 and the banner asks for a check.
- Receipt lying small on a table (supermarket photo, 2296x4080): the reader finds the paper, cuts it out and reads it at full size when the first reading doesn't add up, then keeps the better one. Two-line items with barcodes ("905611  2x17,500 : 35,000"), weighed items ("0.232x79,900") and negative rounding are understood. Crumpled paper still reads only about 8 of 12 lines; the rest are left to the person.
- Korean BBQ style bills: `@450.000` unit prices, item names over several lines ("Promo Combo A +" / "B + C" / "D"), items at Rp 0, service 7%, PB1 worked out on subtotal plus service, and the "7 items" count is compared with the quantities found (banner says if they differ).
- Fix: typing "45.000" as an amount now means 45,000 (was read as 45). Amounts are now read by the Rust core.
- Offline cache renamed to `split-pay-v12`; the reader has its own cache `split-pay-ocr-tess7.0.0`.

## What was checked

- Rust: 38 tests (receipt split, amount reading, receipt text parser). JS: 13 model tests, 7 tests on the built `core.wasm` (now also run in CI).
- Browser test with the pretend Firebase and test accounts: scan → check → edit → assign → save → reopen. Clean receipt: 5 of 5 items right. Blurred, tilted receipt: one digit wrong and the total missed, shown as an orange warning. Second scan works offline.
- Security: the photo stays on the phone; all reader files are self-hosted (no CDN); text from the reader is shown escaped; item count and text length are capped in Rust.

No Firebase rules change.
