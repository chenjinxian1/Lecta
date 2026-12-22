/* 做题：一套题库（openQuiz），或者从各套题里挑出来的一轮错题（openMistakes）。两种用同一个页面。
   左边答题，右边是出题的那一页课件（features/slide-pane.js）。这里管外框、换题、键盘、底栏、选择题和填空题；
   大题在 features/quiz-essay.js，开始页和成绩单在 features/quiz-pages.js。
   答题后不重画：选项原地变色，解析接在后面；底栏右下角永远是下一步。 */
import { api, ask, toast } from '../core/api.js';
import { L, LANG, forLang, hasCJK, langBtnHTML } from '../core/i18n.js';
import { switchLang } from '../core/lang.js';
import { backChip, setBack } from '../core/back.js';
import { replay } from '../core/motion.js';
import { arrive, replaceHash, rerender, setCleanup } from '../core/nav.js';
import { APP, brandHTML, toggleTheme } from '../core/prefs.js';
import { QZ, setQZ } from '../core/state.js';
import { isEssay, kindName, minutes } from '../components/essay.js';
import { fillAnswers, fillBlanks, gradeFill, isFill } from '../components/quiz-fill.js';
import { optionReasons, quizInline, quizLine, quizStem, quizText } from '../components/quiz-text.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { fetchDict } from '../features/dict.js';
import { hidePop, lookup } from '../features/lookup.js';
import { ansOf, migrateQuiz, quizStats } from '../features/quiz-data.js';
import { essayState, forgetDrafts, keepDraft, localDraft, mountEssay, packDraft, saveDraft } from '../features/quiz-essay.js';
import { chName, chTag, everWrong, introHTML, roundIntroHTML, summaryHTML } from '../features/quiz-pages.js';
import { forgetDecks, slidePane } from '../features/slide-pane.js';
import { addWord, findWord, inVocab, loadVocab } from '../features/vocab-data.js';
import { navHTML, pageBar, wireBar } from '../shell.js';
import { getCourses, shareQuiz } from '../features/library-dialogs.js';

/* ================================================================ 打开 */
const LET = 'ABCDEFGH';
const oops = (title, text) => {
  $('#app').innerHTML = pageBar('quizzes') + `<main class="lib"><div class="empty-big">${icon('check')}<h3>${title}</h3>${text ? `<p>${text}</p>` : ''}<a class="btn primary" href="#/quizzes">${L('返回题库', 'Back to quizzes')}</a></div></main>`;
  wireBar();
};

// 数据回来之前先换上页面的框架，不然点了之后旧页面还停在那里，像没点上
const loading = () => { $('#app').innerHTML = `<header class="bar">${brandHTML()}<div class="crumb"><span class="muted">/</span><b>…</b></div></header><main class="lib"><div class="skel h"></div></main>`; };

async function openQuiz(id, n, f) {
  const here = arrive(); loading();
  document.body.classList.remove('reading');
  let quiz;
  try {
    if (await migrateQuiz(id)) toast(L('已把浏览器里的旧作答记录搬进课件库', 'Old answers from this browser were moved into the library'));
    quiz = await api('quizzes/' + encodeURIComponent(id));
  } catch (e) { return here() && oops(esc(e.message)); }
  if (!here()) return;
  const filter = ['all', 'wrong', 'todo', 'weak'].includes(f) ? f : store.get('quiz.filter', 'all');
  setQZ({ id, quiz, prog: quiz.progress || {}, ans: ansOf(quiz.progress), filter, ch: 'all', zh: zhOn(), typed: store.get('fill.' + id, {}), st: {}, peek: new Set(), idx: 0, src: quizSrc });
  return mountQuiz(n);
}

/* 错题本：服务器从所有题库里挑一轮（最多 20 题）。作答记到原来那套题上；做错之后再连着做对两次，这题就从错题本里拿掉。
   ROUND 是正在做的这一轮：中途去看课件再回来（地址里带着题号），接着做，不重新出题 */
let ROUND = null;
const roundHash = (course, n) => { const q = [course && 'course=' + encodeURIComponent(course), n && 'n=' + n].filter(Boolean).join('&'); return '#/mistakes' + (q ? '?' + q : ''); };
async function openMistakes(course, n) {
  const here = arrive();
  document.body.classList.remove('reading');
  if (!(n && ROUND?.course === course)) {
    let quiz, m; loading();
    try { [quiz, m] = await Promise.all([api('mistakes' + (course ? '?course=' + encodeURIComponent(course) : '')), api('manifest')]); }
    catch (e) { return !here() ? null : e.status === 404 ? oops(L('错题本要新版本的 Lecta', 'Mistakes need the newer Lecta'), L('界面已经更新，但电脑上运行的还是旧版本。把 Lecta 关掉再打开就好。', 'The pages are updated but the program on the computer is not. Close Lecta and open it again.')) : oops(esc(e.message)); }
    if (!here()) return;
    if (!quiz.total) return oops(L('错题本是空的', 'No mistakes to go over'), L('做题时答错的题会自动收进来，做对两次后自动拿掉。', 'Questions you get wrong are collected here, and leave after you get them right twice.'));
    const sum = zs => zs.reduce((a, z) => a + (z.mistakes || 0), 0);
    const by = [...m.courses.map(c => ({ id: c.id, name: c.name, color: c.color, n: sum(c.quizzes) })), { id: '-', name: L('未分类', 'Unsorted'), color: 'var(--muted)', n: sum(m.unassigned.quizzes) }].filter(c => c.n);
    quiz.title = L('错题本', 'Mistakes'); n = 0;
    ROUND = { course, by, all: by.reduce((a, c) => a + c.n, 0), quiz, ans: {}, typed: {}, st: {}, peek: new Set(), prog: quiz.progress };
  }
  setQZ({ id: '@mistakes', round: ROUND, quiz: ROUND.quiz, prog: ROUND.prog, ans: ROUND.ans, typed: ROUND.typed, st: ROUND.st, peek: ROUND.peek, filter: 'all', ch: 'all', zh: zhOn(), idx: 0, src: quizSrc });
  return mountQuiz(n);
}
const zhOn = () => LANG === 'zh' && store.get('quiz.zh', false);
// 这道题记在哪套题库的第几题上（错题本里的题来自别的题库）
const homeOf = q => q.src || { quiz: QZ.id, n: q.n };
const keepTyped = () => { if (!QZ.round) store.set('fill.' + QZ.id, QZ.typed); };
const now = () => QZ.quiz.questions[QZ.idx];
const deckOf = q => { const c = QZ.quiz.chapters[q.chapter] || {}; return c.deck && c.deck_ok ? c.deck : null; };

