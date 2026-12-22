/* 首页（今天要做的、接着读、课程）与课程页：课程卡片、课件卡片、批量操作、导入 */
import { api, ask, srvMsg, toast, undoToast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { menuHTML } from '../components/menu.js';
import { setCleanup } from '../core/nav.js';
import { APP } from '../core/prefs.js';
import { on } from '../core/state.js';
import { $, $$, esc, icon, pad2, store } from '../core/util.js';
import { COURSE_JOBS, batchQuizDialog, bindCourseJobBars, courseGenDialog, courseJobBar, plannerDialog, studioDialog, trackCourseJob } from '../features/ai-tasks.js';
import { importPackage, pendingImports, startImport } from '../features/imports.js';
import { byChapter, courseDialog, courseOptions, deckMenu, packDialog, quizMenu } from '../features/library-dialogs.js';
import { printDialog } from '../features/print-dialog.js';
import { migrateOldQuizzes, stackBar } from '../features/quiz-data.js';
import { posOf, readPct, shareOldReading } from '../features/reading-log.js';
import { byTerm, termDialog, termHTML, wireTerms } from '../features/terms.js';
import { dateText, loadToday, todayHTML, wireToday } from '../features/today.js';
import { wordCounts } from '../features/vocab-data.js';
import { pageBar, refreshNav, sideFromManifest, wireBar } from '../shell.js';

/* ================================================================ 课程首页 */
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
  setCleanup(() => { clearInterval(t); $('#bulkbar')?.remove(); });
}
/* 读到哪、读了多少 */
function readLine(d) {
  const pos = posOf(d.id, d.read); if (!pos) return '';
  return pos.page === 'intro' ? (pos.max ? L(`读过 ${pos.max} 页`, `${pos.max} pages read`) : L('读到导读', 'At the overview')) : pos.page === 'summary' || pos.max >= d.pages ? L('读完了', 'Finished') : L(`读到第 ${pos.page} 页`, `At p. ${pos.page}`);
}
const readDone = ds => { const all = ds.reduce((a, d) => a + (d.pages || 0), 0); return all ? Math.round(ds.reduce((a, d) => a + Math.min(posOf(d.id, d.read)?.max || 0, d.pages || 0), 0) / all * 100) : 0; };
function deckCard(d) {
  const pct = readPct(d, posOf(d.id, d.read)), line = readLine(d);
  const href = `#/deck/${encodeURIComponent(d.id)}`;
  return `<article class="deck" ${d.example ? '' : `data-did="${esc(d.id)}"`}>
    <span class="selbox">${icon('check')}</span>
    <a class="cover" href="${href}" style="background-image:url('${d.base}thumbs/001.jpg')" aria-label="${esc(d.title)}" tabindex="-1"></a>
    ${d.order != null ? `<span class="ord" title="${L('课程顺序', 'Order in the course')}">${pad2(d.order)}${d.unit ? `<small>${esc(d.unit)}</small>` : ''}</span>` : ''}
    ${d.example ? '' : `<button class="ibtn menu" data-dmenu="${esc(d.id)}" title="${L('课件设置', 'Deck settings')}">${icon('dots')}</button>`}
    <div class="body">
      <h3><a href="${href}">${esc(d.title)}</a></h3>
      <div class="meta">${d.example ? `<span class="badge">${L('示例', 'Sample')}</span>` : ''}<span>${L(`${d.pages} 页`, `${d.pages} pages`)}</span>${line ? `<span class="rd">${line}</span>` : ''}
        ${d.noted < d.pages ? `<span class="np">${d.noted ? L(`讲解写了 ${d.noted} 页`, `Notes on ${d.noted}`) : L('还没有讲解', 'No notes yet')}</span>` : ''}
        ${d.marks ? `<span class="mk" title="${L(`${d.marks} 页有标注`, `${d.marks} annotated pages`)}">${icon('edit')}${d.marks}</span>` : ''}</div>
      ${pct ? `<span class="meter" role="img" aria-label="${L(`读了 ${pct}%`, `${pct}% read`)}"><i style="width:${pct}%"></i></span>` : ''}
    </div></article>`;
}
function quizCard(z) {
  const st = z.stats, done = st.right + st.wrong;
  return `<article class="quiz-card" data-zid="${esc(z.id)}"><span class="selbox">${icon('check')}</span>
    <a class="qc-link" href="#/quiz/${encodeURIComponent(z.id)}">
      <span class="qc-icon">${icon('check')}</span>
      <span class="qc-body"><b>${esc(z.title)}</b>
        <small>${L(`${z.count} 题`, pl(z.count, 'question'))}${z.essay && z.essay < z.count ? L(`，含 ${z.essay} 道大题`, `, ${z.essay} essay`) : z.essay ? L('，大题', ', essay') : ''} · ${z.chapters.map(c => 'Ch.' + esc(c.key)).join(' / ')} · ${L('已做', 'done')} ${done}/${z.count}${st.wrong ? ` · <span class="bad">${L('错', 'wrong')} ${st.wrong}</span>` : ''}</small>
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

on('library', () => renderHome());
async function renderHome() {
  const el = $('#home'); if (!el) return;
  let m, sprints = [], words;
  try { [m, sprints] = await Promise.all([api('manifest'), HOME.cf ? [] : loadToday()]); words = await wordCounts(m); } catch (e) { toast(e.message); return; }
  if (!$('#home')) return;
  if (await migrateOldQuizzes(m)) return renderHome();
  HOME.m = m;
  sideFromManifest(m);
  const groups = m.courses.map(c => ({ ...c, key: c.id }));
  const un = m.unassigned;
  const loosePending = [...pendingImports.values()].some(p => !p.course);
  if (un.decks.length || un.quizzes.length || loosePending || !groups.length)
    groups.push({ key: '', id: '-', name: L('未分类', 'Unsorted'), color: 'var(--muted)', decks: un.decks, quizzes: un.quizzes, loose: true });
  if (!HOME.cf) return renderOverview(el, m, groups, words, sprints);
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
// 首页：今天要做的、接着读，下面是按学期放的课程
function renderOverview(el, m, groups, words, sprints) {
  document.title = APP();
  const real = groups.filter(g => !g.loose || g.decks.some(d => !d.example) || g.quizzes.length || pendingCards('').length);
  const allDecks = groups.flatMap(g => g.decks.map(d => ({ ...d, cname: g.loose ? '' : g.name, ccolor: g.color })));
  const nDecks = new Set(allDecks.filter(d => !d.example).map(d => d.id)).size;
  const data = { sprints, words, decks: allDecks, mistakes: groups.reduce((a, g) => a + g.quizzes.reduce((b, z) => b + (z.mistakes || 0), 0), 0) };
  const today = todayHTML(data);
  const card = g => {
    const ds = g.decks.slice().sort(byChapter), nW = words.courses?.[g.id]?.n || 0, pct = readDone(ds);
    const thumbs = ds.slice(0, 3).map(d => `<img src="${d.base}thumbs/001.jpg" alt="" loading="lazy" width="320" height="180">`).join('');
    const facts = [g.code && esc(g.code), L(`${ds.length} 份课件`, pl(ds.length, 'deck')), g.quizzes.length && L(`${g.quizzes.length} 套题`, pl(g.quizzes.length, 'quiz', 'quizzes')), nW && L(`${nW} 个单词`, pl(nW, 'word'))];
    return `<a class="ccard" href="#/course/${encodeURIComponent(g.id)}" data-course="${esc(g.key)}" ${g.loose ? '' : `data-cid="${esc(g.id)}"`} style="--cc:${esc(g.color)}">
      <div class="cc-cover ${thumbs ? '' : 'none'}">${thumbs || `<span>${esc((g.code || g.name).slice(0, 4))}</span>`}</div>
      <div class="cc-body">
        <div class="cc-t"><b>${esc(g.name)}</b></div>
        <div class="cc-meta">${facts.filter(Boolean).join(L('，', ', '))}</div>
        ${pct ? `<div class="cc-prog"><span class="meter"><i style="width:${pct}%"></i></span><small>${L(`读了 ${pct}%`, `${pct}% read`)}</small></div>` : ''}
      </div></a>`;
  };
  const add = `<button class="ccard add" id="addCourse"><span class="big">${icon('plus')}</span><b>${L('新建课程', 'New course')}</b><small>${L('之后把课件拖到课程卡片上就能导入', 'Then drop slides onto a course card to import them')}</small></button>`;
  el.innerHTML = `
    <div class="home-head"><div><h1>${today ? L('今天', 'Today') : L('我的课程', 'My courses')}</h1><p>${dateText()}</p></div>
      <button class="ibtn home-find" data-find aria-label="${L('搜索', 'Search')}">${icon('search')}</button></div>
    ${today}
    <section class="h-sec terms">
      <header class="sec-head"><h2>${L('课程', 'Courses')}</h2>${real.length ? `<span>${L(`${m.courses.length} 门课，${nDecks} 份课件`, `${pl(m.courses.length, 'course')}, ${pl(nDecks, 'deck')}`)}</span>` : ''}<span class="spacer"></span>
        ${menuHTML(icon('plus') + L('添加', 'Add'), [
          { id: 'newCourse', icon: 'book', label: L('新建课程', 'New course'), sub: L('先建好，再往里放课件', 'Create it, then add slides') },
          { id: 'impDeck', icon: 'upload', label: L('导入课件', 'Import slides'), sub: L('PPT 或 PDF，先放进“未分类”', 'PPT or PDF; lands in Unsorted') },
          { id: 'newTerm', icon: 'folder', label: L('新建学期', 'New semester'), sub: L('把课程按学期放在一起', 'Group courses by semester') },
          { id: 'pkgBtn', icon: 'download', label: L('导入资源包', 'Import a package'), sub: L('同学发来的 .lecta.zip', 'A .lecta.zip from a classmate') }], { cls: 'btn sm' })}</header>
      ${m.terms?.length ? byTerm(m.terms, real).map(t => termHTML(t, m.terms, card, t.current ? add : '')).join('') + (m.terms.some(t => t.current) ? '' : `<div class="cgrid">${add}</div>`)
        : `<div class="cgrid">${real.map(card).join('')}${add}</div>`}
    </section>`;
  if (today) wireToday($('.today', el), data);
  $('#newCourse').onclick = $('#addCourse').onclick = () => courseDialog();
  $('#newTerm').onclick = () => termDialog(null, renderHome, m.terms || []);
  $('#impDeck').onclick = () => { HOME.course = null; $('#file').click(); };
  $('#pkgBtn').onclick = () => $('#pkgFile').click();
  wireTerms(el, m.terms || [], renderHome);
  $$('.ccard[data-course]', el).forEach(c => dropToCourse(c, c.dataset.course));
  m.courses.forEach(c => { if (c.job && !COURSE_JOBS.has(c.id)) trackCourseJob(c.id, c.job); });
  renderBulkBar();
  shareOldReading(Object.fromEntries(allDecks.filter(d => d.read).map(d => [d.id, d.read])));
}
// 单门课程：课件 / 题库两个标签页，操作收进“⋯”
function renderCoursePage(el, m, g, words) {
  document.title = g.name + ' · ' + APP();
  const ds = g.decks.slice().sort(byChapter), editable = ds.some(d => !d.example) || g.quizzes.length;
  const { n: nW = 0, due: dueW = 0 } = words.courses?.[g.id] || {}, wrongs = g.quizzes.reduce((a, z) => a + (z.mistakes || 0), 0);
  const right = g.quizzes.reduce((a, z) => a + z.stats.right, 0), wrong = g.quizzes.reduce((a, z) => a + z.stats.wrong, 0);
  const pend = pendingCards(g.key), tab = HOME.tab === 'quizzes' ? 'quizzes' : 'decks';
  const stat = (b, l, extra = '') => `<div class="cp-stat"><b>${b}</b><span>${l}</span>${extra}</div>`;
  el.innerHTML = `
    <section class="course cpage" data-course="${esc(g.key)}" style="--cc:${esc(g.color)}">
      <a class="cp-crumb" href="#/">${icon('left')}${L('全部课程', 'All courses')}</a>
      <div class="cp-head">
        <span class="cbar"></span>
        <div class="ct"><h1>${esc(g.name)}</h1><p>${[g.code, g.desc].filter(Boolean).map(esc).join(L('，', ', ')) || (g.loose ? L('还没放进任何课程的课件和题库', 'Decks and quizzes not in a course yet') : '')}</p></div>
        <span class="spacer"></span>
        <div class="row cp-acts">
          ${editable ? `<button class="btn" id="selBtn" title="${L('勾选多份课件或题库，一起移动、删除、生成讲解或出题', 'Tick several decks or quizzes to move, delete, write notes or make quizzes in one go')}">${icon('check')}${L('批量管理', 'Select')}</button>` : ''}
          ${ds.length ? `<button class="btn" data-squiz="${esc(g.key)}" title="${L('根据这门课的课件出题', 'Write practice questions from this course’s slides')}">${icon('spark')}${L('AI 出题', 'AI quiz')}</button>` : ''}
          <button class="btn primary" data-import="${esc(g.key)}">${icon('upload')}${L('导入课件', 'Import slides')}</button>
          ${g.loose ? '' : menuHTML(icon('dots'), [
            ds.some(d => !d.example) && { data: `data-genall="${esc(g.id)}"`, icon: 'book', label: L('一键生成讲解', 'Write all notes'), sub: L('为这门课所有课件写 AI 讲解', 'AI notes for every deck') },
            ds.some(d => !d.example) && { data: `data-plan="${esc(g.id)}"`, icon: 'cards', label: L('按课程计划排序', 'Order by planner'), sub: L('AI 给课件排顺序、编号、起名', 'AI orders, numbers and names decks') },
            ds.some(d => d.guide) && { data: `data-cprint="${esc(g.id)}"`, icon: 'printer', label: L('导出总结 PDF', 'Export summaries'), sub: L('整门课合成一个 PDF，也可以自选', 'One PDF for the course, or pick decks') },
            { data: `data-cpack="${esc(g.id)}"`, icon: 'download', label: L('打包整门课', 'Pack course'), sub: L('导出 .zip 发给同学', 'Export a .zip for classmates') },
            { data: `data-cedit="${esc(g.id)}"`, icon: 'edit', label: L('课程设置', 'Course settings'), sub: L('名称、代码、颜色，或删除', 'Name, code, colour, or delete') }], { cls: 'ibtn', title: L('更多', 'More') })}
        </div>
      </div>
      <div class="cp-stats">
        ${stat(readDone(ds) + '%', L(`读过的页${notePct(ds) < 100 ? `，讲解写了 ${notePct(ds)}%` : ''}`, `of pages read${notePct(ds) < 100 ? `, notes on ${notePct(ds)}%` : ''}`), `<span class="meter"><i style="width:${readDone(ds)}%"></i></span>`)}
        ${stat(right + wrong ? Math.round(right / (right + wrong) * 100) + '%' : '—', L(`做题正确率，做了 ${right + wrong} 题`, `quiz accuracy, ${right + wrong} answered`))}
        ${wrongs ? `<a class="cp-stat" href="#/mistakes?course=${encodeURIComponent(g.loose ? '-' : g.id)}"><b>${wrongs}</b><span>${L('道错题，去做一轮', wrongs === 1 ? 'mistake to redo' : 'mistakes to redo')}</span></a>` : ''}
        ${g.loose ? '' : `<a class="cp-stat" href="#/vocab?course=${encodeURIComponent(g.id)}"><b>${nW}</b><span>${L('个单词', nW === 1 ? 'word' : 'words')}${dueW ? L(`，${dueW} 个待复习`, `, ${dueW} due`) : ''}</span></a>`}
      </div>
      ${g.loose ? '' : `<div class="cjob-slot" data-cjob="${esc(g.id)}">${courseJobBar(g.id)}</div>`}
      <div class="cp-tabs">
        <div class="seg"><button data-ctab="decks" class="${tab === 'decks' ? 'on' : ''}" aria-pressed="${tab === 'decks'}">${L('课件', 'Decks')}<span>${ds.length}</span></button><button data-ctab="quizzes" class="${tab === 'quizzes' ? 'on' : ''}" aria-pressed="${tab === 'quizzes'}">${L('题库', 'Quizzes')}<span>${g.quizzes.length}</span></button></div>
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
          <p>${L('让 AI 根据课件出一套题，或者在“题库”页导入现成的题目。', 'Have the AI write questions from the slides, or import a quiz on the Quizzes page.')}</p>
          ${ds.length ? `<button class="btn primary" data-squiz="${esc(g.key)}">${icon('spark')}${L('AI 出题', 'AI quiz')}</button>` : ''}</div>`}
      </div>
    </section>`;

  $('#selBtn') && ($('#selBtn').onclick = () => selMode(!HOME.sel));
  $$('[data-ctab]', el).forEach(b => b.onclick = () => {
    HOME.tab = b.dataset.ctab; store.set('ctab', HOME.tab);
    $$('[data-ctab]', el).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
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
// 拖到页面其它地方：导入到当前筛选的课程（没有筛选就是未分类）
document.addEventListener('dragover', e => { if (!location.hash.startsWith('#/deck') && !location.hash.startsWith('#/paper/')) e.preventDefault(); });
document.addEventListener('drop', e => {
  if (location.hash.startsWith('#/deck') || e.target.closest('section.course')) return;
  e.preventDefault();
  if (!$('#home')) return;
  [...(e.dataTransfer?.files || [])].forEach(f => startImport(f, HOME?.cf || null));
});

export { showLibrary };
