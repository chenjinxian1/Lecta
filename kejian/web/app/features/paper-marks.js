/* 论文上的高亮、批注、便签，划句工具，我的批注面板 */
import { api, toast } from '../core/api.js';
import { L, LANG } from '../core/i18n.js';
import { $, $$, esc, icon } from '../core/util.js';
import { copyText } from './ai-tasks.js';
import { hidePop, lookup, placePop, pop, popToken, setPopToken, snapToWords } from './lookup.js';
import { pAskAbout } from './paper-study.js';
import { hlDots } from './qa.js';
import { copyExport } from '../views/home.js';
import { P, pPages, pReveal, secAt, stripBox } from '../views/paper.js';
import { flowMarks, flowSentence, flowWords, wordsOf } from './paper-flow.js';
import { paperDialog } from '../views/papers.js';

/* ---------- 论文上的高亮、批注、便签 ---------- */
const pMarks = n => (P.marks[n] = P.marks[n] || { star: false, note: '', hl: [], pins: [] });
const pEmpty = m => !m || (!m.star && !(m.note || '').trim() && !(m.hl || []).length && !(m.pins || []).length);
async function pSave(n) {
  if (!P) return;
  const id = P.id, m = P.marks[n], empty = pEmpty(m);
  if (empty) delete P.marks[n];
  try { await api(`decks/${encodeURIComponent(id)}/marks/${n}`, empty ? { method: 'DELETE' } : { method: 'PUT', json: m }); }
  catch (e) { toast(L('批注没保存上：', 'Note not saved: ') + e.message); }
  if (P?.id === id) updatePCount();
}
function pFlushNote() { if (!P?.noteTimer) return; clearTimeout(P.noteTimer.t); const n = P.noteTimer.n; P.noteTimer = null; pSave(n); }
function pSaveSoon(n) { if (P.noteTimer) clearTimeout(P.noteTimer.t); P.noteTimer = { n, t: setTimeout(() => { if (P) { P.noteTimer = null; pSave(n); } }, 600) }; }
function updatePCount() {
  if (!P) return;
  const c = Object.values(P.marks).reduce((a, m) => a + (m.hl || []).length + (m.pins || []).length, 0);
  $('#mcount') && ($('#mcount').textContent = c);
}
function pRenderMarks(n) {
  pPages(n).filter(pg => P.built.has(pg)).forEach(pg => renderMarksOn(pg, n));
  flowMarks();
}
function renderMarksOn(pg, n) {
  const page = P.paper.pages[n - 1], W = page.w, H = page.h, pad = 0.6, m = P.marks[n] || {}, box = stripBox(pg);
  // 分段模式：只画落在这一条原文里的
  const here = (x, y) => !box || (x >= box[0] - 2 && x <= box[2] + 2 && y >= box[1] - 2 && y <= box[3] + 2);
  const rs = h => h.rects.filter(r => here((r[0] + r[2]) / 2, (r[1] + r[3]) / 2));
  $('.hl', pg).innerHTML = (m.hl || []).map(h => rs(h).map(([x0, y0, x1, y1]) =>
    `<i class="c-${h.color}" data-hid="${esc(h.id)}" style="left:${(x0 - pad) / W * 100}%;top:${(y0 - pad) / H * 100}%;width:${(x1 - x0 + 2 * pad) / W * 100}%;height:${(y1 - y0 + 2 * pad) / H * 100}%"></i>`).join('')).join('');
  $('.pins', pg).innerHTML = (m.hl || []).map(h => {
    const r = h.rects[h.rects.length - 1]; if (!rs(h).includes(r)) return '';
    return `<button class="hlmark c-${h.color} ${h.note ? 'has' : ''}" data-hmark="${esc(h.id)}" style="left:${Math.min(r[2] + 1, W - 4) / W * 100}%;top:${r[1] / H * 100}%"
      ${h.note ? `data-tip="${esc(h.note.slice(0, 160))}"` : `title="${L('写批注', 'Add a comment')}"`}>${h.note ? icon('note') : ''}</button>`;
  }).join('') + (m.pins || []).filter(p => here(p.x, p.y)).map(p => `<button class="pin c-${p.color}" data-pin="${esc(p.id)}" style="left:${p.x / W * 100}%;top:${p.y / H * 100}%" ${p.text ? `data-tip="${esc(p.text.slice(0, 160))}"` : ''}>${icon('note')}</button>`).join('');
}
function setPinMode(on) {
  P.pinMode = on;
  $('#reader').classList.toggle('pinning', on);
  $('#pinBtn').setAttribute('aria-pressed', on);
  if (on) toast(L('点论文上任意位置贴一张便签（Esc 取消）', 'Click anywhere on the paper to stick a note (Esc to cancel)'));
}
function pageXY(pg, e) {
  const r = pg.getBoundingClientRect(), page = P.paper.pages[+pg.dataset.n - 1];
  return { x: (e.clientX - r.left) / r.width * page.w, y: (e.clientY - r.top) / r.height * page.h };
}
function onPageClick(e) {
  const mk = e.target.closest('[data-hmark], [data-pin]');
  if (mk) { e.stopPropagation(); const n = +(mk.dataset.n || mk.closest('.ppage').dataset.n); return mk.dataset.pin ? editPin(n, mk.dataset.pin, mk) : editHl(n, mk.dataset.hmark, mk); }
  if (!P.pinMode) return;
  const fw = e.target.closest('.fw'), w = fw && wordsOf(fw)[0], pg = fw || e.target.closest('.ppage'); if (!pg) return;
  const { n, x, y } = w ? { n: w.n, x: (w.box[0] + w.box[2]) / 2, y: (w.box[1] + w.box[3]) / 2 } : { n: +pg.dataset.n, ...pageXY(pg, e) };
  const pin = { id: 'p' + Date.now().toString(36), x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, text: '', color: 'yellow', at: Date.now() / 1000 };
  const m = pMarks(n); (m.pins = m.pins || []).push(pin);
  setPinMode(false);
  getSelection()?.removeAllRanges();
  pRenderMarks(n);
  editPin(n, pin.id, $(`#pscroll [data-pin="${pin.id}"]`) || pg, true);
}
// 在论文上直接写批注的小窗（高亮批注和便签共用）
function noteEditor({ title, quote, text, color, at, onText, onColor, onDelete, onDone }) {
  const token = setPopToken(popToken + 1);
  pop.innerHTML = `<div class="nedit">
    <div class="head"><b>${esc(title)}</b><span class="spacer"></span><span class="hl-dots">${hlDots(color, 'data-ncol')}</span><button class="x" title="${L('关闭', 'Close')} (Esc)">${icon('x')}</button></div>
    ${quote ? `<blockquote>${esc(quote)}</blockquote>` : ''}
    <textarea rows="4" placeholder="${L('写下你的想法、疑问、和别的论文的联系…', 'Your thoughts, questions, links to other papers…')}">${esc(text || '')}</textarea>
    <div class="row"><button class="btn sm ghost danger" data-ndel>${icon('trash')}${L('删除', 'Delete')}</button><span class="spacer"></span><span class="muted small">${L('自动保存', 'Saved automatically')}</span><button class="btn sm primary" data-nok>${L('完成', 'Done')}</button></div></div>`;
  pop.hidden = false; placePop(at);
  const ta = $('textarea', pop);
  setTimeout(() => ta.focus(), 30);
  ta.oninput = () => onText(ta.value);
  ta.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) close(); };
  const close = () => { if (token === popToken) hidePop(); onDone?.(ta.value); };
  $('.x', pop).onclick = close; $('[data-nok]', pop).onclick = close;
  $('[data-ndel]', pop).onclick = () => { hidePop(); onDelete(); };
  $$('[data-ncol]', pop).forEach(b => b.onclick = () => { $$('[data-ncol]', pop).forEach(x => x.classList.toggle('on', x === b)); onColor(b.dataset.ncol); });
}
const atOf = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.bottom, top: r.top }; };
function editHl(n, hid, anchor) {
  const h = (P.marks[n]?.hl || []).find(x => x.id === hid); if (!h) return;
  noteEditor({ title: L(`第 ${n} 页 · 高亮批注`, `Page ${n} · comment`), quote: h.text, text: h.note, color: h.color, at: atOf(anchor),
    onText: v => { h.note = v; pSaveSoon(n); },
    onColor: c => { h.color = c; pSave(n); pRenderMarks(n); refreshPMarks(); },
    onDelete: () => { P.marks[n].hl = P.marks[n].hl.filter(x => x !== h); pSave(n); pRenderMarks(n); refreshPMarks(); },
    onDone: () => { pFlushNote(); pRenderMarks(n); refreshPMarks(); } });
}
function editPin(n, pid, anchor, fresh) {
  const p = (P.marks[n]?.pins || []).find(x => x.id === pid); if (!p) return;
  const drop = () => { P.marks[n].pins = P.marks[n].pins.filter(x => x !== p); pSave(n); pRenderMarks(n); refreshPMarks(); };
  noteEditor({ title: L(`第 ${n} 页 · 便签`, `Page ${n} · note`), text: p.text, color: p.color, at: atOf(anchor),
    onText: v => { p.text = v; pSaveSoon(n); },
    onColor: c => { p.color = c; pSave(n); pRenderMarks(n); },
    onDelete: drop,
    onDone: v => { if (fresh && !v.trim()) return drop(); pFlushNote(); pRenderMarks(n); refreshPMarks(); } });
}
function refreshPMarks() { if (P?.tab === 'pmarks') renderPMarks(); updatePCount(); }

