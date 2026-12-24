/* 课件阅读器：幻灯片、缩略图、讲解、标注 */
import { quizLine } from '../components/quiz-text.js';
import { api, ask, pollJob, toast } from '../core/api.js';
import { L, LANG, hasCJK, langBtnHTML, pl } from '../core/i18n.js';
import { switchLang } from '../core/lang.js';
import { backChip, setBack } from '../core/back.js';
import { arrive, replaceHash, setCleanup } from '../core/nav.js';
import { APP, brandHTML, toggleTheme } from '../core/prefs.js';
import { R, on, setR } from '../core/state.js';
import { replay } from '../core/motion.js';
import { setupAutoSpeak } from '../core/speech.js';
import { $, $$, esc, icon, pad2, pad3, store } from '../core/util.js';
import { openWebWizard } from '../features/ai-tasks.js';
import { hasGuide, onDocClick, renderDoc } from '../features/deck-guide.js';
import { hidePop, lookup } from '../features/lookup.js';
import { phoneDialog } from '../features/phone-connect.js';
import { addsHTML, addsOf, noteEmpty } from '../features/note-adds.js';
import { commonItems, isPhone, pagesSheet, setupSlim, setupZoom, sheet } from '../features/phone-ui.js';
import { flushNote, onMarksChange, onMarksClick, onMarksInput, qaLoad, qaSection, renderHl, renderMarks, setupSplit, setupTabs, showTab, toggleStar } from '../features/qa.js';
import { loadVocab, shortTitle } from '../features/vocab-data.js';
import { getCourses } from '../features/library-dialogs.js';
import { flushReading, loadReading, posOf, track } from '../features/reading-log.js';
import { deckWords, renderVocab, updateCount } from './reader-vocab.js';
import { openSettings } from '../features/ai-settings.js';

/* ================================================================ 阅读器 */

