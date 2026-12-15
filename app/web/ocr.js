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
const OCR_SIDE_CROPPED = 3600; // a receipt cut out of a big photo keeps more pixels: its text is small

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

/**
 * Finds the sheet of paper in a photo taken from a distance (a receipt on a table): bright, colourless cells that
 * join up and do not touch the edge of the picture. Returns the box in image pixels, or null when the paper
 * already fills most of the photo (then the whole photo is read).
 */
export function findPaper(img) {
  const G = 48, k = Math.min(1, 480 / Math.max(img.width, img.height));
  const w = Math.max(G, Math.round(img.width * k)), h = Math.max(G, Math.round(img.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const cw = Math.ceil(w / 8), ch = Math.ceil(h / 8), cells = new Uint8Array(cw * ch);
  const bright = 150; // paper is light and colourless; wood and skin are coloured, shadows are dark
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    let n = 0, hit = 0;
    for (let y = cy * 8; y < Math.min(h, cy * 8 + 8); y++) for (let x = cx * 8; x < Math.min(w, cx * 8 + 8); x++) {
      const o = (y * w + x) * 4, r = d[o], g = d[o + 1], b = d[o + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      n++; if (mx >= bright && mx - mn < 34) hit++;
    }
    // Printed text makes cells darker, so a cell counts when a good part of it is paper.
    cells[cy * cw + cx] = hit / n > 0.4 ? 1 : 0;
  }
  const seen = new Uint8Array(cw * ch); let best = null;
  for (let s0 = 0; s0 < cells.length; s0++) {
    if (!cells[s0] || seen[s0]) continue;
    const q = [s0]; seen[s0] = 1; let area = 0, x0 = cw, y0 = ch, x1 = 0, y1 = 0, edge = false;
    while (q.length) {
      const p = q.pop(), x = p % cw, y = (p / cw) | 0; area++;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      if (x === 0 || y === 0 || x === cw - 1 || y === ch - 1) edge = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, np = ny * cw + nx;
        if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && cells[np] && !seen[np]) { seen[np] = 1; q.push(np); }
      }
    }
    const score = area * (edge ? 0.2 : 1); // paper sits inside the picture; a white floor runs off its edge
    if (!best || score > best.score) best = { score, area, x0, y0, x1, y1, seed: s0 };
  }
  if (!best || best.area < 12) return null;
  const bw = (best.x1 - best.x0 + 1) * 8, bh = (best.y1 - best.y0 + 1) * 8;
  if (bw * bh > 0.6 * w * h) return null; // the paper fills the photo already
  const m = 8; // a little margin, in small-picture pixels
  const x = Math.max(0, best.x0 * 8 - m), y = Math.max(0, best.y0 * 8 - m);
  const x2 = Math.min(w, (best.x1 + 1) * 8 + m), y2 = Math.min(h, (best.y1 + 1) * 8 + m);
  return { x: Math.round(x / k), y: Math.round(y / k), w: Math.round((x2 - x) / k), h: Math.round((y2 - y) / k) };
}

/** Grey with the lighting evened out, at most OCR_SIDE px: helps faded thermal paper and phone shadows. Returns a canvas. */
async function prepare(file, crop) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const box = crop ? findPaper(img) : null;
    if (crop && !box) return null; // no separate sheet of paper found: nothing new to try
    const sx = box ? box.x : 0, sy = box ? box.y : 0, sw = box ? box.w : img.width, sh = box ? box.h : img.height;
    const side = box ? OCR_SIDE_CROPPED : OCR_SIDE;
    // Too small: blow it up (text under ~25 px tall reads badly); too big: bring it down.
    const scale = Math.min(side / Math.max(sw, sh), Math.max(1, Math.min(2, 1100 / sw)));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * scale)); c.height = Math.max(1, Math.round(sh * scale));
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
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
  const w = await getWorker();
  const run = async (canvas) => {
    const { data } = await w.recognize(canvas);
    const r = parseReceiptText(data.text || '', decimals);
    if (!r.ok) throw new Error(r.error);
    return { ...r.data, text: data.text || '' };
  };
  const whole = await run(await prepare(file, false));
  let best = whole;
  // A receipt lying small on a table: if the first reading does not add up, cut the paper out of the photo and
  // read it again at full size, then keep the better of the two.
  if (!addsUp(whole)) {
    const piece = await prepare(file, true).catch(() => null);
    if (piece) { const again = await run(piece).catch(() => null); if (again && score(again) > score(whole)) best = again; }
  }
  progressFn = null;
  return best;
}

const sum = (r) => r.receipt.items.reduce((a, i) => a + i.amount, 0);
/** True when the items match the printed subtotal (or the total): the reading is probably right. */
function addsUp(r) {
  if (!r.receipt.items.length) return false;
  if (r.printed_subtotal != null) return r.printed_subtotal === sum(r);
  return !r.total_guessed && r.receipt.total === sum(r) + r.receipt.service + r.receipt.tax - r.receipt.discount + r.receipt.rounding;
}
/** A name that looks like words, not noise from the OCR ("k", "(Gd m0201", "s oEjpta: 9919"). */
const goodName = (n) => { const t = n.replace(/\s/g, ''); return t.length >= 6 && (t.match(/[A-Za-z]/g) || []).length / t.length >= 0.8; };
function score(r) {
  const items = r.receipt.items, good = items.filter((i) => goodName(i.name)).length;
  return (addsUp(r) ? 1000 : 0) + good * 2 - (items.length - good) - r.unclear.length * 0.5
    + (r.printed_subtotal != null ? 3 : 0) + (r.total_guessed ? 0 : 2);
}