// 论文里的选区 → 高亮。一句话可能跨栏、跨页：同一页的合在一起，别的页放在 more 里
function pSelHighlight(range) {
  const parts = {};
  if (P.flow) for (const w of flowWords(range)) {
    const p = parts[w.n] = parts[w.n] || { page: w.n, text: '', boxes: [] };
    if (w.text) p.text = (p.text + ' ' + w.text).trim().slice(0, 500);
    p.boxes.push(w.box);
  }
  Object.values(parts).forEach(p => { p.rects = lineRects(p.boxes); delete p.boxes; });
  $$('#pscroll .ppage').filter(pg => range.intersectsNode(pg)).forEach(pg => {
    const n = +pg.dataset.n, ws = P.words[n - 1] || [], boxes = $$('.tl span', pg).filter(s => range.intersectsNode(s)).map(s => ws[+s.dataset.i]).filter(Boolean);
    if (!boxes.length) return;
    const p = parts[n] = parts[n] || { page: n, text: '', rects: [] };
    p.text = (p.text + ' ' + pText(range, pg)).replace(/(\w)- (\w)/g, '$1$2').trim().slice(0, 500);
    p.rects.push(...lineRects(boxes));
  });
  const list = Object.values(parts).sort((a, b) => a.page - b.page); if (!list.length) return null;
  return { ...list[0], full: list.map(p => p.text).join(' ').slice(0, 3000), more: list.slice(1) };
}
function lineRects(boxes) {
  const rects = [];
  for (const [x0, y0, x1, y1] of boxes) {
    const last = rects[rects.length - 1], h = y1 - y0;
    if (last && Math.abs(last[1] - y0) < h * 0.5 && x0 >= last[0] && x0 - last[2] < h * 1.5) {
      last[1] = Math.min(last[1], y0); last[2] = Math.max(last[2], x1); last[3] = Math.max(last[3], y1);
    } else rects.push([x0, y0, x1, y1]);
  }
  return rects;
}
function pText(range, pg) {
  return $$('.tl span', pg).filter(s => range.intersectsNode(s)).map(s => {
    const tn = s.firstChild, t = s.textContent;
    return t.slice(tn === range.startContainer ? range.startOffset : 0, tn === range.endContainer ? range.endOffset : t.length);
  }).filter(Boolean).join(' ').replace(/(\w)- (\w)/g, '$1$2').replace(/\s+/g, ' ').trim();
}
function pAddHighlight(hl, color, withNote) {
  const n = hl.page, h = { id: 'h' + Date.now().toString(36), text: hl.text, rects: hl.rects, color, note: '', at: Date.now() / 1000 };
  pMarks(n).hl.push(h);
  (hl.more || []).forEach((m, i) => { pMarks(m.page).hl.push({ id: h.id + 'x' + i, text: m.text, rects: m.rects, color, note: '', at: h.at }); pSave(m.page); pRenderMarks(m.page); });
  pSave(n); getSelection()?.removeAllRanges(); hidePop(); pRenderMarks(n); refreshPMarks();
  if (withNote) { const mk = $(`[data-hmark="${h.id}"]`); if (mk) editHl(n, h.id, mk); }
  return h;
}
function pSentence(pg, range) {
  // 查词出处：取选中单词所在的那句话
  const spans = $$('.tl span', pg), i = spans.findIndex(s => range.intersectsNode(s));
  if (i < 0) return '';
  let a = i, b = i;
  while (a > 0 && i - a < 40 && !/[.!?]$/.test(spans[a - 1].textContent)) a--;
  while (b < spans.length - 1 && b - i < 40 && !/[.!?]$/.test(spans[b].textContent)) b++;
  return spans.slice(a, b + 1).map(s => s.textContent).join(' ').replace(/(\w)- (\w)/g, '$1$2').slice(0, 300);
}