async function openReader(id, page) {
  const here = arrive();
  document.body.classList.add('reading');
  const app = $('#app');
  app.innerHTML = `<header class="bar">${brandHTML()}<div class="crumb"><span class="muted">/</span><b>…</b></div></header>`;
  let deck, marks = {}, courses = [], read = {};
  try {
    [deck, marks, courses, read] = await Promise.all([api('decks/' + encodeURIComponent(id)), api(`decks/${encodeURIComponent(id)}/marks`).catch(() => ({})),
      getCourses().catch(() => []), loadReading(), loadVocab().catch(() => [])]);
  } catch (e) { if (here()) app.innerHTML += `<main class="lib"><p>${esc(e.message)}</p><a class="btn" href="#/">${L('返回课程', 'Back to courses')}</a></main>`; return; }
  if (!here()) return;
  if (deck.type === 'paper') { location.replace(`#/paper/${encodeURIComponent(id)}${page ? '/' + page : ''}`); return; }
  const words = await fetch(deck.base + 'words.json').then(r => r.json()).catch(() => []);
  if (!here()) return;
  const N = deck.pages.length;
  const course = courses.find(c => c.id === deck.course);
  const want = page || posOf(id, read[id])?.page || 0;
  const startDoc = typeof want === 'string' ? want : (!want && deck.guide?.intro ? 'intro' : null);   // 第一次打开、有导读：先看导读
  setR({ id, deck, words, N, cur: Math.min(Math.max(1, typeof want === 'number' ? want : 1), N), notes: deck.notes || {}, marks: marks || {},
        editing: false, busy: new Set(), job: null, stopPoll: null, settings: null, tab: store.get('reader.tab', 'notes'), noteTimer: null,
        guide: deck.guide || {}, doc: null, next: null, guideJob: null, stopGuide: null,
        go, fit: fitText, refresh: refreshInDeck });
  if (deck.example && R.tab === 'marks') R.tab = 'notes';
  qaLoad('deck', id);
  loadPageQs(id);
  api('settings').then(x => { if (R && R.id === id) { R.settings = x; renderNotes(); } }).catch(() => {});
  document.title = deck.title + ' · ' + APP();

  app.innerHTML = `
    <header class="bar">${brandHTML()}<a class="mback" href="${course ? `#/course/${encodeURIComponent(course.id)}` : '#/'}" aria-label="${L('返回', 'Back')}">${icon('left')}</a>
      <div class="crumb"><span class="muted">/</span>${course ? `<a href="#/course/${encodeURIComponent(course.id)}" class="ccrumb" style="--cc:${esc(course.color)}">${esc(course.name)}</a><span class="muted">/</span>` : ''}<b title="${esc(deck.title)}">${esc(deck.title)}</b></div>
      <div class="progress"><i id="bar"></i></div>
      <div class="tools">
        ${backChip()}
        ${deck.example ? '' : `<button class="chip-btn" id="starBtn" title="${L('标为重点页（S）', 'Mark as key page (S)')}">${icon('star')}<span class="lbl">${L('重点', 'Key page')}</span></button>`}
        ${deck.example ? '' : `<button class="chip-btn" id="genAll" title="${L('为还没有讲解的页面批量生成', 'Generate notes for pages without them')}">${icon('spark')}<span class="lbl">${L('AI 讲解', 'AI notes')}</span></button>`}
        <button class="chip-btn" id="autoSpeak" title="${L('划词后自动播放英式发音', 'Play British pronunciation after selecting a word')}">${icon('speak')}<span class="lbl">${L('自动发音', 'Auto-speak')}</span></button>
        ${langBtnHTML()}
        <button class="chip-btn" id="phoneBtn" title="${L('在手机上看这份课件', 'Open this deck on your phone')}">${icon('phone')}</button>
        <button class="chip-btn" id="setBtn" title="${L('AI 设置', 'AI settings')}">${icon('gear')}</button>
        <button class="chip-btn" id="themeBtn" title="${L('切换深浅色', 'Light / dark')}">${icon('moon')}</button>
      </div>
    </header>
    <main class="reader" id="reader">
      <section class="left">
        <div class="stage">
          <button class="nav prev" id="prev" aria-label="${L('上一页', 'Previous page')}">${icon('left')}</button>
          <div class="slide" id="slide"><img id="slideImg" alt=""><div class="hl" id="hl"></div><div class="tl" id="tl"></div></div>
          <button class="nav next" id="next" aria-label="${L('下一页', 'Next page')}">${icon('right')}</button>
        </div>
        <article class="docpage" id="docpage" hidden></article>
        <nav class="strip" id="strip"></nav>
      </section>
      <div class="split" id="split" title="${L('拖动调整宽度', 'Drag to resize')}"></div>
      <aside class="panel">
        <div class="tabs">
          <button data-tab="notes">${L('本页讲解', 'Notes')}</button>
          ${deck.example ? '' : `<button data-tab="marks">${L('我的标注', 'My marks')}<span class="count" id="mcount">0</span></button>`}
          <button data-tab="vocab">${L('本课生词', 'Words')}<span class="count" id="vcount">0</span></button>
        </div>
        <div id="jobbar"></div>
        <div class="pane" id="notes"></div>
        <div class="pane" id="marks" hidden></div>
        <div class="pane" id="vocab" hidden></div>
      </aside>
      <nav class="mpager" aria-label="${L('翻页', 'Pages')}">
        <button class="btn sm" id="mPrev" aria-label="${L('上一页', 'Previous page')}">${icon('left')}</button>
        <button class="mnum" id="mNum" aria-live="polite" title="${L('全部页面', 'All pages')}"></button>
        <button class="btn sm" id="mNext" aria-label="${L('下一页', 'Next page')}">${icon('right')}</button>
        <button class="btn sm mx" id="mAsk" aria-label="${L('就这一页问 AI', 'Ask the AI about this slide')}">${icon('spark')}</button>
        <button class="btn sm mx" id="mMore" aria-label="${L('更多', 'More')}">${icon('dots')}</button>
      </nav>
    </main>`;

  const docBtn = (k, t, en) => `<button class="doc-th" data-doc="${k}" title="${t}"><span>${t}</span>${t === en ? '' : `<small>${en}</small>`}</button>`;
  $('#strip').innerHTML = docBtn('intro', L('导读', 'Overview'), 'Overview') + deck.pages.map(p => `<button data-n="${p.n}" title="${esc(p.title)}"><img loading="lazy" src="${deck.base}thumbs/${pad3(p.n)}.jpg" alt="" style="aspect-ratio:${p.w}/${p.h}"><em>${p.n}</em><i class="st">${icon('star')}</i></button>`).join('') + docBtn('summary', L('总结', 'Summary'), 'Summary');
  $('#strip').onclick = e => { const b = e.target.closest('button'); if (b) { b.dataset.doc ? showDoc(b.dataset.doc) : go(+b.dataset.n); pagesSheet(false); } };
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  $('#mPrev').onclick = () => step(-1);
  $('#mNext').onclick = () => step(1);
  $('#mNum').onclick = () => pagesSheet();
  $('#mAsk').onclick = () => { if (R.doc) return sheetMore(); showTab('notes'); const q = $('#qa .qa-ask textarea'); (q || $('#notes').lastElementChild)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); q?.focus({ preventScroll: true }); };
  const sheetMore = () => sheet(deck.title, [
    !deck.example && !R.doc && { icon: 'star', label: R.marks[R.cur]?.star ? L('取消重点', 'Unmark key page') : L('标为重点页', 'Mark as key page'), on: !!R.marks[R.cur]?.star, fn: toggleStar },
    !deck.example && !R.doc && R.notes[R.cur] && { icon: 'edit', label: L('编辑这一页的讲解', 'Edit these notes'), fn: () => { showTab('notes'); R.editing = true; renderNotes(); } },
    { icon: 'book', label: L('导读', 'Overview'), fn: () => showDoc('intro') }, { icon: 'bulb', label: L('总结', 'Summary'), fn: () => showDoc('summary') },
    !deck.example && { icon: 'spark', label: L('为缺的页写 AI 讲解', 'Write missing notes'), fn: () => generate('missing') }, ...commonItems()]);
  $('#mMore').onclick = sheetMore;
  $('#phoneBtn').onclick = phoneDialog;
  const zoom = setupZoom($('.stage'), $('#slide'));
  $('#docpage').addEventListener('click', onDocClick);
  $$('#reader .pane').forEach(p => setupSlim($('#reader'), p));
  setupSwipe($('#slide'), () => zoom.zoomed()); setupSwipe($('#notes'), () => !isPhone());
  $('#setBtn').onclick = openSettings;
  $('#themeBtn').onclick = toggleTheme;
  $('#langBtn').onclick = () => switchLang();
  $('#genAll') && ($('#genAll').onclick = () => generate('missing'));
  $('#starBtn') && ($('#starBtn').onclick = toggleStar);
  setupAutoSpeak();
  setupTabs();
  setupSplit();
  updateCount();
  $('#notes').addEventListener('click', onNotesClick);
  $('#marks').addEventListener('click', onMarksClick);
  $('#marks').addEventListener('input', onMarksInput);
  $('#marks').addEventListener('change', onMarksChange);

  const ro = new ResizeObserver(() => fitText());
  ro.observe($('#slide'));
  const onKey = e => {
    if (e.target.closest('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') return hidePop();
    if (['ArrowRight', 'PageDown'].includes(e.key) || (e.key === ' ' && !e.shiftKey && !R.doc)) { e.preventDefault(); step(1); }
    else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); step(-1); }
    else if (e.key === 'Home') go(1); else if (e.key === 'End') go(R.N);
    else if (e.key.toLowerCase() === 's' && !R.deck.example && !R.doc) toggleStar();
  };
  document.addEventListener('keydown', onKey);
  setCleanup(() => { flushNote(); flushReading(); ro.disconnect(); document.removeEventListener('keydown', onKey); zoom.destroy(); R?.stopPoll?.(); R?.stopGuide?.(); setR(null); });

  if (startDoc) showDoc(startDoc, true); else go(R.cur, true);
  showTab(R.tab);
  refreshInDeck();
  document.fonts?.ready.then(() => fitText());
  if (deck.jobs?.length) watchJob(deck.jobs[0]);
}

// 别处改了讲解、标注或单词本：把相应的部分重画（见 core/state.js）
on('notes', () => { if (!R) return; if (!R.editing) renderNotes(); updateStrip(); });
on('strip', () => updateStrip());
on('words', () => { if (!R) return; updateCount(); if (R.tab === 'vocab') renderVocab(); });

function go(n, first) {
  if (!R) return;
  n = Math.max(1, Math.min(R.N, n));
  const fromDoc = R.doc;
  if (fromDoc) { R.doc = null; $('#reader').classList.toggle('doc-mode', false); $('#docpage').hidden = true; }
  const changed = n !== R.cur || first || !!fromDoc, dir = fromDoc ? (fromDoc === 'intro' ? 1 : -1) : n - R.cur;
  if (changed) flushNote();
  R.cur = n; R.editing = false;
  const { deck } = R;
  const pg = deck.pages[n - 1] || deck.pages[0];          // 每页按自己的宽高比显示（混合横竖页也不变形）
  $('#slide').style.aspectRatio = `${pg.w} / ${pg.h}`;
  $('#slide').style.setProperty('--ar', (pg.w / pg.h).toFixed(5));
  $('#slideImg').src = `${deck.base}pages/${pad3(n)}.jpg`;
  buildTextLayer(n);
  renderHl();
  renderNotes();
  if (R.tab === 'marks') renderMarks();
  if (R.tab === 'vocab') renderVocab();
  $('#bar').style.width = (n / R.N * 100) + '%';
  $('#prev').disabled = $('#mPrev').disabled = false; $('#next').disabled = $('#mNext').disabled = false;   // 第 1 页之前是导读，最后一页之后是总结
  $('#mNum').textContent = `${n} / ${R.N}`;
  if (changed && !first) {
    replay($('#slide'), dir > 0 ? 'turn-next' : 'turn-prev');   // 往翻页方向滑入
    replay($('#notes'), 'swap');
    $('#notes').scrollTop = 0; $('#reader').classList.toggle('slim', false);                         // 新的一页从讲解开头读
    const top = $('#slide').getBoundingClientRect().top;  // 手机上讲解读到一半翻页：回到幻灯片
    if (matchMedia('(max-width: 900px)').matches && top < 0) $('#slide').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  updateStrip();
  if (changed) $(`#strip [data-n="${n}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: first ? 'auto' : 'smooth' });
  track(R.id, n, R.N);
  const h = `#/deck/${encodeURIComponent(R.id)}/${n}`;
  replaceHash(h);
  hidePop();
  if (n < R.N) new Image().src = `${deck.base}pages/${pad3(n + 1)}.jpg`;
}