/* ================================================================ 外框 */
const WIDE = matchMedia('(min-width: 1080px)');
let pane = null, work = null;                    // 右边的课件；正在做的那道大题

async function mountQuiz(n) {
  const here = arrive(), app = $('#app'), { id, quiz, round } = QZ, qs = quiz.questions;
  let start = n ? qs.findIndex(q => q.n === n) : -1;
  if (start < 0) { const vis = visibleIdx(); start = vis.find(i => QZ.ans[qs[i].n] == null) ?? vis[0] ?? 0; }
  QZ.idx = Math.max(0, start);
  document.title = quiz.title + ' · ' + APP();
  const vocabReady = loadVocab().catch(() => {});      // 术语表要用到单词本（星标、英文释义）

  let cname = '';
  if (quiz.course) { try { cname = (await getCourses()).find(c => c.id === quiz.course)?.name || ''; } catch {} }
  await vocabReady;
  if (!here()) return;
  app.innerHTML = `
    <header class="bar">${brandHTML()}${navHTML('quizzes')}<a class="mback" href="${quiz.course && !round ? `#/course/${encodeURIComponent(quiz.course)}` : '#/quizzes'}" aria-label="${L('返回', 'Back')}">${icon('left')}</a>
      <div class="crumb"><span class="muted">/</span>${cname ? `<a href="#/course/${encodeURIComponent(quiz.course)}">${esc(cname)}</a><span class="muted">/</span>` : ''}<b title="${esc(quiz.title)}">${esc(quiz.title)}</b></div>
      <span class="spacer"></span>
      <div class="tools">
        ${backChip()}
        ${LANG === 'zh' ? `<button class="chip-btn" id="zhBtn" title="题干和选项显示中文对照">中<span class="lbl">中文对照</span></button>` : ''}
        ${langBtnHTML()}
        <button class="chip-btn" id="themeBtn" title="${L('切换深浅色', 'Light / dark')}">${icon('moon')}</button>
      </div>
    </header>
    <main class="quiz">
      <div class="qtrack ${qs.length > 60 ? 'thin' : ''}" id="qtrack"></div>
      <section class="qmain" id="qmain" tabindex="-1"></section>
      <footer class="qbar" id="qbar">
        <button class="qb-prev" id="qPrev" aria-label="${L('上一题', 'Previous')}">${icon('left')}</button>
        <button class="qb-num" id="qNum" aria-haspopup="dialog" title="${L('题号、筛选和成绩单', 'All questions, filters and results')}"></button>
        <p class="qb-say" id="qSay" role="status"></p>
        <span class="qb-side" id="qSide"></span>
        <button class="btn qb-go" id="qGo"></button>
      </footer>
      <aside class="qpane" id="qpane"></aside>
    </main>
    <dialog class="qsheet" id="qsheet" aria-label="${L('全部题目', 'All questions')}">
      <div class="qstats" id="qstats"></div>
      <div class="qfilters" id="qfilters"></div>
      <div class="qgrid" id="qgrid"></div>
      <div class="qsheet-foot">
        <button class="btn sm ghost" id="sumBtn">${icon('check')}${L('成绩单', 'Results')}</button>
        <button class="btn sm ghost" id="redoWrong">${icon('redo')}${L('重做错题', 'Redo wrong')}</button>
        ${round ? '' : `<button class="btn sm ghost" id="shareBtn" title="${L('导出题库文件发给同学（题目、答案、解析和对应课件页的讲解）', 'Export a quiz file to share (questions, answers, explanations and slide notes)')}">${icon('download')}${L('导出', 'Export')}</button>
        <button class="btn sm ghost danger" id="resetAll">${icon('trash')}${L('清空记录', 'Clear answers')}</button>`}
      </div>
    </dialog>`;
  $('#themeBtn').onclick = toggleTheme;
  $('#langBtn').onclick = () => switchLang();
  const zhBtn = $('#zhBtn');
  if (zhBtn) {
    zhBtn.setAttribute('aria-pressed', QZ.zh);
    zhBtn.onclick = () => { QZ.zh = !QZ.zh; store.set('quiz.zh', QZ.zh); zhBtn.setAttribute('aria-pressed', QZ.zh); if (QZ.view === 'q') renderQuestion(); };
  }
  forgetDecks();
  pane = slidePane({
    onPeek: () => { const q = now(); QZ.peek.add(q.n); placePane(); },
    onLeave: (deck, page) => { setBack(L(`回到第 ${now().n} 题`, `Back to Q${now().n}`)); location.hash = `#/deck/${encodeURIComponent(deck)}/${page}`; },
  });
  wireSheet();
  $('#qPrev').onclick = () => step(-1);
  $('#qGo').onclick = e => act(e.currentTarget.dataset.act);
  $('#qSide').onclick = e => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act, b); };
  const main = $('#qmain');
  main.addEventListener('click', onQuizClick);
  main.addEventListener('input', e => {
    const b = e.target.closest('[data-blank]'); if (!b) return;
    const q = now(); (QZ.typed[q.n] = QZ.typed[q.n] || [])[+b.dataset.blank] = b.value;
  });
  document.addEventListener('keydown', onKey);
  WIDE.addEventListener('change', placePane);
  setCleanup(() => {
    document.removeEventListener('keydown', onKey); WIDE.removeEventListener('change', placePane);
    flushDraft(); clearTimeout(draftTimer); pane = work = null; setQZ(null);
  });
  if (!n && !Object.keys(QZ.ans).length) showIntro();
  else gotoQ(QZ.idx, true);
}

