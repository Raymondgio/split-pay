// Minimal pure-JS QR code generator (ISO/IEC 18004, Byte mode, EC level M, versions 1-10).
// Runs fully on-device so private group invite links are never sent to external QR APIs.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

function rsGenerator(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], factor);
  }
  return rem;
}

// Version specs for EC level M: [maxBytes, ecPerBlock, [[groupBlocks, dataCodewords], ...], alignCenters]
const SPECS = [
  null,
  [14, 10, [[1, 16]], []],
  [26, 16, [[1, 28]], [6, 18]],
  [42, 26, [[1, 44]], [6, 22]],
  [62, 18, [[2, 32]], [6, 26]],
  [84, 24, [[2, 43]], [6, 30]],
  [106, 16, [[4, 27]], [6, 34]],
  [122, 18, [[4, 31]], [6, 22, 38]],
  [152, 22, [[2, 38], [2, 39]], [6, 24, 42]],
  [180, 22, [[3, 36], [2, 37]], [6, 26, 46]],
  [213, 26, [[4, 43], [1, 44]], [6, 28, 50]],
];

const escAttr = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function pushBits(bits, val, len) {
  for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
}

function encodeData(bytes, version, spec) {
  const [, ecPerBlock, groups] = spec;
  const dataCodewords = groups.reduce((s, [n, k]) => s + n * k, 0);
  const dataBitsCap = dataCodewords * 8;
  const bits = [];
  pushBits(bits, 0b0100, 4); // Byte mode
  pushBits(bits, bytes.length, version >= 10 ? 16 : 8);
  for (let i = 0; i < bytes.length; i++) pushBits(bits, bytes[i], 8);
  // Terminator (up to 4 zero bits)
  for (let i = 0; i < 4 && bits.length < dataBitsCap; i++) bits.push(0);
  // Pad to byte boundary
  while (bits.length % 8 !== 0) bits.push(0);
  // Pad alternating 0xEC / 0x11 codewords
  let pad = 0;
  while (bits.length < dataBitsCap) {
    pushBits(bits, pad % 2 === 0 ? 0xec : 0x11, 8);
    pad++;
  }
  const raw = new Uint8Array(dataCodewords);
  for (let i = 0; i < dataCodewords; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    raw[i] = b;
  }
  // Split into RS blocks
  const dataBlocks = [];
  const ecBlocks = [];
  let off = 0;
  let maxDataLen = 0;
  for (const [count, len] of groups) {
    for (let i = 0; i < count; i++) {
      const blk = raw.slice(off, off + len);
      off += len;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlock));
      if (len > maxDataLen) maxDataLen = len;
    }
  }
  // Interleave data then EC codewords
  const out = [];
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) if (i < blk.length) out.push(blk[i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const blk of ecBlocks) out.push(blk[i]);
  }
  return out;
}

function makeGrid(size, fill = 0) {
  return Array.from({ length: size }, () => new Uint8Array(size).fill(fill));
}

function bchRemainder(val, poly, deg) {
  let rem = val << deg;
  for (let i = 31 - Math.clz32(rem); i >= deg; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - deg);
  }
  return rem;
}

function drawBase(version, size, alignCenters) {
  const mod = makeGrid(size, 0);
  const func = makeGrid(size, 0);
  const setFunc = (r, c, v) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    mod[r][c] = v ? 1 : 0;
    func[r][c] = 1;
  };

  // Finder patterns + 1-module white separators
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inCore = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onRing = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inDot = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r0 + dr, c0 + dc, inCore && (onRing || inDot));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    setFunc(6, i, dark);
    setFunc(i, 6, dark);
  }

  // Alignment patterns (skip corners overlapping finder patterns)
  for (const r of alignCenters) {
    for (const c of alignCenters) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const edge = Math.abs(dr) === 2 || Math.abs(dc) === 2;
          setFunc(r + dr, c + dc, edge || (dr === 0 && dc === 0));
        }
      }
    }
  }

  // Dark module
  setFunc(4 * version + 9, 8, true);

  // Reserve format info strips
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, false);
  for (let i = 0; i < 7; i++) setFunc(size - 1 - i, 8, false);

  // Reserve version info areas (versions 7+)
  if (version >= 7) {
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        setFunc(i, size - 11 + j, false);
        setFunc(size - 11 + j, i, false);
      }
    }
  }
  return { mod, func };
}

function drawFormat(mod, size, mask) {
  const data = (0b00 << 3) | mask; // EC level M = 00
  const bits = ((data << 10) | bchRemainder(data, 0x537, 10)) ^ 0x5412;
  const bit = (i) => (bits >>> i) & 1;

  // Copy 1 around top-left finder
  const coords1 = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = coords1[i];
    mod[r][c] = bit(14 - i);
  }
  // Copy 2: bottom-left vertical (bits 14..8) and top-right horizontal (bits 7..0)
  for (let i = 0; i < 7; i++) mod[size - 1 - i][8] = bit(14 - i);
  for (let i = 0; i < 8; i++) mod[8][size - 8 + i] = bit(7 - i);
}