/* 上一页 / 下一页：第 1 页往前是导读，最后一页往后是总结 */
function step(d) {
  if (!R) return;
  if (R.doc === 'intro') return d > 0 ? go(1) : undefined;
  if (R.doc === 'summary') return d < 0 ? go(R.N) : undefined;
  const n = R.cur + d;
  if (n < 1) return showDoc('intro');
  if (n > R.N) return showDoc('summary');
  go(n);
}

/* 导读页 / 总结页：占满阅读区（隐藏右侧讲解栏），排版好的文字页 */
function showDoc(kind, first) {
  if (!R) return;
  const was = R.doc;
  if (!was) flushNote();
  R.doc = kind; R.editing = false;
  $('#reader').classList.add('doc-mode');
  const el = $('#docpage'); el.hidden = false;
  renderDoc();
  if (was !== kind) { el.scrollTop = 0; if (!first) replay(el, kind === 'intro' ? 'turn-prev' : 'turn-next'); }
  $('#bar').style.width = kind === 'intro' ? '0%' : '100%';
  $('#prev').disabled = $('#mPrev').disabled = kind === 'intro';
  $('#next').disabled = $('#mNext').disabled = kind === 'summary';
  $('#mNum').textContent = kind === 'intro' ? L('导读', 'Overview') : L('总结', 'Summary');
  updateStrip();
  $(`#strip [data-doc="${kind}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: first ? 'auto' : 'smooth' });
  track(R.id, kind, R.N);
  const h = `#/deck/${encodeURIComponent(R.id)}/${kind}`;
  replaceHash(h);
  hidePop();
  if (matchMedia('(max-width: 900px)').matches) window.scrollTo({ top: 0 });
}

/* 手机 / 平板：在幻灯片上左右滑动翻页（只认手指，鼠标拖动仍然是选字） */
function setupSwipe(el, skip = () => false) {
  let x0 = null, y0 = 0, t0 = 0;
  el.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && e.isPrimary) { x0 = e.clientX; y0 = e.clientY; t0 = Date.now(); } });
  el.addEventListener('pointercancel', () => { x0 = null; });
  el.addEventListener('pointerup', e => {
    if (x0 === null || e.pointerType !== 'touch') return;
    const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - t0 > 800) return;
    if (skip() || e.target.closest?.('input, textarea, .tbl, table, pre')) return;
    if (String(getSelection() || '').trim()) return;     // 在选字，不是翻页
    step(dx < 0 ? 1 : -1);
  });
}

