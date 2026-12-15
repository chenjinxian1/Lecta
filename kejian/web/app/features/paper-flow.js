/* 论文正文重排：把双栏 PDF 里的一节变成按屏幕宽度换行的正文（数据来自服务器 paper_flow.py）。
   每个词是 <span class="fw" data-w="页:序号,…">，所以查词、高亮、批注仍按 PDF 坐标保存，和整页模式通用；
   行内公式是从页面图片上裁的小图，大小用 em，跟着字号走。 */
import { L } from '../core/i18n.js';
import { $, $$, esc, icon, pad3 } from '../core/util.js';
import { P } from '../views/paper.js';

const raw = (n, i) => (P.words[n - 1]?.[i]?.[4] || '').replace(/\s+$/, '');
const wordsOf = el => el.dataset.w.split(',').map(s => { const [n, i] = s.split(':').map(Number); return { n, i, box: P.words[n - 1]?.[i] }; }).filter(w => w.box);
const idOf = t => typeof t === 'number' ? t : t[0];
const FIG = /^(fig|figs|figure|figures|tab|tabs|table|tables)\.?$/i;

function runsHTML(r, pt, st = { page: 0 }) {
  const list = r.flatMap(x => x.t.map(t => [x.n, t]));
  let out = '', fig = null;
  for (let k = 0; k < list.length; k++) {
    const [n, t] = list[k];
    if (st.page !== n) { if (st.page && st.mark) out += `<button type="button" class="fpg" data-gopage="${n}" title="${L(`从这里起是原文第 ${n} 页，点开看原版`, `Page ${n} of the PDF starts here. Click to see it`)}">${n}</button>`; st.page = n; }
    if (t.m) {
      const [x0, y0, x1, y1, base] = t.m, p = P.paper.pages[n - 1], em = v => (v / pt).toFixed(3) + 'em';
      out += `<span class="fw m" data-w="${t.w.map(i => n + ':' + i)}"><i role="img" aria-label="${esc(t.w.map(i => raw(n, i)).join(' '))}" style="width:${em(x1 - x0)};height:${em(y1 - y0)};vertical-align:${em(base - y1)};background-image:var(--p${n});background-size:${em(p.w)} ${em(p.h)};background-position:${em(-x0)} ${em(-y0)}"></i> </span>`;
      fig = null; continue;
    }
    const s = t[1] || '';
    let text = raw(n, idOf(t)), ws = [n + ':' + idOf(t)], sup = t[2] ? [t[2], t[3]] : null, end = s.includes('k') ? '' : ' ';
    if (s.includes('j') && list[k + 1] && !list[k + 1][1].m) {            // 行末断开的词：两半合成一个
      const [n2, t2] = list[++k];
      text = text.slice(0, -1) + raw(n2, idOf(t2)); ws.push(n2 + ':' + idOf(t2)); end = (t2[1] || '').includes('k') ? '' : ' ';
      if ((t2[1] || '').includes('j') && list[k + 1]) { const [n3, t3] = list[++k]; text = text.slice(0, -1) + raw(n3, idOf(t3)); ws.push(n3 + ':' + idOf(t3)); }
    }
    let cls = (s.includes('b') ? ' b' : '') + (s.includes('i') ? ' i' : ''), num;
    if (/^\[[\d,–\s-]+\]?[.,;:)]*$|^\d+[\],][.,;:)]*$/.test(text) && !sup) cls += ' ct';
    if (FIG.test(text)) { const nx = list[k + 1], m = nx && !nx[1].m && raw(nx[0], idOf(nx[1])).match(/^(\d+)/); fig = m ? (/^t/i.test(text) ? 'T' : '') + m[1] : null; num = fig; } else { num = fig; fig = null; }
    if (num && P.secs.some(x => x.figs.includes(num))) cls += ' fr'; else num = null;
    const html = !sup ? esc(text) : sup[0] > 0 ? esc(text.slice(0, text.length - sup[0])) + `<sup class="${sup[1]}">${esc(text.slice(text.length - sup[0]))}</sup>` : `<sup class="${sup[1]}">${esc(text.slice(0, -sup[0]))}</sup>` + esc(text.slice(-sup[0]));
    out += `<span class="fw${cls}" data-w="${ws}"${num ? ` data-figref="${num}"` : ''}>${html}${end}</span>`;
  }
  return out;
}

/* 一节的正文。strip(t, i)：整块的图（公式、图表）沿用原版截图那套，能选字、能高亮 */
function flowHTML(s, strip) {
  const pt = s.pt || 10, pages = new Set(), st = { page: 0, mark: true };
  P.rs = [];
  const block = (it, cls) => { P.rs.push({ page: it.page, rect: it.rect, fig: it.k === 'fig' && s.strips[it.i]?.fig }); return strip(P.rs[P.rs.length - 1], P.rs.length - 1, cls); };
  const seen = new Set();
  const body = s.flow.map(it => {
    (it.r || []).forEach(x => pages.add(x.n));
    const id = it.p && !seen.has(it.p) ? (seen.add(it.p), ' data-first') : '';
    if (it.k === 'p') return `<p data-p="${it.p}"${id}>${runsHTML(it.r, pt, st)}</p>`;
    if (it.k === 'h') return `<h3 data-p="${it.p}"${id}>${runsHTML(it.r, pt, st)}</h3>`;
    if (it.k === 'title') return `<h1 class="ftitle">${runsHTML(it.r, pt, st)}</h1>`;
    if (it.k === 'auth') return `<p class="fauth">${runsHTML(it.r, pt, st)}</p>`;
    if (it.k === 'note') return `<p class="fnote">${runsHTML(it.r, pt, { page: it.r[0]?.n })}</p>`;
    if (it.k === 'eq') return `<div class="feq" data-p="${it.p || ''}">${block(it, 'eq')}</div>`;
    const id2 = s.strips[it.i]?.fig || '';
    return `<figure class="ffig${/^T/.test(id2) ? ' tab' : ''}" data-figid="${esc(id2)}">${block(it, 'fig')}<button type="button" class="ffig-z" data-figzoom="${P.rs.length - 1}" title="${L('放大看', 'Enlarge')}">${icon('expand')}</button>${it.r?.length ? `<figcaption>${runsHTML(it.r, pt, { page: it.page })}</figcaption>` : ''}</figure>`;
  }).join('');
  const abs = n => new URL(`${P.paper.base}pages/${pad3(n)}.jpg`, location.href).href;
  return `<article class="flow" lang="en" style="${[...pages].map(n => `--p${n}:url('${abs(n)}')`).join(';')}">${body}</article>`;
}

