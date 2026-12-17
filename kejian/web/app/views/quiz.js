/* 做题 */
import { api, ask, toast } from '../core/api.js';
import { L, LANG, forLang, hasCJK, langBtnHTML, pl, switchLang } from '../core/i18n.js';
import { APP, brandHTML, toggleTheme } from '../core/prefs.js';
import { fillAnswers, fillBlanks, gradeFill, isFill } from '../components/quiz-fill.js';
import { quizInline, quizLine, quizStem, quizText } from '../components/quiz-text.js';
import { $, $$, esc, icon, pad2, store } from '../core/util.js';
import { fetchDict } from '../features/dict.js';
import { hidePop, lookup } from '../features/lookup.js';
import { addWord, findWord, inVocab, loadVocab } from '../features/vocab-data.js';
import { cleanup, navHTML, pageBar, setCleanup, wireBar } from '../router.js';
import { getCourses, shareQuiz } from './home.js';

/* ================================================================ 做题 */
let QZ = null; // 当前做题状态
const LET = 'ABCDEFGH';
const chTitle = c => ((LANG === 'en' ? (c.title || c.title_zh) : (c.title_zh || c.title)) || '');
function quizStats(questions, ans) {
  let right = 0, wrong = 0;
  for (const q of questions) { const a = ans[q.n]; if (a == null) continue; a === q.ans ? right++ : wrong++; }
  return { right, wrong, todo: questions.length - right - wrong, total: questions.length };
}
const ansOf = prog => Object.fromEntries(Object.entries(prog || {}).filter(([, r]) => r.a != null).map(([k, r]) => [k, r.a]));

// 旧版把作答存在浏览器里，第一次打开时搬到课件库
async function migrateQuiz(id) {
  const old = store.get('quiz.' + id, null);
  if (!old || !Object.keys(old).length) return false;
  try { await api(`quizzes/${encodeURIComponent(id)}/migrate`, { method: 'POST', json: { answers: old } }); localStorage.removeItem('kj.quiz.' + id); return true; }
  catch { return false; }
}

async function migrateOldQuizzes(m) {
  const ids = [...m.courses.flatMap(c => c.quizzes), ...m.unassigned.quizzes].map(z => z.id);
  let moved = 0;
  for (const id of ids) if (await migrateQuiz(id)) moved++;
  if (moved) toast(L('已把浏览器里的旧作答记录搬进课件库', 'Old answers from this browser were moved into the library'));
  return moved > 0;
}

// 从课件页返回题目 / 单词本的小按钮
function setBack(label) { sessionStorage.setItem('kj.back', JSON.stringify({ hash: location.hash, label, at: Date.now() })); }
function backChip() {
  let b = null; try { b = JSON.parse(sessionStorage.getItem('kj.back') || 'null'); } catch {}
  if (!b || Date.now() - b.at > 3 * 3600e3) return '';
  return `<a class="chip-btn back" href="${esc(b.hash)}" title="${L('回到刚才的位置', 'Back to where you were')}">${icon('left')}<span class="lbl">${esc(b.label)}</span></a>`;
}

