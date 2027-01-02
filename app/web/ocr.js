// Reads a receipt photo on this phone: Tesseract.js (self-hosted in vendor/tesseract), then the Rust parser.
// Nothing is uploaded. Tesseract is loaded on the first scan only (about 5 MB), then the service worker keeps it.
//
// Readers are swappable: anything that returns the same { receipt, unclear } shape (a cloud reader through a
// Rust service, later) can stand in for readOnPhone without changing the screens or the saved data.
import { parseReceiptText } from './core.js';
import { fullReceiptQuad, isNearFullQuad, isValidQuad, parseTsvWords, rebuildReceiptLines, solveHomography } from './model.js';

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

/** Shared bright/low-saturation connected-component finder on a 480 px downscale. */
function findPaperBlob(img) {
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
    const q = [s0]; seen[s0] = 1;
    let area = 0, x0 = cw, y0 = ch, x1 = 0, y1 = 0, edge = false;
    const members = [];
    while (q.length) {
      const p = q.pop(), x = p % cw, y = (p / cw) | 0; area++;
      members.push([x, y]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      if (x === 0 || y === 0 || x === cw - 1 || y === ch - 1) edge = true;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, np = ny * cw + nx;
        if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && cells[np] && !seen[np]) { seen[np] = 1; q.push(np); }
      }
    }
    const score = area * (edge ? 0.2 : 1); // paper sits inside the picture; a white floor runs off its edge
    if (!best || score > best.score) best = { score, area, x0, y0, x1, y1, members };
  }
  if (!best || best.area < 12) return null;
  return { best, w, h, cw, ch, k };
}

/**
 * Finds the sheet of paper in a photo taken from a distance (a receipt on a table).
 * Returns the axis-aligned box in image pixels, or null when the paper fills most of the photo.
 */
export function findPaper(img) {
  const res = findPaperBlob(img);
  if (!res) return null;
  const { best, w, h, k } = res;
  const bw = (best.x1 - best.x0 + 1) * 8, bh = (best.y1 - best.y0 + 1) * 8;
  if (bw * bh > 0.6 * w * h) return null; // the paper fills the photo already
  const m = 8; // a little margin, in small-picture pixels
  const x = Math.max(0, best.x0 * 8 - m), y = Math.max(0, best.y0 * 8 - m);
  const x2 = Math.min(w, (best.x1 + 1) * 8 + m), y2 = Math.min(h, (best.y1 + 1) * 8 + m);
  return { x: Math.round(x / k), y: Math.round(y / k), w: Math.round((x2 - x) / k), h: Math.round((y2 - y) / k) };
}

/**
 * Detects 4 normalized receipt corners (TL, TR, BR, BL) from the largest inner bright paper blob.
 * Falls back to the full frame with `found: false` when edges are unclear or fill the photo.
 */
export function detectReceiptQuad(img) {
  const res = findPaperBlob(img);
  if (!res) return { corners: fullReceiptQuad(), found: false };
  const { best, w, h, cw, ch } = res;
  const bw = (best.x1 - best.x0 + 1) * 8, bh = (best.y1 - best.y0 + 1) * 8;
  if (bw * bh > 0.85 * w * h) return { corners: fullReceiptQuad(), found: false };
  let tl = best.members[0], tr = tl, br = tl, bl = tl;
  let minSum = Infinity, maxSum = -Infinity, maxDiff = -Infinity, minDiff = Infinity;
  for (const pt of best.members) {
    const [x, y] = pt, sum = x + y, diff = x - y;
    if (sum < minSum) { minSum = sum; tl = pt; }
    if (sum > maxSum) { maxSum = sum; br = pt; }
    if (diff > maxDiff) { maxDiff = diff; tr = pt; }
    if (diff < minDiff) { minDiff = diff; bl = pt; }
  }
  const raw = [tl, tr, br, bl].map(([x, y]) => ({ x: (x + 0.5) / cw, y: (y + 0.5) / ch }));
  const cx = raw.reduce((a, p) => a + p.x, 0) / 4;
  const cy = raw.reduce((a, p) => a + p.y, 0) / 4;
  const padX = 0.6 / cw, padY = 0.6 / ch;
  const corners = raw.map((p) => {
    const dx = p.x - cx, dy = p.y - cy, len = Math.hypot(dx, dy) || 1;
    return {
      x: Math.max(0.01, Math.min(0.99, p.x + (dx / len) * padX)),
      y: Math.max(0.01, Math.min(0.99, p.y + (dy / len) * padY)),
    };
  });
  let area2 = 0;
  for (let i = 0; i < 4; i++) { const a = corners[i], b = corners[(i + 1) % 4]; area2 += a.x * b.y - b.x * a.y; }
  const area = area2 * 0.5;
  if (!isValidQuad(corners) || area < 0.10 || area > 0.90) return { corners: fullReceiptQuad(), found: false };
  return { corners, found: true };
}

