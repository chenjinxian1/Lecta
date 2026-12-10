/* 课件导读页（第 1 页之前）与总结页（最后一页之后）
   导读：这份课件讲什么、分几个板块，每个板块讲什么、包含哪些概念（各自做什么用）、这一板块是做什么的。
   总结：考前速查表。按板块列知识点，用颜色标出术语 / 重点 / 考点 / 易错 / 代码，再加对比表和考点清单，最后选“做题”还是“读下一份”。
   专业名词、定义和考点用英文写并附中文翻译，其余叙述用中文。 */
import { api, ask, pollJob, srvMsg, toast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { $, esc, icon } from '../core/util.js';
import { chatLinks, lastChat, wireChats } from '../components/webchat.js';
import { R, go } from '../views/reader.js';
import { setBack } from '../views/quiz.js';
import { copyText, studioDialog } from './ai-tasks.js';
import { lookup } from './lookup.js';

const hasGuide = () => (R?.guide?.v || 0) >= 2;      // 旧格式（v1）的导读当作没有，提示重新生成
const auto = () => { const p = R?.settings?.provider; return !!p && !['web', 'outline'].includes(p); };

// 页码小标签：点一下跳到那一页
const pg = p => {
  if (!p) return '';
  const [a, b] = Array.isArray(p) ? p : [p, p];
  if (!a) return '';
  const t = a === b || !b ? L(`第 ${a} 页`, `p. ${a}`) : L(`第 ${a}–${b} 页`, `pp. ${a}–${b}`);
  return `<button class="pg" data-go="${a}" title="${L('跳到这一页', 'Go to this slide')}">${t}</button>`;
};
const zh = s => s ? `<span class="zh-t">${esc(s)}</span>` : '';
const sec = (cn, en, body, cls = '') => body ? `<section class="doc-sec ${cls}"><h2 class="doc-h"><span>${cn}</span><small>${en}</small></h2>${body}</section>` : '';
const n2 = i => String(i + 1).padStart(2, '0');
const lbl = t => `<span class="doc-lbl">${t}</span>`;

/* 行内标记 → 颜色：[[术语]] ==重点== !!考点!! ??易错?? `代码` */
// 先把 `代码` 取出来，代码里的 == ?? !! 不当作颜色标记
const rich = t => {
  const codes = [];
  return esc(t || '').replace(/`([^`]+?)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`)
    .replace(/\[\[(.+?)\]\]/g, '<b class="m-term">$1</b>')
    .replace(/==(.+?)==/g, '<mark class="m-key">$1</mark>')
    .replace(/!!(.+?)!!/g, '<span class="m-exam">$1</span>')
    .replace(/\?\?(.+?)\?\?/g, '<span class="m-trap">$1</span>')
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code class="m-code">${codes[i]}</code>`);
};
const TAGS = { key: () => L('重点', 'Key'), exam: () => L('考点', 'Exam'), trap: () => L('易错', 'Trap') };
const tag = m => TAGS[m] ? `<i class="tg tg-${m}">${TAGS[m]()}</i>` : '';

function head(kind) {
  const it = R.guide?.intro || {}, parts = (it.modules || []).length;
  return `<header class="doc-head">
    <p class="eyebrow">${kind === 'intro' ? L('导读', 'Overview') : L('总结', 'Summary')}<span>${kind === 'intro' ? 'Overview' : 'Summary'}</span>
      <em>${L(`${R.N} 页`, pl(R.N, 'slide'))}${parts ? ' · ' + L(`${parts} 个板块`, pl(parts, 'part')) : ''}</em></p>
    <h1>${esc(kind === 'intro' ? (it.title || R.deck.title) : L('知识点总结', 'Summary sheet'))}</h1>
    <p class="doc-deck">${esc(R.deck.title)}</p></header>`;
}