async function openQuiz(id, n, f) {
  document.body.classList.remove('reading');
  const app = $('#app');
  let quiz;
  try {
    if (await migrateQuiz(id)) toast(L('已把浏览器里的旧作答记录搬进课件库', 'Old answers from this browser were moved into the library'));
    quiz = await api('quizzes/' + encodeURIComponent(id));
  } catch (e) { app.innerHTML = pageBar('quizzes') + `<main class="lib"><p>${esc(e.message)}</p><a class="btn" href="#/quizzes">${L('返回题库', 'Back to quizzes')}</a></main>`; wireBar(); return; }
  const qs = quiz.questions;
  const filter = ['all', 'wrong', 'todo', 'weak'].includes(f) ? f : store.get('quiz.filter', 'all');
  QZ = { id, quiz, prog: quiz.progress || {}, ans: ansOf(quiz.progress), filter, ch: 'all', zh: LANG === 'zh' && store.get('quiz.zh', false), typed: store.get('fill.' + id, {}), idx: 0 };
  let start = n ? qs.findIndex(q => q.n === n) : -1;
  if (start < 0) { const vis = visibleIdx(); start = vis.find(i => QZ.ans[qs[i].n] == null) ?? vis[0] ?? 0; }
  QZ.idx = Math.max(0, start);
  document.title = quiz.title + ' · ' + APP();
  const vocabReady = loadVocab().catch(() => {});      // 术语表要用到单词本（星标、英文释义）

  let cname = '';
  if (quiz.course) { try { cname = (await getCourses()).find(c => c.id === quiz.course)?.name || ''; } catch {} }
  await vocabReady;
  app.innerHTML = `
    <header class="bar">${brandHTML()}${navHTML('quizzes')}<a class="mback" href="${quiz.course ? `#/course/${encodeURIComponent(quiz.course)}` : '#/quizzes'}" aria-label="${L('返回', 'Back')}">${icon('left')}</a>
      <div class="crumb"><span class="muted">/</span>${cname ? `<a href="#/course/${encodeURIComponent(quiz.course)}">${esc(cname)}</a><span class="muted">/</span>` : ''}<b title="${esc(quiz.title)}">${esc(quiz.title)}</b></div>
      <div class="progress"><i id="qbar"></i></div>
      <div class="tools">
        ${backChip()}
        ${LANG === 'zh' ? `<button class="chip-btn" id="zhBtn" title="题干和选项显示中文对照">中<span class="lbl">中文对照</span></button>` : ''}
        <button class="chip-btn" id="shareBtn" title="${L('导出题库文件发给同学（题目、答案、解析和对应课件页的讲解）', 'Export a quiz file to share (questions, answers, explanations and slide notes)')}">${icon('download')}<span class="lbl">${L('导出', 'Export')}</span></button>
        ${langBtnHTML()}
        <button class="chip-btn" id="themeBtn" title="${L('切换深浅色', 'Light / dark')}">${icon('moon')}</button>
      </div>
    </header>
    <main class="quiz">
      <aside class="qside">
        <div class="qstats" id="qstats"></div>
        <div class="qfilters" id="qfilters"></div>
        <div class="qgrid" id="qgrid"></div>
        <div class="qside-foot">
          <button class="btn sm ghost" id="sumBtn">${icon('check')}${L('成绩单', 'Results')}</button>
          <button class="btn sm ghost" id="redoWrong">${icon('redo')}${L('重做错题', 'Redo wrong')}</button>
          <button class="btn sm ghost danger" id="resetAll">${icon('trash')}${L('清空记录', 'Clear answers')}</button>
        </div>
      </aside>
      <section class="qmain" id="qmain"></section>
      <nav class="qbarm" aria-label="${L('题目', 'Questions')}"><button id="qmPrev" aria-label="${L('上一题', 'Previous')}">${icon('left')}</button><button id="qmNum"></button><button id="qmNext" aria-label="${L('下一题', 'Next')}">${icon('right')}</button></nav>
    </main>`;
  $('#themeBtn').onclick = toggleTheme;
  $('#langBtn').onclick = () => switchLang();
  $('#shareBtn').onclick = () => shareQuiz(id, quiz.title);
  const zhBtn = $('#zhBtn');
  if (zhBtn) {
    zhBtn.setAttribute('aria-pressed', QZ.zh);
    zhBtn.onclick = () => { QZ.zh = !QZ.zh; store.set('quiz.zh', QZ.zh); zhBtn.setAttribute('aria-pressed', QZ.zh); renderQuestion(); };
  }
  const side = on => document.body.classList.toggle('qside-open', on);
  $('#qmPrev').onclick = () => step(-1); $('#qmNext').onclick = () => QZ.view === 'intro' ? gotoQ(QZ.idx) : step(1); $('#qmNum').onclick = () => side(!document.body.classList.contains('qside-open'));
  $('.qside').addEventListener('click', e => { if (e.target.closest('[data-qi], .qside-foot button')) side(false); });
  $('#qgrid').onclick = e => { const b = e.target.closest('[data-qi]'); if (b) gotoQ(+b.dataset.qi); };
  $('#qfilters').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.f) { QZ.filter = b.dataset.f; store.set('quiz.filter', QZ.filter); }
    if (b.dataset.ch) QZ.ch = b.dataset.ch;
    renderSide();
    const vis = visibleIdx();
    if (vis.length && !vis.includes(QZ.idx)) gotoQ(vis[0]);
  };
  $('#redoWrong').onclick = async () => {
    const wrong = qs.filter(q => QZ.ans[q.n] != null && QZ.ans[q.n] !== q.ans);
    if (!wrong.length) return toast(L('没有错题，太棒了', 'No wrong answers. Nice!'));
    try { await api(`quizzes/${encodeURIComponent(id)}/reset`, { method: 'POST', json: { only: wrong.map(q => q.n) } }); }
    catch (e) { return toast(e.message); }
    wrong.forEach(q => { delete QZ.ans[q.n]; delete QZ.typed[q.n]; }); store.set('fill.' + id, QZ.typed);
    QZ.filter = 'weak'; store.set('quiz.filter', 'all');
    gotoQ(qs.indexOf(wrong[0])); toast(L(`已清空 ${wrong.length} 道错题的作答，重新做一遍（“曾错”里能一直找到它们）`, `Cleared ${wrong.length} wrong answers. Try them again (they stay under “Ever wrong”).`));
  };
  $('#resetAll').onclick = async () => {
    if (!await ask(L('清空这套题的全部作答？（“曾错”的累计次数会保留，方便以后找薄弱点）', 'Clear all answers for this quiz? (The “ever wrong” counts are kept so you can find weak spots later.)'))) return;
    try { await api(`quizzes/${encodeURIComponent(id)}/reset`, { method: 'POST', json: {} }); } catch (e) { return toast(e.message); }
    QZ.ans = {}; QZ.typed = {}; store.set('fill.' + id, {}); QZ.filter = 'all'; store.set('quiz.filter', 'all'); gotoQ(0);
  };
  $('#qmain').addEventListener('click', onQuizClick);
  $('#qmain').addEventListener('input', e => {
    const b = e.target.closest('[data-blank]'); if (!b) return;
    const q = qs[QZ.idx]; (QZ.typed[q.n] = QZ.typed[q.n] || [])[+b.dataset.blank] = b.value;
  });
  $('#qmain').addEventListener('keydown', e => {
    const b = e.target.closest('[data-blank]'); if (!b || e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    const next = $(`#qmain [data-blank="${+b.dataset.blank + 1}"]`); next ? next.focus() : submitFill();
  });
  $('#sumBtn').onclick = () => quizSummary();

  const onKey = e => {
    if (e.target.closest('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'Escape') return hidePop();
    if (QZ.view !== 'q') { if (k === 'Enter' && QZ.view === 'intro') { e.preventDefault(); gotoQ(QZ.idx); } return; }
    const q = qs[QZ.idx];
    const pick = /^[1-8]$/.test(k) ? +k - 1 : LET.indexOf(k.toUpperCase());
    if (!isFill(q) && k.length === 1 && pick >= 0 && pick < q.opts.length && QZ.ans[q.n] == null) { answer(pick); return; }
    if (k === 'Enter' && e.target.closest('button, a')) return;
    if (k === 'ArrowRight' || k === 'Enter') { e.preventDefault(); step(1); }
    else if (k === 'ArrowLeft') { e.preventDefault(); step(-1); }
  };
  document.addEventListener('keydown', onKey);
  setCleanup(() => { document.removeEventListener('keydown', onKey); side(false); QZ = null; });
  if (!n && !Object.keys(QZ.ans).length) { renderSide(); renderIntro(); }
  else gotoQ(QZ.idx, true);
}

const everWrong = q => (QZ.prog[q.n]?.wrong || 0) > 0;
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
  if (!vis.length) return;
  let pos = vis.indexOf(QZ.idx);
  if (pos < 0) pos = d > 0 ? -1 : vis.length;   // 当前题已被筛掉：从附近继续
  const next = vis[pos + d];
  if (next == null) {
    if (d < 0) return toast(L('已经是第一题', 'This is the first question'));
    const todo = QZ.quiz.questions.findIndex(q => QZ.ans[q.n] == null);
    if (todo < 0) return quizSummary();
    return toast(L(`还有 ${quizStats(QZ.quiz.questions, QZ.ans).todo} 题没做`, `${quizStats(QZ.quiz.questions, QZ.ans).todo} questions still to do`),
      { label: L('去做', 'Go'), fn: () => gotoQ(todo) });
  }
  gotoQ(next);
}
function gotoQ(i, first) {
  if (!QZ) return;
  QZ.idx = Math.max(0, Math.min(QZ.quiz.questions.length - 1, i));
  QZ.view = 'q';
  const q = QZ.quiz.questions[QZ.idx];
  const h = `#/quiz/${encodeURIComponent(QZ.id)}/${q.n}`;
  if (location.hash !== h) history.replaceState(null, '', h);
  hidePop();
  renderSide(); renderQuestion();
  $(`#qgrid [data-qi="${QZ.idx}"]`)?.scrollIntoView({ block: 'nearest', behavior: first ? 'auto' : 'smooth' });
  if (!first) $('#qmain').scrollTop = 0;
}

