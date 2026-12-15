/* 课件导读页（第 1 页之前）与总结页（最后一页之后）
   导读：这份课件讲什么、分几个板块，每个板块讲什么、包含哪些概念（各自做什么用）、这一板块是做什么的。
   总结：考前速查表。按板块列知识点，用颜色标出术语 / 重点 / 考点 / 易错 / 代码，再加对比表和考点清单，最后选“做题”还是“读下一份”。
   专业名词、定义和考点用英文写并附中文翻译，其余叙述用中文。 */
import { api, ask, pollJob, srvMsg, toast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { $, esc, icon } from '../core/util.js';
import { guideKit } from '../components/guide-html.js';
import { chatLinks, lastChat, wireChats } from '../components/webchat.js';
import { R, go } from '../views/reader.js';
import { setBack } from '../views/quiz.js';
import { copyText, studioDialog } from './ai-tasks.js';
import { lookup } from './lookup.js';
import { printDialog } from './print-dialog.js';

const hasGuide = () => (R?.guide?.v || 0) >= 2;      // 旧格式（v1）的导读当作没有，提示重新生成
const auto = () => { const p = R?.settings?.provider; return !!p && !['web', 'outline'].includes(p); };

const kit = () => guideKit({ L });
function head(kind) {
  const it = R.guide?.intro || {};
  return kit().head(kind, { title: kind === 'intro' ? (it.title || R.deck.title) : L('知识点总结', 'Summary sheet'), deck: R.deck.title, pages: R.N, parts: (it.modules || []).length });
}
const introHTML = () => head('intro') + kit().intro(R.guide)
  + `<div class="doc-cta"><button class="btn primary" data-go="1">${L('从第 1 页开始读', 'Start reading at slide 1')}${icon('right')}</button></div>` + foot();
const summaryHTML = () => `<div class="doc-tools"><button class="btn sm" data-act="gprint">${icon('printer')}${L('导出 PDF', 'Export PDF')}</button></div>`
  + head('summary') + kit().summary(R.guide) + nextHTML() + foot();

function foot() {
  const g = R.guide, when = g.at ? new Date(g.at * 1000).toLocaleDateString() : '';
  return `<footer class="doc-foot"><span>${esc(g.by || '')}${when ? ' · ' + when : ''}</span><span class="spacer"></span>
    ${R.deck.example ? '' : `<button class="btn ghost sm" data-act="gregen">${icon('redo')}${L('重新生成', 'Regenerate')}</button>
    <button class="btn ghost sm danger" data-act="gdel">${L('删除', 'Delete')}</button>`}</footer>`;
}

function emptyHTML(kind) {
  const missing = R.N - Object.keys(R.notes).filter(k => R.notes[k]).length;
  const busy = !!R.guideJob;
  return head(kind) + `<div class="doc-empty">
    ${busy ? `<div class="skel h"></div><div class="skel" style="width:88%"></div><div class="skel" style="width:72%"></div><div class="skel" style="width:80%"></div>
      <p class="muted">${L('AI 正在读整份课件，写导读和总结，一般需要 1–3 分钟…', 'The AI is reading the whole deck and writing the overview and summary. This usually takes 1–3 minutes…')}</p>`
    : `<p>${kind === 'intro' ? L('还没有导读。让 AI 读完整份课件，写一页导读：这份课件讲什么、分几个板块，每个板块讲什么、包含哪些概念、是做什么用的。', 'No overview yet. Let the AI read the whole deck and write one page on what it covers, its parts, the ideas in each part and what they are for.')
      : L('还没有总结（或者是旧格式）。让 AI 写一页知识点速查表：按板块列知识点，用颜色标出术语、重点、考点和易错点，再加对比表和考点清单。', 'No summary yet (or it is in the old format). Let the AI write a one-page summary sheet: knowledge points by part, colour-marked terms, key points, exam points and traps, plus comparison tables and an exam checklist.')}</p>
      ${R.deck.example ? `<p class="muted">${L('示例课件是只读的。', 'The sample deck is read-only.')}</p>` : `<div class="row"><button class="btn primary" data-act="ggen">${icon('spark')}${L('用 AI 生成导读和总结', 'Write the overview and summary with AI')}</button></div>
      ${missing ? `<p class="hint">${L(`还有 ${missing} 页没有讲解。先写好每页讲解，导读和总结会更准。`, `${pl(missing, 'slide')} still have no notes. Write those first for a better overview and summary.`)}</p>` : ''}`}`}
    </div>` + (kind === 'summary' ? nextHTML() : '');
}

/* ---------- 接下来：做题 / 读下一份课件 ---------- */
function nextHTML() {
  const nx = R.next;
  if (!nx) { loadNext(); return `<section class="doc-sec" id="docNext"></section>`; }
  const qz = nx.quizzes.slice(0, 3).map(q => {
    const done = (q.stats?.right || 0) + (q.stats?.wrong || 0);
    return `<a class="nx-q" href="#/quiz/${encodeURIComponent(q.id)}" data-back><b>${esc(q.title)}</b><small>${L(`${q.count} 题`, pl(q.count, 'question'))}${done ? L(` · 已做 ${done}`, ` · ${done} answered`) : ''}</small></a>`;
  }).join('');
  const next = nx.decks.find(d => d.next), others = nx.decks.filter(d => !d.next);
  const deckLink = d => `<a class="nx-d" href="#/deck/${encodeURIComponent(d.id)}"><b>${esc(d.title)}</b><small>${L(`${d.pages} 页`, pl(d.pages, 'slide'))}${d.noted < d.pages ? L(` · 讲解 ${d.noted}/${d.pages}`, ` · notes ${d.noted}/${d.pages}`) : ''}</small></a>`;
  return `<section class="doc-sec" id="docNext"><h2 class="doc-h"><span>${L('接下来', 'What next')}</span><small>Next step</small></h2>
    <div class="nx">
      <div class="nx-card nx-quiz"><div class="nx-ic">${icon('check')}</div><h3>${L('做题检验一下', 'Test yourself')}</h3>
        <p>${nx.quizzes.length ? L('趁热做题，错题可以一键跳回对应的那一页。', 'Do it while it’s fresh. Each wrong answer links back to its slide.') : L('这份课件还没有题库。让 AI 按课件出一套选择题。', 'There is no quiz for this deck yet. Let the AI write one from the slides.')}</p>
        ${qz ? `<div class="nx-list">${qz}</div>` : ''}
        ${R.deck.example ? '' : `<button class="btn ${qz ? 'sm' : 'primary'}" data-act="gquiz">${icon('spark')}${qz ? L('再出一套', 'Make another') : L('AI 出题', 'Make a quiz')}</button>`}</div>
      <div class="nx-card nx-read"><div class="nx-ic">${icon('book')}</div><h3>${L('读下一份课件', 'Read the next deck')}</h3>
        ${next ? `<a class="nx-main" href="#/deck/${encodeURIComponent(next.id)}"><small>${L('下一份', 'Up next')}</small><b>${esc(next.title)}</b>${icon('right')}</a>`
          : `<p>${others.length ? L('这是本课程的最后一份课件，也可以回头读其他课件：', 'This is the last deck in the course. You can also go back to another one:') : L('这门课没有其他课件了。', 'There are no other decks in this course.')}</p>`}
        ${others.length ? `<details class="nx-more" ${next ? '' : 'open'}><summary>${L(`本课程的其他课件（${others.length}）`, `Other decks in this course (${others.length})`)}</summary><div class="nx-list">${others.map(deckLink).join('')}</div></details>` : ''}
        ${nx.course ? `<a class="small" href="#/course/${encodeURIComponent(nx.course)}">${L('回到课程', 'Back to the course')} →</a>` : ''}</div>
    </div></section>`;
}
async function loadNext() {
  const id = R.id;
  try {
    const r = await api(`decks/${encodeURIComponent(id)}/guide`);
    if (!R || R.id !== id) return;
    R.next = r.next;
    const el = $('#docNext'); if (el) el.outerHTML = nextHTML();
  } catch {}
}

/* ---------- 渲染与点击 ---------- */
function renderDoc() {
  const el = $('#docpage'); if (!el || !R?.doc) return;
  const k = R.doc;
  el.innerHTML = `<div class="doc ${k}">${hasGuide() && !R.guideJob ? (k === 'intro' ? introHTML() : summaryHTML()) : emptyHTML(k)}</div>`;
}

async function onDocClick(e) {
  const g = e.target.closest('[data-go]');
  if (g) return go(+g.dataset.go);
  const j = e.target.closest('[data-jump]');
  if (j) return document.getElementById(j.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (e.target.closest('a[data-back]')) { setBack(L('回到总结', 'Back to the summary')); return; }
  const say = e.target.closest('[data-say]');
  if (say) { const r = say.getBoundingClientRect(); return lookup(say.dataset.say, { x: r.left, y: r.bottom, top: r.top }); }
  const b = e.target.closest('[data-act]'); if (!b) return;
  switch (b.dataset.act) {
    case 'ggen': return startGuide();
    case 'gregen':
      if (await ask(L('重新生成导读和总结？现在的内容会被替换。', 'Write the overview and summary again? The current one will be replaced.'))) startGuide();
      return;
    case 'gdel':
      if (!await ask(L('删除这份课件的导读和总结？', 'Delete the overview and summary for this deck?'))) return;
      try { await api(`decks/${encodeURIComponent(R.id)}/guide`, { method: 'DELETE' }); R.guide = {}; renderDoc(); } catch (err) { toast(err.message); }
      return;
    case 'gprint': return printDialog({ decks: [R.id], course: R.deck.course || '' });
    case 'gquiz': return studioDialog('quiz', [{ id: R.id, title: R.deck.title }], [R.id], R.deck.course || null);
  }
}

async function startGuide() {
  if (!R.settings) { try { R.settings = await api('settings'); } catch {} }
  if (!auto()) return guideDialog();
  const id = R.id;
  try {
    const job = await api(`decks/${encodeURIComponent(id)}/guide/run`, { method: 'POST', json: {} });
    R.guideJob = job.id; renderDoc();
    const stop = pollJob(job.id, j => {
      if (j.status === 'running') return;
      if (!R || R.id !== id) return;
      R.guideJob = null;
      if (j.status === 'done') { R.guide = j.result; toast(L('导读和总结写好了', 'The overview and summary are ready')); }
      else toast(srvMsg(j.message));
      renderDoc();
    }, 1500);
    R.stopGuide = stop;
  } catch (err) { toast(err.message); }
}

/* 网页版：复制提示词 → 发给 AI → 粘贴回复 */
function guideDialog() {
  const dlg = $('#dlg'), id = R.id;
  let chat = lastChat();
  dlg.innerHTML = `<form method="dialog" class="wiz">
    <div class="dlg-head"><div><h2>${L('用网页版 AI 写导读和总结', 'Write the overview and summary with a web AI')}</h2>
      <p class="sub">${L('提示词里是整份课件每页的讲解（没有讲解的页用原文）。AI 会写一页导读和一页总结：专业名词、定义和考点用英文并附中文翻译。', 'The prompt holds every slide’s notes (or its text). The AI writes one overview page and one summary page.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body"><ol class="steps">
      <li><div class="st-h"><b>${L('复制提示词', 'Copy the prompt')}</b></div>
        <div class="row"><button class="btn primary" type="button" id="gCopy">${icon('copy')}${L('复制提示词', 'Copy prompt')}</button><span class="chats">${L('打开', 'Open')} ${chatLinks(chat)}</span></div></li>
      <li><div class="st-h"><b>${L('在 AI 网页里粘贴并发送', 'Paste it into the AI chat and send')}</b></div>
        <p class="muted">${L('新开一个对话。回复中途停了就说“继续”，再把几段一起复制回来。', 'Start a new chat. If the reply stops, say “continue” and copy all parts back together.')}</p></li>
      <li><div class="st-h"><b>${L('把 AI 的完整回复粘贴到这里', 'Paste the full AI reply here')}</b></div>
        <textarea id="gText" spellcheck="false" placeholder="${L('点 AI 回复下方的“复制”按钮，然后在这里 Ctrl+V', 'Click “Copy” under the AI reply, then press Ctrl+V here')}"></textarea></li>
    </ol><div class="test-msg" id="gMsg"></div></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" value="cancel">${L('关闭', 'Close')}</button>
      <button class="btn primary" type="button" id="gSave" disabled>${L('保存', 'Save')}</button></div></form>`;
  const msg = (cls, html) => { const m = $('#gMsg'); m.className = 'test-msg ' + cls; m.innerHTML = html; };
  wireChats(dlg, n => { chat = n; });
  $('#gCopy').onclick = async () => {
    try {
      const r = await api(`decks/${encodeURIComponent(id)}/guide/prompt`, { method: 'POST', json: {} });
      await copyText(r.prompt);
      msg('ok', L(`已复制提示词（${r.prompt.length.toLocaleString()} 字）。去 ${chat} 粘贴发送。`, `Prompt copied (${r.prompt.length.toLocaleString()} characters). Paste it into ${chat} and send.`));
    } catch (err) { msg('bad', esc(err.message)); }
  };
  $('#gText').oninput = () => { $('#gSave').disabled = !$('#gText').value.trim(); };
  $('#gSave').onclick = async () => {
    try {
      const g = await api(`decks/${encodeURIComponent(id)}/guide/save`, { method: 'POST', json: { text: $('#gText').value } });
      if (R && R.id === id) { R.guide = g; renderDoc(); }
      dlg.close(); toast(L('已保存导读和总结', 'Overview and summary saved'));
    } catch (err) { msg('bad', esc(err.message).replace(/\n/g, '<br>')); }
  };
  dlg.showModal();
}

export { hasGuide, renderDoc, onDocClick, startGuide, guideDialog };
