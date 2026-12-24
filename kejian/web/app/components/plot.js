/* 用量页的图：堆叠柱（bars）和线（lines）。一个 SVG，按容器的真实宽度画，所以字和线都是清楚的。
   plot(el, spec) → { dim(id) }。spec：
     kind 'bars' | 'lines'，cols: [{ name, short }]，label: 给读屏的一句话，axis(值, 一格是多少): 刻度怎么写，whole: 刻度只用整数，max: 纵轴最高到哪（不给就按数据）
     series: [{ id, name, color, values: [数或 null], dash, area, thin, end: 线尾的字 }]，柱子从下往上叠
     marks: [{ y, text }] 横着的参考线，tip(i): 提示框的内容 [{ name, color, value, strong }]，pick(i): 点了哪一格 */
import { $, esc } from '../core/util.js';
import { scale } from './usage-math.js';

const H = 272, TOP = 22, BOTTOM = 26;

function draw(W, s) {
  const n = s.cols.length, sums = s.cols.map((_, i) => s.series.reduce((a, x) => a + (x.values[i] || 0), 0));
  const most = s.max ?? Math.max(...(s.kind === 'bars' ? sums : s.series.flatMap(x => x.values.map(v => v || 0))), ...(s.marks || []).map(m => m.y));
  const { top, ticks } = scale(most, s.whole), names = ticks.map(t => s.axis(t, ticks[1]));
  const left = Math.max(...names.map(t => t.length)) * 6.6 + 14, right = s.series.some(x => x.end) && W > 560 ? 92 : 6;
  const pw = W - left - right, ph = H - TOP - BOTTOM, y = v => TOP + ph * (1 - v / top), band = pw / n;
  const x = s.kind === 'bars' || n === 1 ? i => left + band * (i + .5) : i => left + pw * i / (n - 1);
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 62))));
  const grid = ticks.map((t, i) => `<line class="pl-grid${i ? '' : ' base'}" x1="${left}" x2="${W - right}" y1="${y(t)}" y2="${y(t)}"/><text class="pl-y" x="${left - 10}" y="${y(t) + 4}">${esc(names[i])}</text>`).join('');
  const days = s.cols.map((c, i) => ((n - 1 - i) % every ? '' : `<text class="pl-x" x="${Math.min(W - 20, Math.max(left + 8, x(i)))}" y="${H - 6}">${esc(c.short)}</text>`)).join('');
  let body = '';
  if (s.kind === 'bars') {
    const w = Math.max(2, Math.min(34, band * .66)), base = s.cols.map(() => 0);
    body = s.series.map(q => `<g data-s="${esc(q.id)}" fill="${q.color}">${q.values.map((v, i) => {
      if (!(v > 0)) return '';
      const a = y(base[i]), b = y(base[i] += v), last = base[i] >= sums[i] - 1e-12, h = Math.max(.75, a - b - (last ? 0 : 1)), r = last ? Math.min(3, h, w / 2) : 0, l = x(i) - w / 2;
      return `<path d="M${l},${a}V${a - h + r}Q${l},${a - h} ${l + r},${a - h}H${l + w - r}Q${l + w},${a - h} ${l + w},${a - h + r}V${a}Z"/>`;
    }).join('')}</g>`).join('');
  } else {
    const ends = [];
    body = s.series.map(q => {
      const pts = q.values.map((v, i) => (v == null ? null : [x(i), y(v)])), runs = [];
      pts.forEach((p, i) => { if (!p) return; if (pts[i - 1]) runs[runs.length - 1].push(p); else runs.push([p]); });
      const last = pts.filter(Boolean).pop();
      if (!last) return '';
      let ty = last[1] + 4;
      if (q.end && right > 20) { while (ends.some(e => Math.abs(e[0] - last[0]) < 90 && Math.abs(e[1] - ty) < 15)) ty += 15; ends.push([last[0], ty]); }
      return `<g data-s="${esc(q.id)}">${q.area ? runs.map(r => `<path fill="${q.color}" opacity=".08" d="M${r[0][0]},${y(0)}L${r.map(p => p.join()).join('L')}L${r[r.length - 1][0]},${y(0)}Z"/>`).join('') : ''}
        ${runs.map(r => (r.length === 1 ? `<circle cx="${r[0][0]}" cy="${r[0][1]}" r="3" fill="${q.color}"/>` : `<path fill="none" stroke="${q.color}" stroke-width="${q.thin ? 1.5 : 2.25}" ${q.dash ? 'stroke-dasharray="2 5"' : ''} stroke-linecap="round" stroke-linejoin="round" d="M${r.map(p => p.join()).join('L')}"/>`)).join('')}
        ${q.end && right > 20 ? `<text class="pl-end" x="${last[0] + 9}" y="${ty}">${esc(q.end)}</text>` : ''}</g>`;
    }).join('');
  }
  const marks = (s.marks || []).map(m => `<line class="pl-mark" x1="${left}" x2="${W - right}" y1="${y(m.y)}" y2="${y(m.y)}"/><text class="pl-end" x="${left + 6}" y="${y(m.y) - 6}">${esc(m.text)}</text>`).join('');
  return { svg: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${grid}<rect class="pl-at" y="${TOP}" height="${ph}" width="0"/>${marks}${body}<g class="pl-dots"></g>${days}</svg>`, x, y, left, band: s.kind === 'bars' ? band : pw / Math.max(1, n - 1), n };
}

function plot(el, s) {
  el.innerHTML = `<div class="plot${s.pick ? ' go' : ''}" tabindex="0" role="group" aria-label="${esc(s.label)}"><div class="pl-svg"></div><div class="pl-tip" hidden></div><p class="sr-only" aria-live="polite"></p></div>`;
  const box = $('.plot', el), art = $('.pl-svg', box), tip = $('.pl-tip', box);
  let g = null, at = -1, only = '';
  const paint = () => {
    const W = Math.floor(box.clientWidth);
    if (!W) return;
    g = draw(W, s); art.innerHTML = g.svg; at = -1; tip.hidden = true; dim(only);
  };
  function dim(id) {
    only = id || '';
    art.querySelectorAll('[data-s]').forEach(e => e.classList.toggle('off', !!only && e.dataset.s !== only));
  }
  function show(i) {
    if (!g || i === at) return;
    at = i;
    const mark = $('.pl-at', art), dots = $('.pl-dots', art);
    if (i < 0) { tip.hidden = true; mark.setAttribute('width', 0); dots.innerHTML = ''; return; }
    const line = s.kind !== 'bars', w = line ? 1 : g.band, cx = g.x(i), rows = s.tip(i);
    mark.setAttribute('x', cx - w / 2); mark.setAttribute('width', w); mark.classList.toggle('line', line);
    dots.innerHTML = line ? s.series.filter(q => q.values[i] != null).map(q => `<circle cx="${cx}" cy="${g.y(q.values[i])}" r="4" fill="${q.color}"/>`).join('') : '';
    tip.innerHTML = `<p>${esc(s.cols[i].name)}</p>${rows.map(r => `<div class="${r.strong ? 'sum' : ''}"><i class="us-dot" style="background:${r.color || 'transparent'}"></i><span>${esc(r.name)}</span><b>${esc(r.value)}</b></div>`).join('')}`;
    tip.hidden = false;
    const W = box.clientWidth, tw = tip.offsetWidth, gap = w / 2 + 12;
    tip.style.left = Math.max(0, Math.min(W - tw, cx + gap + tw <= W ? cx + gap : cx - gap - tw)) + 'px';
    $('[aria-live]', box).textContent = `${s.cols[i].name}：${rows.map(r => `${r.name} ${r.value}`).join('，')}`;
  }
  const where = e => { const X = e.clientX - box.getBoundingClientRect().left; return Math.max(0, Math.min(g.n - 1, s.kind === 'bars' ? Math.floor((X - g.left) / g.band) : Math.round((X - g.left) / g.band))); };
  box.onpointermove = e => g && show(where(e));
  box.onpointerleave = e => { if (e.pointerType === 'mouse') show(-1); };
  box.onblur = () => show(-1);
  box.onclick = e => { if (g && s.pick && e.pointerType !== 'touch') s.pick(where(e)); else if (g) show(where(e)); };
  box.onkeydown = e => {
    const to = { ArrowLeft: at < 0 ? g.n - 1 : at - 1, ArrowRight: at + 1, Home: 0, End: g.n - 1 }[e.key];
    if (to != null) { e.preventDefault(); show(Math.max(0, Math.min(g.n - 1, to))); } else if (e.key === 'Enter' && at >= 0 && s.pick) s.pick(at); else if (e.key === 'Escape') show(-1);
  };
  let wide = box.clientWidth;
  paint();
  const ro = new ResizeObserver(() => { if (!box.isConnected) ro.disconnect(); else if (box.clientWidth !== wide) { wide = box.clientWidth; paint(); } });
  ro.observe(box);
  return { dim };
}

export { plot };
