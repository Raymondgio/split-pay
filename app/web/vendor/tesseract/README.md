# Tesseract.js (vendored, do not edit)

Self-hosted so receipt photos are read on the phone with no third-party CDN.
Loaded only when someone scans a receipt; the service worker then keeps a copy for offline use.

| File | From |
|---|---|
| `tesseract.esm.min.js`, `worker.min.js` | npm `tesseract.js` 7.0.0, `dist/` (source map comments removed) |
| `tesseract-core-simd-lstm.wasm.js`, `tesseract-core-lstm.wasm.js` | npm `tesseract.js-core` 7.0.0 (LSTM only; `ocr.js` picks SIMD when the phone has it) |
| `ind.traineddata` | `tesseract-ocr/tessdata_fast`, Indonesian (sha256 starts `69786901da87ab87`) |

All Apache License 2.0 (see `LICENSE`).
