/* 题库列表与导入、分享 */
import { api, toast } from '../core/api.js';
import { L, LANG, pl } from '../core/i18n.js';
import { APP } from '../core/prefs.js';
import { $, $$, esc, icon } from '../core/util.js';
import { copyText } from '../features/ai-tasks.js';
import { pageBar, refreshNav, wireBar } from '../router.js';
import { HOME, courseOptions, getCourses, importReport, quizMenu, stackBar } from './home.js';
import { chTitle, migrateOldQuizzes } from './quiz.js';

/* ================================================================ 题库页 */
async function showQuizzes() {
  document.body.classList.remove('reading');
  document.title = L('题库', 'Quizzes') + ' · ' + APP();
  $('#app').innerHTML = pageBar('quizzes') + `
    <main class="lib">
      <div class="lib-head">
        <div><h1>${L('题库', 'Quizzes')}</h1><p>${L('所有练习题按课程分组。做题记录保存在课件库里，换浏览器、换电脑拷过去都还在。', 'All practice questions, grouped by course. Your answers are saved in the library, so they move with it to another browser or computer.')}</p></div>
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

async function renderQuizzes() {
  const el = $('#qlist'); if (!el) return;
  let m; try { m = await api('manifest'); } catch (e) { toast(e.message); return; }
  if (await migrateOldQuizzes(m)) return renderQuizzes();
  const groups = m.courses.filter(c => c.quizzes.length).map(c => ({ ...c, quizzes: c.quizzes.map(z => ({ ...z, course: c.id })) }));
  if (m.unassigned.quizzes.length) groups.push({ id: '', name: L('未分类', 'Unsorted'), color: '#847e72', quizzes: m.unassigned.quizzes });
  if (!groups.length) {
    el.innerHTML = `<div class="empty-big">${icon('check')}<h3>${L('还没有题库', 'No quizzes yet')}</h3>
      <p>${L('点右上角“导入题库”：支持同学用 Lecta 导出的题库文件（.lecta-quiz.json）、选择题 PPT（演讲者备注写 <code>Answer: B</code>）或 AI 按格式写好的 JSON。', 'Click “Import quiz”: a quiz file a friend exported from Lecta (.lecta-quiz.json), a multiple-choice PPT (speaker notes say <code>Answer: B</code>) or a JSON file written by AI in the quiz format.')}</p></div>`;
    return;
  }
  el.innerHTML = groups.map(g => `<section class="course" style="--cc:${esc(g.color)}">
    <div class="course-head"><span class="cbar"></span><div class="ct"><h2>${esc(g.name)}</h2><p>${L(`${g.quizzes.length} 套题 · ${g.quizzes.reduce((s, z) => s + z.count, 0)} 道`, `${pl(g.quizzes.length, 'quiz', 'quizzes')} · ${pl(g.quizzes.reduce((s, z) => s + z.count, 0), 'question')}`)}</p></div></div>
    <div class="qbank">${g.quizzes.map(z => {
      const st = z.stats, done = st.right + st.wrong, acc = done ? Math.round(st.right / done * 100) + '%' : '—';
      const href = `#/quiz/${encodeURIComponent(z.id)}`;
      return `<article class="qb-card ${done ? '' : 'fresh'}">
        <div class="qb-top"><a href="${href}"><b>${esc(z.title)}</b></a><button class="ibtn" data-qmenu="${esc(z.id)}" title="${L('题库设置', 'Quiz settings')}">${icon('dots')}</button></div>
        <small class="qb-line">${L(`${z.count} 题`, pl(z.count, 'question'))} · ${done ? L(`做了 ${done}`, `${done} done`) + (st.wrong ? ` · <span class="bad">${L(`错 ${st.wrong}`, `${st.wrong} wrong`)}</span>` : '') + ` · ${L('正确率', 'accuracy')} ${acc}` : L('还没做', 'not started')}</small>
        <div class="qb-chs">${z.chapters.map(c => `<span title="${esc(c.title)}">Ch.${esc(c.key)} ${esc(chTitle(c).replace(/^.*?·\s*/, ''))}</span>`).join('')}</div>
        <div class="qnums sm"><div><b class="ok">${st.right}</b><span>${L('答对', 'Right')}</span></div><div><b class="bad">${st.wrong}</b><span>${L('答错', 'Wrong')}</span></div>
          <div><b>${st.todo}</b><span>${L('未做', 'To do')}</span></div><div><b>${acc}</b><span>${L('正确率', 'Accuracy')}</span></div></div>
        ${stackBar(st)}
        <div class="row">
          <a class="btn primary sm" href="${href}">${icon('right')}${done ? (st.todo ? L('继续做题', 'Continue') : L('再看一遍', 'Review again')) : L('开始做题', 'Start')}</a>
          ${st.wrong ? `<a class="btn sm" href="${href}?f=wrong">${icon('redo')}${L('错题重练', 'Retry wrong')} ${st.wrong}</a>` : ''}
          ${done && st.todo ? `<a class="btn sm ghost" href="${href}?f=todo">${L('只看未做', 'Only unanswered')} ${st.todo}</a>` : ''}
        </div></article>`;
    }).join('')}</div></section>`).join('');
  const all = groups.flatMap(g => g.quizzes);
  $$('[data-qmenu]', el).forEach(b => b.onclick = () => quizMenu(all.find(z => z.id === b.dataset.qmenu), renderQuizzes));
}

function pickCourse(courses, title) {
  return new Promise(res => {
    const dlg = $('#dlg');
    let out;
    dlg.innerHTML = `<form method="dialog">
      <div class="dlg-head"><h2>${esc(title)}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
      <div class="dlg-body"><label class="field"><span>${L('所属课程', 'Course')}</span><select id="pcSel">${courseOptions(courses, HOME?.cf || '')}</select></label></div>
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
        <p>${L(`在项目文件夹里对它说：<em>“读 AI_GUIDE.md，根据课件 &lt;课件ID&gt; 出 20 道选择题，加到课程 &lt;课程ID&gt;。”</em> 它会写好 JSON 并运行
        <code>python -m kejian quiz 题库.json --course &lt;课程ID&gt;</code>。`, `In the project folder, tell it: <em>“Read AI_GUIDE.md, write 20 multiple-choice questions from deck &lt;deck-id&gt; and add them to course &lt;course-id&gt;.”</em> It writes the JSON and runs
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

export { showQuizzes, renderQuizzes, pickCourse, quizHowDialog, QUIZ_FORMAT_EN, QUIZ_FORMAT };