function updateStrip() {
  if (!R) return;
  $$('#strip button').forEach(b => {
    if (b.dataset.doc) { b.classList.toggle('on', R.doc === b.dataset.doc); b.classList.toggle('has', hasGuide()); return; }
    const n = +b.dataset.n, m = R.marks[n];
    b.classList.toggle('on', n === R.cur && !R.doc);
    b.classList.toggle('has', !!R.notes[n]);
    b.classList.toggle('busy', R.busy.has(n));
    b.classList.toggle('star', !!m?.star);
    b.classList.toggle('mk', !!m && !m.star);
    const nq = R.qs?.[n]?.length || 0;
    b.classList.toggle('hasq', !!nq);
    b.querySelector('em').dataset.q = nq ? L(` · ${nq}题`, ` · ${nq}Q`) : '';
  });
  const missing = R.N - Object.keys(R.notes).filter(k => R.notes[k]).length;
  const g = $('#genAll');
  if (g) $('.lbl', g).textContent = missing ? L(`AI 讲解（缺 ${missing} 页）`, `AI notes (${missing} missing)`) : L('AI 讲解', 'AI notes');
  const sb = $('#starBtn');
  if (sb) sb.setAttribute('aria-pressed', !!R.marks[R.cur]?.star);
}

/* ---------- 透明文字层：每个单词单独定位，划词高亮与原文重合 ---------- */
function buildTextLayer(n) {
  const tl = $('#tl'); tl.innerHTML = '';
  const page = R.deck.pages[n - 1], W = page.w, H = page.h;
  const frag = document.createDocumentFragment();
  (R.words[n - 1] || []).forEach(([x0, y0, x1, y1, text], i) => {
    const word = text.replace(/\s+$/, '');
    if (!word) return;
    const h = y1 - y0, fs = h * 0.86;
    const s = document.createElement('span');
    s.textContent = word;
    s.style.left = (x0 / W * 100) + '%';
    s.style.top = (y0 / H * 100) + '%';
    s.style.height = (h / H * 100) + '%';
    s.style.fontSize = (fs / W * 100) + 'cqw';
    s.style.lineHeight = h / fs;
    s.dataset.w = (x1 - x0) / W;
    s.dataset.i = i;
    frag.appendChild(s);
    // 单词之间的空格 / 换行放在 span 外：看不见，但复制和查词时会保留
    frag.appendChild(document.createTextNode(text.endsWith(' ') ? ' ' : '\n'));
  });
  tl.appendChild(frag);
  fitText();
  markKnown(n);
}

