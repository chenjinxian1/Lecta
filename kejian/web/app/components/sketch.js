/* 示意图的排版：模型只写“有什么、怎么连、曲线长什么样”，位置、配色、字号、避让都在这里统一决定。
   认识的写法（见 qa.py 的 DIAGRAM_RULE）：
   - ```mermaid  flowchart / graph / stateDiagram / sequenceDiagram / timeline（常用的那部分语法）
   - ```plot     坐标图：x、y、curve、point、arrow、area；只有 bar 时画条形图
   - ```layers   一层一层叠起来的结构
   不碰 DOM，可以直接在 node 里测试；所有文字都经过 esc，模型写什么都只会变成文字。
   配色和“深浅两套色阶、颜色只表示类别”的做法参考了 hermes-agent 的 concept-diagrams 和 beautiful-mermaid（都是 MIT）。 */
import { esc } from '../core/util.js';

const F = 14, S = 12, LH = 19, LS = 16;
const HUES = ['teal', 'coral', 'purple', 'green', 'blue', 'amber', 'pink'];
const n1 = v => +(+v).toFixed(1);

/* ---------- 文字 ---------- */
const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', n: 'ₙ', i: 'ᵢ', t: 'ₜ' };
const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', n: 'ⁿ' };
const clean = s => String(s ?? '').replace(/&quot;|#quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\*\*|`|\$/g, '').replace(/<\/?(b|i|em|strong|sub|sup|small)>/gi, '')
  .replace(/\\(?:text|mathrm)\{([^}]*)\}/g, '$1').replace(/_\{?([0-9nit])\}?(?![\w])/g, (m, c) => SUB[c]).replace(/\^\{?([0-9n])\}?(?![\w])/g, (m, c) => SUP[c]).replace(/\^\{?\*\}?/g, '*').replace(/\s+/g, ' ').trim();
const chw = c => /[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef\u3000-\u303f]/.test(c) ? 1 : /[ilj.,'|:;!()[\]]/.test(c) ? .29 : /[A-Z@%&]/.test(c) ? .67 : /[mwMW]/.test(c) ? .84 : c === ' ' ? .3 : /[frt/-]/.test(c) ? .38 : c > '\u2000' ? .8 : .555;
const tw = (s, size = F, bold = false) => [...s].reduce((a, c) => a + chw(c), 0) * size * (bold ? 1.05 : 1);
function wrap(text, max, size = F, bold = false, lines = 3) {
  const words = clean(text).match(/[\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]|[^\s\u2e80-\u9fff\uff00-\uffef\u3000-\u303f]+\s*|\s+/g) || [], out = [];
  let cur = '';
  for (const w of words) {
    if (cur && tw((cur + w).trimEnd(), size, bold) > max && !/^[，。、；：！？）》”,.;:!?)]/.test(w)) { out.push(cur.trim()); cur = ''; }
    cur += w;
  }
  if (cur.trim()) out.push(cur.trim());
  // 最后一行只剩一两个字很难看：放宽一点能放下就并回去
  if (out.length > 1 && tw(out[out.length - 1], size, bold) < size * 2.2 && tw(out.slice(-2).join(''), size, bold) < max * 1.22) out.splice(-2, 2, out.slice(-2).join(/[\w]$/.test(out[out.length - 2]) ? ' ' : ''));
  return out.length > lines ? [...out.slice(0, lines - 1), out[lines - 1].replace(/.{0,2}$/, '…')] : out;
}
const text = (x, y, s, cls, anchor = 'middle') => `<text x="${n1(x)}" y="${n1(y)}" class="${cls}"${anchor === 'start' ? '' : ` text-anchor="${anchor}"`}>${esc(s)}</text>`;
const block = (x, cy, lines, size, lh, cls, anchor) => lines.map((l, i) => text(x, cy + (i - (lines.length - 1) / 2) * lh + size * .36, l, cls, anchor)).join('');
/* 标签：先问一句话的题目，<br> 后面的是小字说明 */
function labelBox(raw, max, minW = 64) {
  const [a, ...b] = String(raw).split(/<br\s*\/?>|\\n|\n/i), t = wrap(a, max, F, true), s = b.length ? wrap(b.join(' '), max * 1.06, S) : [];
  const w = Math.max(minW, ...t.map(x => tw(x, F, true)), ...s.map(x => tw(x, S))) + 28;
  return { t, s, w: Math.ceil(w / 4) * 4, h: t.length * LH + (s.length ? s.length * LS + 3 : 0) + 20 };
}
const labelSVG = (l, cx, cy) => {
  const hs = l.s.length ? l.s.length * LS + 3 : 0, th = l.t.length * LH;
  return block(cx, cy - hs / 2, l.t, F, LH, 'nt') + (hs ? block(cx, cy + th / 2 + 1.5, l.s, S, LS, 'ns') : '');
};
/* 箭头自己画，不用 marker：存成图片、各种浏览器里都一样 */
const head = (x, y, a, cls = '') => { const p = r => `${n1(x + 8 * Math.cos(a + r))} ${n1(y + 8 * Math.sin(a + r))}`; return `<path class="hd ${cls}" d="M${p(2.62)} L${n1(x)} ${n1(y)} L${p(-2.62)}"/>`; };
const svg = (x, y, w, h, body, cls = '') => ({ html: `<svg xmlns="http://www.w3.org/2000/svg" class="sk ${cls}" viewBox="${n1(x)} ${n1(y)} ${n1(w)} ${n1(h)}" style="--w:${Math.round(w)}px" role="img" aria-label="@@">${body}</svg>` });

