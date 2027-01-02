// Photos (stored apart from the main data) and image making for sharing.
import { isSafePhotoData } from './model.js';

const DB = 'splitpay';
export function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains('kv')) r.result.createObjectStore('kv');
      if (!r.result.objectStoreNames.contains('photos')) r.result.createObjectStore('photos');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
  });
}
export const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k));
export const kvPut = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const kvDel = (k) => tx('kv', 'readwrite', (s) => s.delete(k));
export const photoGet = (id) => tx('photos', 'readonly', (s) => s.get(id));
export const photoPut = (id, data) => tx('photos', 'readwrite', (s) => s.put(data, id));
export const photoDel = (id) => tx('photos', 'readwrite', (s) => s.delete(id));
export const photoClear = () => tx('photos', 'readwrite', (s) => s.clear());
export async function photoAll() {
  const db = await idb();
  return new Promise((res, rej) => {
    const out = {};
    const q = db.transaction('photos').objectStore('photos').openCursor();
    q.onsuccess = () => { const c = q.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
    q.onerror = () => rej(q.error);
  });
}

// Photos are kept small because they live in Firestore (free plan: 1 GiB for everything).
// 900 px WebP at quality 0.6 is about 50–80 KB and keeps receipts and transfer screenshots readable.
const PHOTO_SIDE = 900, PHOTO_Q = 0.6;
/** Draw an image at most `side` px on its long edge; WebP where the phone can save it, else JPEG. */
function encode(img, side, q) {
  const scale = Math.min(1, side / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); // transparent screenshots: white, not black
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const webp = c.toDataURL('image/webp', q);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/jpeg', q);
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/** Shrink a camera photo, screenshot, or cropped canvas for saving: 900 px, WebP (JPEG on phones without WebP). */
export async function compressImage(file) {
  if (typeof HTMLCanvasElement !== 'undefined' && file instanceof HTMLCanvasElement) return encode(file, PHOTO_SIDE, PHOTO_Q);
  const url = URL.createObjectURL(file);
  try { return encode(await loadImg(url), PHOTO_SIDE, PHOTO_Q); } finally { URL.revokeObjectURL(url); }
}

/**
 * The copy that goes online. Photos saved by 2.2+ are already small enough and go as they are;
 * older, bigger ones are shrunk step by step until they fit `maxChars` (about 150 KB).
 */
export async function shrinkDataUrl(dataUrl, maxChars = 200_000) {
  if (!isSafePhotoData(dataUrl, 10_000_000)) return null;
  if (isSafePhotoData(dataUrl, maxChars)) return dataUrl;
  const img = await loadImg(dataUrl);
  for (const [side, q] of [[PHOTO_SIDE, PHOTO_Q], [800, 0.5], [700, 0.45], [600, 0.4]]) {
    const out = encode(img, side, q);
    if (isSafePhotoData(out, maxChars)) return out;
  }
  return null;
}

/** Decode a validated raster base64 data URL into a Blob without calling fetch(). */
export function dataUrlToBlob(dataUrl) {
  if (!isSafePhotoData(dataUrl)) return null;
  const m = dataUrl.match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+=*)$/);
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: m[1] });
  } catch { return null; }
}

function roundRectPath(g, x, y, w, h, r) {
  if (typeof g.roundRect === 'function') {
    g.beginPath(); g.roundRect(x, y, w, h, r); return;
  }
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrapLines(g, text, maxW, maxLines = 5) {
  const out = [];
  for (const rawLine of String(text || '').split(/\r?\n/)) {
    const words = rawLine.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const next = `${cur} ${words[i]}`;
      if (g.measureText(next).width <= maxW) cur = next;
      else {
        out.push(cur);
        if (out.length >= maxLines) return out;
        cur = words[i];
      }
    }
    out.push(cur);
    if (out.length >= maxLines) return out;
  }
  return out;
}

/**
 * Draw a group summary or trip settlement recap as an Ink & Lime PNG.
 * lines: [{ text, amount, tone: 'pos' | 'neg' | '' }]
 * opts: { stats?: [{ label, value }], categories?: [{ label, amount, ratio }], payInfo?: string }
 */
