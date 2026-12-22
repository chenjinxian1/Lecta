/* AI 生成：网页版 AI 向导、整门课生成讲解、课程计划、出题 / 提取生词、批量出题 */
import { api, ask, pollJob, srvMsg, toast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { R, emit } from '../core/state.js';
import { $, $$, copyText, esc, icon, store } from '../core/util.js';
import { chatLinks, lastChat as savedChat, wireChats } from '../components/webchat.js';
import { loadVocab, setVOCAB } from './vocab-data.js';
import { openSettings } from './ai-settings.js';

/* ================================================================ 网页版 AI 向导 */

function groupsOf(N, size) { const g = []; for (let i = 1; i <= N; i += size) g.push(Array.from({ length: Math.min(size, N - i + 1) }, (_, k) => i + k)); return g; }
const rangeLabel = g => g.length === 1 ? L(`第 ${g[0]} 页`, `page ${g[0]}`) : L(`第 ${g[0]}–${g[g.length - 1]} 页`, `pages ${g[0]}–${g[g.length - 1]}`);

function openWebWizard(focusPage) {
  const dlg = $('#dlg');
  const groups = groupsOf(R.N, +(R.settings?.batch) || 8);
  const doneIn = g => g.filter(n => R.notes[n]).length;
  let gi = focusPage ? groups.findIndex(g => g.includes(focusPage)) : groups.findIndex(g => doneIn(g) < g.length);
  if (gi < 0) gi = 0;
  let withPdf = !!(store.get('web.pdf', false) && R.deck.has_pdf);
  let lastChat = savedChat();

  dlg.innerHTML = `<form method="dialog" class="wiz">
    <div class="dlg-head"><div><h2>${L('用网页版 AI 写讲解', 'Write notes with a web AI')}</h2><p class="sub">${L('不需要 API Key，用你自己的 AI 账号。每组三步：复制 → 发给 AI → 粘贴回来。', 'No API key needed; use your own AI account. Three steps per batch: copy → send to the AI → paste back.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <div class="groups" id="wGroups"></div>
      <ol class="steps">
        <li><div class="st-h"><b>${L('复制提示词', 'Copy the prompt')}</b><span class="muted" id="wRange"></span></div>
          <div class="row"><button class="btn primary" type="button" id="wCopy">${icon('spark')}${L('复制提示词', 'Copy prompt')}</button>
            <span class="chats">${L('打开', 'Open')} ${chatLinks(lastChat)}</span></div>
          ${R.deck.has_pdf ? `<label class="check"><input type="checkbox" id="wPdf" ${withPdf ? 'checked' : ''}><span>${L('我会把课件 PDF 一起上传给 AI', 'I will upload the slide PDF to the AI too')} <small class="muted">${L('图表页讲得更准', 'better on charts')} ·
            <a href="${R.deck.base}source.pdf" download="${esc(R.deck.title)}.pdf">${L('下载课件 PDF', 'Download PDF')}</a></small></span></label>` : ''}
        </li>
        <li><div class="st-h"><b>${L('在 AI 网页里粘贴并发送', 'Paste it into the AI chat and send')}</b></div>
          <p class="muted">${L('第一组建议新开一个对话，后面几组在同一个对话里接着发。等它写完；如果中途停了，对它说“继续”，再把几段回复一起复制回来。', 'Start a new chat for the first batch and keep using it for the rest. Wait until it finishes; if it stops, say “continue” and copy all parts back together.')}</p></li>
        <li><div class="st-h"><b>${L('把 AI 的完整回复粘贴到这里', 'Paste the full AI reply here')}</b><span class="parse" id="wParse"></span></div>
          <textarea id="wText" spellcheck="false" placeholder="${L('点 AI 回复下方的“复制”按钮，然后在这里 Ctrl+V', 'Click “Copy” under the AI reply, then press Ctrl+V here')}"></textarea></li>
      </ol>
      <div class="test-msg" id="wMsg"></div>
    </div>
    <div class="dlg-foot"><button class="btn ghost sm" type="button" id="wSet">${icon('gear')}${L('换成自动方式', 'Switch to automatic')}</button><span class="spacer"></span>
      <button class="btn" value="cancel">${L('关闭', 'Close')}</button><button class="btn primary" type="button" id="wSave" disabled>${L('保存讲解', 'Save notes')}</button></div></form>`;

  const renderGroups = () => {
    $('#wGroups').innerHTML = groups.map((g, i) => {
      const d = doneIn(g);
      return `<button type="button" data-i="${i}" class="${i === gi ? 'on' : ''} ${d === g.length ? 'full' : d ? 'part' : ''}" title="${L('已有讲解', 'Notes')} ${d}/${g.length}">${g[0]}${g.length > 1 ? '–' + g[g.length - 1] : ''}${d === g.length ? ' ✓' : ''}</button>`;
    }).join('');
    const g = groups[gi], d = doneIn(g);
    $('#wRange').textContent = rangeLabel(g) + (d ? L(` · 其中 ${d} 页已有讲解，保存后会替换`, ` · ${d} already have notes and will be replaced`) : '');
  };
  const parsePreview = () => {
    const t = $('#wText').value, g = groups[gi], el = $('#wParse');
    const found = [...new Set([...t.matchAll(/"page"\s*:\s*"?(\d+)/g)].map(m => +m[1]))];
    $('#wSave').disabled = !t.trim();
    if (!t.trim()) { el.textContent = ''; return; }
    if (!found.length) { el.className = 'parse bad'; el.textContent = L('还没认出页码，确认复制了完整回复', 'No page numbers found yet. Make sure you copied the whole reply.'); return; }
    const miss = g.filter(n => !found.includes(n));
    el.className = 'parse ' + (miss.length ? 'warn' : 'ok');
    el.textContent = L(`认出 ${found.length} 页`, `${found.length} pages found`) + (miss.length ? L(` · 缺第 ${miss.join('、')} 页`, ` · missing ${miss.join(', ')}`) : ' ✓');
  };
  renderGroups();

  $('#wGroups').onclick = e => { const b = e.target.closest('button'); if (!b) return; gi = +b.dataset.i; renderGroups(); parsePreview(); $('#wMsg').textContent = ''; };
  $('#wPdf') && ($('#wPdf').onchange = e => { withPdf = e.target.checked; store.set('web.pdf', withPdf); });
  wireChats(dlg, n => { lastChat = n; });
  $('#wCopy').onclick = async () => {
    const g = groups[gi], msg = $('#wMsg');
    try {
      const r = await api(`decks/${encodeURIComponent(R.id)}/prompt`, { method: 'POST', json: { pages: g, with_pdf: withPdf } });
      await copyText(r.prompt);
      msg.className = 'test-msg ok';
      msg.textContent = L(`已复制${rangeLabel(g)}的提示词（${r.prompt.length.toLocaleString()} 字）。去 ${lastChat} 粘贴发送${withPdf ? '，记得把课件 PDF 一起拖进对话框' : ''}。`,
        `Prompt for ${rangeLabel(g)} copied (${r.prompt.length.toLocaleString()} characters). Paste it into ${lastChat} and send${withPdf ? ', and drag the slide PDF into the chat too' : ''}.`);
    } catch (e) { msg.className = 'test-msg bad'; msg.textContent = e.message; }
  };
  $('#wText').oninput = parsePreview;
  $('#wSet').onclick = () => { dlg.close(); openSettings(); };
  $('#wSave').onclick = async () => {
    const g = groups[gi], msg = $('#wMsg');
    try {
      const r = await api(`decks/${encodeURIComponent(R.id)}/paste`, { method: 'POST', json: { text: $('#wText').value, pages: g } });
      R.notes = await api(`decks/${encodeURIComponent(R.id)}/notes`);
      emit('notes');
      $('#wText').value = ''; parsePreview();
      const next = groups.findIndex((x, i) => i > gi && doneIn(x) < x.length);
      msg.className = 'test-msg ' + (r.missing.length ? 'bad' : 'ok');
      msg.textContent = L(`已保存 ${r.saved.length} 页讲解`, `Saved notes for ${r.saved.length} pages`) + (r.missing.length ? L(`；第 ${r.missing.join('、')} 页没找到，可以让 AI 补写这几页，再把回复粘贴进来。`, `; pages ${r.missing.join(', ')} were missing. Ask the AI to write them and paste the reply again.`) :
        next >= 0 ? L(`。下一组：${rangeLabel(groups[next])}，点“复制提示词”，在同一个对话里发送。`, `. Next: ${rangeLabel(groups[next])}. Click “Copy prompt” and send it in the same chat.`) : L('。整份课件都有讲解了 🎉', '. Every page has notes now 🎉'));
      if (!r.missing.length && next >= 0) gi = next;
      renderGroups();
    } catch (e) { msg.className = 'test-msg bad'; msg.textContent = e.message; }
  };
  dlg.showModal();
}

/* ---------- 讲解 → 题库 → 单词本：AI 出题、AI 挑生词 ---------- */
// kind: 'quiz' | 'words'；decks: 可选的课件 [{id, title}]；pick: 预先勾选的课件 ID
/* ---------- 整门课一键生成讲解 ---------- */
const COURSE_JOBS = new Map();   // 课程 ID -> {job, stop}
function courseJobBar(cid) {
  const t = COURSE_JOBS.get(cid); if (!t) return '';
  const j = t.job, pct = j.total ? Math.round(j.done / j.total * 100) : 0;
  if (j.status === 'running') return `<div class="jobbar cjob">${icon('spark')}<span>${L('正在为整门课生成讲解', 'Writing notes for the whole course')} · ${esc(srvMsg(j.message || ''))}</span>
    <span class="meter"><i style="width:${pct}%"></i></span><button class="btn sm ghost" data-cjstop="${esc(cid)}">${L('停止', 'Stop')}</button></div>`;
  const bad = j.status === 'error' || (j.errors || []).length;
  return `<div class="jobbar cjob ${bad ? 'err' : ''}"><span>${esc(srvMsg(j.message || ''))}${(j.errors || []).length ? L(`（${j.errors.length} 页失败：${esc(j.errors[0].error)}）`, ` (${j.errors.length} pages failed: ${esc(j.errors[0].error)})`) : ''}</span>
    <span class="spacer"></span><button class="btn sm ghost" data-cjx="${esc(cid)}">${L('关闭', 'Close')}</button></div>`;
}
function bindCourseJobBars(root = document) {
  $$('[data-cjstop]', root).forEach(b => b.onclick = () => { const t = COURSE_JOBS.get(b.dataset.cjstop); if (t) api('jobs/' + t.job.id, { method: 'DELETE' }); });
  $$('[data-cjx]', root).forEach(b => b.onclick = () => { COURSE_JOBS.delete(b.dataset.cjx); paintCourseJob(b.dataset.cjx); });
}
function paintCourseJob(cid) {
  const slot = document.querySelector(`[data-cjob="${CSS.escape(cid)}"]`);
  if (slot) { slot.innerHTML = courseJobBar(cid); bindCourseJobBars(slot); }
}
function trackCourseJob(cid, job) {
  COURSE_JOBS.get(cid)?.stop?.();
  const t = { job, stop: null, decks: (job.finished_decks || []).length };
  COURSE_JOBS.set(cid, t);
  paintCourseJob(cid);
  t.stop = pollJob(job.id, j => {
    t.job = j;
    // 每做完一份课件刷新一次首页，讲解进度条跟着变
    const nd = (j.finished_decks || []).length;
    if (nd !== t.decks || j.status !== 'running') { t.decks = nd; emit('library'); } else paintCourseJob(cid);
    if (j.status !== 'running' && j.status !== 'error' && !(j.errors || []).length) setTimeout(() => { if (COURSE_JOBS.get(cid) === t) { COURSE_JOBS.delete(cid); paintCourseJob(cid); } }, 6000);
  }, 1500);
}
async function courseGenDialog(c, only) {
  if (!c) return;
  const sub = only?.length ? `&decks=${encodeURIComponent(only.join(','))}` : '';
  const dlg = $('#dlg');
  let settings = {};
  try { settings = await api('settings'); } catch {}
  const prov = settings.provider || 'web';
  const engine = prov === 'claude-cli' ? 'Claude Code' : prov === 'outline' ? L('离线提纲', 'offline outline') : prov === 'web' ? '' : (settings.model || 'API');
  dlg.innerHTML = `<form method="dialog" class="wiz cgen">
    <div class="dlg-head"><div><h2>${only?.length ? L(`为选中的 ${only.length} 份课件生成讲解`, `Write notes for ${pl(only.length, 'selected deck')}`) : L('一键生成整门课的讲解', 'Write notes for the whole course')}</h2>
      <p class="sub">${L(`《${esc(c.name)}》的课件会按课程顺序一份一份生成，每页一张讲解卡片：详细讲解、要点、例子、术语和考点。可以关掉这个窗口，进度显示在课程标题下面。`,
        `The decks in “${esc(c.name)}” are done one after another in course order, one note card per slide: explanation, key points, an example, terms and an exam tip. You can close this window; progress shows under the course title.`)}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      ${prov === 'web' ? `<div class="note-box warn">${L('现在是“网页版 AI（复制粘贴）”模式，没法自动批量生成。请在 <a data-set>AI 设置</a> 里换成 Claude Code 或 API Key。', 'You are in “web AI (copy and paste)” mode, which can’t run in bulk. Switch to Claude Code or an API key in <a data-set>AI settings</a>.')}</div>` : ''}
      <label class="check"><input type="checkbox" id="gOver"><span>${L('已有讲解的页也重写（用新版的详细讲解格式）', 'Also rewrite pages that already have notes (in the new, more detailed format)')}</span></label>
      <div id="gPlan" class="gplan muted">${L('正在统计…', 'Counting…')}</div>
      <div class="test-msg" id="gMsg"></div>
    </div>
    <div class="dlg-foot">${engine ? `<span class="muted">${L('使用', 'Using')} ${esc(engine)}</span>` : ''}<span class="spacer"></span><button class="btn" value="cancel">${L('关闭', 'Close')}</button>
      <button class="btn primary" type="button" id="gGo" disabled>${icon('spark')}${L('开始生成', 'Start')}</button></div></form>`;
  let total = 0;
  const load = async () => {
    try {
      const r = await api(`courses/${encodeURIComponent(c.id)}/generate?overwrite=${$('#gOver').checked ? 1 : 0}${sub}`);
      total = r.plan.reduce((s, x) => s + x.pages.length, 0);
      $('#gPlan').innerHTML = total ? `<b>${L(`共 ${r.plan.length} 份课件、${total} 页`, `${pl(r.plan.length, 'deck')}, ${pl(total, 'page')}`)}</b>
        <ol>${r.plan.map(x => `<li>${esc(x.title)} <span class="muted">· ${L(`${x.pages.length} 页`, pl(x.pages.length, 'page'))}</span></li>`).join('')}</ol>
        ${prov === 'anthropic' || prov === 'openai' || !['web', 'outline', 'claude-cli'].includes(prov) ? `<p class="muted">${L('每页调用一次 API，会按你的 API 账户计费。', 'Each page is one API call, billed to your API account.')}</p>` : ''}`
        : L('这门课所有课件的每一页都已经有讲解了。要换成新格式，勾选上面的“也重写”。', 'Every page already has notes. Tick “also rewrite” above to redo them in the new format.');
      $('#gGo').disabled = !total || prov === 'web' || !!r.job;
      if (r.job) { $('#gMsg').className = 'test-msg ok'; $('#gMsg').textContent = L('这门课正在生成中。', 'This course is already being generated.'); }
    } catch (e) { $('#gPlan').textContent = e.message; }
  };
  $('#gOver').onchange = load;
  dlg.querySelector('[data-set]')?.addEventListener('click', () => { dlg.close(); openSettings(); });
  $('#gGo').onclick = async () => {
    if ($('#gOver').checked && !await ask(L('已有的讲解会被覆盖（手动编辑过的也会）。继续？', 'Existing notes, including ones you edited, will be replaced. Continue?'))) return;
    try {
      const job = await api(`courses/${encodeURIComponent(c.id)}/generate`, { method: 'POST', json: { overwrite: $('#gOver').checked, decks: only || [] } });
      dlg.close();
      trackCourseJob(c.id, job);
      toast(L(`开始生成：${total} 页`, `Started: ${pl(total, 'page')}`));
    } catch (e) { $('#gMsg').className = 'test-msg bad'; $('#gMsg').textContent = e.message; }
  };
  dlg.showModal();
  load();
}

/* ---------- 课程计划：排序、编号、命名 ---------- */
async function plannerDialog(c) {
  if (!c) return;
  const dlg = $('#dlg'), base = `courses/${encodeURIComponent(c.id)}/planner`;
  let settings = {}, info = {};
  try { [settings, info] = await Promise.all([api('settings'), api(base)]); } catch {}
  const auto = !!settings.provider && !['web', 'outline'].includes(settings.provider);
  const engine = settings.provider === 'claude-cli' ? 'Claude Code' : 'API';
  let lastChat = savedChat(), items = [];
  dlg.innerHTML = `<form method="dialog" class="wiz studio planner">
    <div class="dlg-head"><div><h2>${L('按课程计划排序', 'Order by course planner')}</h2>
      <p class="sub">${L(`上传《${esc(c.name)}》的 course planner（课程安排 / syllabus），AI 会读懂每周的主题，把课件按上课顺序排好、编号并起好名字。改名前会先给你预览，可以手改；之后也能一键恢复原名。`,
        `Upload the course planner (schedule / syllabus) for “${esc(c.name)}”. The AI reads each week’s topic, then orders, numbers and names your decks in teaching order. You see a preview you can edit first, and can restore the old names later.`)}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <ol class="steps">
        <li><div class="st-h"><b>${L('课程计划', 'Course planner')}</b></div>
          <div id="pInfo"></div>
          <div class="row"><button class="btn" type="button" id="pPick">${icon('upload')}${L('上传文件', 'Upload a file')}</button>
            <span class="muted">${L('PDF、Word、Excel 或文本', 'PDF, Word, Excel or text')}</span><span class="spacer"></span>
            <a class="muted" href="#" id="pPasteT">${L('或者粘贴文字', 'or paste text')}</a></div>
          <input type="file" id="pFile" accept=".pdf,.docx,.xlsx,.txt,.md,.csv" hidden>
          <div id="pPaste" hidden><textarea id="pText" spellcheck="false" placeholder="${L('把课程安排（每周主题）粘贴到这里', 'Paste the course schedule (topic per week) here')}"></textarea>
            <div class="row"><span class="spacer"></span><button class="btn sm" type="button" id="pSaveText">${L('保存这段文字', 'Save this text')}</button></div></div></li>
        <li><div class="st-h"><b>${L('让 AI 排序和命名', 'Let the AI order and name the decks')}</b></div>
          ${auto ? `<div class="auto-box"><button class="btn primary" type="button" id="pRun">${icon('spark')}${L(`用 ${engine} 排序`, `Order with ${engine}`)}</button><span class="muted" id="pRunMsg"></span></div>
            <details class="web-alt"><summary>${L('或者用网页版 AI', 'or use a web AI')}</summary>` : ''}
          <div class="row"><button class="btn ${auto ? '' : 'primary'}" type="button" id="pCopy">${icon('copy')}${L('复制提示词', 'Copy prompt')}</button>
            <span class="chats">${L('打开', 'Open')} ${chatLinks(lastChat)}</span></div>
          <textarea id="pReply" spellcheck="false" placeholder="${L('把 AI 的完整回复粘贴到这里，然后点“读取”', 'Paste the full AI reply here, then click “Read”')}"></textarea>
          <div class="row"><span class="spacer"></span><button class="btn sm" type="button" id="pParse" disabled>${L('读取回复', 'Read reply')}</button></div>
          ${auto ? '</details>' : ''}</li>
        <li><div class="st-h"><b>${L('预览，确认后应用', 'Preview, then apply')}</b></div>
          <div id="pPrev" class="muted">${L('AI 排好后会显示在这里：顺序和名字都可以改。', 'The AI’s order shows up here. You can change any number or name.')}</div></li>
      </ol>
      <div class="test-msg" id="pMsg"></div>
    </div>
    <div class="dlg-foot"><button class="btn ghost" type="button" id="pReset">${L('恢复原名和顺序', 'Restore original names')}</button><span class="spacer"></span>
      <button class="btn" value="cancel">${L('关闭', 'Close')}</button>
      <button class="btn primary" type="button" id="pApply" disabled>${L('应用', 'Apply')}</button></div></form>`;

  const msg = (cls, html) => { const m = $('#pMsg'); m.className = 'test-msg ' + cls; m.innerHTML = html; };
  const showInfo = () => {
    $('#pInfo').innerHTML = info?.name ? `<div class="note-box">${icon('paper')} <b>${esc(info.name)}</b> · ${L(`${info.chars.toLocaleString()} 字`, `${info.chars.toLocaleString()} characters`)}
      <span class="pl-prev">${esc((info.preview || '').slice(0, 220))}…</span></div>` : `<div class="note-box">${L('还没有上传课程计划。', 'No planner yet.')}</div>`;
    $('#pPick').innerHTML = icon('upload') + (info?.name ? L('换一个文件', 'Replace file') : L('上传文件', 'Upload a file'));
  };
  const showPrev = () => {
    if (!items.length) return;
    $('#pPrev').className = '';
    $('#pPrev').innerHTML = `<table class="pl-table"><thead><tr><th>#</th><th>${L('新名称', 'New name')}</th><th>${L('周次', 'Week')}</th></tr></thead><tbody>
      ${items.map((x, i) => `<tr><td><input type="number" min="1" class="pl-ord" data-i="${i}" value="${x.order}"></td>
        <td><input type="text" class="pl-title" data-i="${i}" value="${esc(x.title)}">${x.old !== x.title ? `<small class="muted">${L('原名', 'was')}：${esc(x.old)}</small>` : ''}${x.why ? `<small class="why">${esc(x.why)}</small>` : ''}</td>
        <td><input type="text" class="pl-week" data-i="${i}" value="${esc(x.week || '')}"></td></tr>`).join('')}</tbody></table>`;
    $$('.pl-ord', dlg).forEach(e => e.oninput = () => { items[+e.dataset.i].order = +e.value; });
    $$('.pl-title', dlg).forEach(e => e.oninput = () => { items[+e.dataset.i].title = e.value; });
    $$('.pl-week', dlg).forEach(e => e.oninput = () => { items[+e.dataset.i].week = e.value; });
    $('#pApply').disabled = false;
  };
  const got = r => { items = r.items; showPrev(); msg('ok', L(`AI 排好了 ${items.length} 份课件。检查一下，没问题就点“应用”。`, `${pl(items.length, 'deck')} ordered. Check them, then click “Apply”.`) + (r.unmatched?.length ? L(`（${r.unmatched.length} 份没对上计划，放在最后）`, ` (${r.unmatched.length} did not match the planner and are at the end)`) : '')); };
  const needPlanner = () => { if (!info?.name) { msg('bad', L('先上传课程计划', 'Upload the planner first')); return true; } return false; };

  showInfo();
  $('#pPick').onclick = () => $('#pFile').click();
  $('#pFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    msg('', L('正在读取…', 'Reading…'));
    try { info = await api(base, { method: 'POST', body: f, headers: { 'X-Filename': encodeURIComponent(f.name) } }); showInfo(); msg('ok', L('已读取课程计划。', 'Planner saved.')); }
    catch (err) { msg('bad', esc(err.message)); }
  };
  $('#pPasteT').onclick = e => { e.preventDefault(); $('#pPaste').hidden = !$('#pPaste').hidden; };
  $('#pSaveText').onclick = async () => {
    try { info = await api(base, { method: 'POST', json: { text: $('#pText').value } }); showInfo(); $('#pPaste').hidden = true; msg('ok', L('已保存课程计划。', 'Planner saved.')); }
    catch (err) { msg('bad', esc(err.message)); }
  };
  wireChats(dlg, n => { lastChat = n; });
  $('#pCopy').onclick = async () => {
    if (needPlanner()) return;
    try { const r = await api(base + '/prompt', { method: 'POST', json: {} }); await copyText(r.prompt);
      msg('ok', L(`已复制提示词（${r.prompt.length.toLocaleString()} 字）。去 ${lastChat} 粘贴发送，再把回复粘贴回来。`, `Prompt copied (${r.prompt.length.toLocaleString()} characters). Paste it into ${lastChat}, then paste the reply back.`)); }
    catch (err) { msg('bad', esc(err.message)); }
  };
  $('#pReply').oninput = () => { $('#pParse').disabled = !$('#pReply').value.trim(); };
  $('#pParse').onclick = async () => {
    try { got(await api(base + '/parse', { method: 'POST', json: { text: $('#pReply').value } })); } catch (err) { msg('bad', esc(err.message)); }
  };
  if ($('#pRun')) $('#pRun').onclick = async () => {
    if (needPlanner()) return;
    const btn = $('#pRun'), note = $('#pRunMsg');
    try {
      const job = await api(base + '/run', { method: 'POST', json: {} });
      btn.disabled = true; note.textContent = L(`${engine} 正在读课程计划，一般需要半分钟到两分钟…`, `${engine} is reading the planner. This takes 30 seconds to 2 minutes…`);
      pollJob(job.id, j => {
        if (j.status === 'running') return;
        btn.disabled = false; note.textContent = '';
        if (j.status === 'done') got(j.result); else msg('bad', esc(srvMsg(j.message)));
      }, 1500);
    } catch (err) { msg('bad', esc(err.message)); }
  };
  $('#pApply').onclick = async () => {
    try {
      const r = await api(base + '/apply', { method: 'POST', json: { items } });
      dlg.close(); toast(L(`已排好 ${r.count} 份课件`, `${pl(r.count, 'deck')} ordered`));
      emit('library');
    } catch (err) { msg('bad', esc(err.message)); }
  };
  $('#pReset').onclick = async () => {
    if (!await ask(L('把这门课的课件恢复成原来的名字，并去掉排序？', 'Restore the original deck names and remove the order?'))) return;
    try { const r = await api(base + '/reset', { method: 'POST', json: {} }); dlg.close(); toast(L(`已恢复 ${r.count} 份课件`, `${pl(r.count, 'deck')} restored`)); emit('library'); }
    catch (err) { msg('bad', esc(err.message)); }
  };
  dlg.showModal();
}

/* 选择题还是大题。旧版后台只会出选择题（设置里没有 quiz_types）：不显示这一行，也不传 type */
const COUNTS = { choice: [[5, 10, 15, 20, 30], 10], essay: [[2, 3, 5, 8, 10], 5] };
const countOptions = type => COUNTS[type][0].map(n => `<option ${n === COUNTS[type][1] ? 'selected' : ''}>${n}</option>`).join('');
const canEssay = settings => (settings.quiz_types || []).includes('essay');
const savedType = settings => canEssay(settings) && store.get('quiz.type') === 'essay' ? 'essay' : 'choice';
const typeHTML = (settings, type) => !canEssay(settings) ? '' : `<fieldset class="qkinds"><legend>${L('题型', 'Question type')}</legend>${[
  ['choice', L('选择题', 'Multiple choice'), L('四选一，做完马上知道对错', 'Four options, checked at once')],
  ['essay', L('大题', 'Essay questions'), L('自己写，再对照采分点，适合期末', 'Write it, then check the points. For finals')],
].map(([k, name, about]) => `<label><input type="radio" name="qtype" value="${k}" ${k === type ? 'checked' : ''}><span><b>${name}</b><small>${about}</small></span></label>`).join('')}</fieldset>`;
const typeOf = root => $('[name="qtype"]:checked', root)?.value;
const wireType = (root, sel) => $$('[name="qtype"]', root).forEach(r => { r.onchange = () => { store.set('quiz.type', r.value); $(sel).innerHTML = countOptions(r.value); }; });

async function studioDialog(kind, decks, pick, course) {
  const dlg = $('#dlg');
  let settings = {};
  try { settings = await api('settings'); } catch {}
  const auto = !!settings.provider && !['web', 'outline'].includes(settings.provider);   // Claude Code / API：可以一键生成
  const engine = settings.provider === 'claude-cli' ? 'Claude Code' : 'API';
  const isQuiz = kind === 'quiz';
  let lastChat = savedChat();
  const sel = new Set(pick && pick.length ? pick : decks.slice(0, 1).map(d => d.id));
  dlg.innerHTML = `<form method="dialog" class="wiz studio">
    <div class="dlg-head"><div><h2>${isQuiz ? L('AI 出题', 'Make a quiz with AI') : L('AI 挑生词', 'Pick words with AI')}</h2>
      <p class="sub">${isQuiz ? L('根据课件出题：每道题都标好出自哪一页，自动放进同一门课，做题时旁边就是那一页课件。', 'Questions from your slides. Each one shows its slide next to it, and the quiz goes into the same course.')
        : L('从课件里挑出该背的术语和难词：带中英释义、页码和原句，直接进单词本复习。', 'Subject terms and hard words from the slides, with meanings, page numbers and the original sentence, straight into your word book.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <div class="st-opts">
        ${isQuiz ? `${typeHTML(settings, savedType(settings))}<div class="field"><span>${L('出自哪些课件', 'From these decks')}</span><div class="deck-picks">${decks.map(d => `<label class="check"><input type="checkbox" value="${esc(d.id)}" ${sel.has(d.id) ? 'checked' : ''}><span>${esc(d.title)}</span></label>`).join('')}</div>
          ${decks.length > 1 ? `<a class="small" id="sBatch">${L('选中的课件不合成一套，而是每份各出一套题 →', 'Make a separate quiz for each ticked deck instead →')}</a>` : ''}</div>`
          : `<div class="note-box">${esc(decks.find(d => sel.has(d.id))?.title || '')}</div>`}
        <div class="row">
          <label class="field"><span>${isQuiz ? L('题数', 'Questions') : L('最多几个词', 'Up to')}</span><select id="sCount">${isQuiz ? countOptions(savedType(settings)) : [10, 20, 30, 40].map(n => `<option ${n === 20 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          ${isQuiz ? `<label class="field grow"><span>${L('侧重点（可不填）', 'Focus (optional)')}</span><input type="text" id="sFocus" placeholder="${L('例如：计算题、容易混淆的概念、第 3–5 页', 'e.g. calculations, easily confused ideas, slides 3–5')}"></label>`
            : `<label class="field grow"><span>${L('页码（可不填）', 'Pages (optional)')}</span><input type="text" id="sPages" placeholder="${L('例如 1-10；不填就是整份课件', 'e.g. 1-10; blank means all')}"></label>`}
        </div>
      </div>
      ${auto ? `<div class="auto-box"><button class="btn primary" type="button" id="sRun">${icon('spark')}${L(`用 ${engine} 自动生成`, `Generate with ${engine}`)}</button><span class="muted" id="sRunMsg">${L('或者用下面的网页版方式', 'or use a web AI below')}</span></div>` : ''}
      <ol class="steps">
        <li><div class="st-h"><b>${L('复制提示词', 'Copy the prompt')}</b></div>
          <div class="row"><button class="btn ${auto ? '' : 'primary'}" type="button" id="sCopy">${icon('copy')}${L('复制提示词', 'Copy prompt')}</button>
            <span class="chats">${L('打开', 'Open')} ${chatLinks(lastChat)}</span></div></li>
        <li><div class="st-h"><b>${L('在 AI 网页里粘贴并发送', 'Paste it into the AI chat and send')}</b></div>
          <p class="muted">${L('新开一个对话。回复中途停了就说“继续”，再把几段一起复制回来。', 'Start a new chat. If the reply stops, say “continue” and copy all parts back together.')}</p></li>
        <li><div class="st-h"><b>${L('把 AI 的完整回复粘贴到这里', 'Paste the full AI reply here')}</b></div>
          <textarea id="sText" spellcheck="false" placeholder="${L('点 AI 回复下方的“复制”按钮，然后在这里 Ctrl+V', 'Click “Copy” under the AI reply, then press Ctrl+V here')}"></textarea></li>
      </ol>
      <div class="test-msg" id="sMsg"></div>
    </div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" value="cancel">${L('关闭', 'Close')}</button>
      <button class="btn primary" type="button" id="sSave" disabled>${isQuiz ? L('保存题库', 'Save quiz') : L('加入单词本', 'Add to word book')}</button></div></form>`;

  const body = () => {
    const b = { count: +$('#sCount').value, course: course || null };
    if (isQuiz) { b.decks = $$('.deck-picks input:checked', dlg).map(x => x.value); b.focus = $('#sFocus').value; if (typeOf(dlg)) b.type = typeOf(dlg); }
    else { b.decks = [...sel]; if ($('#sPages').value.trim()) b.pages = $('#sPages').value.trim(); }
    if (!b.decks.length) throw new Error(L('至少选一份课件', 'Pick at least one deck'));
    return b;
  };
  const msg = (cls, html) => { const m = $('#sMsg'); m.className = 'test-msg ' + cls; m.innerHTML = html; };
  let saved = false;
  dlg.addEventListener('close', () => { if (saved) emit('library'); }, { once: true });
  const done = r => {
    saved = true;
    if (isQuiz) msg('ok', L(`已生成题库《${esc(r.title)}》，${r.count} 题。`, `Saved “${esc(r.title)}”: ${pl(r.count, 'question')}.`) + ` <a href="#/quiz/${encodeURIComponent(r.id)}" data-close>${L('去做题 →', 'Start the quiz →')}</a>`);
    else {
      msg('ok', L(`单词本新加 ${r.added.length} 个词`, `${pl(r.added.length, 'new word')} added`) + (r.merged.length ? L(`，${r.merged.length} 个已有的词补上了出处`, `; ${r.merged.length} existing words got a new source`) : '') +
        `。 <a href="#/vocab${course ? '?course=' + encodeURIComponent(course) : ''}" data-close>${L('打开单词本 →', 'Open the word book →')}</a>`);
      setVOCAB(null); loadVocab().then(() => emit('words')).catch(() => {});
    }
  };
  wireChats(dlg, n => { lastChat = n; }); wireType(dlg, '#sCount');
  dlg.addEventListener('click', e => { if (e.target.closest('[data-close]')) dlg.close(); });
  if ($('#sBatch')) $('#sBatch').onclick = () => {
    const ids = $$('.deck-picks input:checked', dlg).map(x => x.value);
    dlg.close(); batchQuizDialog(decks.filter(d => ids.includes(d.id)));
  };
  $('#sCopy').onclick = async () => {
    try {
      const r = await api(`studio/${kind}/prompt`, { method: 'POST', json: body() });
      await copyText(r.prompt);
      msg('ok', L(`已复制提示词（${r.prompt.length.toLocaleString()} 字）。去 ${lastChat} 粘贴发送。`, `Prompt copied (${r.prompt.length.toLocaleString()} characters). Paste it into ${lastChat} and send.`));
    } catch (e) { msg('bad', esc(e.message)); }
  };
  $('#sText').oninput = () => { $('#sSave').disabled = !$('#sText').value.trim(); };
  $('#sSave').onclick = async () => {
    try {
      const r = await api(`studio/${kind}/save`, { method: 'POST', json: { ...body(), text: $('#sText').value } });
      $('#sText').value = ''; $('#sSave').disabled = true; done(r);
    } catch (e) { msg('bad', esc(e.message).replace(/\n/g, '<br>')); }
  };
  if ($('#sRun')) $('#sRun').onclick = async () => {
    const btn = $('#sRun'), note = $('#sRunMsg');
    try {
      const job = await api(`studio/${kind}/run`, { method: 'POST', json: body() });
      btn.disabled = true; note.textContent = L(`${engine} 正在写，一般需要 1–3 分钟…`, `${engine} is writing. This usually takes 1–3 minutes…`);
      pollJob(job.id, j => {
        if (j.status === 'running') return;
        btn.disabled = false; note.textContent = '';
        if (j.status === 'done') done(j.result); else msg('bad', esc(srvMsg(j.message)));
      });
    } catch (e) { msg('bad', esc(e.message)); }
  };
  dlg.showModal();
}

// 批量出题：每份课件各出一套题（标题“课件名 · 自测”）。Claude Code / API 自动一份一份出；网页版逐份复制粘贴
async function batchQuizDialog(decks) {
  decks = (decks || []).filter(d => !d.example);
  if (!decks.length) return toast(L('先选几份课件', 'Pick some decks first'));
  const dlg = $('#dlg');
  let settings = {};
  try { settings = await api('settings'); } catch {}
  const auto = !!settings.provider && !['web', 'outline'].includes(settings.provider);
  const engine = settings.provider === 'claude-cli' ? 'Claude Code' : 'API';
  const suffix = () => typeOf(dlg) === 'essay' ? L(' · 大题', ' · essay questions') : L(' · 自测', ' · self-test');
  const opts = () => ({ count: +$('#bqCount').value, focus: $('#bqFocus').value, ...(typeOf(dlg) ? { type: typeOf(dlg) } : {}) });
  const st = {};          // deck id -> {state: 'wait'|'run'|'ok'|'bad', quiz, count, error}
  let jobId = null, step = 0, made = 0;
  dlg.innerHTML = `<form method="dialog" class="wiz studio bquiz">
    <div class="dlg-head"><div><h2>${L('每份课件各出一套题', 'One quiz for each deck')}</h2>
      <p class="sub">${L('每份课件单独成一套题，标题带课件名，自动放进课件所在的课程。做题时旁边就是那一页课件。', 'Each deck gets its own quiz, named after the deck, in the deck’s course. Each question shows its slide next to it.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      ${typeHTML(settings, savedType(settings))}
      <div class="row">
        <label class="field"><span>${L('每套题数', 'Questions each')}</span><select id="bqCount">${countOptions(savedType(settings))}</select></label>
        <label class="field grow"><span>${L('侧重点（可不填）', 'Focus (optional)')}</span><input type="text" id="bqFocus" placeholder="${L('例如：计算题、容易混淆的概念', 'e.g. calculations, easily confused ideas')}"></label>
      </div>
      <ol class="bq-list" id="bqList"></ol>
      ${auto ? '' : `<div class="bq-web" id="bqWeb"></div>`}
      <div class="test-msg" id="bqMsg"></div>
    </div>
    <div class="dlg-foot">${auto ? `<span class="muted">${L('使用', 'Using')} ${esc(engine)}</span>` : `<span class="muted">${L('网页版：一份一份复制粘贴', 'Web AI: copy and paste one deck at a time')}</span>`}<span class="spacer"></span>
      <button class="btn" value="cancel" id="bqClose">${L('关闭', 'Close')}</button>
      ${auto ? `<button class="btn primary" type="button" id="bqGo">${icon('spark')}${L(`开始出 ${decks.length} 套题`, `Make ${pl(decks.length, 'quiz', 'quizzes')}`)}</button>` : ''}</div></form>`;
  const msg = (cls, html) => { const m = $('#bqMsg'); m.className = 'test-msg ' + cls; m.innerHTML = html; };
  const chosen = new Set(decks.map(d => d.id));
  const picked = () => decks.map(d => d.id).filter(id => chosen.has(id));
  const list = () => {
    const keep = chosen;
    $('#bqList').innerHTML = decks.map((d, i) => {
      const s = st[d.id] || {}, cur = !auto && i === step && !s.state;
      return `<li class="${s.state || ''} ${cur ? 'cur' : ''}">
        <label class="check"><input type="checkbox" value="${esc(d.id)}" ${keep.has(d.id) ? 'checked' : ''} ${jobId || s.state ? 'disabled' : ''}><span>${esc(d.title)}</span></label>
        <span class="bq-st">${s.state === 'ok' ? `<a href="#/quiz/${encodeURIComponent(s.quiz)}" data-close>${icon('check')}${L(`${s.count} 题 · 去做题`, `${s.count} questions · start`)}</a>`
          : s.state === 'bad' ? `<span class="bad" title="${esc(s.error || '')}">${L('没出成', 'Failed')}</span>`
          : s.state === 'run' ? `<span class="muted">${L('正在出题…', 'Writing…')}</span>` : cur ? `<span class="muted">${L('当前', 'Now')}</span>` : ''}</span></li>`;
    }).join('');
  };
  list(); wireType(dlg, '#bqCount');
  $('#bqList').addEventListener('change', e => {
    if (e.target.type !== 'checkbox') return;
    e.target.checked ? chosen.add(e.target.value) : chosen.delete(e.target.value);
    if (!auto) web();
  });
  dlg.addEventListener('click', e => { if (e.target.closest('[data-close]')) dlg.close(); });
  dlg.addEventListener('close', () => { if (made) emit('library'); }, { once: true });

  if (auto) {
    $('#bqGo').onclick = async () => {
      if (jobId) { await api('jobs/' + jobId, { method: 'DELETE' }).catch(() => {}); return; }
      const ids = picked(); if (!ids.length) return msg('bad', L('至少选一份课件', 'Pick at least one deck'));
      try {
        const job = await api('studio/quiz-batch', { method: 'POST', json: { decks: ids, ...opts() } });
        jobId = job.id;
        $('#bqGo').innerHTML = icon('x') + L('停止', 'Stop');
        msg('', L(`${engine} 正在一份一份出题，每份一般 1–3 分钟。可以关掉窗口，题库出好就会出现在课程里。`, `${engine} is writing one quiz at a time, usually 1–3 minutes each. You can close this window; the quizzes appear in the course when ready.`));
        pollJob(job.id, j => {
          ids.forEach(id => { if (!st[id]) st[id] = { state: 'wait' }; });
          (j.result || []).forEach(r => { st[r.deck] = r.id ? { state: 'ok', quiz: r.id, count: r.count } : { state: 'bad', error: r.error }; });
          const next = ids.find(id => st[id].state === 'wait'); if (next && j.status === 'running') st[next].state = 'run';
          made = (j.result || []).filter(r => r.id).length;
          if (!dlg.open) { if (j.status !== 'running') { toast(srvMsg(j.message)); emit('library'); } return; }
          list();
          if (j.status === 'running') return;
          jobId = null; $('#bqGo').remove();
          msg(j.status === 'done' ? 'ok' : 'bad', esc(srvMsg(j.message)));
        }, 2000);
      } catch (e) { msg('bad', esc(e.message)); }
    };
    dlg.showModal();
    return;
  }
  // 网页版：当前这份 → 复制提示词 → 粘贴回复 → 保存，自动跳到下一份
  const web = () => {
    const ids = picked();
    while (step < decks.length && (st[decks[step].id]?.state || !ids.includes(decks[step].id))) step++;
    const d = decks[step];
    list();
    if (!d) { $('#bqWeb').innerHTML = `<p class="ok">${L(`全部完成：出好 ${made} 套题。`, `All done: ${pl(made, 'quiz', 'quizzes')} saved.`)}</p>`; return; }
    $('#bqWeb').innerHTML = `<div class="bq-now"><b>${L(`第 ${step + 1} / ${decks.length} 份：`, `Deck ${step + 1} of ${decks.length}: `)}${esc(d.title)}</b>
      <div class="row"><button class="btn primary" type="button" id="bqCopy">${icon('copy')}${L('复制这份的提示词', 'Copy this deck’s prompt')}</button>
        <button class="btn ghost" type="button" id="bqSkip">${L('跳过', 'Skip')}</button></div>
      <textarea id="bqText" rows="5" spellcheck="false" placeholder="${L('把 AI 的完整回复粘贴到这里', 'Paste the full AI reply here')}"></textarea>
      <div class="row"><span class="spacer"></span><button class="btn primary" type="button" id="bqSave" disabled>${L('保存，下一份', 'Save, next deck')}</button></div></div>`;
    $('#bqCopy').onclick = async () => {
      try {
        const r = await api('studio/quiz/prompt', { method: 'POST', json: { decks: [d.id], ...opts() } });
        await copyText(r.prompt);
        msg('ok', L('已复制。去网页版 AI 新开对话粘贴发送，再把回复贴到下面。', 'Copied. Paste it into a new web AI chat, then paste the reply below.'));
      } catch (e) { msg('bad', esc(e.message)); }
    };
    $('#bqSkip').onclick = () => { step++; web(); };
    $('#bqText').oninput = () => { $('#bqSave').disabled = !$('#bqText').value.trim(); };
    $('#bqSave').onclick = async () => {
      try {
        const r = await api('studio/quiz/save', { method: 'POST', json: { decks: [d.id], text: $('#bqText').value, title: d.title + suffix() } });
        st[d.id] = { state: 'ok', quiz: r.id, count: r.count }; made++;
        msg('ok', L(`《${esc(r.title)}》已保存，${r.count} 题。`, `Saved “${esc(r.title)}”: ${pl(r.count, 'question')}.`));
        step++; web();
      } catch (e) { msg('bad', esc(e.message).replace(/\n/g, '<br>')); }
    };
  };
  dlg.showModal();
  web();
}

// 把讲解卡片 / 题目里的关键术语收进单词本（不用 AI）
async function collectTerms(json) {
  try {
    const r = await api('vocab/collect', { method: 'POST', json });
    setVOCAB(null); await loadVocab().catch(() => {});
    toast(L(`单词本新加 ${r.added.length} 个术语`, `${pl(r.added.length, 'term')} added to your word book`) + (r.merged.length ? L(`，${r.merged.length} 个已有`, `, ${r.merged.length} already there`) : ''));
    emit('words');
  } catch (e) { toast(e.message); }
}


export { groupsOf, rangeLabel, openWebWizard, COURSE_JOBS, courseJobBar, bindCourseJobBars, paintCourseJob, trackCourseJob, courseGenDialog, plannerDialog, studioDialog, batchQuizDialog, collectTerms };