/* ---------- 流程图、状态图：读 ---------- */
const SHAPES = [['([', '])', 'pill'], ['[(', ')]', 'db'], ['[[', ']]', 'box'], ['((', '))', 'pill'], ['{{', '}}', 'ask'], ['[/', '/]', 'io'], ['[\\', '\\]', 'io'], ['{', '}', 'ask'], ['[', ']', 'box'], ['(', ')', 'box'], ['>', ']', 'box']];
const ID = /^\s*([\p{L}\p{N}_]+(?:[-.][\p{L}\p{N}_]+)*)/u;
const ROLE = { hl: 'main', main: 'main', key: 'main', important: 'main', highlight: 'main', warn: 'amber', warning: 'amber', good: 'green', ok: 'green', success: 'green', bad: 'red', error: 'red', danger: 'red', muted: 'gray' };
function readFlow(src) {
  const g = { dir: 'TB', nodes: new Map(), edges: [], groups: [] }, open = [], state = /^\s*stateDiagram/.test(src);
  const node = (id, lab, shape, plain) => {
    let n = g.nodes.get(id);
    if (!n) g.nodes.set(id, n = { id, label: id, shape: 'box', group: open.at(-1) || null });
    else if (!n.group && open.length && !plain) n.group = open.at(-1);
    if (lab !== undefined && lab.trim()) { n.label = lab; n.shape = shape; }
    return n;
  };
  for (const row of src.replace(/%%.*$/gm, '').split(/\n|;(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
    let s = row.trim(), m;
    if (!s) continue;
    if ((m = /^(?:flowchart|graph|stateDiagram(?:-v2)?)\s*(TB|TD|BT|LR|RL)?\s*$/i.exec(s))) { if (m[1]) g.dir = /^[LR]/i.test(m[1]) ? 'LR' : 'TB'; continue; }
    if ((m = /^direction\s+(\w\w)/i.exec(s))) { if (!open.length) g.dir = /^[LR]/i.test(m[1]) ? 'LR' : 'TB'; continue; }
    if ((m = /^subgraph\s+(?:([\p{L}\p{N}_-]+)\s*\[(.+)\]|(.+))$/u.exec(s)) || state && (m = /^state\s+(?:"([^"]+)"\s+as\s+)?([\p{L}\p{N}_]+)\s*\{$/u.exec(s))) {
      const gr = { id: state ? m[2] : m[1] || m[3], title: clean((state ? m[1] || m[2] : m[2] || m[3]).replace(/^"|"$/g, '')) };
      g.groups.push(gr); open.push(gr); continue;
    }
    if (/^(end|\})$/i.test(s)) { open.pop(); continue; }
    if ((m = /^class\s+([^\s]+)\s+(\w+)$/.exec(s))) { m[1].split(',').forEach(id => { const n = g.nodes.get(id); if (n) n.role = ROLE[m[2]] || n.role; }); continue; }
    if (/^(classDef|style|linkStyle|click|note|accTitle|accDescr|---|title)\b/i.test(s)) continue;
    if (state && (m = /^state\s+"([^"]+)"\s+as\s+([\p{L}\p{N}_]+)/u.exec(s))) { node(m[2], m[1], 'box'); continue; }
    if (state && !/--/.test(s) && (m = /^([\p{L}\p{N}_]+)\s*:\s*(.+)$/u.exec(s))) { const n = node(m[1]); node(m[1], (n.label === m[1] ? '' : n.label + '<br>') + m[2], 'box'); continue; }
    let left = null, link = null;
    const one = () => {
      if (state && /^\s*\[\*\]/.test(s)) { s = s.replace(/^\s*\[\*\]/, ''); const id = link ? '*end' : '*start'; const n = node(id); n.shape = 'dot'; n.label = ''; return n; }
      const k = ID.exec(s); if (!k) return null;
      s = s.slice(k[0].length);
      let lab, shape;
      if (!state) for (const [a, b, sh] of SHAPES) {
        if (!s.startsWith(a)) continue;
        const q = /^\s*"([^"]*)"\s*/.exec(s.slice(a.length)), at = q ? s.indexOf(b, a.length + q[0].length) : s.indexOf(b, a.length);
        if (at < 0) continue;
        lab = q ? q[1] : s.slice(a.length, at); shape = sh; s = s.slice(at + b.length); break;
      }
      const n = node(k[1], lab, shape), c = /^\s*:::\s*(\w+)/.exec(s);
      if (c) { n.role = ROLE[c[1]] || n.role; s = s.slice(c[0].length); }
      return n;
    };
    for (let guard = 0; guard < 60; guard++) {
      const list = [];
      do { const n = one(); if (!n) break; list.push(n); } while (/^\s*&/.test(s) && (s = s.replace(/^\s*&/, '')));
      if (!list.length) break;
      if (left && link) for (const a of left) for (const b of list) g.edges.push({ a: a.id, b: b.id, ...link });
      left = list;
      let k = /^\s*(<)?(--|==|-\.)\s*("[^"]*"|[^\s>|.=-](?:(?!-->|==>|\.->).)*?)\s*(-{2,}>|={2,}>|\.-+>|-{3,}|={3,}|\.-)/.exec(s);
      if (k) link = { label: clean(k[3].replace(/^"|"$/g, '')), dash: k[2] === '-.', bold: k[2] === '==', to: />$/.test(k[4]), from: !!k[1] };
      else if ((k = /^\s*(<)?(-{2,}|={2,}|-\.+-)(>|[xo](?=[\s|]))?\s*(?:\|\s*"?([^|]*?)"?\s*\|)?/.exec(s))) link = { label: clean(k[4]), dash: k[2].includes('.'), bold: k[2][0] === '=', to: !!k[3], from: !!k[1] };
      else { const t = /^\s*:\s*(.+)$/.exec(s); if (t && list.length && g.edges.length) g.edges.at(-1).label ||= clean(t[1]); break; }
      s = s.slice(k[0].length);
    }
  }
  // 箭头指向一个分组：接到组里的第一个节点上
  const gid = new Map(g.groups.map(x => [x.id, x]));
  for (const e of g.edges) for (const k of ['a', 'b']) {
    const gr = gid.get(e[k]); if (!gr) continue;
    const inside = [...g.nodes.values()].filter(n => n.group === gr && n.id !== gr.id);
    if (inside.length) { g.nodes.delete(gr.id); e[k] = (k === 'a' ? inside.at(-1) : inside[0]).id; }
  }
  g.edges = g.edges.filter((e, i, all) => g.nodes.has(e.a) && g.nodes.has(e.b) && all.findIndex(o => o.a === e.a && o.b === e.b && o.label === e.label) === i);
  return g;
}

/* 走线。先定每条线从节点的哪里出去（对得直就直着走，对不直就从正中出去再拐弯），
   再给每一层之间的横线分“车道”：同一个节点分出来的共用一条，不相干的错开 */
function routes(edges, R) {
  const inner = n => n.dummy ? 0 : Math.max(0, n.a / 2 - (n.shape === 'ask' ? 24 : 16));
  const sides = new Map(), add = (n, k, x, near) => { const key = k + (n.id ?? ''); (sides.get(key) || sides.set(key, { n, l: [] }).get(key)).l.push({ x, k, near }); };
  for (const x of edges) { add(x.path[0], 'd', x, x.path[1]); add(x.path.at(-1), 'u', x, x.path.at(-2)); }
  for (const { n, l } of sides.values()) {
    const lim = inner(n);
    for (const o of l) { const d = o.near.p - n.p, other = o.near.dummy ? 0 : inner(o.near); o.p = Math.abs(d) <= lim + other ? n.p + Math.max(-lim, Math.min(lim, o.near.dummy ? d : d / 2)) : n.p; }
    const back = l.filter(o => o.x.e.back), go = l.filter(o => !o.x.e.back);                     // 去和回不走同一个口
    for (const b of back) if (go.some(g => Math.abs(g.p - b.p) < 12)) b.p = n.p + (Math.sign(b.near.p - n.p) || 1) * Math.min(18, Math.max(lim, 8));
    for (const o of l) o.x[o.k] = o.p;
  }
  // 回头的线：旁边没东西挡着，就从侧面出去、绕上去、从侧面回来
  const free = (row, p, w, me) => R[row].every(n => me.includes(n) || Math.abs(n.p - p) > n.a / 2 + w);
  for (const x of edges) {
    if (!x.e.back || x.path.length < 3) continue;
    const u = x.path[0], v = x.path.at(-1), mid = x.path.slice(1, -1), sg = Math.sign(mid.reduce((s, d) => s + d.p, 0) / mid.length - (u.p + v.p) / 2) || 1, w = Math.max(...mid.map(d => d.a)) / 2;
    const p = sg * Math.max(sg * u.p + u.a / 2 + 22, sg * v.p + v.a / 2 + 22, ...mid.map(d => sg * d.p));
    if (!mid.every(d => free(d.rank, p, w + 4, mid))) continue;
    const open = n => R[n.rank].every(o => o === n || sg * o.p < sg * n.p || sg * o.p - o.a / 2 > sg * p + 6);
    if (!open(u) || !open(v)) continue;
    mid.forEach(d => { d.p = p; }); x.side = sg; x.d = x.u = p;
  }
  const gaps = R.map(() => []);
  for (const x of edges) {
    if (x.path.length === 2 && Math.abs(x.d - x.u) < 6) x.d = x.u = (x.d + x.u) / 2;
    x.line = x.path.map((n, i) => i === 0 ? x.d : i === x.path.length - 1 ? x.u : n.p);
    x.hop = x.line.slice(1).map((p, i) => { const o = x.line[i]; if (Math.abs(p - o) < 1.5) return null; const h = { a: Math.min(o, p), b: Math.max(o, p), from: i === 0 ? x.path[0].id + 'd' + Math.round(o) : null, to: i === x.line.length - 2 ? x.path.at(-1).id + 'u' + Math.round(p) : null }; gaps[x.path[0].rank + i].push(h); return h; });
  }
  gaps.forEach((l, i) => {
    const lanes = [];
    for (const h of l.sort((a, b) => (b.b - b.a) - (a.b - a.a))) {
      let k = lanes.findIndex(t => t.every(o => o.b < h.a - 6 || o.a > h.b + 6 || o.from && o.from === h.from || o.to && o.to === h.to));
      if (k < 0) k = lanes.push([]) - 1; lanes[k].push(h); h.k = k;
    }
    R[i].tracks = lanes.length;
  });
}
const elbow = (P, pts) => {                                                 // 折线 → 圆角
  const q = pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > .5), at = p => { const [a, b] = P(...p); return `${n1(a)} ${n1(b)}`; };
  let d = `M${at(q[0])}`;
  for (let i = 1; i < q.length; i++) {
    const [a, b, c] = [q[i - 1], q[i], q[i + 1]];
    if (!c || Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) < .5) { d += ` L${at(b)}`; continue; }
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), r = Math.min(9, l1 / 2, l2 / 2);
    d += ` L${at([b[0] + (a[0] - b[0]) * r / l1, b[1] + (a[1] - b[1]) * r / l1])} Q${at(b)} ${at([b[0] + (c[0] - b[0]) * r / l2, b[1] + (c[1] - b[1]) * r / l2])}`;
  }
  return d;
};

