/* 题库列表与导入、分享 */
import { api, toast } from '../core/api.js';
import { L, LANG, pl } from '../core/i18n.js';
import { replaceHash } from '../core/nav.js';
import { APP } from '../core/prefs.js';
import { $, $$, copyText, esc, icon } from '../core/util.js';
import { pageBar, refreshNav, wireBar } from '../shell.js';
import { courseOptions, getCourses, importReport, quizMenu } from '../features/library-dialogs.js';
import { chTitle, migrateOldQuizzes, stackBar } from '../features/quiz-data.js';

/* ================================================================ 题库页 */
async function showQuizzes(f) {
  kind = f || '';
  document.body.classList.remove('reading');
  document.title = L('题库', 'Quizzes') + ' · ' + APP();
  $('#app').innerHTML = pageBar('quizzes') + `
    <main class="lib">
      <div class="lib-head">
        <div><h1>${L('题库', 'Quizzes')}</h1></div>
        <div class="row"><button class="btn" id="qHow">${icon('spark')}${L('让 AI 出题', 'Ask AI for questions')}</button>
          <button class="btn primary" id="qImport">${icon('upload')}${L('导入题库', 'Import quiz')}</button></div>
      </div>
      <div id="qlist"><div class="skel h"></div></div>
      <input type="file" id="qfile" accept=".json,.pptx" hidden>
    </main>`;
  wireBar();
  $('#qImport').onclick = () => $('#qfile').click();
  $('#qHow').onclick = quizHowDialog;
  $('#qfile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const courses = await getCourses();
    // 同学导出的题库文件会自动放进对上的课件所在的课程，不用再选
    const course = /\.lecta-quiz\.json$/i.test(f.name) ? '' : await pickCourse(courses, L(`把《${f.name}》放进哪门课？`, `Which course should “${f.name}” go in?`));
    if (course === undefined) return;
    try {
      const r = await api('quizzes/import', { method: 'POST', body: f, headers: { 'X-Filename': encodeURIComponent(f.name), 'X-Course': encodeURIComponent(course || '') } });
      toast(importReport(r), { label: L('开始做题', 'Start'), fn: () => location.hash = `#/quiz/${encodeURIComponent(r.id)}`, ms: r.unlinked?.length ? 9000 : undefined });
      renderQuizzes();
    } catch (err) { toast(err.message); }
  };
  await renderQuizzes();
  refreshNav('quizzes');
}