/** Estimate small tilt (-5 to +5 deg) on a full-frame receipt using horizontal projection variance. */
function estimateSkewAngle(canvas) {
  const s = Math.min(1, 320 / Math.max(1, canvas.width));
  const w = Math.max(40, Math.round(canvas.width * s));
  const h = Math.max(40, Math.round(canvas.height * s));
  const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvas, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  let sum = 0;
  for (let i = 0, k = 0; i < d.length; i += 4, k++) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    gray[k] = g; sum += g;
  }
  const thresh = (sum / gray.length) * 0.85;
  const dark = [];
  const cx = w / 2, cy = h / 2;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    if (gray[y * w + x] < thresh) dark.push([x - cx, y - cy]);
  }
  if (dark.length < 40) return 0;
  const rows = new Uint32Array(h + 4);
  const scoreAngle = (deg) => {
    rows.fill(0);
    const rad = (deg * Math.PI) / 180, sn = Math.sin(rad), cs = Math.cos(rad);
    for (let i = 0; i < dark.length; i++) {
      const ry = Math.round(dark[i][0] * sn + dark[i][1] * cs + cy);
      if (ry >= 0 && ry < rows.length) rows[ry]++;
    }
    let acc = 0;
    for (let i = 0; i < rows.length; i++) { const v = rows[i]; acc += v * v; }
    return acc;
  };
  const base = scoreAngle(0);
  let bestAng = 0, bestScore = base;
  for (let deg = -5; deg <= 5; deg += 0.5) {
    if (deg === 0) continue;
    const sc = scoreAngle(deg);
    if (sc > bestScore) { bestScore = sc; bestAng = deg; }
  }
  if (Math.abs(bestAng) < 0.75 || bestScore < base * 1.05) return 0;
  return bestAng;
}

function rotateCanvas(img, rotation, maxSide) {
  const rot = ((Math.round(rotation / 90) * 90) % 360 + 360) % 360;
  const swapped = rot === 90 || rot === 270;
  const rawW = swapped ? img.height : img.width;
  const rawH = swapped ? img.width : img.height;
  const scale = Math.min(1, maxSide / Math.max(1, rawW, rawH));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(rawW * scale));
  c.height = Math.max(1, Math.round(rawH * scale));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.save();
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const drawW = img.width * scale, drawH = img.height * scale;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
  return c;
}

/**
 * Produces an upright color receipt canvas from `img` using 90-deg rotation and either
 * a 4-point bilinear perspective warp (when a trimmed quad is set) or small-angle deskew.
 */
export function renderCroppedReceipt(img, { rotation = 0, quad = null, maxSide = OCR_SIDE } = {}) {
  const hasQuad = quad && isValidQuad(quad) && !isNearFullQuad(quad);
  const workSide = hasQuad ? Math.max(maxSide, OCR_SIDE_CROPPED) : maxSide;
  const work = rotateCanvas(img, rotation, workSide);
  const sw = work.width, sh = work.height;
  if (hasQuad) {
    const srcPts = quad.map((p) => ({ x: p.x * sw, y: p.y * sh }));
    const rawW = Math.max(Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y), Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y));
    const rawH = Math.max(Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y), Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y));
    const scale = Math.min(maxSide / Math.max(1, rawW, rawH), Math.max(1, Math.min(2, 1100 / Math.max(1, rawW))));
    const dw = Math.max(1, Math.round(rawW * scale));
    const dh = Math.max(1, Math.round(rawH * scale));
    const dstPts = [{ x: 0, y: 0 }, { x: dw, y: 0 }, { x: dw, y: dh }, { x: 0, y: dh }];
    const H = solveHomography(dstPts, srcPts);
    if (H) {
      const sData = work.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data;
      const out = document.createElement('canvas'); out.width = dw; out.height = dh;
      const dctx = out.getContext('2d');
      const imgData = dctx.createImageData(dw, dh), oData = imgData.data;
      for (let y = 0; y < dh; y++) {
        for (let x = 0; x < dw; x++) {
          const denom = H[6] * x + H[7] * y + H[8];
          const sx = (H[0] * x + H[1] * y + H[2]) / denom;
          const sy = (H[3] * x + H[4] * y + H[5]) / denom;
          const di = (y * dw + x) * 4;
          if (sx < 0 || sy < 0 || sx >= sw - 1 || sy >= sh - 1) {
            oData[di] = oData[di + 1] = oData[di + 2] = 255; oData[di + 3] = 255; continue;
          }
          const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0;
          const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
          for (let ch = 0; ch < 3; ch++) {
            const top = sData[i00 + ch] * (1 - fx) + sData[i10 + ch] * fx;
            const bot = sData[i01 + ch] * (1 - fx) + sData[i11 + ch] * fx;
            oData[di + ch] = top * (1 - fy) + bot * fy;
          }
          oData[di + 3] = 255;
        }
      }
      dctx.putImageData(imgData, 0, 0);
      return out;
    }
  }
  const scale = Math.min(maxSide / Math.max(1, sw, sh), Math.max(1, Math.min(2, 1100 / Math.max(1, sw))));
  let out = work;
  if (Math.abs(scale - 1) > 0.01) {
    out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(sw * scale));
    out.height = Math.max(1, Math.round(sh * scale));
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(work, 0, 0, out.width, out.height);
  }
  const skew = estimateSkewAngle(out);
  if (Math.abs(skew) >= 0.75) {
    const deskewed = document.createElement('canvas');
    deskewed.width = out.width; deskewed.height = out.height;
    const ctx = deskewed.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, deskewed.width, deskewed.height);
    ctx.save();
    ctx.translate(deskewed.width / 2, deskewed.height / 2);
    ctx.rotate((skew * Math.PI) / 180);
    ctx.drawImage(out, -out.width / 2, -out.height / 2);
    ctx.restore();
    return deskewed;
  }
  return out;
}

