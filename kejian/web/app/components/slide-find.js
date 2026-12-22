/* 在课件的一页上（或学生写的一段话里）找一个说法出现在哪。不看大小写、连字符和单复数。
   不碰 DOM，可以直接在 node 里测试。words 是 words.json 里的一页：[[x0, y0, x1, y1, "word ", 行号], …] */

const STOP = new Set('a an the of to in on at by for from with and or but as is are was were be been it its this that these those which who whom what when where how not no than then so if into about over their his her your our they we you he she i can may will would should could must do does did has have had more most other some any all each both only also such one two use used using'.split(' '));
const stem = w => w.length < 4 ? w : w.endsWith('ies') ? w.slice(0, -3) + 'y' : /[^su]s$/.test(w) ? w.slice(0, -1) : w;
// 一段文字 → [{ s: 词干, from, to }]
const tokens = text => [...String(text ?? '').toLowerCase().replace(/[’']s\b/g, m => ' '.repeat(m.length)).matchAll(/[\p{L}\p{N}]+/gu)]
  .map(m => ({ s: stem(m[0]), from: m.index, to: m.index + m[0].length }));
const plain = t => !STOP.has(t.s) && (t.s.length > 1 || /\d/.test(t.s));

// needle 整段出现在 hay 里的位置：[[起, 止), …]。连起来比，所以 VirtualBox 和 Virtual Box 算一样
function runs(hay, needle) {
  const out = [], want = needle.map(t => t.s).join('');
  if (!want || !needle.some(plain)) return out;
  for (let i = 0; i < hay.length; i++) {
    let got = '', j = i;
    while (j < hay.length && got.length < want.length && want.startsWith(got + hay[j].s)) got += hay[j++].s;
    if (got === want) { out.push([i, j]); i = j - 1; }
  }
  return out;
}
// 两边共有的最长一段：至少两个实词才算
function longest(hay, needle) {
  let best = null, size = 0, prev = [];
  for (let i = 0; i < needle.length; i++) {
    const row = new Array(hay.length).fill(0);
    for (let j = 0; j < hay.length; j++) if (needle[i].s === hay[j].s) {
      row[j] = (prev[j - 1] || 0) + 1;
      if (row[j] > size) { size = row[j]; best = [j - size + 1, j + 1]; }
    }
    prev = row;
  }
  return best && hay.slice(...best).filter(plain).length >= 2 ? best : null;
}
// “low-power network (LPN)”：全称、去掉括号、括号里的缩写都试
const forms = p => [...new Set([p, p.replace(/\s*[（(].*?[）)]\s*/g, ' '), ...[...p.matchAll(/[（(](.*?)[）)]/g)].map(m => m[1])].map(x => x.trim()).filter(Boolean))];

/* 课件上要划出来的地方 → [{ x0, y0, x1, y1 }]，同一行连着的词合成一条。
   phrases 整段出现才划；near（比如正确选项、采分点的句子）只划和课件原话重合最长的那一段；
   都没有时用 text（中文解析）里夹着的英文词去找，最多划三个 */
function onSlide(words, phrases = [], near = [], text = '') {
  const hay = [];
  (words || []).forEach((w, i) => tokens(w[4]).forEach(t => hay.push({ s: t.s, i })));
  if (!hay.length) return [];
  const hit = new Set(), mark = r => { for (let k = r[0]; k < r[1]; k++) hit.add(hay[k].i); };
  for (const p of phrases) for (const f of forms(String(p))) {
    const found = runs(hay, tokens(f));
    if (found.length) { found.slice(0, 3).forEach(mark); break; }
  }
  for (const s of near) { const r = longest(hay, tokens(s)); if (r) mark(r); }
  if (!hit.size) {
    const said = [...new Set((String(text).match(/[A-Za-z][A-Za-z0-9/&' -]*[A-Za-z0-9]/g) || []).filter(x => x.length > 3))].sort((a, b) => b.length - a.length);
    let n = 0; for (const p of said) { const found = runs(hay, tokens(p)); if (found.length && n++ < 3) mark(found[0]); }
  }
  const out = []; let last = null;
  [...hit].sort((a, b) => a - b).forEach(i => {
    const [x0, y0, x1, y1, , line] = words[i];
    if (last && last.i === i - 1 && last.line === line && Math.abs(last.box.y0 - y0) < (y1 - y0) / 2) { Object.assign(last.box, { x1: Math.max(last.box.x1, x1), y0: Math.min(last.box.y0, y0), y1: Math.max(last.box.y1, y1) }); last.i = i; }
    else { last = { i, line, box: { x0, y0, x1, y1 } }; out.push(last.box); }
  });
  return out.slice(0, 16);
}

export { longest, onSlide, runs, tokens };