// 单词本里的词（不管在哪收藏的）出现在本课件的哪些页
async function refreshInDeck() {
  if (!R) return;
  const id = R.id;
  try {
    const r = await api(`decks/${encodeURIComponent(id)}/vocab`);
    if (!R || R.id !== id) return;
    R.inDeck = r.words; markKnown(R.cur); updateCount();
    if (R.tab === 'vocab') renderVocab();
  } catch {}
}
// 课件上的生词加一条淡淡的下划线：单击就能查到“我的单词本”释义
function markKnown(n) {
  if (!R || store.get('markWords', true) === false) return;
  const spans = $$('#tl span'); if (!spans.length) return;
  spans.forEach(s => s.classList.remove('kw'));
  const norm = s => s.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  const toks = spans.map(s => norm(s.textContent));
  const list = new Set([...(R.inDeck || []).filter(x => x.pages.includes(n)).map(x => x.w),
    ...deckWords().filter(x => x.pages.includes(n)).map(x => x.v.w)]);
  for (const w of list) {
    const parts = w.toLowerCase().split(/\s+/).map(norm).filter(Boolean);
    if (!parts.length) continue;
    const eq = (t, p, last) => t === p || (last && p.length > 3 && t.startsWith(p) && t.length - p.length <= 3);
    for (let i = 0; i + parts.length <= toks.length; i++) {
      if (parts.every((p, k) => eq(toks[i + k], p, k === parts.length - 1)))
        for (let k = 0; k < parts.length; k++) spans[i + k].classList.add('kw');
    }
  }
}

function fitText() {
  const slide = $('#slide'); if (!slide || !R) return;
  const cw = slide.clientWidth; if (!cw) return;
  for (const s of $$('#tl span')) {
    s.style.transform = '';
    const natural = s.offsetWidth;
    if (natural > 0) s.style.transform = `scaleX(${(s.dataset.w * cw) / natural})`;
  }
}

