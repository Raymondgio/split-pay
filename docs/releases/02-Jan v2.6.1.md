# 02-Jan v2.6.1

Zero-cost receipt OCR Step 1: pre-scan crop, rotate, perspective straighten, small-angle deskew, TSV bounding-box row alignment, and `PSM 6` retry. No new libraries, no Rust/WASM changes, no `firestore.rules` changes. Offline cache bumped to `split-pay-v27`; `OCR_CACHE` stays `split-pay-ocr-tess7.0.0` so phones keep the cached 5 MB Tesseract files.

## What changed

- **Pure geometry and TSV helpers (`app/web/model.js`):** added `fullReceiptQuad()`, `isValidQuad(pts)`, `isNearFullQuad(pts, tol)`, `clampQuadCorner(pts, idx, x, y)`, `rotateQuadCW(pts)`, `solveHomography(src, dst)`, `parseTsvWords(tsv)`, and `rebuildReceiptLines(words)` (DOM-free and unit tested).
- **Pre-scan edge detection, warp, deskew, TSV & PSM 6 fallback (`app/web/ocr.js`):**
  - Shared `findPaperBlob(img)` between `findPaper(img)` and new `detectReceiptQuad(img)` using extreme-cell 4-corner detection with tighter outward padding (`0.6 / cw`, `0.6 / ch`) and area guard `[0.10..0.90]`.
  - Added `estimateSkewAngle(canvas)` (`-5°` to `+5°` horizontal projection profile variance for near-full frames; applied when skew is `>= 0.75°` and variance improves by `>= 5%`).
  - Exported `renderCroppedReceipt(img, { rotation, quad, maxSide })` to rotate in 90° steps and apply bilinear 4-point inverse homography warp (or full-frame small-angle deskew).
  - Extracted `flatFieldCanvas(srcCanvas)` so lighting normalization runs only on the OCR copy while the upright cropped color image is saved as the receipt photo.
  - Updated `readOnPhone(fileOrCanvas, decimals, onProgress, opts)` to accept `HTMLCanvasElement` or `File`/`Blob`, request `{ text: true, tsv: true }`, compare raw text against `rebuildReceiptLines(parseTsvWords(data.tsv))` using `addsUp()` / `score()`, and retry once with Tesseract `PSM 6` (single uniform text block) when `PSM 4` does not add up. During real WASM E2E testing, `PSM 4` dropped right-aligned prices across wide gaps on a straightened receipt; `PSM 6` read every line cleanly.
- **Crop sheet UI (`app/web/app.js`, `app/web/styles.css`):**
  - Added `<dialog id="crop-sheet" class="crop-sheet" data-modal="crop" closedby="any">` (`Adjust receipt`) opened from the receipt file input before scanning.
  - Padded `.crop-stage-wrap` (`22px`) so corner handles are never clipped at edges, centered 3-column header (`Cancel` / `Adjust receipt` / `Reset`), `44x44px` pointer-capture corner handles with Arrow / Shift+Arrow keyboard nudging, live status text via existing `.visually-hidden`, 1-row 3-button `.crop-tools` (`Rotate 90°`, `Auto`, `Full`), `Scan receipt` primary CTA, resize sync, and full object-URL cleanup in `closeCrop()`.
  - Applied `overscroll-behavior: contain` on `:modal` and `overflow: hidden; overscroll-behavior: contain` on `::backdrop`, with Dark and Light Ink & Lime contrast and reduced-motion rules.
- **Cropped photo saving (`app/web/media.js`):** updated `compressImage()` to accept an `HTMLCanvasElement` so attached receipt photos keep the upright, cropped result.
- **Versioning (`app/web/app.js`, `app/web/sw.js`):** `APP_VERSION = '2.6.1'`, `CACHE = 'split-pay-v27'`, `OCR_CACHE` unchanged at `'split-pay-ocr-tess7.0.0'`.

## What was checked

- JS syntax check (`node --check` on `app/web/*.js`, `app/dev/*.js`, `app/dev/*.mjs`): passed.
- `node app/dev/model.test.mjs`: 63 tests passed (4 new v2.6.1 tests covering quad helpers, `solveHomography`, `parseTsvWords` / `rebuildReceiptLines`, and OCR crop/deskew/TSV/PSM 6 contracts).
- `node app/dev/core.test.mjs`: 10 tests passed.
- `cargo test --locked --manifest-path app/core/Cargo.toml`: 47 passed, 0 failed.
- `osv-scanner scan source -r .`: `No issues found`.
- `impeccable detect --json --changed`: 0 warnings on v2.6.1 lines (1 pre-existing `side-tab` warning at `app/web/styles.css:456`).
- Playwright E2E on fake Firebase with real Tesseract.js WASM OCR:
  - Dark 390x844: auto-detected tilted synthetic receipt edges, mouse drag and `ArrowRight` nudge updated corner coordinates, `Rotate 90°` x4 cycled back to `0°`, `Full` / `Auto` / `Reset` worked.
  - Real OCR parsed `Nasi Goreng IDR 60,000`, `Ayam Bakar IDR 80,000`, `Es Teh Manis IDR 24,000`, `Items IDR 164,000`, `Service IDR 8,200`, `PB1 IDR 17,220`, `Total on receipt IDR 189,420`, with `Items add up to the receipt total.`.
  - Attached cropped receipt photo saved upright (`686x900`).
  - Light 360x800: 1-row 3-button toolbar (`>= 44px`), zero clipping, zero horizontal overflow, `Escape` closed cleanly.
  - Corrupt `.jpg` closed `#crop-sheet` cleanly and showed `Could not open that photo`.
  - Note: test script filters 3 known harmless Leptonica WASM stderr prefixes (`Estimating resolution as `, `Error in boxClipToRectangle`, `Error in pixScanForForeground`); all JS `pageerror` and app `console.error` events stay fatal.
- Static checks: zero native popups (`confirm`/`prompt`/`alert`) in `app/web/app.js`, zero em dashes in added lines, zero diff in `firestore.rules` and `app/core/`.

## Firebase rules and follow-ups

- `firestore.rules` did not change (no console publish needed).
- `app/core/` did not change (no WASM rebuild needed).
- Still needs real-phone testing on 12 MP camera photos, crumpled thermal paper, and varied lighting; optional Step 2 (`ppu-paddle-ocr`) remains separate if Tesseract digit misreads (such as `8`/`3` on thin fonts like Liberation Mono) still bother real receipts.