/* ---------- 流程图：排。分层 → 减少交叉 → 尽量对直 ---------- */
function layoutFlow(g, dir, max, gap) {
  const LR = dir === 'LR', N = new Map(), rows = [], labelled = g.edges.some(e => e.label), step = labelled ? 2 : 1;
  for (const n of g.nodes.values()) {
    const l = n.shape === 'dot' ? { t: [], s: [], w: 16, h: 16 } : labelBox(n.label, n.shape === 'ask' ? max * .86 : max), w = l.w + (n.shape === 'ask' ? 24 : n.shape === 'pill' ? 8 : 0), h = l.h + (n.shape === 'db' ? 10 : 0);
    N.set(n.id, { ...n, l, w, h, a: LR ? h : w, b: LR ? w : h, up: [], down: [], rank: 0 });
  }
  // 回头的箭头先倒过来排
  const mark = new Map(), edges = [];
  const outs = new Map([...N.keys()].map(k => [k, []])); g.edges.forEach(e => e.a !== e.b && outs.get(e.a).push(e));
  const visit = id => { mark.set(id, 1); for (const e of outs.get(id)) { if (mark.get(e.b) === 1) e.back = true; else { e.back = false; if (!mark.has(e.b)) visit(e.b); } } mark.set(id, 2); };
  const indeg = new Set(g.edges.filter(e => e.a !== e.b).map(e => e.b));
  [...N.keys()].filter(k => !indeg.has(k)).concat([...N.keys()]).forEach(k => mark.has(k) || visit(k));
  for (const e of g.edges) if (e.a !== e.b) edges.push({ e, u: e.back ? e.b : e.a, v: e.back ? e.a : e.b });
  for (let i = 0, moved = true; moved && i < N.size + 2; i++) { moved = false; for (const { u, v } of edges) { const r = N.get(u).rank + step; if (N.get(v).rank < r) { N.get(v).rank = r; moved = true; } } }
  for (const n of N.values()) if (!edges.some(x => x.v === n.id)) { const to = edges.filter(x => x.u === n.id).map(x => N.get(x.v).rank); if (to.length) n.rank = Math.max(0, Math.min(...to) - step); }
  if (!edges.length) { const per = LR ? 99 : 2; [...N.values()].forEach((n, i) => { n.rank = Math.floor(i / per); }); }
  const put = n => (rows[n.rank] ||= []).push(n);
  const seen = new Set(), walk = id => { if (seen.has(id)) return; seen.add(id); put(N.get(id)); edges.filter(x => x.u === id).forEach(x => walk(x.v)); };
  [...N.values()].sort((a, b) => a.rank - b.rank).forEach(n => walk(n.id));
  for (const x of edges) {
    const u = N.get(x.u), v = N.get(x.v), mid = Math.floor((u.rank + v.rank) / 2) | (step > 1 ? 1 : 0);
    x.path = [u]; let prev = u; const lt = x.e.label ? wrap(x.e.label, 120, S, false, 2) : null, la = lt ? (LR ? lt.length * LS + 4 : Math.max(...lt.map(s => tw(s, S))) + 12) : 6;      // 整条线占一样宽，才能一路直下来
    for (let r = u.rank + 1; r < v.rank; r++) {
      const has = x.e.label && r === Math.min(mid, v.rank - 1), t = has ? lt : null, w = t ? Math.max(...t.map(s => tw(s, S))) + 12 : 6, h = t ? t.length * LS + 4 : 0;
      const d = { dummy: true, back: x.e.back, rank: r, t, w, h, a: la, b: LR ? (t ? w : 0) : h, up: [prev], down: [], group: u.group && u.group === v.group ? u.group : null };
      prev.down.push(d); put(d); x.path.push(d); prev = d;
    }
    prev.down.push(v); v.up.push(prev); x.path.push(v);
  }
  const R = [...rows].map(r => r || []), idx = () => R.forEach(r => r.forEach((n, i) => { n.i = i; }));
  idx();
  const cross = () => { let c = 0; R.forEach(r => { const es = r.flatMap(n => n.down.map(d => [n.i, d.i])); for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) if ((es[i][0] - es[j][0]) * (es[i][1] - es[j][1]) < 0) c++; }); return c; };
  let best = R.map(r => [...r]), low = cross();
  for (let k = 0; k < 10 && low; k++) {
    const downward = k % 2 === 0;
    for (const r of downward ? R : [...R].reverse()) {
      r.forEach(n => { const o = downward ? n.up : n.down; n.key = o.length ? o.reduce((a, x) => a + x.i, 0) / o.length : n.i; });
      const mean = new Map(); r.forEach(n => { if (n.group) { const m = mean.get(n.group) || [0, 0]; m[0] += n.key; m[1]++; mean.set(n.group, m); } });      // 同一组的挨在一起
      const gk = n => n.group ? mean.get(n.group)[0] / mean.get(n.group)[1] : n.key;
      r.sort((a, b) => gk(a) - gk(b) || (a.group === b.group ? a.key - b.key : 0) || a.i - b.i); r.forEach((n, i) => { n.i = i; });
    }
    const c = cross(); if (c < low) { low = c; best = R.map(r => [...r]); }
  }
  best.forEach((r, i) => { R[i] = r; }); idx();
  const sep = (p, q) => (p.a + q.a) / 2 + (p.dummy || q.dummy ? 14 : gap) + (p.group !== q.group ? 16 : 0);
  // 每一层里：在保持间距的前提下，尽量靠近相连节点的位置（带权的保序回归）
  const settle = (r, want, wt) => {
    const off = [0]; for (let i = 1; i < r.length; i++) off[i] = off[i - 1] + sep(r[i - 1], r[i]);
    const st = [];
    r.forEach((n, i) => { let b = { y: want(n) - off[i], w: wt(n), k: 1 }; while (st.length && st.at(-1).y > b.y) { const p = st.pop(); b = { y: (p.y * p.w + b.y * b.w) / (p.w + b.w), w: p.w + b.w, k: p.k + b.k }; } st.push(b); });
    let i = 0; for (const b of st) for (let k = 0; k < b.k; k++, i++) r[i].p = b.y + off[i];
  };
  R.forEach(r => { let p = 0; r.forEach((n, i) => { p += i ? sep(r[i - 1], n) : 0; n.p = p; }); const m = p / 2; r.forEach(n => { n.p -= m; }); });
  const med = (o, n) => { if (!n.back && o.some(x => !x.back)) o = o.filter(x => !x.back); if (!o.length) return n.p;       // 回头的线不许把主线拉歪
    const v = o.map(x => x.p).sort((a, b) => a - b), h = v.length >> 1; return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; };
  const wt = n => n.back ? .01 : n.dummy ? 3 : 1 + (n.up.length + n.down.length) * .2;
  for (let k = 0; k < 14; k++) {
    if (k % 2 === 0) R.slice(1).forEach(r => settle(r, n => med(n.up, n), wt)); else [...R].reverse().slice(1).forEach(r => settle(r, n => med(n.down, n), wt));
  }
  R.slice(1).forEach(r => settle(r, n => n.dummy && !n.t ? med(n.down, n) : med(n.up, n), wt));
  [...R].reverse().forEach(r => settle(r, n => med(n.down, n), n => n.down.length ? wt(n) : .4));
  routes(edges, R);
  // 层与层之间
  let q = 0;
  const first = new Map(), last = new Map();
  for (const n of N.values()) if (n.group) { first.set(n.group, Math.min(first.get(n.group) ?? 1e9, n.rank)); last.set(n.group, Math.max(last.get(n.group) ?? -1, n.rank)); }
  R.forEach((r, i) => {
    const size = Math.max(0, ...r.map(n => n.b)), tr = R[i - 1]?.tracks || 0;
    if (i) {
      const g0 = (step > 1 ? (r.some(n => n.t) || R[i - 1].some(n => n.t) ? 25 : 19) : LR ? 42 : 36) + Math.max(0, tr - 1) * 7, top = [...last.values()].includes(i - 1) ? 14 : 0, bot = [...first.values()].includes(i) ? (LR ? 14 : 30) : 0;
      R[i - 1].lane = q + top + (step > 1 ? 9 : g0 * .42 - Math.max(0, tr - 1) * 3); q += g0 + top + bot;
    }
    r.forEach(n => { n.q = q + size / 2; }); q += size;
  });
  const all = R.flat();
  all.forEach(n => { n.x = LR ? n.q : n.p; n.y = LR ? n.p : n.q; });
  return { N, R, edges, all, LR, loops: g.edges.filter(e => e.a === e.b) };
}
const boundsOf = list => { const b = [1e9, 1e9, -1e9, -1e9]; for (const [x0, y0, x1, y1] of list) { b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], y0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], y1); } return b; };
const rectOf = n => [n.x - n.w / 2, n.y - n.h / 2, n.x + n.w / 2, n.y + n.h / 2];