/* ---------- 导读：讲什么 → 板块一览 → 每个板块（讲什么 / 包含的概念 / 做什么用） ---------- */
function introHTML() {
  const it = R.guide.intro || {}, mods = it.modules || [];
  const map = mods.map((m, i) => `<button class="mp" data-jump="mod-${i}"><span>${n2(i)}</span>${esc(m.zh || m.en)}</button>`).join(`<i class="mp-arr">${icon('right')}</i>`);
  const blocks = mods.map((m, i) => `<article class="mod" id="mod-${i}">
      <header class="mod-h"><span class="mod-n">${n2(i)}</span><div class="mod-t"><b>${esc(m.en || m.zh)}</b>${m.en ? zh(m.zh) : ''}</div>${pg(m.pages)}</header>
      ${m.what ? `<p class="mod-what">${lbl(L('讲什么', 'Covers'))}${esc(m.what)}</p>` : ''}
      ${m.items?.length ? `<dl class="mod-items">${m.items.map(x => `<div><dt><b class="m-term" data-say="${esc(x.en)}">${esc(x.en || x.zh)}</b>${x.en ? zh(x.zh) : ''}</dt><dd>${esc(x.does)}</dd></div>`).join('')}</dl>` : ''}
      ${m.why ? `<p class="mod-why">${lbl(L('做什么用', 'What it is for'))}${esc(m.why)}</p>` : ''}</article>`).join('');
  return head('intro')
    + (it.about ? `<p class="doc-lead">${esc(it.about)}</p>` : '')
    + sec(L('板块一览', 'The parts'), 'Map', map && `<div class="map">${map}</div>`)
    + sec(L('各板块讲什么', 'Part by part'), 'Modules', blocks && `<div class="mods">${blocks}</div>`)
    + `<div class="doc-cta"><button class="btn primary" data-go="1">${L('从第 1 页开始读', 'Start reading at slide 1')}${icon('right')}</button></div>`
    + foot();
}

/* ---------- 总结：图例 → 一句话 → 各板块知识点 → 对比表 → 考点清单 → 接下来 ---------- */
function legendHTML() {
  return `<div class="legend"><span class="lg-h">${L('颜色图例', 'Colour key')}</span>
    <b class="m-term">${L('专业术语', 'Term')}</b><mark class="m-key">${L('重点结论', 'Key point')}</mark>
    <span class="m-exam">${L('考试常考', 'Likely on the exam')}</span><span class="m-trap">${L('易混 / 易错', 'Easy to get wrong')}</span>
    <code class="m-code">${L('公式 / 代码', 'Formula / code')}</code></div>`;
}
// 每条要点：左边固定一格放标签（考点 / 易错 / 重点）或圆点，右边是内容，换行后对齐
const pointHTML = p => `<li class="${p.mark ? 'mk-' + p.mark : ''}"><span class="pt-k">${tag(p.mark) || '<i class="dot"></i>'}</span><div class="pt-b">${p.term
  ? `<b class="m-term pt-term" data-say="${esc(p.term)}">${esc(p.term)}</b>${zh(p.zh)}<span class="dash">–</span>` : ''}<span class="pt-text">${rich(p.text)}</span>${p.tr ? `<span class="pt-tr">${rich(p.tr)}</span>` : ''}</div></li>`;

function summaryHTML() {
  const s = R.guide.summary || {};
  const secs = (s.sections || []).map((x, i) => `<section class="cs">
      <h2 class="cs-h"><span class="cs-n">${n2(i)}.</span><b>${esc(x.en || x.zh)}</b>${x.en ? zh(x.zh) : ''}${pg(x.pages)}</h2>
      ${x.why ? `<p class="cs-why">${lbl(L('用途', 'Why'))}${rich(x.why)}</p>` : ''}
      <div class="cs-groups">${(x.groups || []).map(g => `<div class="cg">${g.h ? `<h3>${rich(g.h)}</h3>` : ''}<ul>${g.points.map(pointHTML).join('')}</ul></div>`).join('')}</div></section>`).join('');
  const cmp = (s.compare || []).map(c => `<div class="cmp-t"><h3>${esc(c.title || `${c.a} vs ${c.b}`)}</h3><table>
      <thead><tr><th></th><th>${esc(c.a)}</th><th>${esc(c.b)}</th></tr></thead>
      <tbody>${c.rows.map(r => `<tr><th>${esc(r[0])}</th><td>${rich(r[1])}</td><td>${rich(r[2])}</td></tr>`).join('')}</tbody></table></div>`).join('');
  const exam = (s.exam || []).map(e => `<li><i class="lv lv-${e.level === 'must' ? 'must' : 'often'}">${e.level === 'must' ? L('必考', 'Must') : L('常考', 'Often')}</i>
      <div class="ex-b"><p class="ex-en">${rich(e.en || e.zh)}</p>${e.en && e.zh ? `<p class="ex-zh">${esc(e.zh)}</p>` : ''}</div>${pg(e.page)}</li>`).join('');
  return head('summary') + legendHTML()
    + (s.tldr ? `<div class="tldr"><span class="tldr-k">TL;DR</span><p>${rich(s.tldr)}</p></div>` : '')
    + (secs ? `<div class="sheet">${secs}</div>` : '')
    + sec(L('易混对比', 'Easily confused'), 'Compare', cmp && `<div class="cmps2">${cmp}</div>`)
    + sec(L('考点清单', 'Exam checklist'), 'Exam focus', exam && `<ol class="exam2">${exam}</ol>`, 'sec-exam')
    + nextHTML() + foot();
}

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
