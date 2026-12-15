/* 课程首页与课程页：课程卡片、课件卡片、批量操作、导入 */
import { api, ask, pollJob, srvMsg, toast, undoToast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { APP } from '../core/prefs.js';
import { $, $$, esc, icon, pad2, pad3, store } from '../core/util.js';
import { COURSE_JOBS, batchQuizDialog, bindCourseJobBars, collectTerms, copyText, courseGenDialog, courseJobBar, plannerDialog, studioDialog, trackCourseJob } from '../features/ai-tasks.js';
import { printDialog } from '../features/print-dialog.js';
import { byTerm, termDialog, termHTML, termOptions, wireTerms } from '../features/terms.js';
import { isDue, loadVocab } from '../features/vocab-data.js';
import { cleanup, pageBar, refreshNav, setCleanup, sideFromManifest, sideRefresh, wireBar } from '../router.js';
import { PL, importPaper } from './papers.js';
import { migrateOldQuizzes } from './quiz.js';

/* ================================================================ 课程首页 */
const pendingImports = new Map(); // key -> {name, job, course}
let HOME = null;
const courseName = (m, id) => (m?.courses || []).find(c => c.id === id)?.name || '';

async function showLibrary(cf) {
  document.body.classList.remove('reading');
  document.title = APP();
  $('#app').innerHTML = pageBar('home') + `
    <main class="lib home-main">
      <div id="home"><div class="skel h"></div></div>
      <input type="file" id="file" accept=".pptx,.ppt,.pdf,.odp,.key,.zip" multiple hidden>
      <input type="file" id="pkgFile" accept=".zip" hidden>
    </main>`;
  wireBar();
  HOME = { cf, course: null, m: null, sel: null, tab: store.get('ctab', 'decks'), q: '' };
  $('#pkgFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importPackage(f, HOME.cf && HOME.cf !== '-' ? HOME.cf : null); };
  $('#file').onchange = e => { [...e.target.files].forEach(f => startImport(f, HOME.course)); e.target.value = ''; };
  await renderHome();
  refreshNav('home');
  const t = setInterval(() => { if (pendingImports.size) renderHome(); }, 1200);
  const away = e => { if (!e.target.closest('.mwrap')) $$('.menu-pop').forEach(x => { x.hidden = true; }); };
  document.addEventListener('click', away);
  setCleanup(() => { clearInterval(t); $('#bulkbar')?.remove(); document.removeEventListener('click', away); });
}
// 最近读过的课件（“继续阅读”）
function pushRecent(id) {
  const r = store.get('recent', []).filter(x => x.id !== id);
  r.unshift({ id, at: Date.now() });
  store.set('recent', r.slice(0, 12));
}
// 手机列表里：上次读到哪
const readAt = d => { const at = store.get('page.' + d.id, 0); return at ? `<span class="rd">${at === 'intro' ? L('读到导读', 'At overview') : at === 'summary' ? L('读到总结', 'At summary') : L(`读到第 ${at} 页`, `At p. ${at}`)}</span>` : ''; };
function deckCard(d) {
  const pct = d.pages ? Math.round(d.noted / d.pages * 100) : 0;
  const href = `#/deck/${encodeURIComponent(d.id)}`;
  return `<article class="deck" ${d.example ? '' : `data-did="${esc(d.id)}"`}>
    <span class="selbox">${icon('check')}</span>
    <a class="cover" href="${href}" style="background-image:url('${d.base}thumbs/001.jpg')" aria-label="${esc(d.title)}"></a>
    ${d.order != null ? `<span class="ord" title="${L('课程顺序', 'Order in the course')}">${pad2(d.order)}${d.unit ? `<small>${esc(d.unit)}</small>` : ''}</span>` : ''}
    ${d.example ? '' : `<button class="ibtn menu" data-dmenu="${esc(d.id)}" title="${L('课件设置', 'Deck settings')}">${icon('dots')}</button>`}
    <div class="body">
      <h3><a href="${href}">${esc(d.title)}</a></h3>
      <div class="meta ${pct === 100 ? 'full' : ''}">${d.example ? `<span class="badge">${L('示例', 'Sample')}</span>` : ''}<span>${L(`${d.pages} 页`, `${d.pages} pages`)}</span>${readAt(d)}
        <span class="meter" title="${L('已有讲解', 'Notes')} ${d.noted}/${d.pages}"><i style="width:${pct}%"></i></span><span class="np">${L('讲解', 'Notes')} ${d.noted}/${d.pages}</span>
        ${d.marks ? `<span class="mk" title="${L(`${d.marks} 页有标注`, `${d.marks} annotated pages`)}">${icon('edit')}${d.marks}</span>` : ''}</div>
    </div></article>`;
}
// 课件按章节号排（标题里的 Ch.3 / Chapter_03），没有章节号的按标题
const chapterNo = t => { const m = String(t).match(/ch(?:apter)?[\s._-]*0*(\d+)/i); return m ? +m[1] : Infinity; };
// 按课程计划排过序的（order）排在最前，按 order；其余按章节号
const ordNo = d => (d.order == null ? Infinity : +d.order);
const byChapter = (a, b) => (ordNo(a) - ordNo(b)) || chapterNo(a.title) - chapterNo(b.title) || a.title.localeCompare(b.title, 'zh');
function stackBar(st) {
  const w = x => (st.total ? x / st.total * 100 : 0) + '%';
  return `<span class="stack"><i class="ok" style="width:${w(st.right)}"></i><i class="bad" style="width:${w(st.wrong)}"></i></span>`;
}
function quizCard(z) {
  const st = z.stats, done = st.right + st.wrong;
  return `<article class="quiz-card" data-zid="${esc(z.id)}"><span class="selbox">${icon('check')}</span>
    <a class="qc-link" href="#/quiz/${encodeURIComponent(z.id)}">
      <span class="qc-icon">${icon('check')}</span>
      <span class="qc-body"><b>${esc(z.title)}</b>
        <small>${L(`${z.count} 题`, pl(z.count, 'question'))} · ${z.chapters.map(c => 'Ch.' + esc(c.key)).join(' / ')} · ${L('已做', 'done')} ${done}/${z.count}${st.wrong ? ` · <span class="bad">${L('错', 'wrong')} ${st.wrong}</span>` : ''}</small>
        ${stackBar(st)}</span></a>
    <button class="ibtn" data-qmenu="${esc(z.id)}" title="${L('题库设置', 'Quiz settings')}">${icon('dots')}</button></article>`;
}
function pendingCards(course) {
  return [...pendingImports.values()].filter(p => (p.course || '') === (course || '')).map(p => {
    const j = p.job || {}; const pct = j.total ? Math.round(j.done / j.total * 100) : 4;
    const failed = j.status === 'error';
    return `<article class="deck pending ${failed ? 'failed' : ''}">
      <div class="cover">${esc(srvMsg(failed ? j.message : (j.message || L('正在上传…', 'Uploading…'))))}</div>
      <div class="body"><h3>${esc(p.name)}</h3>
        <div class="meta">${failed ? `<button class="btn sm" data-dismiss="${esc(p.id)}">${L('知道了', 'OK')}</button>` : `<span class="meter"><i style="width:${pct}%"></i></span><span>${pct}%</span>`}</div></div></article>`;
  }).join('');
}

async function renderHome() {
  const el = $('#home'); if (!el) return;
  let m, words = [];
  try { [m, words] = await Promise.all([api('manifest'), loadVocab()]); } catch (e) { toast(e.message); return; }
  if (!$('#home')) return;
  if (await migrateOldQuizzes(m)) return renderHome();
  HOME.m = m;
  sideFromManifest(m);
  const groups = m.courses.map(c => ({ ...c, key: c.id }));
  const un = m.unassigned;
  const loosePending = [...pendingImports.values()].some(p => !p.course);
  if (un.decks.length || un.quizzes.length || loosePending || !groups.length)
    groups.push({ key: '', id: '-', name: L('未分类', 'Unsorted'), color: '#847e72', decks: un.decks, quizzes: un.quizzes, loose: true });
  if (!HOME.cf) return renderOverview(el, m, groups, words);
  const g = groups.find(x => HOME.cf === '-' ? x.loose : x.id === HOME.cf);
  if (!g) { location.hash = '#/'; return; }
  renderCoursePage(el, m, g, words);
}
const notePct = ds => { const p = ds.reduce((a, d) => a + (d.pages || 0), 0); return p ? Math.round(ds.reduce((a, d) => a + (d.noted || 0), 0) / p * 100) : 0; };
// 把文件拖到某门课（卡片或课程页）上，就导入到那门课
function dropToCourse(node, course) {
  const files = e => e.dataTransfer.types.includes('Files');      // 拖的是课程卡片（归学期）就不管
  node.addEventListener('dragover', e => { if (!files(e)) return; e.preventDefault(); node.classList.add('over'); });
  node.addEventListener('dragleave', e => { if (!node.contains(e.relatedTarget)) node.classList.remove('over'); });
  node.addEventListener('drop', e => {
    if (!files(e)) return;
    e.preventDefault(); e.stopPropagation(); node.classList.remove('over');
    [...e.dataTransfer.files].forEach(f => startImport(f, course || null));
  });
}
// 总览：继续阅读 + 课程卡片
function renderOverview(el, m, groups, words) {
  document.title = APP();
  const real = groups.filter(g => !g.loose || g.decks.some(d => !d.example) || g.quizzes.length || pendingCards('').length);
  const allDecks = groups.flatMap(g => g.decks.map(d => ({ ...d, cname: g.loose ? '' : g.name, ccolor: g.color })));
  const nDecks = new Set(allDecks.filter(d => !d.example).map(d => d.id)).size, nQuiz = groups.reduce((a, g) => a + g.quizzes.length, 0);
  const recent = store.get('recent', []).map(r => allDecks.find(d => d.id === r.id)).filter(Boolean).slice(0, 4);
  const due = words.filter(isDue).length;
  const card = g => {
    const ds = g.decks.slice().sort(byChapter), nW = g.loose ? 0 : words.filter(v => v.course === g.id).length, pct = notePct(ds);
    const thumbs = ds.slice(0, 3).map(d => `<img src="${d.base}thumbs/001.jpg" alt="" loading="lazy" width="320" height="180">`).join('');
    return `<a class="ccard" href="#/course/${encodeURIComponent(g.id)}" data-course="${esc(g.key)}" ${g.loose ? '' : `data-cid="${esc(g.id)}"`} style="--cc:${esc(g.color)}">
      <div class="cc-cover ${thumbs ? '' : 'none'}">${thumbs || `<span>${esc((g.code || g.name).slice(0, 4))}</span>`}</div>
      <div class="cc-body">
        <div class="cc-t"><i></i><b>${esc(g.name)}</b>${g.code ? `<small>${esc(g.code)}</small>` : ''}</div>
        <div class="cc-meta">${[L(`${ds.length} 份课件`, pl(ds.length, 'deck')), L(`${g.quizzes.length} 套题`, pl(g.quizzes.length, 'quiz', 'quizzes')), nW ? L(`${nW} 个生词`, pl(nW, 'word')) : ''].filter(Boolean).join(' · ')}</div>
        ${ds.length ? `<div class="cc-prog"><span class="meter"><i style="width:${pct}%"></i></span><small>${L('讲解', 'Notes')} ${pct}%</small></div>` : ''}
      </div></a>`;
  };
  const add = `<button class="ccard add" id="addCourse"><span class="big">${icon('plus')}</span><b>${L('新建课程', 'New course')}</b><small>${L('之后把课件拖到课程卡片上就能导入', 'Then drop slides onto a course card to import them')}</small></button>`;
  el.innerHTML = `
    <div class="lib-head">
      <div><h1>${L('我的课程', 'My courses')}</h1><p>${real.length ? L(`${m.courses.length} 门课 · ${nDecks} 份课件 · ${nQuiz} 套题`, `${pl(m.courses.length, 'course')} · ${pl(nDecks, 'deck')} · ${pl(nQuiz, 'quiz', 'quizzes')}`) : L('按课程整理课件、讲解、题库和生词。', 'Slides, notes, quizzes and words, organised by course.')}</p></div>
      <div class="row"><button class="btn" id="pkgBtn" title="${L('导入同学发来的 .lecta.zip 资源包（课件、讲解、题库）', 'Import a .lecta.zip package from a classmate (slides, notes, quizzes)')}">${icon('upload')}${L('导入资源包', 'Import package')}</button>
        <button class="btn" id="newTerm">${icon('folder')}${L('新建学期', 'New semester')}</button>
        <button class="btn primary" id="newCourse">${icon('plus')}${L('新建课程', 'New course')}</button></div>
    </div>
    ${recent.length || due ? `<section class="h-sec"><h2>${L('继续学习', 'Pick up where you left off')}</h2><div class="recent">
      ${recent.map(d => { const at = store.get('page.' + d.id, 1), doc = typeof at === 'string' ? at : '';   // 停在导读 / 总结页
        const pg = doc ? (doc === 'intro' ? 1 : d.pages || 1) : Math.min(+at || 1, d.pages || 1); return `<a class="rcard" href="#/deck/${encodeURIComponent(d.id)}/${doc || pg}">
        <span class="rc-thumb" style="background-image:url('${d.base}thumbs/${pad3(pg)}.jpg')"></span>
        <span class="rc-body"><b>${esc(d.title)}</b><small>${d.cname ? `<i style="background:${esc(d.ccolor)}"></i><span class="rc-c">${esc(d.cname)}</span>·` : ''}<span class="rc-p">${doc ? (doc === 'intro' ? L('导读', 'Overview') : L('总结', 'Summary')) : L(`第 ${pg} / ${d.pages} 页`, `p. ${pg} of ${d.pages}`)}</span></small>
          <span class="meter"><i style="width:${Math.round(pg / (d.pages || 1) * 100)}%"></i></span></span></a>`; }).join('')}
      ${due ? `<a class="rcard rc-words" href="#/vocab/review"><span class="rc-icon">${icon('cards')}</span><span class="rc-body"><b>${L(`${due} 个单词待复习`, `${pl(due, 'word')} due`)}</b><small>${L('点这里开始今天的复习', 'Start today’s review')}</small></span></a>` : ''}
    </div></section>` : ''}
    <section class="h-sec terms"><h2>${m.terms?.length ? L('学期', 'Semesters') : L('课程', 'Courses')}</h2>
      ${m.terms?.length ? byTerm(m.terms, real).map(t => termHTML(t, m.terms, card, t.current ? add : '')).join('') + (m.terms.some(t => t.current) ? '' : `<div class="cgrid">${add}</div>`)
        : `<div class="cgrid">${real.map(card).join('')}${add}</div>`}
    </section>`;
  $('#newCourse').onclick = $('#addCourse').onclick = () => courseDialog();
  $('#newTerm').onclick = () => termDialog(null, renderHome, m.terms || []);
  wireTerms(el, m.terms || [], renderHome);
  $('#pkgBtn').onclick = () => $('#pkgFile').click();
  $$('.ccard[data-course]', el).forEach(c => dropToCourse(c, c.dataset.course));
  m.courses.forEach(c => { if (c.job && !COURSE_JOBS.has(c.id)) trackCourseJob(c.id, c.job); });
  renderBulkBar();
}
// 单门课程：课件 / 题库两个标签页，操作收进“⋯”
function renderCoursePage(el, m, g, words) {
  document.title = g.name + ' · ' + APP();
  const ds = g.decks.slice().sort(byChapter), editable = ds.some(d => !d.example) || g.quizzes.length;
  const nW = g.loose ? 0 : words.filter(v => v.course === g.id).length;
  const dueW = g.loose ? 0 : words.filter(v => v.course === g.id && isDue(v)).length;
  const right = g.quizzes.reduce((a, z) => a + z.stats.right, 0), wrong = g.quizzes.reduce((a, z) => a + z.stats.wrong, 0);
  const pend = pendingCards(g.key), tab = HOME.tab === 'quizzes' ? 'quizzes' : 'decks';
  const stat = (b, l, extra = '') => `<div class="cp-stat"><b>${b}</b><span>${l}</span>${extra}</div>`;
  el.innerHTML = `
    <section class="course cpage" data-course="${esc(g.key)}" style="--cc:${esc(g.color)}">
      <a class="cp-crumb" href="#/">${icon('left')}${L('全部课程', 'All courses')}</a>
      <div class="cp-head">
        <span class="cbar"></span>
        <div class="ct"><h1>${esc(g.name)}</h1><p>${[g.code, g.desc].filter(Boolean).map(esc).join(' · ') || (g.loose ? L('还没放进任何课程的课件和题库', 'Decks and quizzes not in a course yet') : '')}</p></div>
        <span class="spacer"></span>
        <div class="row cp-acts">
          ${editable ? `<button class="btn" id="selBtn" title="${L('勾选多份课件或题库，一起移动、删除、生成讲解或出题', 'Tick several decks or quizzes to move, delete, write notes or make quizzes in one go')}">${icon('check')}${L('批量管理', 'Select')}</button>` : ''}
          ${ds.length ? `<button class="btn" data-squiz="${esc(g.key)}" title="${L('根据这门课的课件出选择题', 'Write practice questions from this course’s slides')}">${icon('spark')}${L('AI 出题', 'AI quiz')}</button>` : ''}
          <button class="btn primary" data-import="${esc(g.key)}">${icon('upload')}${L('导入课件', 'Import slides')}</button>
          ${g.loose ? '' : `<div class="mwrap"><button class="ibtn" id="cpMore" title="${L('更多', 'More')}">${icon('dots')}</button>
            <div class="menu-pop" id="cpMenu" hidden>
              ${ds.some(d => !d.example) ? `<button data-genall="${esc(g.id)}">${icon('book')}<span>${L('一键生成讲解', 'Write all notes')}<small>${L('为这门课所有课件写 AI 讲解', 'AI notes for every deck')}</small></span></button>
                <button data-plan="${esc(g.id)}">${icon('cards')}<span>${L('按课程计划排序', 'Order by planner')}<small>${L('AI 给课件排顺序、编号、起名', 'AI orders, numbers and names decks')}</small></span></button>` : ''}
              ${ds.some(d => d.guide) ? `<button data-cprint="${esc(g.id)}">${icon('printer')}<span>${L('导出总结 PDF', 'Export summaries')}<small>${L('整门课合成一个 PDF，也可以自选', 'One PDF for the course, or pick decks')}</small></span></button>` : ''}
              <button data-cpack="${esc(g.id)}">${icon('download')}<span>${L('打包整门课', 'Pack course')}<small>${L('导出 .zip 发给同学', 'Export a .zip for classmates')}</small></span></button>
              <button data-cedit="${esc(g.id)}">${icon('edit')}<span>${L('课程设置', 'Course settings')}<small>${L('名称、代码、颜色，或删除', 'Name, code, colour, or delete')}</small></span></button>
            </div></div>`}
        </div>
      </div>
      <div class="cp-stats">
        ${stat(ds.length, L('份课件', ds.length === 1 ? 'deck' : 'decks'))}
        ${stat(notePct(ds) + '%', L('页有讲解', 'pages with notes'), `<span class="meter"><i style="width:${notePct(ds)}%"></i></span>`)}
        ${stat(right + wrong ? Math.round(right / (right + wrong) * 100) + '%' : '—', L(`做题正确率 · ${right + wrong} 题`, `quiz accuracy · ${right + wrong} answered`))}
        ${g.loose ? '' : `<a class="cp-stat" href="#/vocab?course=${encodeURIComponent(g.id)}"><b>${nW}</b><span>${L('个生词', nW === 1 ? 'word' : 'words')}${dueW ? ` · <em class="duet">${L(`${dueW} 个待复习`, `${dueW} due`)}</em>` : ''}</span></a>`}
      </div>
      ${g.loose ? '' : `<div class="cjob-slot" data-cjob="${esc(g.id)}">${courseJobBar(g.id)}</div>`}
      <div class="cp-tabs">
        <div class="seg"><button data-ctab="decks" class="${tab === 'decks' ? 'on' : ''}">${L('课件', 'Decks')}<span>${ds.length}</span></button><button data-ctab="quizzes" class="${tab === 'quizzes' ? 'on' : ''}">${L('题库', 'Quizzes')}<span>${g.quizzes.length}</span></button></div>
        <span class="spacer"></span>
        ${HOME.sel && editable ? `<button class="btn sm" data-selall="${esc(g.key)}">${icon('check')}${L('全选本课', 'Select all')}</button>` : ''}
        ${ds.length > 6 ? `<label class="cp-q">${icon('search')}<input type="search" id="cpQ" placeholder="${L('筛选课件', 'Filter decks')}" value="${esc(HOME.q)}"></label>` : ''}
      </div>
      <div class="cp-pane" data-pane="decks" ${tab === 'decks' ? '' : 'hidden'}>
        <div class="grid">${pend}${ds.map(deckCard).join('')}
          ${!ds.length && !pend ? `<button class="drop small" data-import="${esc(g.key)}"><span class="big">${icon('upload')}</span><b>${L('导入第一份课件', 'Import your first deck')}</b><span>${L('拖进这里，或点击选择 .pptx / .pdf', 'Drop it here, or click to choose a .pptx / .pdf')}</span></button>` : ''}</div>
      </div>
      <div class="cp-pane" data-pane="quizzes" ${tab === 'quizzes' ? '' : 'hidden'}>
        ${g.quizzes.length ? `<div class="quiz-cards">${g.quizzes.map(quizCard).join('')}</div>` : `<div class="empty-big">${icon('check')}<h3>${L('这门课还没有题库', 'No quizzes in this course yet')}</h3>
          <p>${L('让 AI 根据课件出一套选择题，或者在“题库”页导入现成的题目。', 'Have the AI write questions from the slides, or import a quiz on the Quizzes page.')}</p>
          ${ds.length ? `<button class="btn primary" data-squiz="${esc(g.key)}">${icon('spark')}${L('AI 出题', 'AI quiz')}</button>` : ''}</div>`}
      </div>
    </section>`;

  $('#selBtn') && ($('#selBtn').onclick = () => selMode(!HOME.sel));
  $('#cpMore') && ($('#cpMore').onclick = e => { e.stopPropagation(); $('#cpMenu').hidden = !$('#cpMenu').hidden; });
  $$('[data-ctab]', el).forEach(b => b.onclick = () => {
    HOME.tab = b.dataset.ctab; store.set('ctab', HOME.tab);
    $$('[data-ctab]', el).forEach(x => x.classList.toggle('on', x === b));
    $$('[data-pane]', el).forEach(p => { p.hidden = p.dataset.pane !== HOME.tab; });
  });
  const filt = () => { const q = HOME.q.trim().toLowerCase(); $$('.grid .deck[data-did], .grid .deck:not(.pending)', el).forEach(c => { c.hidden = !!q && !c.textContent.toLowerCase().includes(q); }); };
  $('#cpQ') && ($('#cpQ').oninput = e => { HOME.q = e.target.value; filt(); });
  filt();
  $$('[data-import]', el).forEach(b => b.onclick = () => { HOME.course = b.dataset.import || null; $('#file').click(); });
  $$('[data-squiz]', el).forEach(b => b.onclick = () => studioDialog('quiz', ds, ds.filter(d => d.noted).map(d => d.id), g.loose ? null : g.id));
  $$('[data-cedit]', el).forEach(b => b.onclick = () => courseDialog(m.courses.find(c => c.id === b.dataset.cedit)));
  $$('[data-cpack]', el).forEach(b => b.onclick = () => packDialog({ course: g.id, title: g.name }));
  $$('[data-cprint]', el).forEach(b => b.onclick = () => printDialog({ course: g.id }));
  $$('[data-plan]', el).forEach(b => b.onclick = () => plannerDialog(m.courses.find(c => c.id === b.dataset.plan)));
  $$('[data-genall]', el).forEach(b => b.onclick = () => courseGenDialog(m.courses.find(c => c.id === b.dataset.genall)));
  $$('.menu-pop button', el).forEach(b => b.addEventListener('click', () => { $('#cpMenu').hidden = true; }));
  m.courses.forEach(c => { if (c.job && !COURSE_JOBS.has(c.id)) trackCourseJob(c.id, c.job); });
  bindCourseJobBars(el);
  selPaint();
  $$('[data-dismiss]', el).forEach(b => b.onclick = () => { pendingImports.delete(b.dataset.dismiss); renderHome(); });
  const allDecks = [...m.courses.flatMap(c => c.decks.map(d => ({ ...d, course: c.id }))), ...m.unassigned.decks];
  const allQuizzes = [...m.courses.flatMap(c => c.quizzes.map(z => ({ ...z, course: c.id }))), ...m.unassigned.quizzes];
  $$('[data-dmenu]', el).forEach(b => b.onclick = e => { e.preventDefault(); deckMenu(allDecks.find(d => d.id === b.dataset.dmenu), allDecks); });
  $$('[data-qmenu]', el).forEach(b => b.onclick = e => { e.preventDefault(); quizMenu(allQuizzes.find(z => z.id === b.dataset.qmenu)); });
  dropToCourse($('section.cpage', el), g.key);
}
/* ---------- 批量管理：勾选多份课件 / 题库，一起移动、删除、生成讲解、出题 ---------- */
function selMode(on) {
  if (!HOME) return;
  HOME.sel = on ? { decks: new Set(), quizzes: new Set() } : null;
  renderHome();
}
// 把选中状态画到卡片上，并更新底部的操作条
function selPaint() {
  const el = $('#home'); if (!el) return;
  const sel = HOME?.sel;
  el.classList.toggle('selecting', !!sel);
  $('#selBtn')?.classList.toggle('on', !!sel);
  if (sel) {
    $$('[data-did]', el).forEach(c => c.classList.toggle('picked', sel.decks.has(c.dataset.did)));
    $$('[data-zid]', el).forEach(c => c.classList.toggle('picked', sel.quizzes.has(c.dataset.zid)));
  }
  renderBulkBar();
}
function selItems() {
  const m = HOME?.m, sel = HOME?.sel; if (!m || !sel) return { decks: [], quizzes: [] };
  // 同一个 ID 可能既在课件库又在示例里：按 ID 去重，只要可编辑的那份
  const uniq = xs => [...new Map(xs.filter(x => !x.example).map(x => [x.id, x])).values()];
  const decks = uniq([...m.courses.flatMap(c => c.decks.map(d => ({ ...d, course: c.id }))), ...m.unassigned.decks].filter(d => sel.decks.has(d.id)));
  const quizzes = uniq([...m.courses.flatMap(c => c.quizzes.map(z => ({ ...z, course: c.id }))), ...m.unassigned.quizzes].filter(z => sel.quizzes.has(z.id)));
  return { decks, quizzes };
}
function renderBulkBar() {
  let bar = $('#bulkbar');
  if (!HOME?.sel || !$('#home')) { bar?.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'bulkbar'; bar.className = 'bulkbar'; document.body.appendChild(bar); }
  const { decks, quizzes } = selItems(), n = decks.length + quizzes.length;
  const courses = HOME.m?.courses || [];
  bar.innerHTML = `<b>${n ? L(`已选 ${[decks.length ? `${decks.length} 份课件` : '', quizzes.length ? `${quizzes.length} 套题` : ''].filter(Boolean).join('、')}`,
      `${[decks.length ? pl(decks.length, 'deck') : '', quizzes.length ? pl(quizzes.length, 'quiz', 'quizzes') : ''].filter(Boolean).join(', ')} selected`)
    : L('点卡片来勾选，或点课程上的「全选本课」', 'Click cards to select them, or “Select all” on a course')}</b>
    <span class="spacer"></span>
    <select id="bkMove" ${n ? '' : 'disabled'} title="${L('把选中的移到另一门课', 'Move the selection to another course')}">
      <option value="__">${L('移动到…', 'Move to…')}</option>${courseOptions(courses, '__none__')}</select>
    <button class="btn sm" id="bkGen" ${decks.length ? '' : 'disabled'} title="${L('为选中的课件生成 AI 讲解', 'Write AI notes for the selected decks')}">${icon('book')}${L('生成讲解', 'Write notes')}</button>
    <button class="btn sm" id="bkQuiz" ${decks.length ? '' : 'disabled'} title="${L('每份课件各出一套题', 'One quiz for each selected deck')}">${icon('spark')}${L('每份出一套题', 'A quiz per deck')}</button>
    <button class="btn sm" id="bkPrint" ${decks.some(d => d.guide) ? '' : 'disabled'} title="${L('把选中课件的总结合成一个 PDF', 'Put the selected summaries in one PDF')}">${icon('printer')}${L('导出总结', 'Summaries')}</button>
    <button class="btn sm" id="bkPack" ${n ? '' : 'disabled'} title="${L('把选中的打包成 .lecta.zip 发给同学', 'Pack the selection into a .lecta.zip to share')}">${icon('download')}${L('打包', 'Pack')}</button>
    <button class="btn sm danger ghost" id="bkDel" ${n ? '' : 'disabled'}>${icon('trash')}${L('删除', 'Delete')}</button>
    <button class="btn sm ghost" id="bkDone">${L('完成', 'Done')}</button>`;
  $('#bkDone', bar).onclick = () => selMode(false);
  $('#bkMove', bar).onchange = e => { const v = e.target.value; e.target.value = '__'; if (v !== '__') bulkRun('move', v || null); };
  $('#bkDel', bar).onclick = () => bulkRun('delete');
  $('#bkPack', bar).onclick = () => packDialog({ decks: decks.map(d => d.id), quizzes: quizzes.map(z => z.id) });
  $('#bkPrint', bar).onclick = () => printDialog({ decks: decks.map(d => d.id), course: decks[0]?.course || '' });
  $('#bkGen', bar).onclick = () => {
    const cs = [...new Set(decks.map(d => d.course || ''))];
    if (cs.length !== 1 || !cs[0]) return toast(L('一次请只选同一门课里的课件（未分类的课件先移到某门课）', 'Pick decks from one course at a time (move unsorted decks into a course first)'));
    courseGenDialog(courses.find(c => c.id === cs[0]), decks.map(d => d.id));
  };
  $('#bkQuiz', bar).onclick = () => batchQuizDialog(decks.slice().sort(byChapter));
}
async function bulkRun(action, course) {
  const { decks, quizzes } = selItems();
  const names = [...decks, ...quizzes].map(x => '《' + x.title + '》');
  if (action === 'delete') {
    const list = names.slice(0, 6).join('\n') + (names.length > 6 ? L(`\n……等 ${names.length} 项`, `\n…and ${names.length - 6} more`) : '');
    if (!await ask(L(`删除这 ${names.length} 项？它们会先移到回收站，30 天内可以在“设置 → 回收站”里恢复。\n\n${list}`,
      `Delete these ${names.length} items? They go to the trash first; you can restore them from Settings → Trash for 30 days.\n\n${list}`),
    { ok: L('删除', 'Delete'), danger: true })) return;
  }
  try {
    const r = await api('bulk', { method: 'POST', json: { action, course, decks: decks.map(d => d.id), quizzes: quizzes.map(z => z.id) } });
    HOME.sel = { decks: new Set(), quizzes: new Set() };
    await renderHome();
    const verb = action === 'delete' ? L('删除', 'Deleted') : L('移动', 'Moved');
    const msg = r.failed.length ? L(`${verb}了 ${r.done} 项，${r.failed.length} 项没成功：${srvMsg(r.failed[0].error)}`, `${verb} ${r.done}; ${r.failed.length} failed: ${srvMsg(r.failed[0].error)}`)
      : L(`已${verb} ${r.done} 项`, `${verb} ${r.done} item(s)`);
    if (action === 'delete') undoToast(msg, r.trash, () => renderHome());
    else toast(msg);
  } catch (e) { toast(e.message); }
}
// 选择模式下：点卡片 = 勾选（捕获阶段拦下，卡片里的链接和菜单不触发）
document.addEventListener('click', e => {
  if (!HOME?.sel) return;
  const home = $('#home'); if (!home || !home.contains(e.target)) return;
  const all = e.target.closest('[data-selall]');
  if (all) {
    e.preventDefault(); e.stopPropagation();
    const sec = all.closest('section.course');
    const cards = [...$$('[data-did]', sec), ...$$('[data-zid]', sec)];
    const every = cards.every(c => c.classList.contains('picked'));
    cards.forEach(c => { const set = c.dataset.did ? HOME.sel.decks : HOME.sel.quizzes, id = c.dataset.did || c.dataset.zid; every ? set.delete(id) : set.add(id); });
    return selPaint();
  }
  const card = e.target.closest('[data-did], [data-zid]'); if (!card) return;
  e.preventDefault(); e.stopPropagation();
  const set = card.dataset.did ? HOME.sel.decks : HOME.sel.quizzes, id = card.dataset.did || card.dataset.zid;
  set.has(id) ? set.delete(id) : set.add(id);
  selPaint();
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && HOME?.sel && $('#home') && !$('#dlg')?.open) selMode(false); });
/* ---------- 课程资源包：打包成 .lecta.zip / 导入别人发来的包 ---------- */
function packDialog({ course = null, decks = [], quizzes = [], title = '' }) {
  const dlg = $('#dlg');
  const what = course ? L(`整门课《${esc(title)}》`, `the whole course “${esc(title)}”`)
    : [decks.length ? L(`${decks.length} 份课件`, pl(decks.length, 'deck')) : '', quizzes.length ? L(`${quizzes.length} 套题`, pl(quizzes.length, 'quiz', 'quizzes')) : ''].filter(Boolean).join(L('、', ', '));
  dlg.innerHTML = `<form method="dialog">
    <div class="dlg-head"><div><h2>${L('打包成资源包', 'Pack for sharing')}</h2>
      <p class="sub">${L(`把${what}打包成一个 .lecta.zip：课件页面、讲解、题库都在里面。对方在 Lecta 首页点「导入资源包」就能直接用。`, `Pack ${what} into one .lecta.zip with the slides, notes and quizzes. The other person clicks “Import package” on their Lecta home page.`)}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <label class="check"><input type="checkbox" id="pkQa" checked><span>${L('带上追问记录（问过 AI 的问题和回答）', 'Include Ask-the-AI threads')}</span></label>
      <label class="check"><input type="checkbox" id="pkMarks"><span>${L('带上我的标注（重点页、页笔记、高亮）', 'Include my annotations (stars, page notes, highlights)')}</span></label>
      <label class="check"><input type="checkbox" id="pkPdf"><span>${L('带上原始 PDF（文件会大一些；页面图片已经够看）', 'Include the original PDFs (bigger file; the page images are enough to study)')}</span></label>
      <div class="note-box warn">${L('课件通常有版权：只发给同一门课的同学，不要公开发布到网上。作答记录和单词本不会打包。', 'Slides are usually copyrighted: share only with classmates, never publicly. Your answers and word book are not included.')}</div>
    </div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button>
      <button class="btn primary" type="button" id="pkGo">${icon('download')}${L('下载 zip', 'Download zip')}</button></div></form>`;
  $('#pkGo').onclick = () => {
    const q = new URLSearchParams();
    if (course) q.set('course', course);
    if (decks.length) q.set('decks', decks.join(','));
    if (quizzes.length) q.set('quizzes', quizzes.join(','));
    q.set('qa', $('#pkQa').checked ? '1' : '0'); q.set('marks', $('#pkMarks').checked ? '1' : '0'); q.set('pdf', $('#pkPdf').checked ? '1' : '0');
    const a = Object.assign(document.createElement('a'), { href: '/api/package?' + q, download: '' });
    document.body.appendChild(a); a.click(); a.remove();
    dlg.close();
    toast(L('正在打包，浏览器会开始下载…', 'Packing; the download starts in a moment…'));
  };
  dlg.showModal();
}
async function importPackage(file, course) {
  if (!await ask(L(`导入资源包《${file.name}》？\n里面的课件、讲解和题库会加进你的课件库${course ? '（放进当前这门课）' : '（按包里的课程名放好，没有就新建）'}；你已有的同一份课件会跳过。`,
    `Import the package “${file.name}”?\nIts decks, notes and quizzes are added to your library${course ? ' (into this course)' : ' (into a course with the package’s name, created if needed)'}; decks you already have are skipped.`),
  { ok: L('导入', 'Import') })) return;
  const key = 'pk-' + Math.random().toString(36).slice(2);
  pendingImports.set(key, { id: key, name: file.name, job: { message: L('正在导入资源包…', 'Importing the package…') }, course: course || null });
  renderHome();
  try {
    const headers = { 'X-Filename': encodeURIComponent(file.name) };
    if (course) headers['X-Course'] = encodeURIComponent(course);
    const r = await api('package/import', { method: 'POST', body: file, headers });
    pendingImports.delete(key);
    await renderHome();
    const parts = [L(`新增 ${r.decks.length} 份课件、${r.quizzes.length} 套题`, `${pl(r.decks.length, 'deck')} and ${pl(r.quizzes.length, 'quiz', 'quizzes')} added`)];
    if (r.skipped.length) parts.push(L(`跳过 ${r.skipped.length} 项（${r.skipped[0].why}…）`, `${r.skipped.length} skipped (${r.skipped[0].why}…)`));
    toast(parts.join(L('；', '; ')), r.course ? { label: L('打开课程', 'Open course'), fn: () => location.hash = `#/course/${encodeURIComponent(r.course)}`, ms: 7000 } : { ms: 7000 });
  } catch (e) {
    pendingImports.get(key).job = { status: 'error', message: e.message };
    renderHome();
  }
}
// 拖到页面其它地方：导入到当前筛选的课程（没有筛选就是未分类）
document.addEventListener('dragover', e => { if (!location.hash.startsWith('#/deck') && !location.hash.startsWith('#/paper/')) e.preventDefault(); });
document.addEventListener('drop', e => {
  if (location.hash.startsWith('#/deck') || e.target.closest('section.course')) return;
  e.preventDefault();
  if ($('#plist')) { [...(e.dataTransfer?.files || [])].forEach(f => importPaper(f, PL?.folder && PL.folder !== '-' ? PL.folder : null)); return; }
  if (!$('#home')) return;
  [...(e.dataTransfer?.files || [])].forEach(f => startImport(f, HOME?.cf || null));
});

async function startImport(file, course) {
  if (/\.zip$/i.test(file.name)) return importPackage(file, course);
  if (!/\.(pptx|ppt|pdf|odp|key)$/i.test(file.name)) return toast(L(`不支持的文件：${file.name}`, `Unsupported file: ${file.name}`));
  const key = 'up-' + Math.random().toString(36).slice(2);
  pendingImports.set(key, { id: key, name: file.name, job: { message: L('正在上传…', 'Uploading…') }, course: course || null });
  renderHome();
  try {
    const job = await api('import', { method: 'POST', body: file, headers: { 'X-Filename': encodeURIComponent(file.name) } });
    pendingImports.get(key).job = job;
    pollJob(job.id, async j => {
      const p = pendingImports.get(key); if (!p) return;
      p.job = j;
      if (j.status === 'done') {
        if (course) { try { await api('decks/' + encodeURIComponent(j.result), { method: 'PUT', json: { course } }); } catch {} }
        pendingImports.delete(key);
        renderHome();
        toast(L(`《${file.name}》导入完成`, `“${file.name}” imported`), { label: L('打开', 'Open'), fn: () => location.hash = `#/deck/${encodeURIComponent(j.result)}` });
      } else if (j.status === 'error') renderHome();
    });
  } catch (e) {
    pendingImports.get(key).job = { status: 'error', message: e.message };
    renderHome();
  }
}

function courseOptions(courses, cur) {
  return `<option value="">${L('未分类', 'Unsorted')}</option>` + courses.map(c => `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
}
async function getCourses() { return (await api('courses')).courses; }
// 题库导出成文件发给同学：题目、答案、解析、对应课件页的讲解（不含作答记录）
async function shareQuiz(id, title) {
  try {
    const data = await api(`quizzes/${encodeURIComponent(id)}/package`);
    const name = (title || data.title || 'quiz').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) + '.lecta-quiz.json';
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    const notes = Object.values(data.chapters || {}).reduce((s, c) => s + Object.keys(c.notes || {}).length, 0);
    toast(L(`已导出 ${data.questions.length} 道题${notes ? `和 ${notes} 页讲解` : ''}。把文件发给同学，在“题库 → 导入题库”里选它就行`,
      `Exported ${data.questions.length} questions${notes ? ` and ${notes} slide notes` : ''}. Send the file to your friend; they open Quizzes → Import quiz and pick it.`), { ms: 7000 });
  } catch (e) { toast(e.message); }
}
// 导入结果：哪些章节对上了本机课件
function importReport(r) {
  const parts = [L(`已导入 ${r.count} 道题`, `${r.count} questions imported`)];
  if (r.linked?.length) parts.push(L(`${r.linked.length} 章对上了你的课件`, `${r.linked.length} chapter(s) linked to your slides`));
  if (r.notes_filled) parts.push(L(`补上 ${r.notes_filled} 页讲解`, `${r.notes_filled} slide notes added`));
  if (r.unlinked?.length) parts.push(L(`没找到课件：${r.unlinked.map(x => '《' + x.name + '》').join('、')}（导入同名课件后会自动关联）`,
    `Slides not found: ${r.unlinked.map(x => '“' + x.name + '”').join(', ')} (import them and the quiz links up automatically)`));
  return parts.join(L('；', '; '));
}

async function copyExport(path, label) {
  try {
    const r = await fetch('/api/' + path);
    if (!r.ok) throw new Error(L('导出失败', 'Export failed'));
    const t = await r.text();
    await copyText(t);
    toast(L(`已复制${label}（${t.length.toLocaleString()} 字），粘贴给 AI 即可`, `Copied ${label} (${t.length.toLocaleString()} characters). Paste it into your AI chat.`));
  } catch (e) { toast(e.message); }
}

async function deckMenu(d, all = []) {
  const courses = await getCourses();
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog">
    <div class="dlg-head"><h2>${L('课件设置', 'Deck settings')}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <label class="field"><span>${L('名称', 'Name')}</span><input type="text" id="dTitle" value="${esc(d.title)}"></label>
      <label class="field"><span>${L('所属课程', 'Course')}</span><select id="dCourse">${courseOptions(courses, d.course)}</select></label>
      <div class="note-box">${L('来源文件', 'Source file')}: ${esc(d.source)} · ${L(`${d.pages} 页 · 已有讲解 ${d.noted} 页`, `${d.pages} pages · notes on ${d.noted}`)}${d.marks ? ` · ${L(`${d.marks} 页有标注`, `${d.marks} annotated`)}` : ''}<br>${L('课件 ID', 'Deck ID')}: <code>${esc(d.id)}</code></div>
      <div class="field"><span>${L('用这份课件', 'Study with this deck')}</span>
        <div class="row wrap"><button class="btn" type="button" id="dQuiz">${icon('spark')}${L('AI 出题', 'Make a quiz')}</button>
          <button class="btn" type="button" id="dWords">${icon('cards')}${L('AI 挑生词', 'Pick words')}</button>
          <button class="btn" type="button" id="dTerms" ${d.noted ? '' : 'disabled'} title="${L('把讲解卡片里的关键术语收进单词本，不用 AI', 'Save the key terms from the notes into your word book (no AI needed)')}">${icon('plus')}${L('收集讲解里的术语', 'Save key terms')}</button></div></div>
      <button class="btn" type="button" id="dCopy">${icon('copy')}${L('复制全部文字给 AI（含讲解和我的标注）', 'Copy all text for AI (with notes and my annotations)')}</button>
    </div>
    <div class="dlg-foot"><button class="btn danger ghost" type="button" id="dDel">${icon('trash')}${L('删除课件', 'Delete deck')}</button>
      <span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="dSave">${L('保存', 'Save')}</button></div></form>`;
  $('#dCopy').onclick = () => copyExport(`decks/${encodeURIComponent(d.id)}/export`, L('课件内容', 'the deck'));
  const same = all.filter(x => (x.course || null) === (d.course || null)).sort(byChapter);
  $('#dQuiz').onclick = () => { dlg.close(); studioDialog('quiz', same.length ? same : [d], [d.id], d.course || null); };
  $('#dWords').onclick = () => { dlg.close(); studioDialog('words', [d], [d.id], d.course || null); };
  $('#dTerms').onclick = () => collectTerms({ deck: d.id });
  $('#dSave').onclick = async e => {
    e.preventDefault();
    try { await api('decks/' + encodeURIComponent(d.id), { method: 'PUT', json: { title: $('#dTitle').value, course: $('#dCourse').value || null } }); }
    catch (err) { return toast(err.message); }
    dlg.close(); renderHome();
  };
  $('#dDel').onclick = async () => {
    let r;
    try { r = await api('decks/' + encodeURIComponent(d.id), { method: 'DELETE' }); } catch (err) { return toast(err.message); }
    dlg.close(); renderHome();
    undoToast(L(`已删除《${d.title}》`, `Deleted “${d.title}”`), r.key, () => renderHome());
  };
  dlg.showModal();
}

async function quizMenu(z, after) {
  const courses = await getCourses();
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog">
    <div class="dlg-head"><h2>${L('题库设置', 'Quiz settings')}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <label class="field"><span>${L('名称', 'Name')}</span><input type="text" id="zTitle" value="${esc(z.title)}"></label>
      <label class="field"><span>${L('所属课程', 'Course')}</span><select id="zCourse">${courseOptions(courses, z.course)}</select></label>
      <div class="note-box">${L(`${z.count} 题 · 答对 ${z.stats.right} · 答错 ${z.stats.wrong}`, `${z.count} questions · ${z.stats.right} right · ${z.stats.wrong} wrong`)}<br>${L('题库 ID', 'Quiz ID')}: <code>${esc(z.id)}</code></div>
      <button class="btn" type="button" id="zShare">${icon('download')}${L('导出题库文件（发给同学）', 'Export quiz file (to share)')}</button>
      <button class="btn" type="button" id="zCopy">${icon('copy')}${L('复制题目和我的作答给 AI', 'Copy questions and my answers for AI')}</button>
      <button class="btn" type="button" id="zTerms">${icon('plus')}${L('把题目里的关键术语收进单词本', 'Save the key terms into my word book')}</button>
    </div>
    <div class="dlg-foot"><button class="btn danger ghost" type="button" id="zDel">${icon('trash')}${L('删除题库', 'Delete quiz')}</button>
      <span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="zSave">${L('保存', 'Save')}</button></div></form>`;
  const done = () => { dlg.close(); (after || renderHome)(); };
  $('#zCopy').onclick = () => copyExport(`quizzes/${encodeURIComponent(z.id)}/export`, L('题库和作答记录', 'the quiz and your answers'));
  $('#zShare').onclick = () => shareQuiz(z.id, z.title);
  $('#zTerms').onclick = () => collectTerms({ quiz: z.id });
  $('#zSave').onclick = async e => {
    e.preventDefault();
    try { await api('quizzes/' + encodeURIComponent(z.id), { method: 'PUT', json: { title: $('#zTitle').value, course: $('#zCourse').value || null } }); }
    catch (err) { return toast(err.message); }
    done();
  };
  $('#zDel').onclick = async () => {
    let r;
    try { r = await api('quizzes/' + encodeURIComponent(z.id), { method: 'DELETE' }); } catch (err) { return toast(err.message); }
    done();
    undoToast(L(`已删除题库《${z.title}》`, `Deleted the quiz “${z.title}”`), r.key, () => (after || renderHome)());
  };
  dlg.showModal();
}

const SWATCHES = ['#0e5d6f', '#a63d2f', '#6b4fa0', '#2e7d4f', '#b8791f', '#3d5a99', '#8a5a44', '#4a463e'];
async function courseDialog(c) {
  const dlg = $('#dlg');
  let terms = [];
  try { terms = (await api('terms')).terms; } catch {}
  let term = c ? c.term || '' : terms.find(t => t.current)?.id || '';
  let color = c?.color || SWATCHES[0];
  dlg.innerHTML = `<form method="dialog">
    <div class="dlg-head"><h2>${c ? L('课程设置', 'Course settings') : L('新建课程', 'New course')}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <label class="field"><span>${L('课程名称', 'Course name')}</span><input type="text" id="cName" value="${esc(c?.name || '')}" placeholder="${L('例如：微观经济学 Principles of Microeconomics', 'e.g. Principles of Microeconomics')}"></label>
      <div class="two">
        <label class="field"><span>${L('课程代码', 'Course code')}</span><input type="text" id="cCode" value="${esc(c?.code || '')}" placeholder="${L('例如', 'e.g.')} ECON101"></label>
        <div class="field"><span>${L('颜色', 'Colour')}</span><div class="swatches" id="cSw">${SWATCHES.map(s => `<button type="button" data-c="${s}" style="background:${s}" class="${s === color ? 'on' : ''}"></button>`).join('')}</div></div>
      </div>
      <label class="field"><span>${L('学期', 'Semester')}</span><select id="cTerm">${termOptions(terms, term)}</select></label>
      <label class="field"><span>${L('备注', 'Note')}</span><input type="text" id="cDesc" value="${esc(c?.desc || '')}" placeholder="${L('教材、老师、考试时间…（可空）', 'Textbook, lecturer, exam date… (optional)')}"></label>
      ${c ? `<div class="note-box">${L('课程 ID', 'Course ID')}: <code>${esc(c.id)}</code>${L('（AI 导入课件时用', ' (AI uses')} <code>--course ${esc(c.id)}</code>${L('）', ' when importing)')}</div>` : ''}
    </div>
    <div class="dlg-foot">${c ? `<button class="btn danger ghost" type="button" id="cDel">${icon('trash')}${L('删除课程', 'Delete course')}</button>
      <button class="btn ghost" type="button" id="cPack">${icon('download')}${L('打包整门课', 'Pack course')}</button>` : ''}
      <span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="cSave">${c ? L('保存', 'Save') : L('创建', 'Create')}</button></div></form>`;
  $('#cSw').onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; color = b.dataset.c; $$('#cSw button').forEach(x => x.classList.toggle('on', x === b)); };
  $('#cTerm').onchange = async e => {
    if (e.target.value === '__new') {
      const t = await termDialog(null, null, terms);
      if (t) { terms.forEach(x => { x.current = x.current && !t.current; }); terms.unshift(t); term = t.id; }
      $('#cTerm').innerHTML = termOptions(terms, term);
    } else term = e.target.value;
  };
  $('#cSave').onclick = async e => {
    e.preventDefault();
    const body = { name: $('#cName').value, code: $('#cCode').value, desc: $('#cDesc').value, color, term: term || null };
    let saved;
    try { saved = await api(c ? 'courses/' + encodeURIComponent(c.id) : 'courses', { method: c ? 'PUT' : 'POST', json: body }); }
    catch (err) { return toast(err.message); }
    dlg.close(); sideRefresh();
    if (!c && saved?.id) location.hash = '#/course/' + encodeURIComponent(saved.id); else renderHome();
    toast(c ? L('已保存', 'Saved') : L('课程已创建，可以把课件拖进去了', 'Course created. Drop slides onto it to import.'));
  };
  $('#cPack') && ($('#cPack').onclick = () => { dlg.close(); packDialog({ course: c.id, title: c.name }); });
  $('#cDel') && ($('#cDel').onclick = async () => {
    if (!await ask(L(`删除课程《${c.name}》？里面的课件、题库和生词都会保留，变成“未分类”。`, `Delete the course “${c.name}”? Its decks, quizzes and words are kept and become “Unsorted”.`),
      { ok: L('删除课程', 'Delete course'), danger: true })) return;
    await api('courses/' + encodeURIComponent(c.id), { method: 'DELETE' }); dlg.close(); sideRefresh();
    if (HOME?.cf === c.id) location.hash = '#/'; else renderHome();
  });
  dlg.showModal();
  if (!c) $('#cName').focus();
}

function aiDialog() {
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog" class="aiinfo">
    <div class="dlg-head"><div><h2>${L('让 AI 读懂和管理课件库', 'Let AI read and manage your library')}</h2><p class="sub">${L('把下面的说明交给 Claude / ChatGPT / Codex 等 AI 助手，它就能看懂课件、把新课件和题库放进对应课程。', 'Give this to an AI assistant (Claude, ChatGPT, Codex…) and it can read your slides and file new decks and quizzes under the right course.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <ol class="steps">
        <li><div class="st-h"><b>${L('让 AI 先读说明书', 'Have the AI read the guide first')}</b></div>
          <p>${L('项目文件夹里的 <code>AI_GUIDE.md</code> 写清了课件库的结构、命令和题库格式。用本机的 AI 助手（如 Claude Code）打开这个文件夹即可。', '<code>AI_GUIDE.md</code> in the project folder explains the library layout, the commands and the quiz format. Open the folder with a local AI assistant such as Claude Code.')}</p>
          <p class="muted">${L('当前学习语言：<b>中文</b>。AI 会按这个语言写讲解、释义和解析（命令 <code>python -m kejian list</code> 会告诉它）。', 'Study language: <b>English</b>. The AI writes notes, definitions and explanations in this language (<code>python -m kejian list</code> tells it).')}</p></li>
        <li><div class="st-h"><b>${L('常用命令', 'Common commands')}</b></div>
          <pre>${L(`python -m kejian list                 # 课程、课件、题库总览
python -m kejian export &lt;课件ID&gt;        # 课件全文（含讲解、我的标注）
python -m kejian import 新课件.pptx --course &lt;课程ID&gt;
python -m kejian quiz 题库.json --course &lt;课程ID&gt;
python -m kejian export vocab          # 单词本和复习情况`, `python -m kejian list                  # courses, decks, quizzes
python -m kejian export &lt;deck-id&gt;      # full text (with notes and annotations)
python -m kejian import slides.pptx --course &lt;course-id&gt;
python -m kejian quiz quiz.json --course &lt;course-id&gt;
python -m kejian export vocab           # word book and review status`)}</pre></li>
        <li><div class="st-h"><b>${L('用网页版 AI？', 'Using AI in a browser?')}</b></div>
          <p>${L('直接复制内容粘贴过去：', 'Copy and paste:')}</p>
          <div class="row"><button class="btn sm" type="button" id="aiMan">${icon('copy')}${L('复制课件库总览（JSON）', 'Copy library overview (JSON)')}</button>
            <button class="btn sm" type="button" id="aiVoc">${icon('copy')}${L('复制单词本', 'Copy word book')}</button></div>
          <p class="muted">${L('单份课件或题库：在它的“⋯”菜单里点“复制给 AI”。', 'For one deck or quiz, use “Copy for AI” in its ⋯ menu.')}</p></li>
      </ol>
    </div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn primary" value="cancel">${L('知道了', 'Got it')}</button></div></form>`;
  $('#aiMan').onclick = async () => { const m = await api('manifest'); await copyText(JSON.stringify(m, null, 2)); toast(L('已复制课件库总览', 'Library overview copied')); };
  $('#aiVoc').onclick = () => copyExport('vocab/export', L('单词本', 'the word book'));
  dlg.showModal();
}

export { pendingImports, HOME, courseName, showLibrary, pushRecent, deckCard, chapterNo, ordNo, byChapter, stackBar, quizCard, pendingCards, renderHome, notePct, dropToCourse, renderOverview, renderCoursePage, selMode, selPaint, selItems, renderBulkBar, bulkRun, packDialog, importPackage, startImport, courseOptions, getCourses, shareQuiz, importReport, copyExport, deckMenu, quizMenu, SWATCHES, courseDialog, aiDialog };