// 按做的情况筛选；选了哪一项写在地址里，返回时还在
const KINDS = () => [['', L('全部', 'All'), () => true], ['new', L('还没做', 'Not started'), z => z.stats.todo === z.count], ['doing', L('没做完', 'Unfinished'), z => z.stats.todo && z.stats.todo < z.count], ['wrong', L('有错题', 'With mistakes'), z => z.stats.wrong], ['essay', L('大题', 'Essay questions'), z => z.essay]];
let kind = '';
function quizRow(z) {
  const st = z.stats, done = st.right + st.wrong, only = z.essay === z.count, href = `#/quiz/${encodeURIComponent(z.id)}`;
  const about = z.chapters.map(c => chTitle(c).replace(/^.*?·\s*/, '')).filter(t => t && !z.title.includes(t)).join(L('、', ', '));
  const how = !done ? L('还没做', 'Not started') : st.todo ? L(`还剩 ${st.todo} 题`, `${st.todo} to go`) : only ? L(`会了 ${st.right} / ${z.count}`, `${st.right} of ${z.count} mastered`) : L(`正确率 ${Math.round(st.right / done * 100)}%`, `${Math.round(st.right / done * 100)}% right`);
  return `<li class="qrow ${done ? '' : 'fresh'}">
    <a class="qr-a" href="${href}"><b>${esc(z.title)}</b><small>${[z.title.includes(String(z.count)) ? '' : L(`${z.count} 题`, pl(z.count, 'question')), !z.essay || /大题|essay/i.test(z.title) ? '' : only ? L('大题', 'essay questions') : L(`含 ${z.essay} 道大题`, `${z.essay} essay`), esc(about)].filter(Boolean).join(L('，', ', '))}</small></a>
    <span class="qr-how">${how}${stackBar(st)}</span>
    ${st.wrong ? `<a class="btn sm" href="${href}?f=wrong">${only ? L(`再练 ${st.wrong} 道`, `Practise ${st.wrong}`) : L(`重练 ${st.wrong} 道错题`, `Redo ${st.wrong} wrong`)}</a>` : `<a class="btn sm ${done ? '' : 'go'}" href="${href}" tabindex="-1" aria-hidden="true">${!done ? L('开始', 'Start') : st.todo ? L('继续', 'Continue') : L('再看一遍', 'Review')}</a>`}
    <button class="ibtn" data-qmenu="${esc(z.id)}" title="${L('题库设置', 'Quiz settings')}">${icon('dots')}</button></li>`;
}
async function renderQuizzes() {
  const el = $('#qlist'); if (!el) return;
  let m; try { m = await api('manifest'); } catch (e) { toast(e.message); return; }
  if (await migrateOldQuizzes(m)) return renderQuizzes();
  if (!$('#qlist')) return;
  const groups = m.courses.filter(c => c.quizzes.length).map(c => ({ ...c, quizzes: c.quizzes.map(z => ({ ...z, course: c.id })) }));
  if (m.unassigned.quizzes.length) groups.push({ id: '-', name: L('未分类', 'Unsorted'), color: 'var(--muted)', quizzes: m.unassigned.quizzes });
  if (!groups.length) {
    el.innerHTML = `<div class="empty-big">${icon('check')}<h3>${L('还没有题库', 'No quizzes yet')}</h3>
      <p>${L('点右上角“导入题库”：支持同学用 Lecta 导出的题库文件（.lecta-quiz.json）、选择题 PPT（演讲者备注写 <code>Answer: B</code>）或 AI 按格式写好的 JSON。', 'Click “Import quiz”: a quiz file a friend exported from Lecta (.lecta-quiz.json), a multiple-choice PPT (speaker notes say <code>Answer: B</code>) or a JSON file written by AI in the quiz format.')}</p></div>`;
    return;
  }
  const all = groups.flatMap(g => g.quizzes), wrongs = all.reduce((a, z) => a + (z.mistakes || 0), 0);
  const paint = () => {
    const ok = KINDS().find(k => k[0] === kind)?.[2] || (() => true);
    const shown = groups.map(g => ({ ...g, list: g.quizzes.filter(ok) })).filter(g => g.list.length);
    el.innerHTML = `${wrongs ? `<a class="mis-card" href="#/mistakes"><span class="sp-ic">${icon('redo')}</span><span><b>${L(`错题本里有 ${wrongs} 道题`, `${pl(wrongs, 'question')} in Mistakes`)}</b><small>${L('各门课的错题放在一起重练，做对两次就拿掉', 'Redo them across courses; each leaves after two right answers')}</small></span><span class="btn primary">${L('去做一轮', 'Start a round')}</span></a>` : ''}
      <div class="picks" role="group" aria-label="${L('筛选', 'Filter')}">${KINDS().filter(([k]) => k !== 'essay' || all.some(z => z.essay)).map(([k, l, fn]) => `<button data-k="${k}" aria-pressed="${k === kind}">${l}<span>${all.filter(fn).length}</span></button>`).join('')}</div>
      ${shown.map(g => `<section class="qgroup" style="--cc:${esc(g.color)}"><header><i></i><h2>${g.id === '-' ? esc(g.name) : `<a href="#/course/${encodeURIComponent(g.id)}">${esc(g.name)}</a>`}</h2>
        <span>${L(`${g.list.length} 套，${g.list.reduce((s, z) => s + z.count, 0)} 题`, `${pl(g.list.length, 'quiz', 'quizzes')}, ${pl(g.list.reduce((s, z) => s + z.count, 0), 'question')}`)}</span></header>
        <ul class="qrows">${g.list.map(quizRow).join('')}</ul></section>`).join('') || `<p class="muted">${L('没有符合条件的题库。', 'No quizzes match.')}</p>`}`;
    $$('[data-k]', el).forEach(b => b.onclick = () => { kind = b.dataset.k; replaceHash('#/quizzes' + (kind ? '?f=' + kind : '')); paint(); $(`[data-k="${kind}"]`, el).focus(); });
    $$('[data-qmenu]', el).forEach(b => b.onclick = () => quizMenu(all.find(z => z.id === b.dataset.qmenu), renderQuizzes));
  };
  paint();
}

function pickCourse(courses, title) {
  return new Promise(res => {
    const dlg = $('#dlg');
    let out;
    dlg.innerHTML = `<form method="dialog">
      <div class="dlg-head"><h2>${esc(title)}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
      <div class="dlg-body"><label class="field"><span>${L('所属课程', 'Course')}</span><select id="pcSel">${courseOptions(courses, '')}</select></label></div>
      <div class="dlg-foot"><span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="pcOk">${L('导入', 'Import')}</button></div></form>`;
    $('#pcOk').onclick = e => { e.preventDefault(); out = $('#pcSel').value; dlg.close(); };
    dlg.addEventListener('close', () => res(out), { once: true });
    dlg.showModal();
  });
}

