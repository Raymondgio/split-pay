# Split Pay: scan a receipt and split it by item (proposal)

Written 10 Dec 2026, updated 11 Dec. Status: **built as 2.4.0 in PR 3 (not on main yet)**: Rust parts, screens and Tesseract.js on the phone. Mockup: https://claude.ai/artifact/DNDWGLmHoaLErURjBFbnVc

## Decision (11 Dec 2026, Ray)

- **Reader: Tesseract.js on the phone** (free, offline, the photo never leaves the phone), then a Rust text parser (core op 8). Option 1 below (cloud vision model) is kept for later.
- **Must stay swappable:** every reader returns the same `Receipt` JSON (below). Ray may move to Google AI Pro, whose $10/month Cloud credits can pay for Gemini through the Rust Worker; that is one new reader, no screen or data change. Tesseract stays as the offline fallback.
- Files are self-hosted in `app/web` (no third-party CDN): Tesseract.js 7.0.0 (`app/web/vendor/tesseract/`, Apache 2.0): the phone downloads about 5 MB on the first scan (3.9 MB core, 1.1 MB Indonesian `tessdata_fast`, small JS), kept in its own offline cache `split-pay-ocr-tess7.0.0` that survives app releases. The repo grows by about 9 MB (core with and without SIMD). English data only if the 15-receipt test shows it helps.

## What Ray wants

Take a photo of a restaurant bill (or pick one from the gallery). Split Pay lists the items, quantities, prices, service charge, tax, discount and total. Ray only ticks who had what, and the app works out what each person owes, service and tax included.

This is "IDP" (intelligent document processing): not just reading the text (OCR), but turning it into structured items that add up.

## The key idea: two separate parts

