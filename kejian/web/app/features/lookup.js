/* 划词查词弹窗 */
import { toast } from '../core/api.js';
import { L, LANG, hasCJK } from '../core/i18n.js';
import { autoSpeak, speak } from '../core/speech.js';
import { $, $$, esc, icon } from '../core/util.js';
import { courseMeaning, fetchDict, srcEntry } from './dict.js';
import { paperSelection } from './paper-marks.js';
import { isPhone } from './phone-ui.js';
import { addHighlight, hlDots, selHighlight, showHlPop, tlText } from './qa.js';
import { addWord, enDef, findWord, inVocab, meaningOf, removeWord } from './vocab-data.js';
import { P } from '../views/paper.js';
import { QZ } from '../views/quiz.js';
import { R } from '../views/reader.js';
import { renderVocab } from '../views/reader-vocab.js';

/* ================================================================ 查词弹窗 */
const pop = $('#pop');
let popToken = 0;
function placePop(at) {
  if (isPhone()) {                                   // 手机：贴着屏幕底部；被点的词在下半屏就贴顶部，不挡住它
    const low = at.y > innerHeight - pop.offsetHeight - 24;
    pop.style.left = '8px';
    pop.style.top = low ? 'calc(8px + env(safe-area-inset-top))' : 'auto';
    pop.style.bottom = low ? 'auto' : 'calc(8px + env(safe-area-inset-bottom))';
    return;
  }
  pop.style.bottom = '';
  const pw = pop.offsetWidth, ph = pop.offsetHeight, m = 12;
  const x = Math.min(Math.max(m, at.x - 20), innerWidth - pw - m);
  let y = at.y + 10;
  if (y + ph > innerHeight - m) y = Math.max(m, at.top - ph - 10);
  pop.style.left = x + 'px'; pop.style.top = y + 'px';
}
function hidePop() { pop.hidden = true; popToken++; }
const popHead = w => `<div class="head"><div class="word">${esc(w)}</div><button class="speak" title="${L('英式发音', 'British pronunciation')}">${icon('speak')}</button><button class="x" title="${L('关闭', 'Close')} (Esc)">${icon('x')}</button></div>`;
async function lookup(q, at, extra = {}) {
  const token = ++popToken;
  const course = courseMeaning(q);
  pop.innerHTML = popHead(q) + (course ? `<div class="course"><small>${L('本课释义', 'In this course')}</small>${esc(course)}</div>` : '') +
    `<div class="skel" style="width:70%"></div><div class="skel" style="width:90%"></div>`;
  pop.hidden = false; placePop(at); wirePop(q, null);
  if (autoSpeak) speak(q);
  const d = await fetchDict(q);
  if (token !== popToken) return;
  const word = d.word || q;
  const zh = (d.zh || []).slice(0, 4), web = (d.web || []).filter(w => !zh.join('').includes(w)).slice(0, 5);
  const en = (d.en || []).slice(0, 3);
  // 两种释义都存：中文 m、英文 d（课件术语表里的释义按语言放进对应字段）
  const zhMean = (hasCJK(course) ? course : '') || zh[0] || web[0] || '';
  const enMean = (course && !hasCJK(course) ? course : '') || enDef(d);
  const mine = findWord(word) || findWord(q);
  const myMean = mine ? meaningOf(mine) : '';
  const body = LANG === 'en'
    ? (en.length ? `<ul class="defs en">${en.map(z => `<li>${esc(z)}</li>`).join('')}</ul>` : '') +
      (d.example ? `<div class="ee">“${esc(d.example)}”</div>` : '') +
      (!en.length && !course ? `<div class="loading">No English definition found (maybe a network problem).</div>` : '')
    : (zh.length ? `<ul class="defs">${zh.map(z => `<li>${esc(z)}</li>`).join('')}</ul>` : '') +
      (web.length ? `<div class="web">${web.map(w => `<span>${esc(w)}</span>`).join('')}</div>` : '') +
      (d.en?.[0] ? `<div class="ee">${esc(d.en[0])}</div>` : '') +
      (!zh.length && !web.length && !course && !d.en?.length ? `<div class="loading">没有查到释义（可能是网络问题）。</div>` : '');
  pop.innerHTML = popHead(word) +
    (d.uk ? `<div class="phon"><span class="tag">${L('英', 'UK')}</span>/${esc(d.uk)}/</div>` : '') +
    (course ? `<div class="course"><small>${L('本课释义', 'In this course')}</small>${esc(course)}</div>` : '') +
    (myMean && myMean !== course ? `<div class="course mine"><small>${L('我的单词本', 'My word book')}</small>${esc(myMean)}</div>` : '') +
    body +
    (extra.hl ? `<div class="hlrow"><span>${L('高亮', 'Highlight')}</span>${hlDots()}</div>` : '') +
    `<div class="foot"><span>${d.offline ? L('离线词典', 'Offline dictionary') : d.fallback ? L('备用词典', 'Backup dictionary') : L('有道词典', 'Youdao')}${LANG === 'en' && (d.enTried || d.fallback) ? ' + Free Dictionary' : ''} · ${L('英式发音', 'UK audio')}</span>
      ${mine ? `<button class="ibtn unsave" title="${L('移出单词本', 'Remove from word book')}">${icon('trash')}</button>` : ''}
      <button class="save ${mine ? 'on' : ''}">${icon('star')}<span>${mine ? L('已收藏', 'Saved') : L('收藏', 'Save')}</span></button></div>`;
  placePop(at);
  wirePop(mine?.w || word, { w: word, uk: d.uk, m: zhMean, d: enMean, ...srcEntry(word) }, extra);
}
function wirePop(word, entry, extra = {}) {
  $('.speak', pop).onclick = () => speak(word);
  $('.x', pop).onclick = hidePop;
  if (extra.hl) $$('[data-hl]', pop).forEach(b => b.onclick = () => addHighlight(extra.hl, b.dataset.hl));
  const s = $('.save', pop);
  if (s && entry) s.onclick = async () => {
    const was = inVocab(word);
    try { await addWord(entry); } catch (e) { return toast(e.message); }
    s.classList.add('on'); $('span', s).textContent = L('已收藏', 'Saved');
    if (R?.tab === 'vocab') renderVocab();
    toast(was ? L('已在单词本里，记下了这个出处', 'Already saved; this source was added') : L('已加入单词本', 'Added to word book'), { label: L('打开单词本', 'Open word book'), fn: () => { location.hash = `#/vocab?q=${encodeURIComponent(word)}`; } });
  };
  const u = $('.unsave', pop);
  if (u) u.onclick = async () => {
    try { await removeWord(word); } catch (e) { return toast(e.message); }
    hidePop(); if (R?.tab === 'vocab') renderVocab();
    toast(L('已移出单词本', 'Removed from word book'));
  };
}