// 课件放哪：宽屏在右栏；窄屏接在解析后面，大题就放进正在看的那条采分点里
function placePane() {
  if (!pane || !QZ) return;
  const home = WIDE.matches ? $('#qpane') : work?.slot() || $('#qslot');
  if (home && pane.el.parentNode !== home) home.append(pane.el);
}
const solo = on => $('main.quiz')?.classList.toggle('solo', on);

/* ---------------------------------------------------------------- 键盘 */
function onKey(e) {
  const k = e.key;
  if (e.target.closest('dialog')) return;
  if (e.target.id === 'esText') {
    if (k === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); act('compare'); }
    else if (k === 'Escape') e.target.blur();
    return;
  }
  const blank = e.target.closest('[data-blank]');
  if (blank) {
    if (k !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const next = $(`#qmain [data-blank="${+blank.dataset.blank + 1}"]`); return next ? next.focus() : submitFill();
  }
  if (e.target.closest('input, textarea, select') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === 'Escape') return hidePop();
  const onButton = e.target.closest('button, a, summary');
  if (QZ.view !== 'q') { if (k === 'Enter' && QZ.view === 'intro' && !onButton) { e.preventDefault(); gotoQ(QZ.idx); } return; }
  const q = now(), todo = QZ.ans[q.n] == null;
  if (work?.key(k)) return e.preventDefault();
  if (/^s$/i.test(k)) { if (!pane.open) { QZ.peek.add(q.n); pane.reveal(); } return; }
  const pick = /^[1-8]$/.test(k) ? +k - 1 : k.length === 1 ? LET.indexOf(k.toUpperCase()) : -1;
  if (todo && !work && !isFill(q) && pick >= 0 && pick < q.opts.length) return answer(pick);
  if (k === 'Enter' && (onButton || e.repeat)) return;
  if (k === 'ArrowRight') { e.preventDefault(); step(1); }
  else if (k === 'ArrowLeft') { e.preventDefault(); step(-1); }
  else if (k === 'Enter') {
    e.preventDefault();
    const box = $('#esText') || (todo && $('#qmain [data-blank]'));
    if (box && !(box.id === 'esText' && box.value.trim())) box.focus(); else act($('#qGo').dataset.act);
  }
}

/* ================================================================ 换题 */
function visibleIdx() {
  const { quiz: { questions: qs }, ans, filter, ch } = QZ;
  return qs.map((q, i) => i).filter(i => {
    const q = qs[i], a = ans[q.n];
    if (ch !== 'all' && q.chapter !== ch) return false;
    if (filter === 'wrong') return a != null && a !== q.ans;
    if (filter === 'todo') return a == null;
    if (filter === 'weak') return everWrong(q) || (a != null && a !== q.ans);
    return true;
  });
}
function step(d) {
  const vis = visibleIdx();
  if (!vis.length) return d > 0 ? showSummary() : null;
  const next = d > 0 ? vis.find(i => i > QZ.idx) : vis.findLast(i => i < QZ.idx);      // 当前题被筛掉了也从它旁边继续
  if (next == null) {
    if (d < 0) return toast(L('已经是第一题', 'This is the first question'));
    const todo = QZ.quiz.questions.findIndex(q => QZ.ans[q.n] == null);
    if (todo < 0) return showSummary();
    const n = quizStats(QZ.quiz.questions, QZ.ans).todo;
    return toast(L(`还有 ${n} 题没做`, `${n} questions still to do`), { label: L('去做', 'Go'), fn: () => gotoQ(todo) });
  }
  gotoQ(next, false, d);
}
function gotoQ(i, first, dir = 0) {
  if (!QZ) return;
  flushDraft();
  QZ.idx = Math.max(0, Math.min(QZ.quiz.questions.length - 1, i));
  QZ.view = 'q';
  const q = now();
  replaceHash(QZ.round ? roundHash(QZ.round.course, q.n) : `#/quiz/${encodeURIComponent(QZ.id)}/${q.n}`);
  hidePop();
  const inBar = document.activeElement?.closest('#qbar');
  renderQuestion(dir);
  if (!first) $('#qmain').scrollTop = 0;
  if (inBar) $('#qmain').focus({ preventScroll: true });              // 换题后从题目开始：再按 Tab 就到第一个选项
}

function showIntro() {
  QZ.view = 'intro'; work = null; solo(true); $('.quiz').classList.add('page');
  $('#qtrack').innerHTML = '';
  $('#qmain').innerHTML = QZ.round ? roundIntroHTML(roundHash) : introHTML();
}
function showSummary() {
  if (!QZ) return;
  flushDraft(); hidePop();
  QZ.view = 'sum'; work = null; solo(true); $('.quiz').classList.add('page');
  track();
  $('#qmain').innerHTML = summaryHTML(q => [...(stOf(q).hit || [])]);
  $('#qmain').scrollTop = 0;
}

/* ================================================================ 一道题 */
const stOf = q => (QZ.st[q.n] ||= essayState(QZ.round ? { prev: QZ.prog[q.n]?.prev } : QZ.prog[q.n], QZ.round ? null : localDraft(QZ.id, q.n)));