function nodeSVG(n, hue) {
  const [x0, y0, x1, y1] = rectOf(n), w = n.w, h = n.h, { x, y } = n;
  if (n.shape === 'dot') return n.id === '*end' ? `<circle class="dot0" cx="${n1(x)}" cy="${n1(y)}" r="8"/><circle class="dot1" cx="${n1(x)}" cy="${n1(y)}" r="4.5"/>` : `<circle class="dot1" cx="${n1(x)}" cy="${n1(y)}" r="6.5"/>`;
  let s;
  if (n.shape === 'ask') { const c = 16; s = `<path class="nb" d="M${n1(x0 + c)} ${n1(y0)} H${n1(x1 - c)} Q${n1(x1 - c + 5)} ${n1(y0)} ${n1(x1 - c + 7)} ${n1(y0 + 4)} L${n1(x1 - 1)} ${n1(y - 3)} Q${n1(x1 + 1)} ${n1(y)} ${n1(x1 - 1)} ${n1(y + 3)} L${n1(x1 - c + 7)} ${n1(y1 - 4)} Q${n1(x1 - c + 5)} ${n1(y1)} ${n1(x1 - c)} ${n1(y1)} H${n1(x0 + c)} Q${n1(x0 + c - 5)} ${n1(y1)} ${n1(x0 + c - 7)} ${n1(y1 - 4)} L${n1(x0 + 1)} ${n1(y + 3)} Q${n1(x0 - 1)} ${n1(y)} ${n1(x0 + 1)} ${n1(y - 3)} L${n1(x0 + c - 7)} ${n1(y0 + 4)} Q${n1(x0 + c - 5)} ${n1(y0)} ${n1(x0 + c)} ${n1(y0)} Z"/>`; }
  else if (n.shape === 'db') s = `<path class="nb" d="M${n1(x0)} ${n1(y0 + 7)} C${n1(x0)} ${n1(y0 - 2)} ${n1(x1)} ${n1(y0 - 2)} ${n1(x1)} ${n1(y0 + 7)} V${n1(y1 - 7)} C${n1(x1)} ${n1(y1 + 2)} ${n1(x0)} ${n1(y1 + 2)} ${n1(x0)} ${n1(y1 - 7)} Z"/><path class="nl" d="M${n1(x0)} ${n1(y0 + 7)} C${n1(x0)} ${n1(y0 + 16)} ${n1(x1)} ${n1(y0 + 16)} ${n1(x1)} ${n1(y0 + 7)}"/>`;
  else if (n.shape === 'io') s = `<path class="nb" d="M${n1(x0 + 12)} ${n1(y0)} H${n1(x1 - 2)} Q${n1(x1 + 3)} ${n1(y0)} ${n1(x1 + 1)} ${n1(y0 + 5)} L${n1(x1 - 9)} ${n1(y1 - 4)} Q${n1(x1 - 11)} ${n1(y1)} ${n1(x1 - 15)} ${n1(y1)} H${n1(x0 + 2)} Q${n1(x0 - 3)} ${n1(y1)} ${n1(x0 - 1)} ${n1(y1 - 5)} L${n1(x0 + 9)} ${n1(y0 + 4)} Q${n1(x0 + 10)} ${n1(y0)} ${n1(x0 + 12)} ${n1(y0)} Z"/>`;
  else s = `<rect class="nb" x="${n1(x0)}" y="${n1(y0)}" width="${n1(w)}" height="${n1(h)}" rx="${n.shape === 'pill' ? n1(Math.min(h / 2, 22)) : 10}"/>`;
  return `<g class="k-${hue}">${s}${labelSVG(n.l, x, y + (n.shape === 'db' ? 5 : 0))}</g>`;
}
function drawFlow(src) {
  const g = readFlow(src);
  if (!g.nodes.size) return null;
  const other = g.dir === 'LR' ? 'TB' : 'LR', wide = t => { const b = boundsOf(t.all.filter(n => !n.dummy || n.t).map(rectOf)); return b[2] - b[0]; };
  // 面板只有四百来宽：先照模型要的方向，放不下就收窄，再不行换个方向
  let t = null;
  for (const [d, max, gap] of [[g.dir, 168, 24], [g.dir, 116, 16], [other, 150, 20], [other, 104, 14], [g.dir, 84, 12]]) { const k = layoutFlow(g, d, max, gap); if (!t || wide(k) < wide(t) - 20) t = k; if (wide(t) <= 470) break; }
  const { N, R, edges, all, LR } = t, nodes = [...N.values()], used = g.groups.filter(gr => nodes.some(n => n.group === gr));
  const hueOf = new Map(used.map((gr, i) => [gr, HUES[i % HUES.length]]));
  // 分组的底色框；框里会混进别的节点时不画框，改成图下面的色点说明
  const frames = [], legend = [];
  for (const gr of used) {
    const b = boundsOf(all.filter(n => n.group === gr && (!n.dummy || n.t)).map(rectOf)), tl = tw(gr.title, S, true);
    const f = [b[0] - 14, b[1] - 30, Math.max(b[2] + 14, b[0] + tl + 14), b[3] + 14];
    if (nodes.some(n => n.group !== gr && n.x + n.w / 2 > f[0] && n.x - n.w / 2 < f[2] && n.y + n.h / 2 > f[1] && n.y - n.h / 2 < f[3]) || frames.some(o => o.f[0] < f[2] && o.f[2] > f[0] && o.f[1] < f[3] && o.f[3] > f[1])) legend.push(gr); else frames.push({ gr, f });
  }
  const hue = n => n.role || (n.group ? hueOf.get(n.group) : n.shape === 'ask' ? 'amber' : n.shape === 'db' ? 'purple' : n.shape === 'pill' ? 'main' : n.shape === 'io' ? 'blue' : 'teal');
  let under = '', lines = '', over = '';
  for (const { gr, f } of frames) under += `<g class="k-${hueOf.get(gr)}"><rect class="fr" x="${n1(f[0])}" y="${n1(f[1])}" width="${n1(f[2] - f[0])}" height="${n1(f[3] - f[1])}" rx="14"/>${text(f[0] + 14, f[1] + 19, gr.title, 'ft', 'start')}</g>`;
  const P = (p, q) => LR ? [q, p] : [p, q];
  for (const x of edges) {
    const u = x.path[0], v = x.path.at(-1), pts = [[x.d, u.q + u.b / 2 + 3]];
    x.hop.forEach((h, i) => { if (h) { const q = R[u.rank + i].lane + h.k * 7; pts.push([x.line[i], q], [x.line[i + 1], q]); } });
    pts.push([x.u, v.q - v.b / 2 - 4]);
    if (x.side) { pts.length = 0; pts.push([u.p + x.side * (u.a / 2 + 4), u.q], [x.d, u.q], [x.d, v.q], [v.p + x.side * (v.a / 2 + 3), v.q]); }
    const d = elbow(P, pts), turn = x.side ? (LR ? -Math.PI / 2 : 0) + (x.side > 0 ? (LR ? 0 : Math.PI) : LR ? Math.PI : 0) : null;
    const c = `ln${x.e.dash ? ' ds' : ''}${x.e.bold ? ' bd' : ''}`, down = LR ? 0 : Math.PI / 2, atV = P(...pts.at(-1)), atU = P(...pts[0]);
    lines += `<path class="${c}" d="${d}"/>`;
    const fw = x.e.back ? x.e.from : x.e.to, bw = x.e.back ? x.e.to : x.e.from;
    if (fw) lines += head(...atV, turn ?? down); if (bw) lines += head(atU[0], atU[1], turn ?? down + Math.PI);
    const t0 = x.path.find(n => n.t); if (t0) over += `<rect class="lb" x="${n1(t0.x - t0.w / 2)}" y="${n1(t0.y - t0.h / 2)}" width="${n1(t0.w)}" height="${n1(t0.h)}" rx="6"/>` + block(t0.x, t0.y, t0.t, S, LS, 'et');
  }
  const extra = [];
  for (const e of t.loops) {
    const n = N.get(e.a), [, y0, x1] = rectOf(n), y = n.y, l = e.label ? wrap(e.label, 90, S, false, 2) : [], w = 26;
    lines += `<path class="ln" d="M${n1(x1 + 3)} ${n1(y - 9)} C${n1(x1 + w)} ${n1(y - 20)} ${n1(x1 + w)} ${n1(y + 20)} ${n1(x1 + 5)} ${n1(y + 9)}"/>${head(x1 + 4, y + 9, Math.PI + .35)}`;
    over += block(x1 + w + 2, y, l, S, LS, 'et', 'start'); extra.push([x1, y0, x1 + w + 8 + Math.max(0, ...l.map(s => tw(s, S))), y]);
  }
  const b = boundsOf([...all.map(rectOf), ...edges.filter(x => x.side).map(x => { const [X, Y] = P(x.d, x.path[0].q); return [X, Y, X, Y]; }), ...frames.map(x => x.f), ...extra]);
  let foot = '', fy = b[3] + 24, fx = b[0];
  for (const gr of legend) { const w = tw(gr.title, S) + 34; if (fx + w > Math.max(b[2], b[0] + 260) && fx > b[0]) { fx = b[0]; fy += 20; } foot += `<g class="k-${hueOf.get(gr)}"><circle class="nb" cx="${n1(fx + 6)}" cy="${n1(fy)}" r="5"/>${text(fx + 17, fy + 4, gr.title, 'et', 'start')}</g>`; fx += w; b[2] = Math.max(b[2], fx - 14); b[3] = fy + 8; }
  return svg(b[0] - 14, b[1] - 14, b[2] - b[0] + 28, b[3] - b[1] + 28, under + lines + nodes.map(n => nodeSVG(n, hue(n))).join('') + over + foot);
}