function renderSide() {
  const { quiz, ans } = QZ, qs = quiz.questions;
  const s = quizStats(qs, ans), done = s.right + s.wrong;
  const weak = qs.filter(q => everWrong(q) || (ans[q.n] != null && ans[q.n] !== q.ans)).length;
  const pct = done ? Math.round(s.right / done * 100) : 0;
  $('#qmNum').textContent = `${QZ.idx + 1} / ${s.total}`;
  $('#qbar').style.width = (done / s.total * 100) + '%';
  const chRows = Object.entries(quiz.chapters).map(([k, c]) => {
    const cs = quizStats(qs.filter(q => q.chapter === k), ans);
    const w = x => (x / cs.total * 100) + '%';
    const link = c.deck && c.deck_ok ? `<a href="#/deck/${encodeURIComponent(c.deck)}" data-chdeck title="${L('打开这一章的课件', 'Open this chapter’s slides')}">${icon('book')}</a>` : '';
    return `<div class="qch"><span title="${esc(c.title)}">Ch.${esc(k)} ${esc(chTitle(c).replace(/^.*?·\s*/, ''))}</span>
      <span class="stack"><i class="ok" style="width:${w(cs.right)}"></i><i class="bad" style="width:${w(cs.wrong)}"></i></span>
      <em>${cs.right}/${cs.total}</em>${link}</div>`;
  }).join('');
  $('#qstats').innerHTML = `
    <div class="qnums">
      <div><b class="ok">${s.right}</b><span>${L('答对', 'Right')}</span></div>
      <div><b class="bad">${s.wrong}</b><span>${L('答错', 'Wrong')}</span></div>
      <div><b>${s.todo}</b><span>${L('未做', 'To do')}</span></div>
      <div><b>${done ? pct + '%' : '—'}</b><span>${L('正确率', 'Accuracy')}</span></div>
    </div>${chRows}`;
  $$('[data-chdeck]', $('#qstats')).forEach(a => a.onclick = () => setBack(L('回到题目', 'Back to quiz')));
  const fbtn = (f, l, c, t = '') => `<button data-f="${f}" class="${QZ.filter === f ? 'on' : ''}" title="${t}">${l}<span>${c}</span></button>`;
  const cbtn = (k, l) => `<button data-ch="${k}" class="${QZ.ch === k ? 'on' : ''}">${l}</button>`;
  $('#qfilters').innerHTML = `<div class="seg">${fbtn('all', L('全部', 'All'), s.total)}${fbtn('wrong', L('错题', 'Wrong'), s.wrong)}${fbtn('weak', L('曾错', 'Ever wrong'), weak, L('做错过的题，重做对了也保留在这里', 'Questions you ever got wrong, even after redoing them correctly'))}${fbtn('todo', L('未做', 'To do'), s.todo)}</div>
    <div class="seg chs">${cbtn('all', L('全部章节', 'All chapters'))}${Object.keys(quiz.chapters).map(k => cbtn(k, 'Ch.' + esc(k))).join('')}</div>`;
  const vis = new Set(visibleIdx());
  $('#qgrid').innerHTML = qs.map((q, i) => {
    const a = ans[q.n], st = a == null ? '' : a === q.ans ? 'ok' : 'bad';
    return `<button data-qi="${i}" class="${st} ${i === QZ.idx ? 'on' : ''} ${vis.has(i) ? '' : 'dim'} ${everWrong(q) ? 'weak' : ''}" title="Ch.${esc(q.chapter)} · Q${q.n}">${q.n}</button>`;
  }).join('');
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
function renderQuestion() {
  const el = $('#qmain'); if (!el || !QZ) return;
  const { quiz } = QZ, q = quiz.questions[QZ.idx], a = QZ.ans[q.n], done = a != null;
  const ch = quiz.chapters[q.chapter] || {};
  const showZh = LANG === 'zh' && (QZ.zh || done);
  const rec = QZ.prog[q.n] || {};
  const fill = isFill(q), typed = QZ.typed[q.n] || [];
  const opts = fill ? '' : q.opts.map((t, i) => {
    const cls = !done ? '' : i === q.ans ? 'right' : i === a ? 'wrong' : 'other';
    const mark = !done ? '' : i === q.ans ? `<span class="tag ok">${L('正确答案', 'Correct')}</span>` : i === a ? `<span class="tag bad">${L('你的选择', 'Your answer')}</span>` : '';
    return `<button class="opt ${cls}" data-pick="${i}" ${done ? 'disabled' : ''}>
      <span class="key">${LET[i]}</span>
      <span class="txt"><span class="en">${quizInline(t)}</span>${showZh && q.opts_zh?.[i] && q.opts_zh[i] !== t ? `<span class="zh">${quizInline(q.opts_zh[i])}</span>` : ''}</span>${mark}</button>`;
  }).join('');
  const deckLink = ch.deck && ch.deck_ok && q.page
    ? `<button class="btn" data-act="deck">${icon('book')}${L(`看课件 · Ch.${esc(q.chapter)} 第 ${q.page} 页`, `Slides · Ch.${esc(q.chapter)} page ${q.page}`)}</button>` : '';
  // 术语第二列：中文模式是中文释义；英文模式只显示英文的那部分
  const terms = (q.terms || []).map(([en, zh, note]) => {
    const mean = forLang(zh), nt = forLang(note), saved = inVocab(termWord(en));
    return `<tr><td class="t-en"><button data-say="${esc(en)}" title="${L('查词并发音', 'Look up and pronounce')}">${esc(en)}${icon('speak')}</button></td>
    <td class="t-zh" ${mean ? '' : `data-fill="${esc(termWord(en))}"`}>${esc(mean)}${nt ? `<span class="t-note">${esc(nt)}</span>` : ''}</td>
    <td class="t-save"><button class="ibtn ${saved ? 'on' : ''}" data-term="${esc(termWord(en))}" data-zh="${esc(hasCJK(zh) ? zh : '')}" data-en="${esc(hasCJK(zh) ? '' : zh)}" title="${saved ? L('已在单词本', 'In your word book') : L('加入单词本', 'Add to word book')}">${icon('star')}</button></td></tr>`;
  }).join('');
  const verdict = !done ? '' : a === q.ans
    ? `<div class="verdict ok">${icon('check')}<b>${L('回答正确', 'Correct')}</b><span>${fill ? '' : `${L('答案', 'Answer')} ${LET[q.ans]}`}${rec.wrong ? L(` · 之前错过 ${rec.wrong} 次`, ` · wrong ${rec.wrong}× before`) : ''}</span></div>`
    : `<div class="verdict bad">${icon('x')}<b>${L('回答错误', 'Wrong')}</b><span>${fill ? fillScore(q, typed) : L(`你选了 ${LET[a]}，正确答案是 ${LET[q.ans]}`, `You chose ${LET[a]}; the answer is ${LET[q.ans]}`)}${rec.wrong > 1 ? L(` · 累计错 ${rec.wrong} 次`, ` · wrong ${rec.wrong}× in total`) : ''}</span></div>`;
  const expEn = q.exp_en || q.why;
  const stem = quizStem(q.q, showZh && q.q_zh);
  const total = quiz.questions.length;
  const lastTodo = done && !quiz.questions.some(x => QZ.ans[x.n] == null);
  const st = quizStats(quiz.questions, QZ.ans);
  el.innerHTML = `<article class="qcard ${QZ.just === q.n ? 'just' : 'enter'}">
    <div class="qtrack" title="${L(`已做 ${st.right + st.wrong} / ${total}`, `${st.right + st.wrong} of ${total} done`)}">${quiz.questions.map((x, i) => {
      const v = QZ.ans[x.n]; return `<i class="${v == null ? '' : v === x.ans ? 'ok' : 'bad'} ${i === QZ.idx ? 'on' : ''}"></i>`; }).join('')}</div>
    <div class="kicker"><span class="num">${pad2(q.n)}</span><span class="of">/ ${total}</span>
      <span class="qch-tag">Ch.${esc(q.chapter)} · ${esc(ch.title || '')}</span>${rec.wrong ? `<span class="weak-tag" title="${L('做错过的题', 'You got this wrong before')}">${L('曾错', 'Ever wrong')} ${rec.wrong}</span>` : ''}</div>
    ${fill ? `<div class="qtext qrich qfill">${fillBlanks(stem.en, q, { typed: done && a === q.ans && !typed.length ? fillAnswers(q) : typed, done, label: i => L(`第 ${i} 空`, `Blank ${i}`) })}</div>` : `<div class="qtext qrich" role="heading" aria-level="1">${stem.en}</div>`}
    ${stem.zh ? `<div class="qzh qrich">${stem.zh}</div>` : ''}${stem.code ? `<div class="qrich qstem">${stem.code}</div>` : ''}
    ${!fill ? `<div class="opts">${opts}</div>` : done ? '' : `<div class="row fillbtns"><button class="btn primary" data-act="submit">${icon('check')}${L('提交', 'Submit')}</button><button class="btn ghost" data-act="reveal">${L('不会，看答案', 'Show the answer')}</button></div>`}
    ${!done ? `<p class="qhint muted">${fill ? L('填好按回车到下一空，最后一空按回车提交。大小写、空格、连字符和单复数不影响判分。', 'Press Enter to go to the next blank; Enter in the last one submits. Case, spaces, hyphens and plurals do not matter.') : L('点选项作答，或按键盘 A–D / 1–4；← → 切换题目；题干里的生词可以划词查、收藏进单词本。', 'Click an option or press A–D / 1–4; ← → to move between questions. Select any word to look it up and save it.')}</p>` : ''}
    ${done ? `<section class="explain">
      ${verdict}
      ${fill && a !== q.ans && typed.some(t => String(t || '').trim()) ? `<div class="row fillown"><button class="btn sm ghost" data-act="own">${icon('check')}${L('我写的意思一样，算对', 'Mine means the same: count it')}</button></div>` : ''}
      ${LANG === 'zh' ? `${q.exp_zh ? `<h2>中文解析</h2><div class="exp-zh qrich">${quizText(q.exp_zh)}</div>` : ''}
        ${expEn ? `<h2>English</h2><div class="exp-en qrich">${quizText(expEn)}</div>` : ''}`
        : expEn ? `<h2>Explanation</h2><div class="exp-en qrich">${quizText(expEn)}</div>`
        : q.exp_zh ? `<h2>Explanation <small class="muted">(only in Chinese so far)</small></h2><div class="exp-zh qrich">${quizText(q.exp_zh)}</div>` : ''}
      ${terms ? `<h2>${L('关键词', 'Key terms')} <small class="muted">${L('点 ☆ 加入单词本', 'click ☆ to save')}</small></h2><table class="terms">${terms}</table>` : ''}
      ${slideNoteHTML(quiz.slide_notes?.[q.chapter]?.[q.page], q.page)}
      ${deckLink ? `<div class="from">${icon('bulb')}<div><b>${L('题目出处', 'Source')} · </b>${L(`${esc(chTitle(ch))}，第 ${q.page} 页。去课件里看看这道题考的原文。`, `${esc(chTitle(ch))}, page ${q.page}. See the slide this question is based on.`)}<div class="row">${deckLink}</div></div></div>` : ''}
    </section>` : ''}
    <div class="qnav">
      <button class="btn" data-act="prev">${icon('left')}${L('上一题', 'Previous')}</button>
      ${done ? `<button class="btn ghost sm" data-act="redo">${icon('redo')}${L('重做这题', 'Redo')}</button>` : `${deckLink ? `<button class="btn ghost sm" data-act="deck">${icon('book')}${L('先看课件', 'See the slide first')}</button>` : ''}`}
      <span class="spacer"></span>
      ${lastTodo ? `<button class="btn primary" data-act="summary">${icon('check')}${L('看成绩单', 'See results')}</button>`
        : `<button class="btn ${done ? 'primary' : ''}" data-act="next">${L('下一题', 'Next')}${icon('right')}</button>`}
    </div>
  </article>`;
  fillTermCells(el);
  QZ.just = null;
}

// 开始页：题量、章节、上次的成绩
function renderIntro() {
  const el = $('#qmain'); if (!el || !QZ) return;
  QZ.view = 'intro';
  const { quiz } = QZ, qs = quiz.questions;
  const chs = Object.entries(quiz.chapters).map(([k, c]) => `<li><span class="qch-tag">Ch.${esc(k)}</span>${esc(chTitle(c).replace(/^.*?·\s*/, ''))}<em>${L(`${qs.filter(q => q.chapter === k).length} 题`, pl(qs.filter(q => q.chapter === k).length, 'question'))}</em></li>`).join('');
  const weak = qs.filter(everWrong).length;
  el.innerHTML = `<article class="qcard qintro enter">
    <span class="qi-badge">${icon('spark')}</span>
    <h1>${esc(quiz.title)}</h1>
    <p class="muted">${L(`${qs.length} 道选择题 · 大约 ${Math.max(1, Math.round(qs.length * 0.6))} 分钟`, `${pl(qs.length, 'question')} · about ${Math.max(1, Math.round(qs.length * 0.6))} min`)}${weak ? L(` · 之前错过 ${weak} 题`, ` · ${weak} got wrong before`) : ''}</p>
    ${chs ? `<ul class="qi-chs">${chs}</ul>` : ''}
    <div class="qi-how keys">
      <span><kbd>A</kbd>–<kbd>D</kbd> ${L('作答', 'answer')}</span><span><kbd>←</kbd><kbd>→</kbd> ${L('换题', 'move')}</span><span><kbd>Enter</kbd> ${L('下一题', 'next')}</span>
    </div>
    <button class="btn primary lg" data-act="start">${L('开始答题', 'Start')}${icon('right')}</button>
  </article>`;
}

// 成绩单：总分、每章、错题回顾
function quizSummary() {
  const el = $('#qmain'); if (!el || !QZ) return;
  QZ.view = 'sum';
  hidePop();
  const { quiz, ans } = QZ, qs = quiz.questions, s = quizStats(qs, ans), done = s.right + s.wrong;
  const pct = done ? Math.round(s.right / done * 100) : 0;
  const R0 = 52, C = 2 * Math.PI * R0;
  const say = !done ? L('还没开始做题', 'No answers yet') : pct >= 90 ? L('非常扎实！', 'Excellent!') : pct >= 75 ? L('掌握得不错', 'Good work') : pct >= 60 ? L('及格了，再看看错题', 'A pass. Review the ones you missed') : L('先回课件把错题对应的页再读一遍', 'Go back to the slides for the ones you missed');
  const wrong = qs.map((q, i) => [q, i]).filter(([q]) => ans[q.n] != null && ans[q.n] !== q.ans);
  const chRows = Object.entries(quiz.chapters).map(([k, c]) => {
    const cs = quizStats(qs.filter(q => q.chapter === k), ans), w = x => (cs.total ? x / cs.total * 100 : 0) + '%';
    return `<div class="qch"><span>Ch.${esc(k)} ${esc(chTitle(c).replace(/^.*?·\s*/, ''))}</span><span class="stack"><i class="ok" style="width:${w(cs.right)}"></i><i class="bad" style="width:${w(cs.wrong)}"></i></span><em>${cs.right}/${cs.total}</em></div>`;
  }).join('');
  el.innerHTML = `<article class="qcard qsum enter">
    <div class="qs-top">
      <svg class="ring" viewBox="0 0 120 120"><circle cx="60" cy="60" r="${R0}" class="bg"/><circle cx="60" cy="60" r="${R0}" class="fg ${pct >= 60 ? 'ok' : 'bad'}" style="--c:${C}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"/>
        <text x="60" y="58" text-anchor="middle" class="pct">${done ? pct + '%' : '—'}</text><text x="60" y="78" text-anchor="middle" class="lbl">${L('正确率', 'accuracy')}</text></svg>
      <div><h1>${say}</h1>
        <p class="qs-nums"><b class="ok">${s.right}</b> ${L('对', 'right')} · <b class="bad">${s.wrong}</b> ${L('错', 'wrong')}${s.todo ? ` · <b>${s.todo}</b> ${L('未做', 'to do')}` : ''} · ${L(`共 ${s.total} 题`, `${s.total} in total`)}</p>
        <div class="row wrap">
          ${wrong.length ? `<button class="btn primary" data-act="redowrong">${icon('redo')}${L(`重做 ${wrong.length} 道错题`, `Redo ${wrong.length} wrong`)}</button>` : ''}
          ${s.todo ? `<button class="btn ${wrong.length ? '' : 'primary'}" data-act="todo">${L('继续做没做的题', 'Finish the rest')}${icon('right')}</button>` : ''}
          <button class="btn ghost" data-act="again">${icon('redo')}${L('全部重来', 'Start over')}</button>
          <a class="btn ghost" href="#/quizzes">${L('返回题库', 'All quizzes')}</a>
        </div></div>
    </div>
    ${chRows ? `<h2>${L('各章节', 'By chapter')}</h2><div class="qs-chs">${chRows}</div>` : ''}
    ${wrong.length ? `<h2>${L('错题回顾', 'Review what you missed')}</h2><ol class="qs-wrong">${wrong.map(([q, i]) => {
      const zh = LANG === 'zh';
      const exp = zh ? (q.exp_zh || q.exp_en || q.why) : (q.exp_en || q.why || q.exp_zh);
      return `<li><button class="qs-q" data-act="goto" data-qi="${i}"><span class="num">${pad2(q.n)}</span>${esc(quizLine(zh && q.q_zh ? q.q_zh : q.q))}</button>
        ${isFill(q) ? `<div class="qs-ans">${(QZ.typed[q.n] || []).some(Boolean) ? `<span class="bad">${icon('x')}${esc(q.blanks.map((_, k) => QZ.typed[q.n][k] || '—').join('；'))}</span>` : ''}<span class="ok">${icon('check')}${esc(fillAnswers(q, QZ.typed[q.n]).join('；'))}</span></div>` : `<div class="qs-ans"><span class="bad">${icon('x')}${LET[ans[q.n]]}. ${quizInline((zh && q.opts_zh?.[ans[q.n]]) || q.opts[ans[q.n]])}</span>
          <span class="ok">${icon('check')}${LET[q.ans]}. ${quizInline((zh && q.opts_zh?.[q.ans]) || q.opts[q.ans])}</span></div>`}
        ${exp ? `<div class="muted qrich">${quizText(exp)}</div>` : ''}</li>`;
    }).join('')}</ol>` : done ? `<p class="qs-clean">${icon('check')}${L('没有错题。', 'Nothing wrong.')}</p>` : ''}
  </article>`;
  el.scrollTop = 0;
  $$('#qgrid [data-qi]').forEach(b => b.classList.remove('on'));
}

function slideNoteHTML(n, page) {
  if (!n) return '';
  const pts = (n.p || []).map(x => `<li>${esc(forLang(x) || x)}</li>`).join('');
  return `<details class="slidenote"><summary>${icon('book')}${L(`课件第 ${page} 页的讲解`, `Slide ${page} notes`)}${n.t ? ` · <b>${esc(n.t)}</b>` : ''}</summary>
    ${n.s ? `<p class="sn-s">${esc(n.s)}</p>` : ''}${pts ? `<ul>${pts}</ul>` : ''}${n.tip ? `<p class="sn-tip">${icon('bulb')}${esc(n.tip)}</p>` : ''}</details>`;
}

function saveAnswer(n, a) {
  api(`quizzes/${encodeURIComponent(QZ.id)}/answer`, { method: 'POST', json: { n, a } })
    .catch(e => toast(L('作答没保存上：', 'Answer not saved: ') + e.message));
}
function answer(i) {
  const q = QZ.quiz.questions[QZ.idx];
  QZ.ans[q.n] = i;
  const rec = QZ.prog[q.n] = QZ.prog[q.n] || { tries: 0, wrong: 0 };
  rec.tries++; if (i !== q.ans) rec.wrong++;
  saveAnswer(q.n, i);
  QZ.just = q.n;
  renderSide(); renderQuestion();
  $('.explain')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

const fillScore = (q, typed) => { if (!typed.some(Boolean)) return ''; const g = gradeFill(q, typed); return L(`${g.length} 个空对了 ${g.filter(Boolean).length} 个`, `${g.filter(Boolean).length} of ${g.length} blanks right`); };
function submitFill(reveal = false) {
  const q = QZ.quiz.questions[QZ.idx]; if (!isFill(q) || QZ.ans[q.n] != null) return;
  const typed = $$('#qmain [data-blank]').map(b => b.value.trim());
  const empty = typed.findIndex(t => !t);
  if (!reveal && empty >= 0) { $(`#qmain [data-blank="${empty}"]`).focus(); return toast(L('还有空没填；不会的话点“看答案”', 'Some blanks are empty. Use “Show the answer” if you are stuck.')); }
  QZ.typed[q.n] = typed; store.set('fill.' + QZ.id, QZ.typed);
  answer(gradeFill(q, typed).every(Boolean) ? q.ans : 1 - q.ans);
}

function quizCtx(q, w) {
  const k = w.toLowerCase();
  const sents = t => String(t || '').split(/(?<=[.!?])\s+/);
  for (const t of [q.q, ...sents(q.exp_en), ...sents(q.why), ...q.opts]) if (t && t.toLowerCase().includes(k)) return quizLine(t);
  return quizLine(q.q);
}
const termWord = en => en.replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
function quizSrc(w) {
  const q = QZ.quiz.questions[QZ.idx];
  return { course: QZ.quiz.course || null, src: [{ kind: 'quiz', id: QZ.id, n: q.n, ctx: quizCtx(q, w) }] };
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
  const p = e.target.closest('[data-pick]');
  if (p && !p.disabled) return answer(+p.dataset.pick);
  const b = e.target.closest('[data-act]'); if (!b) return;
  const q = QZ.quiz.questions[QZ.idx];
  switch (b.dataset.act) {
    case 'prev': return step(-1);
    case 'next': return step(1);
    case 'start': return gotoQ(QZ.idx);
    case 'summary': return quizSummary();
    case 'goto': return gotoQ(+b.dataset.qi);
    case 'redowrong': return $('#redoWrong').click();
    case 'again': return $('#resetAll').click();
    case 'todo': { const i = QZ.quiz.questions.findIndex(x => QZ.ans[x.n] == null); return gotoQ(i < 0 ? 0 : i); }
    case 'submit': return submitFill();
    case 'reveal': return submitFill(true);
    case 'own': return answer(q.ans);
    case 'redo': delete QZ.ans[q.n]; delete QZ.typed[q.n]; store.set('fill.' + QZ.id, QZ.typed); saveAnswer(q.n, null); renderSide(); return renderQuestion();
    case 'deck': {
      const ch = QZ.quiz.chapters[q.chapter];
      setBack(L(`回到第 ${q.n} 题`, `Back to Q${q.n}`));
      location.hash = `#/deck/${encodeURIComponent(ch.deck)}/${q.page}`;
    }
  }
}

export { QZ, LET, chTitle, quizStats, ansOf, migrateQuiz, migrateOldQuizzes, setBack, backChip, openQuiz, everWrong, visibleIdx, step, gotoQ, renderSide, fillTermCells, renderQuestion, renderIntro, quizSummary, slideNoteHTML, saveAnswer, answer, quizCtx, termWord, quizSrc, onQuizClick };