// 右边该放什么：选择题划关键词和正确选项，问“哪个不对”的题只划关键词；大题跟着正在看的采分点走
function slideOf(q) {
  const deck = deckOf(q), done = QZ.ans[q.n] != null, open = done || QZ.peek.has(q.n);
  const note = QZ.quiz.slide_notes?.[q.chapter]?.[q.page], terms = (q.terms || []).map(t => t[0]);
  if (isEssay(q)) { const st = stOf(q), p = q.points[Math.max(0, st.cur)]; return { deck, note, open: open || st.stage === 'check', ...pointSlide(q, st.stage === 'check' ? p : {}) }; }
  const right = isFill(q) ? fillAnswers(q) : /\b(NOT|EXCEPT|INCORRECT|FALSE)\b|\b(not|incorrect|except)\b[^?]*\?/.test(q.q) ? [] : [q.opts[q.ans]];
  return { deck, page: q.page, phrases: [...terms, ...right], near: isFill(q) ? [] : right, text: `${q.exp_zh || ''} ${q.exp_en || ''}`, note, open };
}
const pointSlide = (q, p) => ({ page: p.page || q.page, phrases: [...(p.keys || []), p.t].filter(Boolean), near: p.en ? p.en.split(/(?<=[.!?])\s+/) : [] });

const optState = (q, i, a) => a == null ? '' : i === q.ans ? 'right' : i === a ? 'wrong' : 'other';
const optTag = (q, i, a) => a == null ? '' : i === q.ans ? `<span class="tag ok">${L('正确答案', 'Correct')}</span>` : i === a ? `<span class="tag bad">${L('你的选择', 'Your answer')}</span>` : '';
// 答完在选项下面展开的：中文对照、这一项为什么错（中文解析里逐项写的）
function optMore(q, i, by) {
  const zh = LANG === 'zh' && !QZ.zh && q.opts_zh?.[i] && q.opts_zh[i] !== q.opts[i] ? `<span class="zh">${quizInline(q.opts_zh[i])}</span>` : '';
  const why = by[i] ? `<span class="why">${quizInline(by[i])}</span>` : '';
  return zh || why ? `<div class="opt-x"><div>${zh}${why}</div></div>` : '';
}
const reasons = q => {
  const own = (LANG === 'zh' ? q.exp_zh : q.exp_en || q.why || q.exp_zh) || '';
  return isFill(q) || isEssay(q) ? { by: {}, rest: own } : optionReasons(own, q.opts.length);
};

function renderQuestion(dir = 0) {
  const el = $('#qmain'); if (!el || !QZ) return;
  const { quiz } = QZ, q = now(), a = QZ.ans[q.n], done = a != null, fill = isFill(q), essay = isEssay(q);
  const rec = QZ.prog[q.n] || {}, stem = quizStem(q.q, LANG === 'zh' && QZ.zh && q.q_zh), { by } = reasons(q);
  work = null;
  $('.quiz').classList.remove('page');
  el.innerHTML = `<article class="qcard ${dir > 0 ? 'fwd' : dir < 0 ? 'back' : ''}">
    <div class="qtop"><span>${QZ.round ? L(`${esc(q.src.title)}，第 ${q.src.n} 题`, `${esc(q.src.title)}, Q${q.src.n}`) : `${chTag(q.chapter)} ${chName(quiz.chapters[q.chapter])}`}</span>
      ${essay ? `<span class="es-kind">${kindName(q)}${q.marks ? L(`，${q.marks} 分`, `, ${q.marks} marks`) : ''}${L(`，考试大约 ${minutes(q)} 分钟`, `, about ${minutes(q)} min in the exam`)}</span>` : ''}${rec.wrong && !essay ? `<span class="weak-tag" title="${L('做错过的题', 'You got this wrong before')}">${L(`错过 ${rec.wrong} 次`, `Wrong ${rec.wrong}×`)}</span>` : ''}</div>
    <div class="qtext qrich ${fill ? 'qfill' : /<\/p>\s*<p>/.test(stem.en) ? 'case' : ''}" ${fill ? '' : 'role="heading" aria-level="1"'}>${fill ? blanksHTML(q, stem.en) : stem.en}</div>
    ${stem.zh ? `<div class="qzh qrich">${stem.zh}</div>` : ''}${stem.code ? `<div class="qrich qstem">${stem.code}</div>` : ''}
    ${essay ? '<div id="qwork"></div>' : fill ? '' : `<div class="opts">${q.opts.map((t, i) => `<div class="opt ${optState(q, i, a)}" data-pick="${i}">
      <span class="key">${LET[i]}</span><div class="txt" id="opt${i}"><span class="en">${quizInline(t)}</span>${LANG === 'zh' && QZ.zh && q.opts_zh?.[i] && q.opts_zh[i] !== t ? `<span class="zh">${quizInline(q.opts_zh[i])}</span>` : ''}${done ? optMore(q, i, by) : ''}</div>${optTag(q, i, a)}
      ${done ? '' : `<button type="button" class="opt-b" aria-labelledby="opt${i}"></button>`}</div>`).join('')}</div>`}
    <div id="qafter">${done && !essay ? whyHTML(q) : ''}</div>
    <div id="qslot"></div>
    <div id="qmore">${done && !essay ? moreHTML(q) : ''}</div>
  </article>`;
  if (essay) openEssay(q);
  fillTermCells(el); track(); bar(); showSlide(q);
}
const blanksHTML = (q, html = quizStem(q.q).en) => {
  const a = QZ.ans[q.n], typed = QZ.typed[q.n] || [];
  return fillBlanks(html, q, { typed: a === q.ans && !typed.length ? fillAnswers(q) : typed, done: a != null, label: i => L(`第 ${i} 空`, `Blank ${i}`) });
};
async function showSlide(q) {
  const s = slideOf(q); solo(!(s.deck && s.page) && !s.note);
  placePane();
  if (!await pane.show(s) && QZ && pane && now() === q) solo(true);
  if (QZ && pane && now() === q) placePane();
}