/* ---------------------------------------------------------------- 坐标 ↔ 重排后的词 */
const flowEl = () => $('#pscroll .flow');
const all = () => $$('#pscroll .flow .fw');
// 页面坐标 (x, y) 在重排后的哪里：先找整块的图，再找最近的词
function flowFind(n, y, x) {
  const k = (P.rs || []).findIndex(t => t.page === n && y != null && y >= t.rect[1] - 3 && y <= t.rect[3] + 3 && (x == null || (x >= t.rect[0] - 3 && x <= t.rect[2] + 3)));
  if (k >= 0) return $(`#pscroll .pstrip[data-i="${k}"]`);
  let best = null, d0 = y == null ? 1e9 : 60;
  for (const el of all()) for (const w of wordsOf(el)) {
    if (w.n !== n) continue;
    if (y == null) return el;
    const [x0, y0, x1, y1] = w.box, dy = Math.max(0, y0 - y, y - y1), dx = x == null ? 0 : Math.max(0, x0 - x, x - x1), d = dy * 3 + dx;
    if (d < d0) { d0 = d; best = el; }
  }
  return best;
}
// 选区里的词：[{ n, box, text }]
function flowWords(range) {
  const out = [];
  for (const el of all()) {
    if (!range.intersectsNode(el)) continue;
    const r = document.createRange(); r.selectNodeContents(el);
    if (range.compareBoundaryPoints(Range.START_TO_START, r) > 0) r.setStart(range.startContainer, range.startOffset);
    if (range.compareBoundaryPoints(Range.END_TO_END, r) < 0) r.setEnd(range.endContainer, range.endOffset);
    const math = el.classList.contains('m'), text = math ? wordsOf(el).map(w => w.box[4].trim()).join(' ') : r.toString().trim();
    if (!text) continue;
    wordsOf(el).forEach((w, k) => out.push({ ...w, text: k ? '' : text }));
  }
  return out;
}
function flowSentence(range) {
  const el = (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement).closest('.fw'); if (!el) return '';
  const ws = $$('.fw', el.closest('p, h1, h3, figcaption') || el.parentElement).map(x => x.textContent.trim()), i = $$('.fw', el.closest('p, h1, h3, figcaption') || el.parentElement).indexOf(el);
  let a = i, b = i;
  while (a > 0 && i - a < 40 && !/[.!?]$/.test(ws[a - 1])) a--;
  while (b < ws.length - 1 && b - i < 40 && !/[.!?]$/.test(ws[b])) b++;
  return ws.slice(a, b + 1).join(' ').slice(0, 300);
}
/* 高亮、批注、便签画到重排后的词上 */
function flowMarks() {
  if (!P.flow) return;
  $$('#pscroll .flow :is(.hlmark, .pin).inl').forEach(x => x.remove());
  const els = all();
  els.forEach(el => { if (el.dataset.hid) { el.classList.remove('hw', 'c-yellow', 'c-green', 'c-blue', 'c-pink'); delete el.dataset.hid; } });
  const on = Object.entries(P.marks).filter(([, m]) => m.hl?.length || m.pins?.length);
  if (!on.length) return;
  const by = {};
  els.forEach(el => wordsOf(el).forEach(w => (by[w.n] = by[w.n] || []).push([el, w.box])));
  for (const [n, m] of on) {
    for (const h of m.hl || []) {
      let last = null;
      for (const [el, b] of by[n] || []) {
        const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
        if (!h.rects.some(r => cx >= r[0] - 1 && cx <= r[2] + 1 && cy >= r[1] - 1 && cy <= r[3] + 1)) continue;
        el.classList.add('hw', 'c-' + h.color); el.dataset.hid = h.id; last = el;
      }
      last?.insertAdjacentHTML('afterend', `<button type="button" class="hlmark inl c-${h.color} ${h.note ? 'has' : ''}" data-n="${n}" data-hmark="${esc(h.id)}" ${h.note ? `data-tip="${esc(h.note.slice(0, 160))}"` : `title="${L('写批注', 'Add a comment')}"`}>${h.note ? icon('note') : ''}</button>`);
    }
    for (const p of m.pins || []) {
      if (P.rs.some(t => t.page === +n && p.x >= t.rect[0] && p.x <= t.rect[2] && p.y >= t.rect[1] && p.y <= t.rect[3])) continue;     // 贴在图上的，由图自己画
      const at = by[n] && flowFind(+n, p.y, p.x); if (!at?.classList.contains('fw')) continue;
      at.insertAdjacentHTML('beforebegin', `<button type="button" class="pin inl c-${p.color}" data-n="${n}" data-pin="${esc(p.id)}" ${p.text ? `data-tip="${esc(p.text.slice(0, 160))}"` : ''}>${icon('note')}</button>`);
    }
  }
}

export { flowEl, flowFind, flowHTML, flowMarks, flowSentence, flowWords, wordsOf };