/* ---------- 划句：翻译 / AI 解释 / 批注 ---------- */
async function transPop(text, at, hl) {
  const token = setPopToken(popToken + 1);
  const zh = LANG === 'zh';
  const short = text.length > 220 ? text.slice(0, 217) + '…' : text;
  pop.innerHTML = `<div class="tpop">
    <div class="head"><div class="tsrc">${esc(short)}</div><button class="x" title="${L('关闭', 'Close')} (Esc)">${icon('x')}</button></div>
    ${zh ? `<div class="trans"><div class="skel" style="width:90%"></div><div class="skel" style="width:70%"></div></div>` : ''}
    <div class="tfoot">${hl ? `<span class="hl-dots">${hlDots()}</span>` : ''}<span class="spacer"></span>
      ${hl ? `<button class="btn sm ghost" data-t="note">${icon('note')}${L('批注', 'Comment')}</button>` : ''}
      <button class="btn sm ghost" data-t="ai">${icon('spark')}${L('问 AI', 'Ask AI')}</button>
      <button class="btn sm ghost" data-t="copy" title="${L('复制原文', 'Copy the text')}">${icon('copy')}</button></div>
    <div class="tby"></div></div>`;
  pop.hidden = false; placePop(at);
  $('.x', pop).onclick = hidePop;
  if (hl) $$('[data-hl]', pop).forEach(b => b.onclick = () => pAddHighlight(hl, b.dataset.hl));
  $('[data-t="copy"]', pop).onclick = async () => { await copyText(text); toast(L('已复制', 'Copied')); };
  if (hl) $('[data-t="note"]', pop).onclick = () => pAddHighlight(hl, 'yellow', true);
  $('[data-t="ai"]', pop).onclick = () => pAskAbout(text, P.mode === 'sec' ? P.sec : hl && secAt(hl.page, hl.rects[0][1] + 2));
  if (!zh) return;
  try {
    const r = await api('translate', { method: 'POST', json: { q: text } });
    if (token !== popToken) return;
    $('.trans', pop).innerHTML = esc(r.text);
    $('.tby', pop).textContent = r.by;
  } catch (e) {
    if (token !== popToken) return;
    $('.trans', pop).innerHTML = `<span class="muted">${esc(e.message)}</span>`;
  }
  placePop(at);
}
// 论文里 mouseup 之后：短的英文词查词典，长的句子翻译
function paperSelection(sel, wordSpan, moved, detail) {
  if (P.pinMode) return;
  if (wordSpan && !moved && detail === 1 && (!sel || sel.isCollapsed)) {
    if (wordSpan.dataset.figref) return;                       // “Fig. 3”：点了是去看图
    const tn = wordSpan.firstChild, m = tn.data?.match(/[A-Za-z][A-Za-z'’-]*[A-Za-z]|[A-Za-z]/);
    if (!m) return;
    const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
    sel.removeAllRanges(); sel.addRange(r);
  }
  if (!sel || sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
  const pg = node?.closest('.ppage'), fw = !pg && node?.closest('.flow'); if (!pg && !fw) return;
  snapToWords(sel);
  const hl = pSelHighlight(range);
  const rect = range.getBoundingClientRect(), at = { x: rect.left, y: rect.bottom, top: rect.top };
  const text = hl?.full || sel.toString().replace(/\s+/g, ' ').trim();
  if (!text) return;
  const word = text.replace(/[‘’]/g, "'").replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
  if (word && /^[A-Za-z][A-Za-z'\- ]*$/.test(word) && word.split(' ').length <= 3 && word.length <= 40) {
    P.lastCtx = fw ? { page: hl?.page || P.cur, ctx: flowSentence(range) } : { page: +pg.dataset.n, ctx: pSentence(pg, range) };
    return lookup(word.replace(/'s$/i, ''), at, { hl });
  }
  transPop(text, at, hl);
}

/* ---------- 我的批注面板 ---------- */
function renderPMarks() {
  const el = $('#pmarks'); if (!el || !P) return;
  const items = [];
  Object.keys(P.marks).map(Number).sort((a, b) => a - b).forEach(n => {
    const m = P.marks[n];
    (m.hl || []).forEach(h => items.push({ n, kind: 'hl', y: h.rects[0][1], h }));
    (m.pins || []).forEach(p => items.push({ n, kind: 'pin', y: p.y, p }));
  });
  items.sort((a, b) => a.n - b.n || a.y - b.y);
  el.innerHTML = `
    <label class="field"><span>${L('论文备注', 'Paper note')} <small class="muted">${L('自动保存，也会显示在论文库里', 'Saved automatically; shown in the paper list')}</small></span>
      <textarea id="pNote" rows="4" placeholder="${L('为什么收藏这篇？读到哪了？和你的课题有什么关系？', 'Why you saved it, how far you got, how it relates to your work…')}">${esc(P.paper.note || '')}</textarea></label>
    <div class="row pfrow"><span class="muted small">${L('文件夹', 'Folder')}</span><select id="pMove"><option value="">${L('未归档', 'Unfiled')}</option>${P.folders.map(f => `<option value="${esc(f.id)}" ${f.id === P.paper.folder ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}<option value="__new">${L('+ 新建文件夹…', '+ New folder…')}</option></select>
      <span class="spacer"></span><button class="btn sm ghost" data-pm="info">${icon('edit')}${L('论文信息', 'Details')}</button></div>
    <h2>${L('论文上的批注', 'Notes on the paper')} <small class="muted">${items.length}</small><span class="spacer"></span>
      ${items.length || P.paper.note ? `<button class="btn sm ghost" data-pm="copy">${icon('copy')}${L('复制给 AI', 'Copy for AI')}</button>` : ''}</h2>
    ${items.length ? items.map(it => it.kind === 'hl' ? `<div class="hlitem c-${it.h.color}" data-n="${it.n}" data-hid="${esc(it.h.id)}">
        <div class="hl-top"><button class="pgtag" data-jump>${L(`第 ${it.n} 页`, `p.${it.n}`)}</button><span class="hl-text">${esc(it.h.text)}</span>
          <button class="ibtn" data-pm="delhl" title="${L('删除', 'Delete')}">${icon('trash')}</button></div>
        <textarea class="hl-note" rows="1" placeholder="${L('批注（可空）', 'Comment (optional)')}">${esc(it.h.note || '')}</textarea></div>`
      : `<div class="hlitem pinitem c-${it.p.color}" data-n="${it.n}" data-pid="${esc(it.p.id)}">
        <div class="hl-top"><button class="pgtag" data-jump>${icon('note')}${L(`第 ${it.n} 页`, `p.${it.n}`)}</button><span class="spacer"></span>
          <button class="ibtn" data-pm="delpin" title="${L('删除', 'Delete')}">${icon('trash')}</button></div>
        <textarea class="hl-note" rows="2" placeholder="${L('便签内容', 'Note')}">${esc(it.p.text || '')}</textarea></div>`).join('')
    : `<p class="muted small">${L('在论文上划一段文字：可以翻译、高亮、写批注。点顶部「便签」（或按 N）可以在论文任意位置贴一张便签。', 'Select text on the paper to translate, highlight or comment on it. Use “Note” at the top (or press N) to stick a note anywhere on the paper.')}</p>`}`;
  $$('#pmarks textarea.hl-note').forEach(t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; });
}
function onPMarksClick(e) {
  const it = e.target.closest('[data-n]');
  const b = e.target.closest('[data-pm]');
  if (b?.dataset.pm === 'copy') { pFlushNote(); return copyExport(`papers/${encodeURIComponent(P.id)}/export`, L('论文内容（含解读和批注）', 'the paper with its notes and marks')); }
  if (b?.dataset.pm === 'info') return paperDialog(P.paper, async () => { const r = await api('papers/' + encodeURIComponent(P.id)); P.paper = { ...P.paper, ...r }; $('.crumb b').textContent = r.title; });
  if (!it) return;
  const n = +it.dataset.n;
  if (e.target.closest('.hl-text')) return e.target.closest('.hl-text').classList.toggle('open');
  if (b?.dataset.pm === 'delhl') { P.marks[n].hl = P.marks[n].hl.filter(h => h.id !== it.dataset.hid); pSave(n); pRenderMarks(n); return renderPMarks(); }
  if (b?.dataset.pm === 'delpin') { P.marks[n].pins = P.marks[n].pins.filter(p => p.id !== it.dataset.pid); pSave(n); pRenderMarks(n); return renderPMarks(); }
  if (e.target.closest('[data-jump]')) {
    const h = it.dataset.hid ? P.marks[n].hl.find(x => x.id === it.dataset.hid) : null, p = it.dataset.pid ? P.marks[n].pins.find(x => x.id === it.dataset.pid) : null;
    pReveal(n, h ? (h.rects[0][1] + h.rects[0][3]) / 2 : p?.y, null, h ? (h.rects[0][0] + h.rects[0][2]) / 2 : p?.x);
    setTimeout(() => { const el = $(h ? `[data-hmark="${h.id}"]` : `[data-pin="${p?.id}"]`); if (el) { el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); } }, 500);
  }
}
let paperNoteTimer = 0;
function onPMarksInput(e) {
  if (e.target.id === 'pNote') {
    P.paper.note = e.target.value; clearTimeout(paperNoteTimer);
    const id = P.id, v = e.target.value;
    paperNoteTimer = setTimeout(() => api('papers/' + encodeURIComponent(id), { method: 'PUT', json: { note: v } }).catch(er => toast(er.message)), 700);
    return;
  }
  if (!e.target.classList.contains('hl-note')) return;
  e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 2 + 'px';
  const it = e.target.closest('[data-n]'), n = +it.dataset.n;
  const obj = it.dataset.hid ? P.marks[n].hl.find(h => h.id === it.dataset.hid) : P.marks[n].pins.find(p => p.id === it.dataset.pid);
  if (!obj) return;
  if (it.dataset.hid) obj.note = e.target.value; else obj.text = e.target.value;
  pSaveSoon(n);
}
async function onPMarksChange(e) {
  if (e.target.classList.contains('hl-note')) { pFlushNote(); const n = +e.target.closest('[data-n]').dataset.n; return pRenderMarks(n); }
  if (e.target.id !== 'pMove') return;
  let to = e.target.value || null;
  if (to === '__new') {
    const name = prompt(L('新文件夹名称', 'New folder name'));
    if (!name?.trim()) { e.target.value = P.paper.folder || ''; return; }
    try { const f = await api('folders', { method: 'POST', json: { name } }); P.folders.push(f); to = f.id; } catch (er) { return toast(er.message); }
  }
  try { await api('papers/' + encodeURIComponent(P.id), { method: 'PUT', json: { folder: to } }); } catch (er) { return toast(er.message); }
  P.paper.folder = to; renderPMarks();
  toast(to ? L(`已移到「${P.folders.find(f => f.id === to)?.name}」`, `Moved to “${P.folders.find(f => f.id === to)?.name}”`) : L('已移出文件夹', 'Moved out of the folder'));
}

export { pMarks, pEmpty, pSave, pFlushNote, pSaveSoon, updatePCount, pRenderMarks, setPinMode, pageXY, onPageClick, noteEditor, atOf, editHl, editPin, refreshPMarks, pSelHighlight, pText, pAddHighlight, pSentence, transPop, paperSelection, renderPMarks, onPMarksClick, paperNoteTimer, onPMarksInput, onPMarksChange };