// 解析：为什么
function whyHTML(q) {
  const a = QZ.ans[q.n], fill = isFill(q), typed = QZ.typed[q.n] || [], expEn = q.exp_en || q.why, { rest } = reasons(q);
  const left = !QZ.round ? '' : a !== q.ans ? L('留在错题本里，之后做对两次就拿掉。', 'It stays in Mistakes until you get it right twice.')
    : q.fix ? L('这题做对两次了，已从错题本里拿掉。', 'Right twice now, so it has left Mistakes.') : L('下次再做对一次，这题就从错题本里拿掉。', 'Get it right once more and it leaves Mistakes.');
  const zhStem = LANG === 'zh' && !QZ.zh && q.q_zh ? quizStem(q.q, q.q_zh).zh : '';
  const main = rest || (LANG === 'zh' && !q.exp_zh ? expEn : '');
  return `<section class="explain">
    ${left ? `<p class="q-left">${left}</p>` : ''}
    ${fill && a !== q.ans && typed.some(t => String(t || '').trim()) ? `<div class="row fillown"><button class="btn sm" data-act="own">${icon('check')}${L('我写的意思一样，算对', 'Mine means the same: count it')}</button></div>` : ''}
    ${zhStem ? `<div class="q-means qrich">${zhStem}</div>` : ''}
    ${main ? `<div class="exp qrich">${quizText(main)}</div>` : ''}</section>`;
}
// 解析后面：英文解析、关键词
function moreHTML(q) {
  const expEn = q.exp_en || q.why;
  return `${LANG === 'zh' && q.exp_zh && expEn ? `<section class="explain"><h2>${L('用英文怎么说', 'In English')}</h2><div class="exp-en qrich">${quizText(expEn)}</div></section>` : ''}${termsHTML(q)}`;
}
// 关键词。第二列：中文模式是中文释义；英文模式只显示英文的那部分
function termsHTML(q) {
  const rows = (q.terms || []).map(([en, zh, note]) => {
    const mean = forLang(zh), nt = forLang(note), saved = inVocab(termWord(en));
    return `<tr><td class="t-en"><button data-say="${esc(en)}" title="${L('查词并发音', 'Look up and pronounce')}">${esc(en)}${icon('speak')}</button></td>
    <td class="t-zh" ${mean ? '' : `data-fill="${esc(termWord(en))}"`}>${esc(mean)}${nt ? `<span class="t-note">${esc(nt)}</span>` : ''}</td>
    <td class="t-save"><button class="ibtn ${saved ? 'on' : ''}" data-term="${esc(termWord(en))}" data-zh="${esc(hasCJK(zh) ? zh : '')}" data-en="${esc(hasCJK(zh) ? '' : zh)}" title="${saved ? L('已在单词本', 'In your word book') : L('加入单词本', 'Add to word book')}">${icon('star')}</button></td></tr>`;
  }).join('');
  return rows ? `<section class="explain"><h2>${L('关键词', 'Key terms')}</h2><table class="terms">${rows}</table></section>` : '';
}
// 英文模式：术语表里没有英文释义的，用词典补上
function fillTermCells(el) {
  if (LANG !== 'en' || !el) return;
  $$('[data-fill]', el).forEach(async td => {
    const mine = findWord(td.dataset.fill)?.d;      // 单词本里已有英文释义就直接用
    if (mine) { td.insertAdjacentHTML('afterbegin', esc(mine)); return; }
    const d = await fetchDict(td.dataset.fill);
    // 只要词典式的释义（“n. …”），短语查到的往往是整句例子，不如不显示
    const def = (d.en || []).find(x => /^(n|v|vt|vi|adj|adv|prep|noun|verb|adjective|adverb|phrase)\.?\s/i.test(x) && x.length <= 160);
    if (td.isConnected && def) td.insertAdjacentHTML('afterbegin', esc(def));
  });
}

/* ---------------------------------------------------------------- 选择题、填空题：作答 */
function saveAnswer(q, a, more = {}) {
  const at = homeOf(q);
  return api(`quizzes/${encodeURIComponent(at.quiz)}/answer`, { method: 'POST', json: { n: at.n, a, ...more } })
    .catch(e => toast(L('作答没保存上：', 'Answer not saved: ') + e.message));
}
function answer(i) {
  const q = now(), again = QZ.ans[q.n] != null;
  QZ.ans[q.n] = i;
  const rec = QZ.prog[q.n] = QZ.prog[q.n] || { tries: 0, wrong: 0 };
  rec.tries++; if (i !== q.ans) rec.wrong++;
  saveAnswer(q, i);
  if (again) return renderQuestion();              // “算对”：结果变了，整题重画
  // 原地变：题干和选项不动，解析接在后面
  const el = $('#qmain'), { by } = reasons(q), card = $('.qcard', el);
  card.classList.add('just');
  if (isFill(q)) $('.qtext', el).innerHTML = blanksHTML(q, quizStem(q.q, LANG === 'zh' && QZ.zh && q.q_zh).en);
  $$('.opt', el).forEach((o, k) => {
    $('.opt-b', o)?.remove(); o.classList.add(optState(q, k, i));
    $('.txt', o).insertAdjacentHTML('beforeend', optMore(q, k, by)); o.insertAdjacentHTML('beforeend', optTag(q, k, i));
  });
  $('#qafter').innerHTML = whyHTML(q); $('#qmore').innerHTML = moreHTML(q);
  settled(q);
}
// 答完以后：课件对上焦、底栏换成下一步，焦点放到“下一步”上（接着按回车就走）
function settled(q) {
  fillTermCells($('#qmain')); track(true); bar(); placePane(); pane.reveal();
  $('#qGo').focus({ preventScroll: true });
  const nx = QZ.quiz.questions[visibleIdx().find(i => i > QZ.idx)], deck = nx && deckOf(nx);
  if (deck && nx.page) pane.ahead(deck, nx.page);
}