function drawVersion(mod, size, version) {
  if (version < 7) return;
  const bits = (version << 12) | bchRemainder(version, 0x1f25, 12);
  for (let i = 0; i < 18; i++) {
    const v = (bits >>> i) & 1;
    const a = size - 11 + (i % 3);
    const b = Math.floor(i / 3);
    mod[a][b] = v;
    mod[b][a] = v;
  }
}

function placeData(mod, func, size, codewords) {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let up = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const r = up ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (func[r][c]) continue;
        let v = 0;
        if (bitIdx < totalBits) {
          v = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        mod[r][c] = v;
      }
    }
    up = !up;
  }
}

function maskCond(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function n3LinePenalty(line) {
  let score = 0;
  for (let i = 0; i <= line.length - 11; i++) {
    const a = line[i] === 1 && line[i + 1] === 0 && line[i + 2] === 1 && line[i + 3] === 1
      && line[i + 4] === 1 && line[i + 5] === 0 && line[i + 6] === 1
      && line[i + 7] === 0 && line[i + 8] === 0 && line[i + 9] === 0 && line[i + 10] === 0;
    const b = line[i] === 0 && line[i + 1] === 0 && line[i + 2] === 0 && line[i + 3] === 0
      && line[i + 4] === 1 && line[i + 5] === 0 && line[i + 6] === 1 && line[i + 7] === 1
      && line[i + 8] === 1 && line[i + 9] === 0 && line[i + 10] === 1;
    if (a) score += 40;
    if (b) score += 40;
  }
  return score;
}

function n1LinePenalty(line) {
  let score = 0, runLen = 1;
  for (let i = 1; i < line.length; i++) {
    if (line[i] === line[i - 1]) {
      runLen++;
      if (runLen === 5) score += 3;
      else if (runLen > 5) score += 1;
    } else runLen = 1;
  }
  return score;
}

function penaltyScore(mod, size) {
  let score = 0;
  const col = new Uint8Array(size);
  for (let r = 0; r < size; r++) {
    score += n1LinePenalty(mod[r]) + n3LinePenalty(mod[r]);
  }
  for (let c = 0; c < size; c++) {
    for (let r = 0; r < size; r++) col[r] = mod[r][c];
    score += n1LinePenalty(col) + n3LinePenalty(col);
  }

  // N2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = mod[r][c];
      if (v === mod[r][c + 1] && v === mod[r + 1][c] && v === mod[r + 1][c + 1]) score += 3;
    }
  }

  // N4: dark ratio balance
  let dark = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) dark += mod[r][c];
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += Math.max(0, k) * 10;
  return score;
}

/** Build a QR code matrix (EC level M, versions 1-10) for UTF-8 text up to 213 bytes. */
export function qrMatrix(text) {
  const s = String(text ?? '');
  const bytes = new TextEncoder().encode(s);
  if (!bytes.length) throw new RangeError('QR text cannot be empty');
  let version = 0;
  for (let v = 1; v < SPECS.length; v++) {
    if (bytes.length <= SPECS[v][0]) { version = v; break; }
  }
  if (!version) throw new RangeError(`QR text too long (${bytes.length} bytes, max ${SPECS[10][0]})`);
  const spec = SPECS[version];
  const size = 17 + version * 4;
  const codewords = encodeData(bytes, version, spec);
  const { mod: base, func } = drawBase(version, size, spec[3]);
  placeData(base, func, size, codewords);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid = null;
  for (let m = 0; m < 8; m++) {
    const grid = base.map((row) => new Uint8Array(row));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!func[r][c] && maskCond(m, r, c)) grid[r][c] ^= 1;
      }
    }
    drawFormat(grid, size, m);
    drawVersion(grid, size, version);
    const sc = penaltyScore(grid, size);
    if (sc < bestScore) { bestScore = sc; bestMask = m; bestGrid = grid; }
  }
  return { version, size, mask: bestMask, modules: bestGrid.map((row) => Array.from(row, Boolean)) };
}

/** Render a crisp SVG QR code with a guaranteed quiet zone (default 4 modules). */
export function qrSvg(text, { quiet = 4, dark = '#0E0F11', light = '#FFFFFF', label = 'QR code' } = {}) {
  const { size, modules } = qrMatrix(text);
  const q = Math.max(0, Math.floor(quiet));
  const total = size + q * 2;
  let d = '';
  for (let r = 0; r < size; r++) {
    let runStart = -1;
    for (let c = 0; c <= size; c++) {
      const on = c < size && modules[r][c];
      if (on && runStart === -1) runStart = c;
      else if (!on && runStart !== -1) {
        d += `M${runStart + q},${r + q}h${c - runStart}v1h-${c - runStart}z`;
        runStart = -1;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="${escAttr(label)}"><rect width="${total}" height="${total}" fill="${escAttr(light)}"/><path d="${d}" fill="${escAttr(dark)}"/></svg>`;
}
