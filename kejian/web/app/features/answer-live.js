/* 正在写的回答：连上服务器的事件流，边收边画；断线自己接上。课件追问和论文提问共用。
   还管回答里能点的东西：示意图（放大、存成图片）、复制代码、跳到引用的那一页。 */
import { api, pollJob, srvMsg, toast } from '../core/api.js';
import { setBack } from '../core/back.js';
import { L } from '../core/i18n.js';
import { canOffline } from '../core/offline.js';
import { P, R } from '../core/state.js';
import { $, $$, copyText, esc, icon } from '../core/util.js';
import { answerParts, writingWhat } from '../components/answer.js';
import { zoomImages } from './fig-zoom.js';

/* ---------------------------------------------------------------- 收 */
// follow(任务, { done(对话), fail(说明, 是不是用户自己停的) }) → 正在写的回答。画在页面上哪里由 liveHTML 决定，页面重画也不丢
const LIVE = {};
function follow(job, { done, fail }) {
  const live = LIVE[job.id] = { id: job.id, text: '', steps: [], stopping: false, stream: !!job.body && !!globalThis.EventSource, over: false, at: Date.now() };
  const end = fn => (...a) => { if (live.over) return; live.over = true; delete LIVE[live.id]; clearInterval(live.clock); live.es?.close(); if (canOffline()) api('jobs/' + job.id).catch(() => {}); fn(...a); };
  const ok = end(done), bad = end(fail);
  const poll = () => pollJob(job.id, j => { if (j.status === 'done') ok(j.result); else if (j.status !== 'running') bad(srvMsg(j.message), !!j.stopped); }, 1500);
  if (!live.stream) { poll(); return live; }                               // 后台还是旧版（更新后没重启）：等它整段写完
  const es = live.es = new EventSource(`/api/jobs/${job.id}/events`);
  es.onmessage = m => {
    const e = JSON.parse(m.data);
    if (e.type === 'text') live.text += e.t;
    else if (e.type === 'discard') live.text = '';
    else if (e.type === 'tool') live.steps.push(e.label);
    else if (e.type === 'done') return ok(e.thread);
    else if (e.type === 'error') return bad(srvMsg(e.message), !!e.stopped);
    paint(live);
  };
  es.onerror = () => { if (es.readyState === 2 && !live.over) { es.close(); poll(); } };      // 断线时浏览器自己重连，从上次的编号接着收；连不上才改成轮询
  live.clock = setInterval(() => paint(live), 1000);
  return live;
}
function stop(live) {
  live.stopping = true; paint(live);
  api('jobs/' + live.id, { method: 'DELETE' }).catch(e => { live.stopping = false; toast(e.message); });
}

/* ---------------------------------------------------------------- 画 */
const stepsHTML = steps => steps?.length ? `<p class="asteps">${icon('search')}<span>${steps.map(esc).join(' · ')}</span></p>` : '';
const liveHTML = live => live?.stream ? `<div class="alive" data-live="${esc(live.id)}">${inner(live)}</div>`
  : `<div class="skel" style="width:92%"></div><div class="skel" style="width:70%"></div><p class="muted small">${icon('spark')} ${L('AI 正在回答…', 'The AI is answering…')}</p>`;
function status(live) {
  const secs = Math.round((Date.now() - live.at) / 1000), what = writingWhat(live.text);
  return (live.stopping ? L('正在停止…', 'Stopping…') : !live.text.trim() ? (live.steps.length ? L('正在整理查到的内容', 'Going through what it found') : L('正在思考', 'Thinking'))
    : what === 'svg' ? L('正在画示意图', 'Drawing a diagram') : what === 'next' ? L('快写完了', 'Almost done') : L('正在写', 'Writing')) + (secs > 2 ? ` · ${L(`${secs} 秒`, `${secs}s`)}` : '');
}
const inner = live => `<div data-lv="steps">${stepsHTML(live.steps)}</div><div data-lv="text">${parts(live).map(h => `<div class="ap">${h}</div>`).join('')}</div><p class="astatus" data-lv="status"><i></i><span>${status(live)}</span>${LIVE[live.id] ? `<button type="button" class="btn sm" data-an="stop">${L('停止', 'Stop')}</button>` : ''}</p>`;
const parts = live => answerParts(live.text, { live: true, id: live.id });
let due = 0;
function paint(live) {
  live.dirty = true;
  if (due) return;
  due = setTimeout(() => { due = 0; if (live.dirty && !live.over) { live.dirty = false; draw(live); } }, 60);
}
// 只换变了的那几块：前面写好的段落、公式和图不动，选中的文字也不会丢
function draw(live) {
  const el = $(`[data-live="${CSS.escape(live.id)}"]`); if (!el) return;
  const box = $('[data-lv="text"]', el), list = parts(live);
  list.forEach((h, i) => {
    let d = box.children[i];
    if (!d) { d = document.createElement('div'); d.className = 'ap'; box.append(d); }
    if (d.src !== h) { d.innerHTML = h; d.src = h; }
  });
  while (box.children.length > list.length) box.lastChild.remove();
  const st = $('[data-lv="steps"]', el); if (st.children.length !== +!!live.steps.length || st.dataset.n !== String(live.steps.length)) { st.innerHTML = stepsHTML(live.steps); st.dataset.n = live.steps.length; }
  $('[data-lv="status"] span', el).textContent = status(live);
  settle(el);
}
// 模型算坐标难免差一点：有东西画到了框外面，就把画布放大到装得下
function settle(root) {
  $$('.dg svg[viewBox]:not([data-fit])', root || document).forEach(svg => {
    if (!svg.closest('.dg.wait')) svg.dataset.fit = 1;
    let b; try { b = svg.getBBox(); } catch { return; }
    if (!b.width && !b.height) { delete svg.dataset.fit; return; }                       // 还没显示出来
    const v = svg.viewBox.baseVal, x0 = Math.min(v.x, b.x - 6), y0 = Math.min(v.y, b.y - 6), x1 = Math.max(v.x + v.width, b.x + b.width + 6), y1 = Math.max(v.y + v.height, b.y + b.height + 6);
    if (b.x < v.x || b.y < v.y || b.x + b.width > v.x + v.width || b.y + b.height > v.y + v.height) { svg.setAttribute('viewBox', [x0, y0, x1 - x0, y1 - y0].map(n => +n.toFixed(1)).join(' ')); svg.style.setProperty('--w', Math.round(x1 - x0) + 'px'); }
  });
}