const fillScore = (q, typed) => { if (!typed.some(Boolean)) return ''; const g = gradeFill(q, typed); return L(`${g.length} 个空对了 ${g.filter(Boolean).length} 个`, `${g.filter(Boolean).length} of ${g.length} blanks right`); };
function submitFill(reveal = false) {
  const q = now(); if (!isFill(q) || QZ.ans[q.n] != null) return;
  const typed = $$('#qmain [data-blank]').map(b => b.value.trim());
  const empty = typed.findIndex(t => !t);
  if (!reveal && empty >= 0) { $(`#qmain [data-blank="${empty}"]`).focus(); return toast(L('还有空没填；不会的话点“看答案”', 'Some blanks are empty. Use “Show the answer” if you are stuck.')); }
  QZ.typed[q.n] = typed; keepTyped();
  answer(gradeFill(q, typed).every(Boolean) ? q.ans : 1 - q.ans);
}

/* ---------------------------------------------------------------- 大题 */
let draftTimer = 0, unsaved = null;              // 写到一半的：{ id, n, st, tell }，停下来一会儿就存
function flushDraft() { clearTimeout(draftTimer); const d = unsaved; unsaved = null; if (d) saveDraft(d.id, d.n, d.st).then(d.tell); }
function openEssay(q) {
  const st = stOf(q), mine = !QZ.round && localDraft(QZ.id, q.n);
  const own = work = mountEssay($('#qwork'), q, st, {
    extra: () => `${termsHTML(q)}<p class="es-again"><button type="button" class="btn sm ghost" data-act="redo">${icon('redo')}${L('重写一遍', 'Write it again')}</button></p>`,
    on: {
      change: () => { bar(); fillTermCells($('#qwork')); if (st.stage === 'write') { placePane(); } },
      save: soon => {
        if (!QZ || QZ.round) return;
        keepDraft(QZ.id, q.n, packDraft(st)); clearTimeout(draftTimer);
        unsaved = { id: QZ.id, n: q.n, st, tell: ok => own.saved(ok) }; draftTimer = setTimeout(flushDraft, soon === true ? 250 : 900);
      },
      point: (i, by) => { const s = { deck: deckOf(q), ...pointSlide(q, q.points[i]) }; placePane(); if (pane.open) pane.point(s); else { pane.point(s); pane.reveal(!by); } placePane(); },
    },
  });
  if (mine) { unsaved = { id: QZ.id, n: q.n, st, tell: () => {} }; draftTimer = setTimeout(flushDraft, 900); }
  if (st.stage === 'check' && st.cur < 0) { const first = q.points.findIndex((_, i) => !st.hit.has(i)); st.cur = first < 0 ? 0 : first; own.paint(); }
}
// 自己说会不会。刚才说错了可以改，不算又做一次
async function rate(a) {
  const q = now(), st = stOf(q), had = QZ.ans[q.n]; if (had === a) return;
  const rec = QZ.prog[q.n] = QZ.prog[q.n] || { tries: 0, wrong: 0 }, amend = had != null;
  if (!amend) rec.tries++; else if (had !== q.ans) rec.wrong = Math.max(0, rec.wrong - 1);
  if (a !== q.ans) rec.wrong++;
  QZ.ans[q.n] = a; track(true); bar();
  const more = { ...(amend ? { amend } : {}), ...(QZ.round ? packDraft(st) : {}) }, d = unsaved;
  if (d) { clearTimeout(draftTimer); unsaved = null; await saveDraft(d.id, d.n, d.st); }
  if (QZ) saveAnswer(q, a, more);
}
// 清空一道题：大题写过的留作“上一次”，重做时能看到漏了什么
function forget(q) {
  delete QZ.ans[q.n]; delete QZ.typed[q.n];
  if (!isEssay(q)) return;
  if (unsaved?.n === q.n) { clearTimeout(draftTimer); unsaved = null; }
  const st = stOf(q), last = packDraft(st), rec = QZ.prog[q.n] = QZ.prog[q.n] || { tries: 0, wrong: 0 };
  if (last.text || last.hit?.length) rec.prev = last;
  delete rec.text; delete rec.hit; delete rec.a; delete QZ.st[q.n];
  if (!QZ.round) keepDraft(QZ.id, q.n, null);
}

/* ================================================================ 进度、底栏、题号 */
function track(pop) {
  const { quiz: { questions: qs }, ans } = QZ, box = $('#qtrack'); if (!box) return;
  if (box.children.length !== qs.length) box.innerHTML = '<i></i>'.repeat(qs.length);
  const st = quizStats(qs, ans); box.title = L(`已做 ${st.right + st.wrong} / ${qs.length}`, `${st.right + st.wrong} of ${qs.length} done`);
  qs.forEach((q, i) => { const v = ans[q.n]; box.children[i].className = `${v == null ? '' : v === q.ans ? 'ok' : 'bad'} ${i === QZ.idx && QZ.view === 'q' ? 'on' : ''}`; });
  if (pop) replay(box.children[QZ.idx], 'pop');
}
// 底栏现在该说什么、右下角该做什么
function barState() {
  const q = now(), a = QZ.ans[q.n], done = a != null, rec = QZ.prog[q.n] || {}, last = !QZ.quiz.questions.some(x => QZ.ans[x.n] == null);
  const next = last ? { act: 'summary', text: L('看成绩单', 'See results'), main: true } : { act: 'next', text: L('下一题', 'Next'), main: done };
  if (work && stOf(q).stage === 'write') return { side: work.left() ? [['hint', L('给个提示', 'Give me a hint'), 'bulb']] : [], cta: { act: 'compare', text: L('对照采分点', 'Check the points'), main: true } };
  if (work && !done) return { say: work.got(), side: [['again1', L('还要再练', 'Practise again'), 'redo']], cta: { act: 'can', text: L('这题会了', 'I can answer this'), main: true } };
  if (work) return { tone: a === q.ans ? 'ok' : 'again', say: a === q.ans ? L('这题会了', 'You can answer this') : L('放进错题本了，之后再练', 'Added to Mistakes to practise later'), side: [a === q.ans ? ['again1', L('改成再练', 'Change to practise'), 'redo'] : ['can', L('改成会了', 'Change to “can answer”'), 'check']], cta: next };
  if (!done) return isFill(q) ? { side: [['reveal', L('不会，看答案', 'Show the answer'), 'bulb']], cta: { act: 'submit', text: L('提交', 'Submit'), main: true } } : { side: [], cta: next };
  const side = QZ.round && a === q.ans ? [] : [['redo', L('重做', 'Redo'), 'redo']];
  if (a === q.ans) return { tone: 'ok', say: L('答对了', 'Correct') + (rec.wrong ? L(`，之前错过 ${rec.wrong} 次`, `, wrong ${rec.wrong}× before`) : ''), side, cta: next };
  const what = isFill(q) ? fillScore(q, QZ.typed[q.n] || []) : L(`答案是 ${LET[q.ans]}`, `the answer is ${LET[q.ans]}`);
  return { tone: 'bad', say: L('答错了', 'Wrong') + (what && L('，', ', ') + what), side, cta: next };
}
function bar() {
  if (!QZ || QZ.view !== 'q') return;
  const { say = '', tone = '', side, cta } = barState(), box = $('#qSay'), b = $('#qGo');
  $('#qNum').innerHTML = `<b>${QZ.idx + 1}</b> / ${QZ.quiz.questions.length}${icon('dots')}`;
  $('#qPrev').disabled = QZ.idx === 0;
  $('main.quiz').dataset.bar = say ? tone || 'info' : '';
  const html = !say ? '' : tone ? `<span class="verdict ${tone}">${icon({ ok: 'check', bad: 'x', again: 'redo' }[tone])}<b>${say}</b></span>` : `<span>${say}</span>`;
  if (box.innerHTML !== html) box.innerHTML = html;
  $('#qSide').innerHTML = side.map(([k, text, ic]) => `<button type="button" class="btn ghost" data-act="${k}" title="${text}" aria-label="${text}">${icon(ic)}<span>${text}</span></button>`).join('');
  b.className = `btn qb-go ${cta.main ? 'primary' : ''}`; b.dataset.act = cta.act;
  b.innerHTML = cta.text + icon(cta.act === 'next' ? 'right' : 'check');
}