/* ---------- 时序图 ---------- */
function drawSequence(src) {
  const who = new Map(), items = [];
  let auto = false;
  const actor = (id, name) => { id = id.trim(); if (!who.has(id)) who.set(id, { id, name: id }); if (name) who.get(id).name = clean(name); return who.get(id); };
  for (const row of src.replace(/%%.*$/gm, '').split('\n').slice(1)) {
    const s = row.trim(); let m;
    if (!s) continue;
    if (/^autonumber/i.test(s)) auto = true;
    else if ((m = /^(?:create\s+)?(?:participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/i.exec(s))) actor(m[1], m[2]);
    else if ((m = /^note\s+(over|left of|right of)\s+([^:]+):\s*(.+)$/i.exec(s))) items.push({ k: 'note', on: m[2].split(',').map(x => actor(x)), side: m[1].toLowerCase(), t: m[3] });
    else if ((m = /^(loop|alt|opt|par|critical|break)\b\s*(.*)$/i.exec(s))) items.push({ k: 'open', kind: m[1].toLowerCase(), t: clean(m[2]) });
    else if ((m = /^(?:else|and|option)\b\s*(.*)$/i.exec(s))) items.push({ k: 'else', t: clean(m[1]) });
    else if (/^end$/i.test(s)) items.push({ k: 'close' });
    else if ((m = /^(.+?)\s*(<<)?(--?)(>>|>|x|\))\s*([+-])?\s*([^:]+?)\s*(?::\s*(.*))?$/.exec(s))) items.push({ k: 'msg', a: actor(m[1]), b: actor(m[6]), dash: m[3] === '--', lost: m[4] === 'x', t: m[7] || '' });
  }
  const A = [...who.values()]; if (!A.length) return null;
  const room = Math.max(76, Math.min(150, 460 / A.length - 22));
  A.forEach((a, i) => { a.i = i; a.l = labelBox(a.name, room, 36); a.need = 0; });
  const gaps = A.slice(1).map((a, i) => (A[i].l.w + a.l.w) / 2 + 18), cap = Math.max(120, 440 / Math.max(1, A.length - 1) - 26);
  for (const m of items) if (m.k === 'msg' && m.a !== m.b) {
    const i = Math.min(m.a.i, m.b.i), j = Math.max(m.a.i, m.b.i), n = j - i; m.l = wrap(m.t, n === 1 ? cap : cap * n * .9, S, false, 3);
    const w = Math.max(0, ...m.l.map(x => tw(x, S))) + 30, have = gaps.slice(i, j).reduce((a, b) => a + b, 0);
    if (w > have) for (let k = i; k < j; k++) gaps[k] += (w - have) / n;
  } else if (m.k === 'msg') m.l = wrap(m.t, 110, S, false, 3);
  A.forEach((a, i) => { a.x = i ? A[i - 1].x + gaps[i - 1] : 0; a.hue = HUES[i % HUES.length]; });
  const hh = Math.max(...A.map(a => a.l.h)); let y = hh + 22, no = 0, body = '', back = '';
  const ext = A.map(a => [a.x - a.l.w / 2, 0, a.x + a.l.w / 2, hh]), stack = [];
  for (const m of items) {
    if (m.k === 'msg') {
      const lh = m.l.length * LS;
      if (m.a === m.b) {
        const x = m.a.x; y += 4;
        body += `<path class="ln${m.dash ? ' ds' : ''}" d="M${n1(x + 4)} ${n1(y)} h22 a8 8 0 0 1 8 8 v8 a8 8 0 0 1 -8 8 h-18"/>${head(x + 6, y + 24, Math.PI)}${block(x + 42, y + 12, m.l, S, LS, 'mt', 'start')}`;
        const w = Math.max(0, ...m.l.map(s => tw(s, S))); ext.push([x, y, x + 46 + w, y + 24]); m.box = [x - 8, x + 46 + w]; y += Math.max(24, lh) + 18;
      } else {
        const d = Math.sign(m.b.x - m.a.x), x0 = m.a.x + d * 5, x1 = m.b.x - d * 6, cx = (m.a.x + m.b.x) / 2; y += lh;
        body += block(cx, y - lh / 2 - 3, m.l, S, LS, 'mt') + `<path class="ln${m.dash ? ' ds' : ''}" d="M${n1(x0)} ${n1(y + 4)} L${n1(x1)} ${n1(y + 4)}"/>` + (m.lost ? `<path class="hd" d="M${n1(x1 - 5)} ${n1(y - 1)} l10 10 m0 -10 l-10 10"/>` : head(x1, y + 4, d > 0 ? 0 : Math.PI));
        if (auto) body += `<g class="k-main"><circle class="nb" cx="${n1(m.a.x)}" cy="${n1(y + 4)}" r="9"/>${text(m.a.x, y + 8, String(++no), 'no')}</g>`;
        m.box = [Math.min(m.a.x, m.b.x), Math.max(m.a.x, m.b.x)]; y += 24;
      }
    } else if (m.k === 'note') {
      const xs = m.on.map(a => a.x), l = wrap(m.t, 170, S, false, 4), w0 = Math.max(...l.map(s => tw(s, S))) + 22, span = Math.max(...xs) - Math.min(...xs), w = m.on.length > 1 ? Math.max(w0, span + 40) : w0, h = l.length * LS + 12;
      const cx = m.side === 'left of' ? xs[0] - w / 2 - 10 : m.side === 'right of' ? xs[0] + w / 2 + 10 : (Math.max(...xs) + Math.min(...xs)) / 2;
      body += `<g class="k-amber"><rect class="nb" x="${n1(cx - w / 2)}" y="${n1(y - 4)}" width="${n1(w)}" height="${h}" rx="8"/>${block(cx, y - 4 + h / 2, l, S, LS, 'nn')}</g>`;
      ext.push([cx - w / 2, y, cx + w / 2, y + h]); m.box = [cx - w / 2, cx + w / 2]; y += h + 14;
    } else if (m.k === 'open') { stack.push({ y: y - 4, kind: m.kind, t: m.t, box: [1e9, -1e9], cuts: [], n: stack.length }); y += 28; }
    else if (m.k === 'else') { const s = stack.at(-1); if (s) { s.cuts.push([y, m.t]); y += 28; } }
    if (m.box) stack.forEach(s => { s.box = [Math.min(s.box[0], m.box[0]), Math.max(s.box[1], m.box[1])]; });
    if (m.k === 'close' || m === items.at(-1)) while (stack.length) {
      const s = stack.pop(), NAME = { loop: '循环', alt: '分情况', opt: '可选', par: '同时', critical: '关键', break: '中断' }, zh = /[\u4e00-\u9fff]/.test(src), k = zh ? NAME[s.kind] : s.kind, kw = tw(k, S, true) + 16;
      if (s.box[1] > s.box[0]) {
        const need = Math.max(kw + tw(s.t, S) + 26, ...s.cuts.map(c => tw(c[1], S) + 26)), pad = 26 - s.n * 6, x0 = s.box[0] - pad, x1 = Math.max(s.box[1] + pad, x0 + need), h = y - s.y;
        back += `<rect class="lp" x="${n1(x0)}" y="${n1(s.y)}" width="${n1(x1 - x0)}" height="${n1(h)}" rx="10"/>`;
        body += `<g class="k-gray"><rect class="nb" x="${n1(x0)}" y="${n1(s.y)}" width="${n1(kw)}" height="20" rx="8"/>${text(x0 + kw / 2, s.y + 14, k, 'no')}</g>${text(x0 + kw + 8, s.y + 14, s.t, 'et', 'start')}` + s.cuts.map(c => `<path class="ax ds" d="M${n1(x0)} ${n1(c[0] - 4)} H${n1(x1)}"/>${text(x0 + 10, c[0] + 12, c[1], 'et', 'start')}`).join('');
        ext.push([x0, s.y, x1, y]); y += 12;
      }
      if (m.k === 'close') break;
    }
  }
  const b = boundsOf(ext), life = A.map(a => `<path class="ax ds" d="M${n1(a.x)} ${n1(hh)} V${n1(y + 2)}"/>`).join('');
  const heads = A.map(a => `<g class="k-${a.hue}"><rect class="nb" x="${n1(a.x - a.l.w / 2)}" y="${n1((hh - a.l.h) / 2)}" width="${n1(a.l.w)}" height="${n1(a.l.h)}" rx="10"/>${labelSVG(a.l, a.x, hh / 2)}</g>`).join('');
  return svg(b[0] - 14, -14, b[2] - b[0] + 28, y + 26, back + life + heads + body, 'seq');
}

