// Minimal, zero-dependency QR Code (Byte mode, ECC Level L, Versions 1..10) -> SVG generator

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

function gfMul(a, b) {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenerator(deg) {
  let poly = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecCount) {
  const gen = rsGenerator(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const factor = res[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return res.slice(data.length);
}

// Version 1..10, ECC Level L: [totalCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCwGroup1, numBlocksGroup2, dataCwGroup2]
const VERSIONS_L = [
  null,
  [26, 7, 1, 19, 0, 0],
  [44, 10, 1, 34, 0, 0],
  [70, 15, 1, 55, 0, 0],
  [100, 20, 1, 80, 0, 0],
  [134, 26, 1, 108, 0, 0],
  [172, 18, 2, 68, 0, 0],
  [196, 20, 2, 78, 0, 0],
  [242, 24, 2, 97, 0, 0],
  [292, 30, 2, 116, 0, 0],
  [346, 18, 2, 68, 2, 69]
];

const ALIGN_POS = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]
];

function encodeDataBits(bytes, ver) {
  const info = VERSIONS_L[ver];
  const totalDataCw = info[2] * info[3] + info[4] * info[5];
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalDataCw * 8;
  const term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const cws = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    cws.push(v);
  }
  const pad = [0xec, 0x11];
  for (let i = 0; cws.length < totalDataCw; i++) cws.push(pad[i & 1]);

  // Split into blocks & compute EC
  const blocks = [];
  let off = 0;
  for (let i = 0; i < info[2]; i++) { blocks.push(cws.slice(off, off + info[3])); off += info[3]; }
  for (let i = 0; i < info[4]; i++) { blocks.push(cws.slice(off, off + info[5])); off += info[5]; }

  const ecs = blocks.map(b => rsRemainder(b, info[1]));
  const out = [];
  const maxData = Math.max(info[3], info[5]);
  for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < info[1]; i++) for (const ec of ecs) out.push(ec[i]);
  return out;
}

function buildMatrix(text) {
  const bytes = Array.from(Buffer.from(String(text || ''), 'utf8'));
  let ver = 1;
  while (ver < VERSIONS_L.length) {
    const info = VERSIONS_L[ver];
    const capBits = (info[2] * info[3] + info[4] * info[5]) * 8;
    const needBits = 4 + (ver <= 9 ? 8 : 16) + bytes.length * 8;
    if (needBits <= capBits) break;
    ver++;
  }
  if (ver >= VERSIONS_L.length) ver = VERSIONS_L.length - 1;

  const size = ver * 4 + 17;
  const mat = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const res = Array.from({ length: size }, () => new Uint8Array(size));

  const setMod = (r, c, v, isRes = true) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mat[r][c] = v ? 1 : 0;
      if (isRes) res[r][c] = 1;
    }
  };

  const drawFinder = (r0, c0) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const dark = (r >= 0 && r <= 6 && c >= 0 && c <= 6) &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setMod(r0 + r, c0 + c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setMod(6, i, i % 2 === 0);
    setMod(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const ap = ALIGN_POS[ver];
  for (const r0 of ap) {
    for (const c0 of ap) {
      if (res[r0][c0]) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          setMod(r0 + r, c0 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
        }
      }
    }
  }

  // Reserve format info + dark module
  for (let i = 0; i < 9; i++) {
    if (!res[8][i]) setMod(8, i, 0);
    if (!res[i][8]) setMod(i, 8, 0);
  }
  for (let i = 0; i < 8; i++) {
    setMod(8, size - 1 - i, 0);
    setMod(size - 1 - i, 8, 0);
  }
  setMod(size - 8, 8, 1);

  if (ver >= 7) {
    let vInfo = ver << 12;
    let rem = vInfo;
    for (let i = 0; i < 6; i++) if (rem & (1 << (17 - i))) rem ^= 0x1f25 << (5 - i);
    const bits = vInfo | rem;
    for (let i = 0; i < 18; i++) {
      const bit = (bits >> i) & 1;
      setMod(Math.floor(i / 3), size - 11 + (i % 3), bit);
      setMod(size - 11 + (i % 3), Math.floor(i / 3), bit);
    }
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  const codewords = encodeDataBits(bytes, ver);
  let bitIdx = 0;
  let dir = -1;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = dir === -1 ? size - 1 - i : i;
      for (let k = 0; k < 2; k++) {
        const c = col - k;
        if (res[r][c]) continue;
        const cwIdx = bitIdx >> 3;
        const rawBit = cwIdx < codewords.length ? (codewords[cwIdx] >> (7 - (bitIdx & 7))) & 1 : 0;
        const masked = ((r + c) % 2 === 0) ? (rawBit ^ 1) : rawBit;
        mat[r][c] = masked;
        bitIdx++;
      }
    }
    dir = -dir;
  }

  // Format info for ECC L (01), Mask 0 (000) -> 0b01000 -> BCH + XOR 0x5412 = 0x77C4
  const fmt = 0x77c4;
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    if (i < 6) setMod(i, 8, bit, false);
    else if (i < 8) setMod(i + 1, 8, bit, false);
    else setMod(size - 15 + i, 8, bit, false);

    if (i < 8) setMod(8, size - 1 - i, bit, false);
    else if (i < 9) setMod(8, 7, bit, false);
    else setMod(8, 14 - i, bit, false);
  }

  return mat;
}

function qrSvg(text) {
  const mat = buildMatrix(text);
  const n = mat.length;
  const pad = 2;
  const vb = n + pad * 2;
  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) d += `M${c + pad},${r + pad}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" shape-rendering="crispEdges"><rect width="${vb}" height="${vb}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

module.exports = { buildMatrix, qrSvg };
