/* 二维码：字节模式，纠错等级 M，版本 1–10（最多 213 字节，够放一个网址）。返回布尔矩阵，或 SVG 文本。 */

// 每个版本（纠错 M）：[每块纠错码字数, 第一组块数, 第一组数据码字数, 第二组块数, 第二组数据码字数]
const BLOCKS = [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27], [18, 4, 31], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// GF(256)
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
function ecc(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) { const g = Array(gen.length + 1).fill(0); gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= mul(c, EXP[i]); }); gen = g; }
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const k = r[i]; if (k) gen.forEach((c, j) => { r[i + j] ^= mul(c, k); }); }
  return r.slice(data.length);
}
const capacity = v => { const [, a, b, c = 0, d = 0] = BLOCKS[v - 1]; return a * b + c * d; };

function codewords(bytes, v) {
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); };
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach(b => put(b, 8));
  const cap = capacity(v) * 8;
  for (let i = 0; i < 4 && bits.length < cap; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => a * 2 + b, 0));
  for (let p = 0xec; data.length < cap / 8; p ^= 0xec ^ 0x11) data.push(p);
  const [e, n1, d1, n2 = 0, d2 = 0] = BLOCKS[v - 1], blocks = []; let at = 0;
  for (let i = 0; i < n1 + n2; i++) { const len = i < n1 ? d1 : d2, d = data.slice(at, at += len); blocks.push([d, ecc(d, e)]); }
  const out = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const [d] of blocks) if (i < d.length) out.push(d[i]);
  for (let i = 0; i < e; i++) for (const [, c] of blocks) out.push(c[i]);
  return out;
}
const bch = (x, poly, n) => { let d = x << n; const top = 31 - Math.clz32(poly); for (let i = 31 - Math.clz32(d); i >= top && d; i = 31 - Math.clz32(d)) d ^= poly << (i - top); return (x << n) | d; };
const MASK = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
  (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];

function matrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1; while (v <= 10 && capacity(v) < bytes.length + (v < 10 ? 2 : 3)) v++;
  if (v > 10) throw new Error('too long for a QR code');
  const n = 17 + 4 * v, m = Array.from({ length: n }, () => Array(n).fill(null)), fixed = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < n && c < n) { m[r][c] = !!x; fixed[r][c] = true; } };
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set(r0 + r, c0 + c, d !== 2 && d < 4); }
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const al = ALIGN[v - 1];
  for (const r of al) for (const c of al) if (!((r === 6 && c === 6) || (r === 6 && c === n - 7) || (r === n - 7 && c === 6))) for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
  if (v >= 7) { const x = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const b = x >> i & 1, r = Math.floor(i / 3), c = n - 11 + i % 3; set(r, c, b); set(c, r, b); } }
  const format = mask => {
    const x = bch(mask, 0x537, 10) ^ 0x5412;      // 纠错 M 的两位是 00
    for (let i = 0; i < 15; i++) {
      const b = x >> i & 1;
      if (i < 6) set(i, 8, b); else if (i < 8) set(i + 1, 8, b); else set(n - 15 + i, 8, b);
      if (i < 8) set(8, n - 1 - i, b); else if (i < 9) set(8, 7, b); else set(8, 14 - i, b);
    }
    set(n - 8, 8, 1);
  };
  format(0);
  const cw = codewords(bytes, v), cells = []; let k = 0;
  for (let c = n - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < n; i++) { const r = up ? n - 1 - i : i; for (const cc of [c, c - 1]) if (!fixed[r][cc]) cells.push([r, cc, k < cw.length * 8 ? cw[k >> 3] >> (7 - k % 8) & 1 : 0]), k++; } }
  let best = null;
  MASK.forEach((f, i) => { cells.forEach(([r, c, b]) => { m[r][c] = !!(b ^ (f(r, c) === 0)); }); format(i); const p = penalty(m, n); if (!best || p < best.p) best = { p, m: m.map(r => r.slice()) }; });
  return best.m;
}
function penalty(m, n) {
  let p = 0, dark = 0;
  const line = g => { for (let i = 0; i < n; i++) { let run = 1; for (let j = 1; j <= n; j++) { if (j < n && g(i, j) === g(i, j - 1)) run++; else { if (run > 4) p += run - 2; run = 1; } }
    const s = Array.from({ length: n }, (_, j) => g(i, j) ? 1 : 0).join(''); for (const pat of ['10111010000', '00001011101']) for (let x = s.indexOf(pat); x >= 0; x = s.indexOf(pat, x + 1)) p += 40; } };
  line((i, j) => m[i][j]); line((i, j) => m[j][i]);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (m[r][c]) dark++; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) p += 3; }
  return p + Math.floor(Math.abs(dark * 20 / (n * n) - 10)) * 10;
}
function qrSVG(text, label = '') {
  const m = matrix(text), n = m.length, q = 4;
  let d = ''; m.forEach((row, r) => row.forEach((x, c) => { if (x) d += `M${c + q} ${r + q}h1v1h-1z`; }));
  return `<svg class="qr" viewBox="0 0 ${n + 2 * q} ${n + 2 * q}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#14262b"/></svg>`;
}
export { matrix, qrSVG };