function wireSheet() {
  const d = $('#qsheet'), { round, id, quiz } = QZ;
  $('#qNum').onclick = () => { renderSheet(); d.showModal(); $('#qgrid .on')?.scrollIntoView({ block: 'nearest' }); };
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-qi], .qsheet-foot button, [data-chdeck]')) d.close(); });
  $('#qgrid').onclick = e => { const b = e.target.closest('[data-qi]'); if (b) gotoQ(+b.dataset.qi); };
  $('#qstats').onclick = e => { if (e.target.closest('[data-chdeck]')) setBack(L('回到题目', 'Back to quiz')); };
  $('#qfilters').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f) { QZ.filter = b.dataset.f; if (!round) store.set('quiz.filter', QZ.filter); }
    if (b.dataset.ch) QZ.ch = b.dataset.ch;
    renderSheet();
    const vis = visibleIdx();
    if (vis.length && !vis.includes(QZ.idx)) { gotoQ(vis[0]); renderSheet(); }
  };
  $('#sumBtn').onclick = showSummary;
  $('#redoWrong').onclick = redoWrong;
  if (!round) { $('#shareBtn').onclick = () => shareQuiz(id, quiz.title); $('#resetAll').onclick = resetAll; }
}
function renderSheet() {
  const { quiz, ans } = QZ, qs = quiz.questions, only = qs.every(isEssay);
  const s = quizStats(qs, ans), done = s.right + s.wrong;
  const weak = qs.filter(q => everWrong(q) || (ans[q.n] != null && ans[q.n] !== q.ans)).length;
  const chRows = Object.entries(quiz.chapters).map(([k, c]) => {
    const cs = quizStats(qs.filter(q => q.chapter === k), ans), w = x => (cs.total ? x / cs.total * 100 : 0) + '%';
    const link = c.deck && c.deck_ok ? `<a href="#/deck/${encodeURIComponent(c.deck)}" data-chdeck title="${L('打开这一章的课件', 'Open this chapter’s slides')}">${icon('book')}</a>` : '';
    return `<div class="qch"><span title="${esc(c.title)}">${chName(c)}</span>
      <span class="stack"><i class="ok" style="width:${w(cs.right)}"></i><i class="bad" style="width:${w(cs.wrong)}"></i></span>
      <em>${cs.right}/${cs.total}</em>${link}</div>`;
  }).join('');
  $('#qstats').innerHTML = `
    <div class="qnums">
      <div><b class="ok">${s.right}</b><span>${only ? L('会了', 'Can answer') : L('答对', 'Right')}</span></div>
      <div><b class="bad">${s.wrong}</b><span>${only ? L('再练', 'Practise') : L('答错', 'Wrong')}</span></div>
      <div><b>${s.todo}</b><span>${L('未做', 'To do')}</span></div>
      <div><b>${done ? Math.round(s.right / done * 100) + '%' : '—'}</b><span>${only ? L('掌握', 'Mastered') : L('正确率', 'Accuracy')}</span></div>
    </div>${chRows}`;
  const fbtn = (f, l, c, t = '') => `<button data-f="${f}" class="${QZ.filter === f ? 'on' : ''}" aria-pressed="${QZ.filter === f}" title="${t}">${l}<span>${c}</span></button>`;
  const cbtn = (k, l) => `<button data-ch="${esc(k)}" class="${QZ.ch === k ? 'on' : ''}" aria-pressed="${QZ.ch === k}">${l}</button>`;
  const chs = Object.keys(quiz.chapters);
  $('#qfilters').innerHTML = `<div class="seg">${fbtn('all', L('全部', 'All'), s.total)}${fbtn('wrong', only ? L('再练', 'Practise') : L('错题', 'Wrong'), s.wrong)}${QZ.round ? '' : fbtn('weak', only ? L('练过', 'Practised') : L('曾错', 'Ever wrong'), weak, only ? L('标过“还要再练”的题，会了也保留在这里', 'Questions you ever marked to practise, even after you can answer them') : L('做错过的题，重做对了也保留在这里', 'Questions you ever got wrong, even after redoing them correctly'))}${fbtn('todo', L('未做', 'To do'), s.todo)}</div>
    ${QZ.round || chs.length < 2 ? '' : `<div class="seg chs">${cbtn('all', L('全部章节', 'All chapters'))}${chs.map(k => cbtn(k, chTag(k))).join('')}</div>`}`;
  const vis = new Set(visibleIdx());
  $('#qgrid').innerHTML = qs.map((q, i) => {
    const a = ans[q.n], st = a == null ? '' : a === q.ans ? 'ok' : 'bad';
    return `<button data-qi="${i}" class="${st} ${i === QZ.idx ? 'on' : ''} ${vis.has(i) ? '' : 'dim'} ${everWrong(q) && !QZ.round ? 'weak' : ''}" ${i === QZ.idx ? 'aria-current="true"' : ''} title="${QZ.round ? esc(q.src.title) : chTag(q.chapter)} · Q${homeOf(q).n}">${q.n}</button>`;
  }).join('');
}
async function redoWrong() {
  const { round, id, quiz: { questions: qs } } = QZ, wrong = qs.filter(q => QZ.ans[q.n] != null && QZ.ans[q.n] !== q.ans);
  if (!wrong.length) return toast(L('没有错题，太棒了', 'No wrong answers. Nice!'));
  if (!round) try { await api(`quizzes/${encodeURIComponent(id)}/reset`, { method: 'POST', json: { only: wrong.map(q => q.n) } }); }
  catch (e) { return toast(e.message); }
  wrong.forEach(forget); keepTyped();
  if (round) return gotoQ(qs.indexOf(wrong[0]));
  QZ.filter = 'weak'; store.set('quiz.filter', 'all');
  gotoQ(qs.indexOf(wrong[0])); toast(L(`已清空 ${wrong.length} 道错题的作答，重新做一遍（“曾错”里能一直找到它们）`, `Cleared ${wrong.length} wrong answers. Try them again (they stay under “Ever wrong”).`));
}
async function resetAll() {
  const { id, quiz: { questions: qs } } = QZ;
  if (!await ask(L('清空这套题的全部作答？（“曾错”的累计次数会保留，方便以后找薄弱点）', 'Clear all answers for this quiz? (The “ever wrong” counts are kept so you can find weak spots later.)'), { ok: L('清空', 'Clear'), danger: true })) return;
  try { await api(`quizzes/${encodeURIComponent(id)}/reset`, { method: 'POST', json: {} }); } catch (e) { return toast(e.message); }
  qs.forEach(forget); QZ.ans = {}; QZ.typed = {}; store.set('fill.' + id, {}); forgetDrafts(id); QZ.peek.clear(); QZ.filter = 'all'; store.set('quiz.filter', 'all'); gotoQ(0);
}