/* ---------- 时间线、层次 ---------- */
function drawTimeline(src) {
  const rows = []; let sec = -1, secs = 0;
  for (const r of src.split('\n')) {
    const s = r.trim(); let m;
    if (!s || /^(timeline|title\b)/i.test(s)) continue;
    if ((m = /^section\s+(.+)/i.exec(s))) { sec = secs++; rows.push({ sec: clean(m[1]), hue: sec }); continue; }
    if (s.startsWith(':') && rows.length && rows.at(-1).what) { rows.at(-1).what.push(...s.split(/\s*:\s+|^:/).filter(x => x.trim())); continue; }
    const p = s.split(/\s+:\s+|\s*：\s*|:\s+/); rows.push({ when: clean(p[0]), what: p.slice(1).filter(Boolean), hue: Math.max(0, sec) });
  }
  const ev = rows.filter(r => r.when !== undefined); if (!ev.length) return null;
  const L0 = Math.min(116, Math.max(36, ...ev.map(r => tw(r.when, F, true)))), rx = L0 + 22, bx = rx + 24, W = 440; let y = 0, body = '', y0 = null, y1 = 0;
  for (const r of rows) {
    const k = HUES[r.hue % HUES.length];
    if (r.sec) { y += y ? 6 : 0; body += `<g class="k-${k}">${text(bx, y + 14, r.sec, 'ft', 'start')}</g>`; y += 28; continue; }
    const ls = r.what.map((w, i) => { const [a, ...b] = w.split(/<br\s*\/?>/i); return { t: wrap(a, W - bx - 24, i ? S : F, !i), s: b.length ? wrap(b.join(' '), W - bx - 24, S) : [], i }; });
    const h = Math.max(40, ls.reduce((a, l) => a + l.t.length * (l.i ? LS : LH) + l.s.length * LS, 0) + 20), cy = y + 20, when = wrap(r.when, L0 + 2, F, true, 2);
    y0 ??= cy; y1 = cy;
    let ty = y + 10, inner = '';
    for (const l of ls) { const lh = l.i ? LS : LH; l.t.forEach(t => { inner += text(bx + 12, ty + lh * .72, t, l.i ? 'ns' : 'nt', 'start'); ty += lh; }); l.s.forEach(t => { inner += text(bx + 12, ty + LS * .72, t, 'ns', 'start'); ty += LS; }); }
    body += `<g class="k-${k}">${block(L0, cy, when, F, LH, 'tt', 'end')}<circle class="pt" cx="${rx}" cy="${n1(cy)}" r="5.5"/><rect class="nb" x="${bx}" y="${n1(y)}" width="${W - bx}" height="${n1(h)}" rx="10"/>${inner}</g>`;
    y += h + 12;
  }
  return svg(-10, -12, W + 24, y + 12, `<path class="rl" d="M${rx} ${n1(y0)} V${n1(y1)}"/>` + body);
}
function drawLayers(src) {
  const rows = src.split('\n').map(r => r.trim().replace(/^[-*]\s+|^\d+[.)]\s+/, '')).filter(Boolean).map(r => { const main = /:::\s*(\w+)\s*$/.exec(r), p = r.replace(/:::\s*\w+\s*$/, '').split(/\s*[|｜]\s*/); return { t: p[0], s: p.slice(1).filter(Boolean), role: main && ROLE[main[1]] }; }).slice(0, 12);
  let up = '', down = ''; const L = rows.filter(r => { let m; if ((m = /^(?:top|上)\s*[:：]\s*(.+)/i.exec(r.t))) { up = clean(m[1]); return false; } if ((m = /^(?:bottom|下)\s*[:：]\s*(.+)/i.exec(r.t))) { down = clean(m[1]); return false; } return true; });
  if (!L.length) return null;
  const W = 420, X = 0, hot = L.some(r => r.role); let y = 0, body = '';
  if (up) { body += text(W / 2, 8, `↑ ${up}`, 'et'); y = 20; }
  const left = Math.min(180, Math.max(...L.map(r => Math.max(...wrap(r.t, 150, F, true, 2).map(x => tw(x, F, true)))))) + 34;
  L.forEach((r, i) => {
    const t = wrap(r.t, 150, F, true, 2), s = r.s.flatMap(x => wrap(x, W - X - left - 14, S, false, 3)), h = Math.max(42, t.length * LH + 20, s.length * LS + 20), hue = r.role || (hot ? 'teal' : HUES[i % 5]);
    body += `<g class="k-${hue}"><rect class="nb" x="${X}" y="${n1(y)}" width="${W - X}" height="${n1(h)}" rx="10"/>${s.length ? block(X + 16, y + h / 2, t, F, LH, 'nt', 'start') + block(X + left, y + h / 2, s, S, LS, 'ns', 'start') : block(X + (W - X) / 2, y + h / 2, t, F, LH, 'nt')}</g>`;
    y += h + 6;
  });
  if (down) { body += text(W / 2, y + 12, `↓ ${down}`, 'et'); y += 18; }
  return svg(-10, -12, W + 20, y + 18, body);
}

/* ---------- 算式：只认数字、x、四则、常见函数，不用 eval ---------- */
const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log: Math.log10, log2: Math.log2, log10: Math.log10, sqrt: Math.sqrt, abs: Math.abs, max: Math.max, min: Math.min, tanh: Math.tanh, sigmoid: v => 1 / (1 + Math.exp(-v)), floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign };
function formula(src) {
  const tk = String(src).toLowerCase().replace(/^\s*(?:y|f\(x\))\s*=\s*/, '').replace(/\*\*/g, '^').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/−/g, '-').match(/\d+\.?\d*(?:e[-+]?\d+)?|\.\d+|[a-z]+\d*|[-+*/^(),]/g) || [];
  if (!tk.length || tk.length > 200) return null;
  let i = 0; const eat = t => tk[i] === t && ++i;
  const sum = () => { let a = mul(); for (;;) { if (eat('+')) { const l = a, r = mul(); a = x => l(x) + r(x); } else if (eat('-')) { const l = a, r = mul(); a = x => l(x) - r(x); } else return a; } };
  const mul = () => { let a = neg(); for (;;) { if (eat('*')) { const l = a, r = neg(); a = x => l(x) * r(x); } else if (eat('/')) { const l = a, r = neg(); a = x => l(x) / r(x); } else if (i < tk.length && /^[\da-z(.]/.test(tk[i])) { const l = a, r = pow(); a = x => l(x) * r(x); } else return a; } };
  const neg = () => { if (eat('-')) { const r = neg(); return x => -r(x); } eat('+'); return pow(); };
  const pow = () => { const l = atom(); if (eat('^')) { const r = neg(); return x => l(x) ** r(x); } return l; };
  const atom = () => {
    const t = tk[i++]; if (t === undefined) throw 0;
    if (t === '(') { const r = sum(); if (!eat(')')) throw 0; return r; }
    if (/^[\d.]/.test(t)) { const v = +t; return () => v; }
    if (t === 'x') return x => x; if (t === 'pi') return () => Math.PI; if (t === 'e') return () => Math.E;
    const f = Object.hasOwn(FN, t) && FN[t]; if (!f || !eat('(')) throw 0;
    const a = [sum()]; while (eat(',')) a.push(sum()); if (!eat(')')) throw 0;
    return x => f(...a.map(g => g(x)));
  };
  try { const f = sum(); return i === tk.length ? f : null; } catch { return null; }
}