export async function summaryImage(title, subtitle, lines, opts = {}) {
  try { await document.fonts.load('700 40px "Space Grotesk"'); } catch { /* fall back to system font */ }
  const F = '"Space Grotesk", system-ui, sans-serif';
  const W = 1080, pad = 72, innerW = W - pad * 2, rowH = 92;
  const stats = Array.isArray(opts.stats) ? opts.stats.slice(0, 3) : [];
  const categories = Array.isArray(opts.categories) ? opts.categories.slice(0, 3) : [];
  const payText = typeof opts.payInfo === 'string' ? opts.payInfo.trim() : '';
  const hasRecap = stats.length > 0 || categories.length > 0;

  // Measure wrapped payment detail lines before locking final canvas height.
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `400 32px ${F}`;
  const payLines = payText ? wrapLines(probe, payText, innerW - 140, 5) : [];

  const statsH = stats.length ? 148 + 36 : 0;
  const catsH = categories.length ? 48 + categories.length * 92 + 28 : 0;
  const debtsHeadH = hasRecap ? 48 : 0;
  const debtsH = Math.max(1, lines.length) * rowH;
  const payH = payLines.length ? 36 + payLines.length * 42 + 24 : 0;
  const H = pad + 186 + statsH + catsH + debtsHeadH + debtsH + payH + 110;

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0E0F11'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#C8F135'; g.fillRect(pad, pad, 76, 10);
  g.fillStyle = '#F4F5F2'; g.font = `700 64px ${F}`; g.textBaseline = 'top';
  g.fillText(title, pad, pad + 38, innerW);
  g.fillStyle = '#8B9096'; g.font = `400 32px ${F}`;
  g.fillText(subtitle, pad, pad + 122, innerW);

  let y = pad + 186;
  if (stats.length) {
    const gap = 18;
    const weights = stats.length === 3 ? [1.45, 0.85, 0.8] : stats.map(() => 1);
    const totalW = weights.reduce((a, b) => a + b, 0);
    const availW = innerW - gap * (stats.length - 1);
    let sx = pad;
    stats.forEach((st, idx) => {
      const cw = Math.round((availW * weights[idx]) / totalW);
      roundRectPath(g, sx, y, cw, 148, 20);
      g.fillStyle = '#1A1C20'; g.fill();
      g.strokeStyle = '#272A30'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#8B9096'; g.font = `500 28px ${F}`; g.textBaseline = 'top';
      g.fillText(st.label, sx + 26, y + 26, cw - 52);
      g.fillStyle = '#F4F5F2'; g.font = `700 40px ${F}`;
      g.fillText(st.value, sx + 26, y + 72, cw - 52);
      sx += cw + gap;
    });
    y += statsH;
  }

  if (categories.length) {
    g.fillStyle = '#8B9096'; g.font = `600 26px ${F}`; g.textBaseline = 'top';
    g.fillText('TOP CATEGORIES', pad, y);
    y += 48;
    for (const cat of categories) {
      g.fillStyle = '#F4F5F2'; g.font = `500 34px ${F}`; g.textBaseline = 'top';
      g.fillText(cat.label, pad, y, innerW - 310);
      g.textAlign = 'right'; g.font = `700 34px ${F}`;
      g.fillText(cat.amount, W - pad, y, 290);
      g.textAlign = 'left';
      const trackY = y + 52;
      roundRectPath(g, pad, trackY, innerW, 14, 7);
      g.fillStyle = '#272A30'; g.fill();
      const ratio = Math.max(0.04, Math.min(1, Number(cat.ratio) || 0));
      roundRectPath(g, pad, trackY, Math.max(14, Math.round(innerW * ratio)), 14, 7);
      g.fillStyle = '#C8F135'; g.fill();
      y += 92;
    }
    y += 28;
  }

  if (hasRecap) {
    g.fillStyle = '#8B9096'; g.font = `600 26px ${F}`; g.textBaseline = 'top';
    g.fillText('WHO PAYS WHOM', pad, y);
    y += 48;
  }

  if (!lines.length) {
    g.fillStyle = '#C8F135'; g.font = `700 44px ${F}`; g.textBaseline = 'middle';
    g.fillText('Everyone is settled up', pad, y + rowH / 2);
    y += rowH;
  } else {
    for (const l of lines) {
      g.fillStyle = '#272A30'; g.fillRect(pad, y, innerW, 2);
      g.fillStyle = '#F4F5F2'; g.font = `500 38px ${F}`; g.textBaseline = 'middle';
      g.fillText(l.text, pad, y + rowH / 2, innerW - 330);
      g.fillStyle = l.tone === 'pos' ? '#C8F135' : l.tone === 'neg' ? '#FF8A5B' : '#F4F5F2';
      g.font = `700 40px ${F}`; g.textAlign = 'right';
      g.fillText(l.amount, W - pad, y + rowH / 2);
      g.textAlign = 'left';
      y += rowH;
    }
  }

  if (payLines.length) {
    y += 16;
    g.fillStyle = '#272A30'; g.fillRect(pad, y, innerW, 2);
    y += 20;
    g.textBaseline = 'top';
    g.fillStyle = '#F4F5F2'; g.font = `700 32px ${F}`;
    g.fillText('Pay to:', pad, y);
    g.fillStyle = '#8B9096'; g.font = `400 32px ${F}`;
    payLines.forEach((line, idx) => {
      g.fillText(line, pad + 130, y + idx * 42, innerW - 130);
    });
  }

  g.fillStyle = '#8B9096'; g.font = `400 30px ${F}`; g.textBaseline = 'alphabetic';
  g.fillText('Made with Split Pay', pad, H - pad + 10);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

/** Share a file with the phone's share sheet; download it when that is not possible. */
export async function shareFile(blob, name, type) {
  const file = new File([blob], name, { type });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return 'shared'; }
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  return 'downloaded';
}