function quizHowDialog() {
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog" class="aiinfo">
    <div class="dlg-head"><div><h2>${L('让 AI 帮你出题', 'Let AI write questions')}</h2><p class="sub">${L('AI 按固定格式写 JSON，导入后自动挂到对应课程，题目还能跳回课件原页。', 'The AI writes JSON in a fixed format. After import it is filed under the course, and each question links back to its slide.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body"><ol class="steps">
      <li><div class="st-h"><b>${L('本机 AI 助手（Claude Code / Codex）', 'Local AI assistant (Claude Code / Codex)')}</b></div>
        <p>${L(`在项目文件夹里对它说：<em>“读 AI_GUIDE.md，根据课件 &lt;课件ID&gt; 出 20 道选择题，加到课程 &lt;课程ID&gt;。”</em> 期末考大题就说“出 5 道大题”。它会写好 JSON 并运行
        <code>python -m kejian quiz 题库.json --course &lt;课程ID&gt;</code>。`, `In the project folder, tell it: <em>“Read AI_GUIDE.md, write 20 multiple-choice questions from deck &lt;deck-id&gt; and add them to course &lt;course-id&gt;.”</em> For finals, ask for “5 essay questions”. It writes the JSON and runs
        <code>python -m kejian quiz quiz.json --course &lt;course-id&gt;</code>.`)}</p></li>
      <li><div class="st-h"><b>${L('网页版 AI', 'AI in a browser')}</b></div>
        <p>${L('在课件的“⋯”菜单里点“复制全部文字给 AI”，连同下面的格式说明一起发给它，再把它写的 JSON 存成 <code>.json</code> 文件，点“导入题库”。', 'In the deck’s ⋯ menu choose “Copy all text for AI” and send it with the format below. Save its reply as a <code>.json</code> file and click “Import quiz”.')}</p>
        <div class="row"><button class="btn sm" type="button" id="qFmt">${icon('copy')}${L('复制题库格式说明', 'Copy the quiz format')}</button></div></li>
    </ol></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn primary" value="cancel">${L('知道了', 'Got it')}</button></div></form>`;
  $('#qFmt').onclick = async () => {
    await copyText(LANG === 'en' ? QUIZ_FORMAT_EN : QUIZ_FORMAT); toast(L('已复制格式说明', 'Format copied'));
  };
  dlg.showModal();
}
const QUIZ_FORMAT_EN = `Write multiple-choice questions from the slides I sent you. Output only one JSON object (no other text) in this format:
{
  "title": "Quiz name",
  "chapters": {"1": {"title": "Chapter title"}},
  "questions": [
    {"n": 1, "chapter": "1", "page": 5,
     "q": "Question", "opts": ["Option A", "Option B", "Option C", "Option D"], "ans": "B",
     "exp_en": "Explanation: why the answer is right and why each distractor is wrong",
     "terms": [["Key term", "Short English definition", "Optional note or example"]]}
  ]
}
Rules: "page" is the slide number the question comes from (the slide text is marked “第 N 页” / page N); "ans" is a letter; 4 options per question; write everything in clear English. Put code in a fenced block on its own lines inside the string (\`\`\`c\\n…\\n\`\`\`), one statement per line and indented, never run together in a sentence; short names go in \`backticks\`. In "exp_en" use line breaks between points and one line per wrong option, starting with "- A: ".`;
const QUIZ_FORMAT = `请根据我发给你的课件内容出选择题，只输出一个 JSON（不要别的文字），格式：
{
  "title": "题库名称",
  "chapters": {"1": {"title": "英文章节名", "title_zh": "中文章节名"}},
  "questions": [
    {"n": 1, "chapter": "1", "page": 5,
     "q": "英文题干", "opts": ["选项A", "选项B", "选项C", "选项D"], "ans": "B",
     "q_zh": "中文题干", "opts_zh": ["A 的中文", "B 的中文", "C 的中文", "D 的中文"],
     "exp_zh": "中文详细解析：为什么对、干扰项为什么错", "exp_en": "English explanation",
     "terms": [["英文术语", "中文", "一句补充说明"]]}
  ]
}
要求：page 填这道题出自课件的第几页（课件文字里有“第 N 页”标记）；ans 用字母；每题 4 个选项；解析要讲清楚干扰项。题干里有代码时，在字符串里用单独成行的代码块（\`\`\`c\\n……\\n\`\`\`），一条语句一行并缩进，不要挤在句子里；变量名、函数名用 \`反引号\`。"exp_zh" 用换行分段：【考点】【为什么对】【其他选项】【记忆】各占一行作小标题，错误选项每个一行，写成 "- A：为什么错"。`;


export { showQuizzes };