/* ---------- 坐标图 ---------- */
const NUMS = '-?(?:\\d+\\.?\\d*|\\.\\d+)', PT = new RegExp(`[(（]\\s*(${NUMS})\\s*[,，]\\s*(${NUMS})\\s*[)）]`, 'g');
const pts = s => [...s.matchAll(PT)].map(m => [+m[1], +m[2]]);
function smooth(p) {                                                       // 单调三次插值：不会在两点之间鼓出去
  if (p.length < 3) return p.map((q, i) => (i ? 'L' : 'M') + `${n1(q[0])} ${n1(q[1])}`).join(' ');
  const inc = p.every((q, i) => !i || q[0] > p[i - 1][0]);
  let t;
  if (inc) {
    const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])); t = p.map((_, i) => i === 0 ? d[0] : i === d.length ? d.at(-1) : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
    return p.map((q, i) => { if (!i) return `M${n1(q[0])} ${n1(q[1])}`; const o = p[i - 1], h = (q[0] - o[0]) / 3; return `C${n1(o[0] + h)} ${n1(o[1] + h * t[i - 1])} ${n1(q[0] - h)} ${n1(q[1] - h * t[i])} ${n1(q[0])} ${n1(q[1])}`; }).join(' ');
  }
  return p.map((q, i) => { if (!i) return `M${n1(q[0])} ${n1(q[1])}`; const a = p[i - 2] || p[i - 1], b = p[i - 1], c = p[i + 1] || q; return `C${n1(b[0] + (q[0] - a[0]) / 6)} ${n1(b[1] + (q[1] - a[1]) / 6)} ${n1(q[0] - (c[0] - b[0]) / 6)} ${n1(q[1] - (c[1] - b[1]) / 6)} ${n1(q[0])} ${n1(q[1])}`; }).join(' ');
}
const along = (p, n = 60) => {                                               // 曲线上均匀的取样点（数据坐标），求交点和避让用
  if (p.length > 40) return p;
  const o = []; for (let i = 1; i < p.length; i++) for (let k = 0; k < n; k++) o.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k / n, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k / n]); o.push(p.at(-1)); return o;
};
function meet(a, b) {
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const [p, q, r, s] = [a[i - 1], a[i], b[j - 1], b[j]], d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]); if (!d) continue;
    const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])];
  }
  return null;
}
const nice = (a, b, n = 5) => { const raw = (b - a) / n, e = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].find(k => k * e >= raw) * e, o = []; for (let v = Math.ceil(a / st - 1e-9) * st; v <= b + st * 1e-6; v += st) o.push(+v.toPrecision(10)); return o; };
function drawPlot(src) {
  const ax = { x: { t: '' }, y: { t: '' } }, C = [], Q = [], AR = [], AREA = [], BAR = [];
  for (const r of src.split('\n')) {
    const s = r.trim().replace(/：/g, ':'); let m;
    if (!s || s.startsWith('#')) continue;
    if ((m = /^([xy])\s*:\s*(.*)$/i.exec(s))) {
      const a = ax[m[1].toLowerCase()], k = new RegExp(`\\[\\s*(${NUMS})\\s*(?:,|to|~|\\.\\.)\\s*(${NUMS})\\s*\\]`).exec(m[2]);
      if (k && +k[2] > +k[1]) a.r = [+k[1], +k[2]];
      a.t = clean(m[2].replace(/\[[^\]]*\]/g, '').replace(/\bticks\b/i, '')); a.ticks = /\bticks\b/i.test(m[2]); continue;
    }
    if ((m = /^bar\s+(.+?)\s*:\s*(-?[\d.]+)\s*(.*)$/i.exec(s))) { BAR.push({ t: clean(m[1]), v: +m[2], u: clean(m[3].replace(/:::\s*\w+/, '')), role: ROLE[/:::\s*(\w+)/.exec(m[3])?.[1]] }); continue; }
    if (!(m = /^(curve|line|point|arrow|area)\s*(.*?)\s*:\s*(.+)$/i.exec(s))) continue;
    const kind = m[1].toLowerCase(); let name = m[2], v = m[3], opt = null;
    const o = /\[([^\]]*)\]\s*$/.exec(name) || (kind === 'point' ? /\[([^\]]*)\]\s*$/.exec(v) : null);
    if (o) { opt = o[1].split(/[,，]/).map(clean); name = name.replace(/\[[^\]]*\]\s*$/, ''); v = v.replace(/\[[^\]]*\]\s*$/, ''); }
    const dash = /\bdashed\b/i.test(name) || /\bdashed\b/i.test(v); name = clean(name.replace(/\bdashed\b/i, '')); v = v.replace(/\bdashed\b/i, '').trim();
    if (kind === 'curve' || kind === 'line') { const p = pts(v), f = p.length ? null : formula(v); if (p.length > 1 || f) C.push({ t: name, p, f, dash }); }
    else if (kind === 'point') Q.push({ t: name, v, p: pts(v)[0], opt });
    else if (kind === 'arrow') { const p = pts(v); if (p.length > 1) AR.push({ t: name, p: [p[0], p.at(-1)] }); }
    else { const p = pts(v); if (p.length > 2) AREA.push({ t: name, p }); }
  }
  if (!C.length && !Q.length) return BAR.length ? drawBars(BAR, ax) : null;
  const xs = [...C.flatMap(c => c.p.map(q => q[0])), ...Q.flatMap(q => q.p ? [q.p[0]] : []), ...AR.flatMap(a => a.p.map(q => q[0])), ...AREA.flatMap(a => a.p.map(q => q[0]))];
  const span = (v, r) => { if (r) return r; if (!v.length) return [0, 10]; let a = Math.min(...v), b = Math.max(...v); if (a >= 0 && a < b * .5) a = 0; const d = b - a || 1; return [a === 0 ? 0 : a - d * .06, b + d * .08]; };
  const X = span(xs, ax.x.r);
  for (const c of C) if (c.f) { c.p = []; for (let i = 0; i <= 160; i++) { const x = X[0] + (X[1] - X[0]) * i / 160, y = c.f(x); c.p.push([x, y]); } }
  const ys = [...C.flatMap(c => c.p.map(q => q[1])), ...Q.flatMap(q => q.p ? [q.p[1]] : []), ...AR.flatMap(a => a.p.map(q => q[1])), ...AREA.flatMap(a => a.p.map(q => q[1]))].filter(Number.isFinite).sort((a, b) => a - b);
  if (!ys.length) return null;
  const big = C.some(c => c.f) && ys.at(-1) > 8 * Math.abs(ys[Math.floor(ys.length * .85)] || 1), Y = span(big ? ys.slice(0, Math.ceil(ys.length * .9)) : ys, ax.y.r);
  const ticks = { x: ax.x.ticks || !!ax.x.r && (ax.x.r[0] !== 0 || C.some(c => c.f)), y: ax.y.ticks || !!ax.y.r && C.some(c => c.f) };
  const ml = ticks.y ? 42 : 24, W = 392, H = 262, mt = 30, mr = 24, mb = ticks.x ? 44 : 34, x = v => ml + (v - X[0]) / (X[1] - X[0]) * (W - ml - mr), y = v => H - mb - (v - Y[0]) / (Y[1] - Y[0]) * (H - mt - mb);
  const taken = [], dots = [], axisY = X[0] < 0 && X[1] > 0 ? x(0) : ml, axisX = Y[0] < 0 && Y[1] > 0 ? y(0) : H - mb;
  for (let i = 0; i <= 40; i++) dots.push([ml + (W - mr - ml) * i / 40, axisX], [axisY, mt + (H - mb - mt) * i / 40]);
  // 标签找空地方：不压曲线、不压别的字、不出界
  const place = (cx, cy, s, cls, prefer = [], size = S) => {
    const w = tw(s, size, true) + 6, h = size + 6; let best = null;
    for (const d of [12, 18, 26, 38]) for (const sh of [0, -16, 16, -32, 32]) for (const [i, a] of [...prefer, -.6, .6, -2.5, 2.5, 0, Math.PI, -Math.PI / 2, Math.PI / 2].entries()) {
      const bx = cx + sh + Math.cos(a) * d + (Math.cos(a) > .3 ? 0 : Math.cos(a) < -.3 ? -w : -w / 2), by = cy + Math.sin(a) * d - (Math.sin(a) > .75 ? 0 : Math.sin(a) < -.75 ? h : h / 2), b = [bx, by, bx + w, by + h];
      let c = i * .4 + d * .12 + Math.abs(sh) * .1;
      for (const t of taken) { const ox = Math.min(b[2], t[2]) - Math.max(b[0], t[0]), oy = Math.min(b[3], t[3]) - Math.max(b[1], t[1]); if (ox > 0 && oy > 0) c += 40 + ox * oy * .2; }
      for (const p of dots) if (p[0] > b[0] - 3 && p[0] < b[2] + 3 && p[1] > b[1] - 2 && p[1] < b[3] + 2) c += 5;
      if (b[0] < 2 || b[2] > W + 22 || b[1] < 2 || b[3] > H - 2) c += 90;
      if (!best || c < best.c) best = { c, b };
    }
    taken.push(best.b); return text((best.b[0] + best.b[2]) / 2, best.b[1] + h / 2 + size * .36, s, cls);
  };
  let grid = '', body = '', tags = '';
  if (ticks.x) for (const v of nice(...X)) { grid += `<path class="gr" d="M${n1(x(v))} ${mt} V${H - mb}"/>`; tags += text(x(v), H - mb + 16, String(v), 'tk'); }
  if (ticks.y) for (const v of nice(...Y, 4)) { grid += `<path class="gr" d="M${ml} ${n1(y(v))} H${W - mr}"/>`; tags += text(ml - 8, y(v) + 4, String(v), 'tk', 'end'); }
  const axes = `<path class="ax" d="M${n1(axisY)} ${H - mb} V${mt - 12}"/>${head(axisY, mt - 13, -Math.PI / 2, 'ha')}<path class="ax" d="M${ml} ${n1(axisX)} H${W - mr + 10}"/>${head(W - mr + 11, axisX, 0, 'ha')}`;
  const yt = clean(ax.y.t), xt = clean(ax.x.t);
  if (yt) { tags += text(axisY + 10, mt - 9, yt, 'at', 'start'); taken.push([axisY + 6, mt - 24, axisY + 12 + tw(yt, S, true), mt - 4]); }
  if (xt) { const ty = ticks.x ? H - 8 : H - mb + 20; tags += text(W - mr + 12, ty, xt, 'at', 'end'); taken.push([W - mr + 10 - tw(xt, S, true), ty - 14, W, ty + 4]); }
  C.forEach((c, i) => {
    c.hue = HUES[i % HUES.length]; const seg = [[]];
    for (const q of c.p) { const ok = Number.isFinite(q[1]) && q[1] >= Y[0] - (Y[1] - Y[0]) * .01 && q[1] <= Y[1] + (Y[1] - Y[0]) * .01 && q[0] >= X[0] - 1e-9 && q[0] <= X[1] + 1e-9; if (ok) seg.at(-1).push(q); else if (seg.at(-1).length) seg.push([]); }
    c.seg = seg.filter(s => s.length > 1); c.s = c.seg.map(s => along(s)); c.s.flat().forEach((q, k, l) => { if (k % Math.ceil(l.length / 120) === 0) dots.push([x(q[0]), y(q[1])]); });
    body += c.seg.map(s => `<path class="cv k-${c.hue}${c.dash ? ' ds' : ''}" d="${c.f ? s.map((q, k) => (k ? 'L' : 'M') + `${n1(x(q[0]))} ${n1(y(q[1]))}`).join('') : smooth(s.map(q => [x(q[0]), y(q[1])]))}"/>`).join('');
  });
  const find = k => { k = clean(k).toLowerCase(); return C.find(c => c.t.toLowerCase() === k) || C.find(c => c.t.toLowerCase().split(' ').includes(k)) || C.find(c => c.t.toLowerCase().includes(k)); };
  let fill = '', marks = '';
  AREA.forEach((a, i) => { const k = HUES[(i + 5) % HUES.length], p = a.p.map(q => [x(q[0]), y(q[1])]); fill += `<path class="ar k-${k}" d="M${p.map(q => `${n1(q[0])} ${n1(q[1])}`).join(' L')} Z"/>`; a.c = [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length, k]; });
  for (const q of Q) {
    if (!q.p) { const [a, b] = q.v.split(/\s*[&×∩]\s*|\s+x\s+/i).map(find); if (a && b) for (const s of a.s) for (const t of b.s) q.p ||= meet(s, t); if (!q.p && a && /@/.test(q.v)) { /* 名字 @ x */ const at = parseFloat(q.v.split('@')[1]), l = a.s.flat(); if (l.length && Number.isFinite(at)) q.p = l.reduce((m, r) => Math.abs(r[0] - at) < Math.abs(m[0] - at) ? r : m); } }
    if (!q.p) continue;
    const cx = x(q.p[0]), cy = y(q.p[1]); taken.push([cx - 6, cy - 6, cx + 6, cy + 6]);
    if (q.opt) {
      body += `<path class="dl" d="M${n1(cx)} ${n1(cy)} V${H - mb} M${n1(cx)} ${n1(cy)} H${ml}"/>`;
      if (q.opt[0] && !ticks.x) { tags += text(cx, H - mb + 16, q.opt[0], 'at'); taken.push([cx - 14, H - mb + 2, cx + 14, H - mb + 20]); }
      if (q.opt[1] && !ticks.y) tags += text(ml - 6, cy + 4, q.opt[1], 'at', 'end');
    }
    marks += `<circle class="pt" cx="${n1(cx)}" cy="${n1(cy)}" r="5"/>`;
  }
  for (const a of AR) {
    const [p, q] = a.p.map(v => [x(v[0]), y(v[1])]), g = Math.atan2(q[1] - p[1], q[0] - p[0]), p0 = [p[0] + 8 * Math.cos(g), p[1] + 8 * Math.sin(g)], q0 = [q[0] - 9 * Math.cos(g), q[1] - 9 * Math.sin(g)];
    if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 24) { p0[0] = p[0]; p0[1] = p[1]; q0[0] = q[0]; q0[1] = q[1]; }
    marks += `<path class="mv" d="M${n1(p0[0])} ${n1(p0[1])} L${n1(q0[0])} ${n1(q0[1])}"/>${head(...q0, g, 'hm')}`; a.m = [(p0[0] + q0[0]) / 2, (p0[1] + q0[1]) / 2, g];
    for (let k = 0; k <= 8; k++) dots.push([p0[0] + (q0[0] - p0[0]) * k / 8, p0[1] + (q0[1] - p0[1]) * k / 8]);
  }
  for (const a of AREA) if (a.t) { const w = tw(a.t, S, true) / 2, b = [a.c[0] - w, a.c[1] - 9, a.c[0] + w, a.c[1] + 9]; taken.push(b); tags += `<g class="k-${a.c[2]}">${text(a.c[0], a.c[1] + 4, a.t, 'cl')}</g>`; }
  for (const q of Q) if (q.p && q.t) tags += place(x(q.p[0]), y(q.p[1]), q.t, 'pl', [-.5]);
  for (const c of C) if (c.t && c.s.length) { const l = c.s.at(-1), e = l.at(-1), end = [x(e[0]), y(e[1])]; tags += `<g class="k-${c.hue}">${place(...end, c.t, 'cl', y(l.at(-2)[1]) > end[1] ? [-Math.PI / 2, 0] : [0, Math.PI / 2])}</g>`; }
  for (const a of AR) if (a.t) tags += place(a.m[0], a.m[1], a.t, 'ml', Math.abs(Math.cos(a.m[2])) > .7 ? [-Math.PI / 2, Math.PI / 2] : [0, Math.PI]);
  const b = boundsOf([[ml - 20, 0, W + 4, H], ...taken]), x0 = Math.min(b[0], ...Q.filter(q => q.opt?.[1]).map(q => ml - 10 - tw(q.opt[1], S, true))) - 8;
  return svg(x0, b[1] - 6, b[2] - x0 + 8, b[3] - b[1] + 12, grid + fill + axes + body + marks + tags, 'plot');
}
function drawBars(B, ax) {
  B = B.slice(0, 14); const L = Math.min(150, Math.max(...B.map(b => tw(b.t, F)))) + 14, W = 440, hi = Math.max(...B.map(b => Math.abs(b.v)), 1e-9), val = b => `${b.v}${b.u ? (/^[%\w]/.test(b.u) && b.u.length > 1 ? ' ' : '') + b.u : ''}`, R = Math.max(...B.map(b => tw(val(b), S, true))) + 14; let y = 0, body = '';
  if (ax.x.t || ax.y.t) { body += text(0, 10, [ax.y.t, ax.x.t].filter(Boolean).join(' · '), 'et', 'start'); y = 24; }
  for (const b of B) { const t = wrap(b.t, 140, F, false, 2), h = Math.max(24, t.length * LH), w = Math.max(3, Math.abs(b.v) / hi * (W - L - R)); body += `<g class="k-${b.role || (B.some(o => o.role) ? 'gray' : 'teal')}">${block(L - 12, y + h / 2, t, F, LH, 'bt', 'end')}<rect class="tr" x="${n1(L)}" y="${n1(y + h / 2 - 10)}" width="${n1(W - L - R)}" height="20" rx="6"/><rect class="br" x="${n1(L)}" y="${n1(y + h / 2 - 10)}" width="${n1(w)}" height="20" rx="6"/>${text(L + w + 8, y + h / 2 + 4.5, val(b), 'cl', 'start')}</g>`; y += h + 12; }
  return svg(-8, -12, W + 16, y + 12, body);
}

/* kind：代码块第一行的语言名。不认识或读不出东西时返回 null，由调用的地方照代码显示 */
const KIND = /^(mermaid|plot|layers|timeline|flowchart|sequence)$/;
function sketch(kind, src, title = '', live = false) {
  let s = String(src || '').replace(/^\s*---\n[\s\S]*?\n---\n/, '').replace(/^\s+/, '');
  if (live) s = s.replace(/\n?[^\n]*$/, '');                               // 最后一行可能只写了一半
  let r = null;
  try {
    if (kind === 'plot') r = drawPlot(s);
    else if (kind === 'layers') r = drawLayers(s);
    else if (/^sequenceDiagram/.test(s)) r = drawSequence(s);
    else if (/^timeline/.test(s) || kind === 'timeline') r = drawTimeline(s);
    else if (/^(flowchart|graph|stateDiagram)/.test(s) || kind === 'flowchart') r = drawFlow(s);
  } catch (e) { if (!live) console.warn('sketch', e); r = null; }
  return r && { ...r, html: r.html.replace('aria-label="@@"', () => `aria-label="${esc(title)}"`), done: !live, raw: false, title };
}

export { formula, KIND, readFlow, sketch };