/** Flat-field lighting normalization on a copy canvas so the color cropped canvas stays untouched. */
function flatFieldCanvas(srcCanvas) {
  const W = srcCanvas.width, H = srcCanvas.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(srcCanvas, 0, 0);
  const px = ctx.getImageData(0, 0, W, H), d = px.data;
  const g = new Uint8Array(W * H);
  for (let i = 0, k = 0; i < d.length; i += 4, k++) g[k] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  // Divide by the local mean (integral image) so shadow, glare and dark tables drop out while ink keeps grey edges.
  const S = W + 1, ii = new Float64Array(S * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += g[y * W + x]; ii[(y + 1) * S + x + 1] = ii[y * S + x + 1] + row; } }
  const r = Math.max(8, Math.round(Math.min(W, H) / 24));
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
      const mean = (ii[y1 * S + x1] - ii[y0 * S + x1] - ii[y1 * S + x0] + ii[y0 * S + x0]) / ((x1 - x0) * (y1 - y0));
      const v = Math.max(0, Math.min(255, (g[y * W + x] / Math.max(1, mean)) * 255 * 0.93));
      const o = (y * W + x) * 4; d[o] = d[o + 1] = d[o + 2] = v;
    }
  }
  ctx.putImageData(px, 0, 0);
  return c;
}

async function loadImageFromFile(file) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  } finally { URL.revokeObjectURL(url); }
}

/**
 * Read a receipt photo (File/Blob or pre-cropped HTMLCanvasElement) on this phone.
 * Compares Tesseract's raw text against Y-aligned TSV word boxes and keeps the better parse.
 */
export async function readOnPhone(fileOrCanvas, decimals, onProgress = () => {}, opts = {}) {
  progressFn = (m) => {
    if (m.status === 'recognizing text') onProgress(0.3 + 0.7 * (m.progress || 0), 'Reading the receipt…');
    else onProgress(0.3 * (m.progress || 0), 'Getting the reader ready…');
  };
  onProgress(0.05, 'Straightening photo…');
  const isCanvas = typeof HTMLCanvasElement !== 'undefined' && fileOrCanvas instanceof HTMLCanvasElement;
  let img = null;
  let upright = null;
  if (isCanvas) {
    upright = fileOrCanvas;
  } else {
    img = await loadImageFromFile(fileOrCanvas);
    upright = renderCroppedReceipt(img, { rotation: opts.rotation || 0, quad: opts.quad || null });
  }
  const w = await getWorker();
  const run = async (canvas) => {
    const ocrCanvas = flatFieldCanvas(canvas);
    const recognizePsm = async (psm) => {
      await w.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' });
      const { data } = await w.recognize(ocrCanvas, {}, { text: true, tsv: true });
      const rawText = data.text || '';
      const rRaw = parseReceiptText(rawText, decimals);
      if (!rRaw.ok) throw new Error(rRaw.error);
      let out = { ...rRaw.data, text: rawText };
      const tsvText = rebuildReceiptLines(parseTsvWords(data.tsv || ''));
      if (tsvText && tsvText !== rawText.trim()) {
        const rTsv = parseReceiptText(tsvText, decimals);
        if (rTsv.ok) {
          const cand = { ...rTsv.data, text: tsvText };
          if (score(cand) > score(out)) out = cand;
        }
      }
      return out;
    };
    let best = await recognizePsm('4');
    // Cropped, straightened receipts keep wide name-to-price gaps that PSM 4 can drop; retry as one block (PSM 6).
    if (!addsUp(best)) {
      const psm6 = await recognizePsm('6').catch(() => null);
      if (psm6 && score(psm6) > score(best)) best = psm6;
    }
    return best;
  };
  let best = await run(upright);
  // Raw file fallback without an explicit user crop: retry once with auto-detected 4 corners if math fails.
  if (!isCanvas && !opts.quad && !addsUp(best) && img) {
    const det = detectReceiptQuad(img);
    if (det.found) {
      const piece = renderCroppedReceipt(img, { rotation: opts.rotation || 0, quad: det.corners });
      const again = await run(piece).catch(() => null);
      if (again && score(again) > score(best)) best = again;
    }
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