/* ================================================================ 点击 */
function quizCtx(q, w) {
  const k = w.toLowerCase();
  const sents = t => String(t || '').split(/(?<=[.!?])\s+/);
  for (const t of [q.q, ...sents(q.exp_en), ...sents(q.why), ...(q.points || []).flatMap(p => sents(p.en)), ...(isEssay(q) ? [] : q.opts)]) if (t && t.toLowerCase().includes(k)) return quizLine(t);
  return quizLine(q.q);
}
const termWord = en => en.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
function quizSrc(w) {
  const q = now();
  return { course: QZ.quiz.course || null, src: [{ kind: 'quiz', id: homeOf(q).quiz, n: homeOf(q).n, ctx: quizCtx(q, w) }] };
}

async function onQuizClick(e) {
  const say = e.target.closest('[data-say]');
  if (say) { const r = say.getBoundingClientRect(); return lookup(say.dataset.say, { x: r.left, y: r.bottom, top: r.top }); }
  const t = e.target.closest('[data-term]');
  if (t) {
    if (inVocab(t.dataset.term)) { location.hash = `#/vocab?q=${encodeURIComponent(t.dataset.term)}`; return; }
    await addWord({ w: t.dataset.term, m: t.dataset.zh, d: t.dataset.en, ...quizSrc(t.dataset.term) });
    t.classList.add('on'); t.title = L('已在单词本', 'In your word book'); toast(L('已加入单词本', 'Added to word book'));
    return;
  }
  const back = e.target.closest('[data-back]');
  if (back) return setBack(L(`回到第 ${back.dataset.back} 题`, `Back to Q${back.dataset.back}`));
  const p = e.target.closest('.opt-b');
  if (p) return answer(+p.closest('[data-pick]').dataset.pick);
  const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act, b);
}
function act(k, b) {
  const q = now(), qs = QZ.quiz.questions;
  switch (k) {
    case 'next': return step(1);
    case 'start': return gotoQ(QZ.idx);
    case 'chapter': QZ.ch = b.dataset.ch; return gotoQ(Math.max(0, qs.findIndex(x => x.chapter === QZ.ch && QZ.ans[x.n] == null)));
    case 'summary': return showSummary();
    case 'goto': return gotoQ(+b.dataset.qi);
    case 'redowrong': return redoWrong();
    case 'again': if (QZ.round) { replaceHash(roundHash(QZ.round.course)); return rerender(); } return resetAll();
    case 'todo': return gotoQ(Math.max(0, qs.findIndex(x => QZ.ans[x.n] == null)));
    case 'submit': return submitFill();
    case 'reveal': return submitFill(true);
    case 'own': return answer(q.ans);
    case 'hint': return work?.hint();
    case 'compare': work?.compare(); return $('#qmain').focus({ preventScroll: true });
    case 'can': return rate(0);
    case 'again1': return rate(1);
    case 'redo': forget(q); keepTyped(); QZ.peek.delete(q.n); if (!QZ.round) saveAnswer(q, null); renderQuestion(); $('#qmain').scrollTop = 0;
  }
}

export { openMistakes, openQuiz };