| Part | What it does | Where it runs | Needs internet / money? |
|---|---|---|---|
| **A. Split by items** | Item list + who had what → each person's share, with service, tax and discount spread fairly. Saved as a normal expense with exact amounts | Rust core (WASM) on the phone, like all money maths today | No. Works offline, free |
| **B. Read the receipt** | Photo → item list (part A's input) | A reader service (options below) | Yes |

Part A is useful even without B (type the items by hand), has no cost and no keys, and B is only a faster way to fill it. So A can be built first while Ray decides B.

## Options for part B (reading the receipt)

Per-scan costs are estimates for one receipt photo (about 1,500 image tokens + instructions in, about 1,000 tokens out). Rp at about Rp 16,500 per US$.

| Option | Accuracy on Indonesian thermal receipts | Cost per scan | Privacy | Speed | Fits our rules? |
|---|---|---|---|---|---|
| **1. Claude vision via a small Rust service (recommended)** | Very good: reads faded print, "2 x 12.000", PB1, service, discounts; returns JSON in our exact shape | Haiku 5.5 ≈ US$0.002 (Rp 30); Sonnet 5.5 ≈ US$0.03 (Rp 500); Opus 5.5 ≈ US$0.06 (Rp 1,000) | Photo sent to Anthropic; API data is not used for training by default | 3–10 s | Yes: Rust backend, key stays on the server |
| 2. Google Document AI Expense Parser | Good on clean receipts, weaker on Indonesian layouts and PB1/service lines | US$10 per 1,000 pages (Rp 165), no free tier | Google Cloud | 2–5 s | Needs a Google Cloud billing account (not the free Spark plan) |
| 3. Google Cloud Vision OCR + our own Rust parser | OCR is good; the item parser is ours to write and maintain, and breaks on unusual layouts | First 1,000 pages free, then US$1.50 per 1,000 | Google Cloud | 2–4 s | Needs a billing account; lots of parser work |
| 4. Gemini through Firebase AI Logic | Good | Free tier on Spark | Free-tier data terms are weaker; needs App Check (enforced since 2 Nov 2026) | 3–8 s | Calls Gemini straight from the browser: no Rust backend |
| 5. On-device Tesseract.js + Rust parser | Weak on thermal receipts (faded, curved photos); many fixes by hand | Free | Best: photo never leaves the phone | 5–20 s, 4–15 MB download | Yes, but poor experience |

**Recommendation: option 1, with part A first.** Best accuracy on the receipts Ray actually gets, one call returns structured items (real IDP, not only OCR), tiny cost at personal scale (100 scans a month ≈ Rp 3,000 on Haiku, ≈ Rp 100,000 on Opus), and it becomes Split Pay's first Rust backend service, in line with the project rule.

**Which model:** Ray's choice. Suggested way to decide: run 15 of Ray's real receipts through Haiku 5.5, Sonnet 5.5 and Opus 5.5 once (total under US$2) and keep the cheapest one that gets the total right on at least 14 of 15. The model is one setting in the service, so it can change later without an app release.

## Architecture (option 1)

```mermaid
flowchart LR
  P[Phone: Split Pay PWA] -- "1. photo (≤1600 px JPEG) + Firebase ID token" --> W[Rust service on Cloudflare Workers<br>free plan]
  W -- "2. check token + daily limit" --> W
  W -- "3. image + JSON schema" --> C[Claude API]
  C -- "4. items JSON" --> W
  W -- "5. checked receipt JSON" --> P
  P -- "6. Rust core (WASM): who had what → exact shares" --> F[(Firestore: one expense)]
```

- **Where it runs:** Cloudflare Workers, free plan (100,000 requests a day; waiting for the Claude API does not count against the 10 ms CPU limit). Written in Rust with `workers-rs`. Alternative if Ray prefers Google: Cloud Run (free tier, but needs a billing account).
- **Endpoint:** `POST /v1/receipt/scan`, body = image bytes (`image/jpeg` or `image/webp`, max 1.5 MB), header `Authorization: Bearer <Firebase ID token>`. Answer: `{ ok, receipt }` or `{ ok:false, error }`.
- **Keeping the API key secret:** the key is a Worker secret (`wrangler secret put`), never in the web app or in git. The phone never sees it.
- **Who may call it:** the Worker checks the Firebase ID token (RS256 signature against Google's public keys, `aud` = `split-pay-5cf1a`, `iss`, expiry, verified email). CORS allows only `https://raymondgio.github.io`.
- **Abuse and cost limits:** 20 scans per account per day (Workers KV counter), an image size cap, and a monthly spend limit in the Anthropic Console. The Worker does not store or log the photo.
- **Prompt injection:** text on a receipt is data. The model must answer in a fixed JSON schema (structured outputs), and Rust checks every number (whole Rupiah, not negative, items + service + tax − discount + rounding = total). Anything that fails comes back as "please check" on the review screen, never saved silently.

## Rust core additions (part A, runs on the phone)

```text
op 5  receipt_check(receipt)  -> { ok, data: { subtotal, expected_total, diff, warnings[] } }
op 6  receipt_split(receipt)  -> { ok, data: [{ id, amount }] }   // becomes the "exact" split
op 7  parse_amount(text)      -> { ok, data: 45000 }
op 8  parse_receipt_text(text) -> { ok, data: { receipt, unclear: [lines], printed_subtotal?, total_guessed } }
```

- Each item is split equally among the people ticked on it (remainder handled like `by_weight`).
- Service charge, tax (PB1 10% / PPN 11–12%), discount and rounding are spread **in proportion to each person's item subtotal** (largest-remainder rounding), so the shares always add up to the receipt total exactly.
- Works for any currency (amounts are already whole smallest units).
- A Rupiah amount parser ("Rp 45.000", "45,000", "45.000,00") for typed values on the review screen.

## Data saved in Firestore

The expense stays a normal expense (`amount`, `shares`, `payers`), so balances, settle up and the Rust balance code do not change. New optional field on the item:

```json
"receipt": {
  "v": 1,
  "merchant": "Restoran …",
  "items": [{ "id": "i1", "name": "Es Teh Manis", "qty": 3, "amount": 36000, "who": ["uidA", "uidB", "uidC"] }],
  "service": 9950, "tax": 20895, "taxLabel": "PB1 10%", "discount": 0, "rounding": 0, "total": 229845
}
```

and `input.method = "receipt"`. About 60 items is far below Firestore's 1 MiB document limit. `firestore.rules` needs no change (items have no key whitelist); a size cap can be added later. The receipt photo can be kept as photo 1 of 3 with the existing photo code.

## Screens (see mockup)

1. Add expense: big "Scan receipt" button (Take photo / Choose from gallery), with the normal form below.
2. Check items: the list read from the receipt, each row editable, totals, and a green "adds up" or orange "items add up to Rp X, receipt says Rp Y" banner.
3. Who had what: name chips on every item; more than one name = shared equally; running total per person at the bottom.
4. Back on Add expense: split "by receipt items", exact amount per person, items editable later.

## Phases

0. **Built (PR 3):** ops 5–8 in the Rust core with tests. The text parser knows Indonesian/English keywords (SUBTOTAL, SERVICE/SC, PB1/PBJT/PAJAK/PPN, DISKON/PROMO, PEMBULATAN, TOTAL, payment lines), item shapes ("2 Es Teh 24.000", "2 x 12.000", "Es Teh 3 12.000 36.000", name on the line above, "+ extra" modifiers) and OCR digit mistakes (O→0, l→1).
1. **Split by items (no scanning):** Rust `receipt_check` / `receipt_split` + tests, screens 2–4 with typed items. No keys, no cost, works offline. Release 2.4.0.
2. **Scan on the phone:** Tesseract.js + op 8, screens from the mockup. Release 2.4.0 together with phase 1. **Built in PR 3.**
   - Browser test (fake Firebase, test accounts): clean printed receipt read 5 of 5 items right in under 1 s; after blur + 3° tilt + low contrast, one digit was wrong (52.000 → 52.900) and the total was not read, and the app showed an orange "Could not read the total" banner instead of green. Offline scan works after the first one.
   - The banner also warns when the items don't match the printed SUBTOTAL, so digit mistakes that still "add up" are caught.
3. **Optional cloud reader:** Rust Worker + Gemini (or Claude), only after Ray says go and creates the keys himself.
4. Later: remember item names per group, tax-inclusive receipts, long bills over several photos.

## Open questions for Ray

1. Test with 15 real receipts on his phone before going live (recommended).
2. Name: "Scan receipt" (built) or "Scan bill"?
3. Built as recommended: tax and service spread in proportion to what each person had; the receipt photo is kept as photo 1 on the expense.