/* ---------- 划词：拖选 / 双击 / 在课件上单击一个词 ---------- */
function snapToWords(sel) {
  const r = sel.getRangeAt(0).cloneRange();
  const isL = c => /[A-Za-z'’-]/.test(c || '');
  let { startContainer: sc, startOffset: so, endContainer: ec, endOffset: eo } = r;
  if (sc.nodeType === 3) {
    while (so < sc.data.length && /\s/.test(sc.data[so])) so++;
    while (so > 0 && isL(sc.data[so - 1]) && isL(sc.data[so])) so--;
  }
  if (ec.nodeType === 3) {
    while (eo > 0 && /\s/.test(ec.data[eo - 1])) eo--;
    while (eo < ec.data.length && isL(ec.data[eo - 1]) && isL(ec.data[eo])) eo++;
  }
  try { r.setStart(sc, so); r.setEnd(ec, eo); if (!r.collapsed) { sel.removeAllRanges(); sel.addRange(r); } } catch {}
}
let downAt = null;
document.addEventListener('mousedown', e => { downAt = { x: e.clientX, y: e.clientY }; if (!pop.hidden && !e.target.closest('.pop')) hidePop(); });
document.addEventListener('mouseup', e => {
  if ((!R && !QZ && !P) || R?.editing || P?.pinMode || e.target.closest('.pop, .dball, .tools, .strip, .tabs, .nav, .topnav, [data-say], [data-act], button, input, textarea, select, dialog, a, aside.panel')) return;
  const moved = downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4;
  const wordSpan = e.target.closest('.tl span, .flow .fw');
  const detail = e.detail;
  setTimeout(() => {
    const sel = getSelection();
    if (P) return paperSelection(sel, wordSpan, moved, detail);
    if (wordSpan && !moved && detail === 1 && (!sel || sel.isCollapsed)) {
      const tn = wordSpan.firstChild;
      const m = tn.data.match(/[A-Za-z][A-Za-z'’-]*[A-Za-z]|[A-Za-z]/);
      if (!m) return;
      const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
      sel.removeAllRanges(); sel.addRange(r);
    }
    if (!sel || sel.isCollapsed) return;
    snapToWords(sel);
    const range = sel.getRangeAt(0);
    const hl = selHighlight(range);
    const rect = range.getBoundingClientRect();
    const at = { x: rect.left, y: rect.bottom, top: rect.top };
    const inTl = $('#tl')?.contains(range.commonAncestorContainer);
    let q = (inTl ? tlText(range) : sel.toString()).replace(/[‘’]/g, "'").replace(/\s+/g, ' ').replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '').trim();
    if (!q || /[一-鿿]/.test(q) || q.length > 60 || q.split(' ').length > 6) { if (hl) showHlPop(hl, at); return; }
    q = q.replace(/'s$/i, '');
    lookup(q, at, { hl });
  }, 10);
});

export function setPopToken(v) { return (popToken = v); }
export { pop, popToken, placePop, hidePop, popHead, lookup, wirePop, snapToWords, downAt };