/* ---------- 讲解面板 ---------- */
function renderNotes() {
  const el = $('#notes'); if (!el || !R) return;
  const typing = document.activeElement;                      // 正在提问框里打字：重画完把光标放回原处
  if (typing?.id === 'qaIn') { const at = [typing.selectionStart, typing.selectionEnd]; queueMicrotask(() => { const t = $('#qaIn'); if (t && t !== document.activeElement) { t.focus({ preventScroll: true }); t.setSelectionRange(...at); } }); }
  const n = R.cur, d = R.notes[n], page = R.deck.pages[n - 1];
  const nq = R.qs?.[n]?.length || 0;
  const head = `<div class="kicker"><span class="num">${pad2(n)}</span><span class="of">/ ${R.N}</span>
    ${nq && !R.editing ? `<button class="kq" data-act="toqs" title="${L('跳到本页的题目', 'Jump to the questions on this slide')}">${icon('check')}${L(`${nq} 道题`, pl(nq, 'question'))}</button>` : ''}
    ${d && !R.deck.example && !R.editing ? `<span class="acts">
      <button class="ibtn" data-act="edit" title="${L('编辑讲解', 'Edit notes')}">${icon('edit')}</button>
      <button class="ibtn" data-act="regen" title="${L('用 AI 重新生成本页', 'Regenerate this page with AI')}">${icon('redo')}</button></span>` : ''}</div>`;
  if (R.editing) {
    el.innerHTML = head + `<div class="editor"><h2>${L('编辑讲解', 'Edit notes')}</h2>
      <textarea id="edText" spellcheck="false">${esc(noteToText(d || { t: page.title, s: '', p: [], k: [], tip: '' }))}</textarea>
      <div class="help">${L(`格式：<code># 标题</code> <code>&gt; 一句话核心</code> <code>- 要点</code> <code>  - 子要点</code>，
        <code>## 术语</code> 下每行 <code>- 英文 | 中文 | 补充</code>，<code>## 提示</code> 下写考点。`, `Format: <code># Title</code> <code>&gt; one-line gist</code> <code>- point</code> <code>  - sub-point</code>;
        under <code>## Terms</code> one per line <code>- term | meaning | note</code>; under <code>## Tip</code> the exam tip.`)}${addsOf(d).length ? `<br>${L('从追问并进来的补充不在这里，保存后还在；要改就点它旁边的铅笔。', 'Additions from your questions are not shown here and stay as they are. Edit them with the pencil beside each one.')}` : ''}</div>
      <div class="row">${d ? `<button class="btn ghost danger" data-act="delnote">${L('删除讲解', 'Delete notes')}</button><span class="spacer"></span>` : ''}
        <button class="btn" data-act="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" data-act="save">${L('保存', 'Save')}</button></div></div>`;
    $('#edText').focus();
    return;
  }
  if (R.busy.has(n) && !d) {
    el.innerHTML = head + `<div class="skel h"></div><div class="skel" style="width:90%"></div><div class="skel" style="width:75%"></div>
      <div class="skel" style="width:82%"></div><div class="skel" style="width:60%"></div><p class="muted" style="margin-top:24px">${L('AI 正在阅读这一页…', 'The AI is reading this page…')}</p>`;
    return;
  }
  if (!d) {
    el.innerHTML = head + `<div class="empty">
      <div class="art">${icon('book')}</div>
      <h3>${L('这一页还没有讲解', 'No notes for this page yet')}</h3>
      <p>${esc(page.title || '')}</p>
      ${R.deck.example ? `<p>${L('示例课件是只读的。', 'The sample deck is read-only.')}</p>` : `<div class="row">
        <button class="btn primary" data-act="gen">${icon('spark')}${isWeb() ? L('用 AI 写讲解', 'Write notes with AI') : L('AI 生成本页讲解', 'Generate notes for this page')}</button>
        ${isWeb() ? '' : `<button class="btn" data-act="genall">${L('为所有缺讲解的页面生成', 'Generate for all pages without notes')}</button>`}
        <button class="btn ghost" data-act="edit">${icon('edit')}${L('自己写', 'Write my own')}</button></div>
      <div class="hint">${isWeb() ? L('没有 API Key 也行：用你的 ChatGPT / Claude 网页账号，复制粘贴即可。也可以在 <a data-act="settings">AI 设置</a> 里修改。', 'No API key needed: copy and paste with your ChatGPT / Claude account. You can change this in <a data-act="settings">AI settings</a>.')
        : L('用哪个 AI、什么语言，可以在 <a data-act="settings">AI 设置</a> 里修改。', 'Change the AI or the language in <a data-act="settings">AI settings</a>.')}</div>`}</div>` + pageQsHTML() + qaSection();
    return;
  }
  const points = (d.p || []).map(p => {
    const sub = /^[　\s]*•/.test(p);
    return `<li class="${sub ? 'sub' : ''}">${esc(p.replace(/^[　\s]*•\s*/, ''))}</li>`;
  }).join('');
  const terms = (d.k || []).map(([en, zh, note]) => `<tr><td class="t-en"><button data-say="${esc(en)}" title="${L('查词并发音', 'Look up and pronounce')}">${esc(en)}${icon('speak')}</button></td>
    <td class="t-zh">${esc(zh)}${note ? `<span class="t-note">${esc(note)}</span>` : ''}</td></tr>`).join('');
  const when = d.at ? new Date(d.at * 1000).toLocaleDateString() : '';
  // 讲解是用另一种语言写的：提示可以重新生成
  const other = !R.deck.example && (LANG === 'en' ? hasCJK(d.t + d.s) : !hasCJK(d.t + d.s + (d.p || []).join('')));
  const adds = pos => addsHTML(d, pos, { readonly: R.deck.example });
  el.innerHTML = head + `
    ${other ? `<div class="lang-note">${L('这页讲解是英文写的。', 'These notes are in Chinese.')}<button class="btn sm ghost" data-act="regen">${icon('redo')}${L('用中文重新生成', 'Regenerate in English')}</button></div>` : ''}
    <h1 class="zh">${esc(d.t)}</h1>
    ${page.title && page.title !== d.t ? `<p class="en-title">${esc(page.title)}</p>` : '<div style="height:12px"></div>'}
    ${d.s ? `<p class="gist">${esc(d.s)}</p>` : ''}
    ${points ? `<h2>${L('要点', 'Key points')}</h2><ol class="points">${points}</ol>` : ''}
    ${noteEmpty(d) && addsOf(d).length ? `<button class="btn sm" data-act="regen">${icon('spark')}${L('AI 生成本页讲解（补充会留着）', 'Generate notes for this page (additions stay)')}</button>` : ''}
    ${adds('p')}
    ${d.x ? `<h2>${L('难点讲解', 'The tricky part')}</h2><div class="nexplain">${d.x.split(/\n\s*\n|\n/).filter(x => x.trim()).map(x => `<p>${esc(x.trim())}</p>`).join('')}</div>` : ''}
    ${d.e ? `<div class="example"><b>${L('举个例子', 'Example')}</b><p>${esc(d.e)}</p></div>` : ''}
    ${adds('x')}
    ${d.tip ? `<div class="tip">${icon('bulb')}<div><b>${L('考点提示', 'Exam tip')} · </b>${esc(d.tip)}</div></div>` : ''}
    ${terms ? `<h2>${L('关键术语', 'Key terms')}</h2><table class="terms">${terms}</table>` : ''}
    ${adds('end')}
    ${d.by ? `<div class="byline">${esc(d.by)}${when ? ' · ' + when : ''}</div>` : ''}` + pageQsHTML() + qaSection();
}

// ---- 本页题目：题库里出自这一页的题，点一下直接去做
async function loadPageQs(id) {
  try {
    const { questions } = await api(`decks/${encodeURIComponent(id)}/questions`);
    if (!R || R.id !== id) return;
    R.qs = {};
    for (const x of questions) (R.qs[x.page] ||= []).push(x);
    if (!R.editing) renderNotes();
    updateStrip();
  } catch {}
}
function pageQsHTML() {
  const list = R?.qs?.[R.cur];
  if (!list?.length || R.editing) return '';
  const multi = new Set(list.map(x => x.quiz)).size > 1;
  const st = { right: [L('答对了', 'Right'), icon('check')], wrong: [L('答错了', 'Wrong'), icon('x')], todo: [L('还没做', 'Not done yet'), ''] };
  const todo = list.filter(x => x.state === 'todo').length, wrong = list.filter(x => x.state === 'wrong').length;
  return `<section class="pqs" id="pqs">
    <h2>${icon('check')}${L('本页题目', 'Questions on this slide')} <small class="muted">${[todo && L(`${todo} 道没做`, `${todo} to do`), wrong && L(`${wrong} 道答错`, `${wrong} wrong`)].filter(Boolean).join(' · ') || L('都答对了', 'all right')}</small></h2>
    <ul>${list.map(x => {
      const t = quizLine((LANG === 'zh' && x.q_zh) || x.q);
      return `<li><a class="pq ${x.state}" href="#/quiz/${encodeURIComponent(x.quiz)}/${x.n}" data-qjump title="${esc(x.title)} · Q${x.n} · ${st[x.state][0]}">
        <span class="pq-st">${st[x.state][1]}</span><b>Q${x.n}</b><span class="pq-t">${esc(t)}</span>${multi ? `<small>${esc(shortTitle(x.title))}</small>` : ''}${x.essay ? `<small>${L('大题', 'Essay')}</small>` : ''}${x.ever_wrong && x.state !== 'wrong' ? `<em>${L('曾错', 'missed before')}</em>` : ''}</a></li>`;
    }).join('')}</ul></section>`;
}

async function onNotesClick(e) {
  if (e.target.closest('a[data-qjump]')) { setBack(L('回到课件', 'Back to slides')); return; }
  const say = e.target.closest('[data-say]');
  if (say) { const r = say.getBoundingClientRect(); return lookup(say.dataset.say, { x: r.left, y: r.bottom, top: r.top }); }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const n = R.cur;
  switch (b.dataset.act) {
    case 'gen': return generate([n]);
    case 'regen': return generate([n], true);
    case 'genall': return generate('missing');
    case 'settings': return openSettings();
    case 'toqs': {
      const box = $('#notes'), t = $('#pqs'); if (!t) return;
      return box.scrollTo({ top: box.scrollTop + t.getBoundingClientRect().top - box.getBoundingClientRect().top - 12, behavior: 'smooth' });
    }
    case 'edit': R.editing = true; return renderNotes();
    case 'cancel': R.editing = false; return renderNotes();
    case 'save': return saveNote(n, textToNote($('#edText').value, R.notes[n]));
    case 'delnote':
      if (await ask(addsOf(R.notes[n]).length ? L('删除这一页的讲解？并进来的补充也会一起删掉。', 'Delete the notes for this page? Additions from your questions are deleted too.') : L('删除这一页的讲解？', 'Delete the notes for this page?'))) saveNote(n, null);
      return;
  }
}

async function saveNote(n, note) {
  try {
    await api(`decks/${encodeURIComponent(R.id)}/notes/${n}`, { method: note ? 'PUT' : 'DELETE', json: note || undefined });
    if (note) R.notes[n] = addsOf(R.notes[n]).length ? { ...note, add: R.notes[n].add } : note; else delete R.notes[n];
    R.editing = false; renderNotes(); updateStrip(); toast(note ? L('已保存', 'Saved') : L('已删除', 'Deleted'));
  } catch (e) { toast(e.message); }
}

// 讲解 <-> 可编辑文本
function noteToText(d) {
  const out = [`# ${d.t || ''}`, `> ${d.s || ''}`, ''];
  if (d.x) out.push(L('## 详细讲解', '## Explanation'), d.x, '', L('## 要点', '## Key points'));
  (d.p || []).forEach(p => out.push(/^[　\s]*•/.test(p) ? `  - ${p.replace(/^[　\s]*•\s*/, '')}` : `- ${p}`));
  if (d.e) out.push('', L('## 例子', '## Example'), d.e);
  out.push('', L('## 术语', '## Terms'));
  (d.k || []).forEach(([a, b, c]) => out.push(`- ${a} | ${b}${c ? ' | ' + c : ''}`));
  out.push('', L('## 提示', '## Tip'), d.tip || '');
  return out.join('\n');
}
function textToNote(text, old) {
  const EDITED = L('手动编辑', 'edited by hand');
  const d = { t: '', s: '', x: '', p: [], e: '', k: [], tip: '', by: EDITED, at: Date.now() / 1000 };
  let sec = 'p'; const tip = [], ex = [], eg = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+$/, '');
    if (/^##\s*(术语|terms?)/i.test(line)) { sec = 'k'; continue; }
    if (/^##\s*(提示|考点|tips?|exam tip)/i.test(line)) { sec = 'tip'; continue; }
    if (/^##\s*(详细讲解|讲解|explanation)/i.test(line)) { sec = 'x'; continue; }
    if (/^##\s*(要点|key points?)/i.test(line)) { sec = 'p'; continue; }
    if (/^##\s*(例子|举例|example)/i.test(line)) { sec = 'e'; continue; }
    if (/^#\s+/.test(line) && !d.t) { d.t = line.replace(/^#\s+/, ''); continue; }
    if (/^>\s?/.test(line) && !d.s) { d.s = line.replace(/^>\s?/, ''); continue; }
    if (sec === 'tip') { if (line.trim()) tip.push(line.trim()); continue; }
    if (sec === 'x') { ex.push(line); continue; }
    if (sec === 'e') { if (line.trim()) eg.push(line.trim()); continue; }
    const m = line.match(/^(\s*)[-*•]\s+(.*)$/);
    if (!m) continue;
    if (sec === 'k') { const [a, b = '', c = ''] = m[2].split('|').map(x => x.trim()); if (a) d.k.push([a, b, c]); }
    else d.p.push((m[1].length >= 2 ? '　• ' : '') + m[2]);
  }
  d.tip = tip.join(' ');
  d.x = ex.join('\n').replace(/\n{3,}/g, '\n\n').trim(); d.e = eg.join(' ');
  if (!d.x) delete d.x; if (!d.e) delete d.e;
  if (old?.by && !/编辑|edited/i.test(old.by)) d.by = old.by + ' · ' + EDITED;
  return d;
}

/* ---------- AI 生成 ---------- */
const isWeb = () => (R?.settings?.provider || 'web') === 'web';
async function generate(pages, overwrite = false) {
  if (!R.settings) { try { R.settings = await api('settings'); } catch {} }
  if (isWeb()) return openWebWizard(Array.isArray(pages) ? pages[0] : null);
  if (R.job && R.job.status === 'running') return toast(L('已有生成任务在进行中', 'A generation job is already running'));
  try {
    const job = await api(`decks/${encodeURIComponent(R.id)}/generate`, { method: 'POST', json: { pages, overwrite } });
    if (!job.total) return toast(job.message || L('没有需要生成的页面', 'No pages need notes'));
    if (overwrite) pages.forEach(n => { delete R.notes[n]; });
    watchJob(job);
  } catch (e) { toast(e.message); }
}
function watchJob(job) {
  R.job = job;
  R.busy = new Set(job.pages || []);
  let seen = 0;
  renderJobBar(); renderNotes(); updateStrip();
  R.stopPoll?.();
  R.stopPoll = pollJob(job.id, async j => {
    if (!R) return;
    R.job = j;
    const fin = j.finished || [];
    if (fin.length > seen || j.status !== 'running') {
      seen = fin.length;
      try { R.notes = await api(`decks/${encodeURIComponent(R.id)}/notes`); } catch {}
      (j.errors || []).forEach(e => R.busy.delete(e.page));
      fin.forEach(n => R.busy.delete(n));
      if (j.status !== 'running') R.busy.clear();
      if (!R.editing) renderNotes();
      updateStrip();
    }
    renderJobBar();
  }, 1000);
}
function renderJobBar() {
  const el = $('#jobbar'); if (!el || !R) return;
  const j = R.job;
  if (!j) { el.innerHTML = ''; return; }
  const pct = j.total ? Math.round(j.done / j.total * 100) : 0;
  if (j.status === 'running') {
    el.innerHTML = `<div class="jobbar">${icon('spark')}<span>${L('AI 正在生成讲解', 'AI is writing notes')} ${j.done}/${j.total}</span><span class="meter"><i style="width:${pct}%"></i></span>
      <button class="btn sm ghost" id="jobCancel">${L('停止', 'Stop')}</button></div>`;
    $('#jobCancel').onclick = () => api('jobs/' + j.id, { method: 'DELETE' });
  } else if (j.errors?.length) {
    el.innerHTML = `<div class="jobbar err"><span>${L(`${j.errors.length} 页生成失败：`, `${j.errors.length} pages failed: `)}${esc(j.errors[0].error)}</span><span class="spacer"></span>
      <button class="btn sm" id="jobSet">${L('去设置', 'Settings')}</button><button class="btn sm ghost" id="jobX">${L('关闭', 'Close')}</button></div>`;
    $('#jobX').onclick = () => { R.job = null; renderJobBar(); };
    $('#jobSet').onclick = () => { R.job = null; renderJobBar(); openSettings(); };
  } else {
    el.innerHTML = '';
    if (j.status === 'done' && j.total > 1) toast(L(`已生成 ${j.finished.length} 页讲解`, `Notes written for ${j.finished.length} pages`));
    R.job = null;
  }
}


export { openReader };
