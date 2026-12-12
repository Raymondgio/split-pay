// Reads a receipt photo on this phone: Tesseract.js (self-hosted in vendor/tesseract), then the Rust parser.
// Nothing is uploaded. Tesseract is loaded on the first scan only (about 5 MB), then the service worker keeps it.
//
// Readers are swappable: anything that returns the same { receipt, unclear } shape (a cloud reader through a
// Rust service, later) can stand in for readOnPhone without changing the screens or the saved data.
import { parseReceiptText } from './core.js';

const DIR = new URL('./vendor/tesseract/', import.meta.url).href;
// WebAssembly SIMD check (same test bytes as wasm-feature-detect).
const SIMD = (() => {
  try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch { return false; }
})();
const OCR_SIDE = 1800; // OCR needs more pixels than the saved 900 px photo

let workerP = null;
let progressFn = null;

async function getWorker() {
  workerP ||= (async () => {
    const { default: Tesseract } = await import('./vendor/tesseract/tesseract.esm.min.js');
    const w = await Tesseract.createWorker('ind', 1 /* LSTM only */, {
      workerPath: `${DIR}worker.min.js`,
      corePath: `${DIR}${SIMD ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'}`,
      langPath: DIR.replace(/\/$/, ''),
      gzip: false,
      workerBlobURL: false,
      cacheMethod: 'none', // the service worker already keeps these files
      logger: (m) => progressFn?.(m),
    });
    // 4 = one column of lines of different sizes (a receipt); keep the spaces between columns.
    await w.setParameters({ tessedit_pageseg_mode: '4', preserve_interword_spaces: '1' });
    return w;
  })();
  try { return await workerP; } catch (e) { workerP = null; throw e; }
}

/** Grey with the lighting evened out, at most OCR_SIDE px: helps faded thermal paper and phone shadows. Returns a canvas. */
async function prepare(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, OCR_SIDE / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const px = ctx.getImageData(0, 0, c.width, c.height), d = px.data;
    const W = c.width, H = c.height, g = new Uint8Array(W * H);
    for (let i = 0, k = 0; i < d.length; i += 4, k++) g[k] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    // Flat-field: divide by the local mean (integral image) so shadow, glare and the dark table drop out and
    // the paper turns white, but the ink keeps its grey edges (a hard black/white cut breaks dotted zeros).
    const S = W + 1, ii = new Float64Array(S * (H + 1));
    for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += g[y * W + x]; ii[(y + 1) * S + x + 1] = ii[y * S + x + 1] + row; } }
    const r = Math.max(8, Math.round(Math.min(W, H) / 24));
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const mean = (ii[y1 * S + x1] - ii[y0 * S + x1] - ii[y1 * S + x0] + ii[y0 * S + x0]) / ((x1 - x0) * (y1 - y0));
        const v = Math.max(0, Math.min(255, (g[y * W + x] / Math.max(1, mean)) * 255 * 0.93 - 20 * 0)); // flat-field: paper to white, ink stays grey
        const o = (y * W + x) * 4; d[o] = d[o + 1] = d[o + 2] = v;
      }
    }
    ctx.putImageData(px, 0, 0);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/**
 * Read a receipt photo on this phone.
 * onProgress(fraction 0..1, label) is called while the reader loads and works.
 * Returns { receipt, unclear, text } or throws.
 */
export async function readOnPhone(file, decimals, onProgress = () => {}) {
  progressFn = (m) => {
    if (m.status === 'recognizing text') onProgress(0.3 + 0.7 * (m.progress || 0), 'Reading the receipt…');
    else onProgress(0.3 * (m.progress || 0), 'Getting the reader ready…');
  };
  onProgress(0, 'Getting the reader ready…');
  const [w, canvas] = await Promise.all([getWorker(), prepare(file)]);
  const { data } = await w.recognize(canvas);
  progressFn = null;
  const r = parseReceiptText(data.text || '', decimals);
  if (!r.ok) throw new Error(r.error);
  return { ...r.data, text: data.text || '' };
}