/* ---------------------------------------------------------------- 一轮回答下面的小字 */
const usd = n => n < .01 ? n.toFixed(4) : n.toFixed(3);
function metaHTML(x) {
  const date = x.at ? new Date(x.at * 1000).toLocaleDateString() : '', secs = x.secs && L(`${Math.round(x.secs)} 秒`, `${Math.round(x.secs)}s`), money = x.use?.usd && L(`约 $${usd(x.use.usd)}`, `about $${usd(x.use.usd)}`);
  const u = x.use, tip = [x.by, date, secs, money, u && L(`读入 ${u.in + u.cached + u.written} token（其中 ${u.cached} 来自缓存），写出 ${u.out}`, `${u.in + u.cached + u.written} tokens in (${u.cached} cached), ${u.out} out`)];
  return `<small class="muted" title="${esc(tip.filter(Boolean).join(' · '))}">${esc([secs, money, x.by, date].filter(Boolean).join(' · '))}</small>`;
}
const cutHTML = x => x.cut ? `<p class="acut">${x.cut === 'stop' ? L('你停止了这个回答，后面没有写完。', 'You stopped this answer before it was finished.') : L('回答太长，写到上限就停了。', 'The answer reached the length limit.')}</p>` : '';

/* ---------------------------------------------------------------- 点回答里的东西 */
const KEEP = ['paint-order', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight', 'font-style', 'font-family', 'text-anchor'];
// 页面里的图靠网页的样式上色，单独拿出去要把颜色写进每个图形里
function standalone(svg) {
  const out = svg.cloneNode(true), a = [svg, ...$$('*', svg)], b = [out, ...$$('*', out)];
  a.forEach((x, i) => { const s = getComputedStyle(x); b[i].removeAttribute('class'); b[i].setAttribute('style', KEEP.map(k => `${k}:${s.getPropertyValue(k)}`).join(';')); });
  const v = svg.viewBox.baseVal, bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  out.removeAttribute('data-fit');
  out.setAttribute('width', v.width * 2); out.setAttribute('height', v.height * 2);
  Object.entries({ x: v.x, y: v.y, width: v.width, height: v.height, fill: getComputedStyle(svg.closest('.dg')).backgroundColor }).forEach(([k, x]) => bg.setAttribute(k, x));
  out.prepend(bg);
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(out));
}
async function savePNG(fig) {
  const img = new Image(), name = $('figcaption span', fig)?.textContent.trim() || 'diagram';
  img.src = standalone($('svg', $('.dg-v', fig)));
  await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight });
  c.getContext('2d').drawImage(img, 0, 0);
  const url = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/png')));
  Object.assign(document.createElement('a'), { href: url, download: name.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60) + '.png' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function goPage(a) {
  const n = +a.dataset.pg, did = a.dataset.deck;
  if (did) { setBack(L('回到刚才的问答', 'Back to the answer')); location.hash = `#/deck/${encodeURIComponent(did)}/${n}`; return; }
  if (R?.go && document.contains($('#slide'))) {
    const from = R.cur; if (from === n) return toast(L('就是这一页', 'You are on this page'));
    R.go(n);
    return toast(L(`到了第 ${n} 页`, `Page ${n}`), { label: L(`回第 ${from} 页`, `Back to p. ${from}`), ms: 8000, fn: () => R?.go(from) });
  }
  if (P?.pReveal) P.pReveal(n);
}
document.addEventListener('click', async e => {
  const pg = e.target.closest('a.pgref'); if (pg) { e.preventDefault(); return goPage(pg); }
  const b = e.target.closest('[data-an]'); if (!b) return;
  const fig = b.closest('.dg');
  if (b.dataset.an === 'stop') { const v = LIVE[b.closest('[data-live]').dataset.live]; if (v && !v.stopping) stop(v); return; }
  if (b.dataset.an === 'code') { await copyText($('code', b.closest('.acode')).textContent); return toast(L('已复制', 'Copied')); }
  if (!fig || fig.classList.contains('wait')) return;
  if (b.dataset.an === 'zoom') { const name = $('figcaption span', fig)?.textContent || '', src = standalone($('.dg-v svg', fig)); return zoomImages(0, 1, () => ({ name: name || L('示意图', 'Diagram'), sub: '', src, cap: '' })); }
  if (b.dataset.an === 'png') savePNG(fig).catch(() => toast(L('这张图没存成', 'Could not save this diagram')));
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('a.pgref')) { e.preventDefault(); goPage(e.target); } });

export { cutHTML, follow, liveHTML, metaHTML, settle, stepsHTML, stop };
