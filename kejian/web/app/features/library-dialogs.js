/* 课程库里到处要用的对话框：新建 / 编辑课程、课件设置、题库设置、打包、导出，以及课件的排序规则。
   改完用 emit('library') 通知正在显示的页面重画，emit('courses') 通知侧栏刷新课程列表。 */
import { api, ask, toast, undoToast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { SWATCHES, swatchesHTML, wireSwatches } from '../components/swatches.js';
import { emit } from '../core/state.js';
import { $, copyText, esc, icon } from '../core/util.js';
import { collectTerms, studioDialog } from './ai-tasks.js';
import { termDialog, termOptions } from './terms.js';

// 课件按章节号排（标题里的 Ch.3 / Chapter_03），没有章节号的按标题
const chapterNo = t => { const m = String(t).match(/ch(?:apter)?[\s._-]*0*(\d+)/i); return m ? +m[1] : Infinity; };
// 按课程计划排过序的（order）排在最前，按 order；其余按章节号
const ordNo = d => (d.order == null ? Infinity : +d.order);
const byChapter = (a, b) => (ordNo(a) - ordNo(b)) || chapterNo(a.title) - chapterNo(b.title) || a.title.localeCompare(b.title, 'zh');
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
    dlg.close(); emit('library');
  };
  $('#dDel').onclick = async () => {
    let r;
    try { r = await api('decks/' + encodeURIComponent(d.id), { method: 'DELETE' }); } catch (err) { return toast(err.message); }
    dlg.close(); emit('library');
    undoToast(L(`已删除《${d.title}》`, `Deleted “${d.title}”`), r.key, () => emit('library'));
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
  const done = () => { dlg.close(); (after || (() => emit('library')))(); };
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
    undoToast(L(`已删除题库《${z.title}》`, `Deleted the quiz “${z.title}”`), r.key, () => (after || (() => emit('library')))());
  };
  dlg.showModal();
}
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
        <div class="field"><span>${L('颜色', 'Colour')}</span>${swatchesHTML(color)}</div>
      </div>
      <label class="field"><span>${L('学期', 'Semester')}</span><select id="cTerm">${termOptions(terms, term)}</select></label>
      <label class="field"><span>${L('备注', 'Note')}</span><input type="text" id="cDesc" value="${esc(c?.desc || '')}" placeholder="${L('教材、老师、考试时间…（可空）', 'Textbook, lecturer, exam date… (optional)')}"></label>
      ${c ? `<div class="note-box">${L('课程 ID', 'Course ID')}: <code>${esc(c.id)}</code>${L('（AI 导入课件时用', ' (AI uses')} <code>--course ${esc(c.id)}</code>${L('）', ' when importing)')}</div>` : ''}
    </div>
    <div class="dlg-foot">${c ? `<button class="btn danger ghost" type="button" id="cDel">${icon('trash')}${L('删除课程', 'Delete course')}</button>
      <button class="btn ghost" type="button" id="cPack">${icon('download')}${L('打包整门课', 'Pack course')}</button>` : ''}
      <span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="cSave">${c ? L('保存', 'Save') : L('创建', 'Create')}</button></div></form>`;
  wireSwatches($('#dlg'), c => { color = c; });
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
    dlg.close(); emit('courses');
    if (!c && saved?.id) location.hash = '#/course/' + encodeURIComponent(saved.id); else emit('library');
    toast(c ? L('已保存', 'Saved') : L('课程已创建，可以把课件拖进去了', 'Course created. Drop slides onto it to import.'));
  };
  $('#cPack') && ($('#cPack').onclick = () => { dlg.close(); packDialog({ course: c.id, title: c.name }); });
  $('#cDel') && ($('#cDel').onclick = async () => {
    if (!await ask(L(`删除课程《${c.name}》？里面的课件、题库和生词都会保留，变成“未分类”。`, `Delete the course “${c.name}”? Its decks, quizzes and words are kept and become “Unsorted”.`),
      { ok: L('删除课程', 'Delete course'), danger: true })) return;
    await api('courses/' + encodeURIComponent(c.id), { method: 'DELETE' }); dlg.close(); emit('courses');
    if (location.hash === '#/course/' + encodeURIComponent(c.id)) location.hash = '#/'; else emit('library');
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

export { aiDialog, byChapter, chapterNo, copyExport, courseDialog, courseOptions, deckMenu, getCourses, importReport, packDialog, quizMenu, shareQuiz };
