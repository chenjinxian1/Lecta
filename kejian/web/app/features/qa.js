/* 追问：针对一页课件或论文继续问 AI */
import { api, ask, pollJob, srvMsg, toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { replay } from '../core/motion.js';
import { $, $$, esc, icon, pad2, store } from '../core/util.js';
import { copyText } from './ai-tasks.js';
import { hidePop, placePop, pop } from './lookup.js';
import { BRIEF_SECS, md, pShowTab, renderBrief } from './paper-brief.js';
import { pAddHighlight } from './paper-marks.js';
import { copyExport } from '../views/home.js';
import { P } from '../views/paper.js';
import { R, fitText, go, renderNotes, updateStrip } from '../views/reader.js';
import { renderVocab, updateCount } from '../views/reader-vocab.js';

/* ---------- 追问：课件和论文共用 ---------- */
// 问答按“对话”保存在 library/<id>/qa.json；课件只显示当前页的对话，论文显示全部（按页排）
let QA = { kind: '', id: '', threads: [], fold: {}, draft: '', quote: '', quotePage: 0, reply: null, fresh: false, shown: null, pending: null, busy: null };
const qaHost = () => QA.kind === 'deck' ? R : P;
async function qaLoad(kind, id) {
  QA = { kind, id, threads: [], fold: {}, draft: '', quote: '', quotePage: 0, reply: null, fresh: false, shown: null, pending: null, busy: null };
  try {
    const r = await api(`qa/${kind}/${encodeURIComponent(id)}`);
    if (QA.kind === kind && QA.id === id) { QA.threads = r.threads || []; qaRefresh(); }
  } catch {}
}
function qaUpsert(t) {
  const i = QA.threads.findIndex(x => x.id === t.id);
  if (i >= 0) QA.threads[i] = t; else QA.threads.push(t);
}
const qaPageOf = body => body.thread ? (QA.threads.find(t => t.id === body.thread)?.page || 0) : +body.page;
const qaLastAt = t => t.turns[t.turns.length - 1]?.at || t.at || 0;
const qaCurPage = () => QA.kind === 'deck' ? R.cur : (P?.cur || 1);
// 回答里的 “- ” 列表变成 “• ”，其余交给 md()
const qaMd = s => md(String(s || '').replace(/^[ \t]*[-*][ \t]+/gm, '• '));
function qaVisible() {
  if (QA.kind === 'deck') return QA.threads.filter(t => t.page === R.cur);
  return [...QA.threads].sort((a, b) => a.page - b.page || a.at - b.at);
}
// 当前对话：默认接着这一页最近的那段问下去（像聊天一样），点「新对话」才另起一段
function qaActive() {
  if (QA.fresh && QA.fresh === qaCurPage()) return null;   // 「新对话」只管点它的那一页
  const cur = qaCurPage(), qp = QA.quote && QA.quotePage;
  const ok = t => t && (QA.kind === 'deck' ? t.page === R.cur : (!qp || t.page === qp));
  const picked = QA.reply && QA.threads.find(x => x.id === QA.reply);
  if (ok(picked)) return picked;
  const page = qp || cur;
  return QA.threads.filter(t => t.page === page).sort((a, b) => qaLastAt(b) - qaLastAt(a))[0] || null;
}
function qaThreadHTML(t, open, active) {
  const first = t.turns[0]?.q || '';
  const last = t.turns[t.turns.length - 1];
  const into = QA.kind === 'deck' ? L('并入讲解', 'Add to notes') : L('并入解读', 'Add to guide');
  const turns = t.turns.map((x, i) => `<div class="qturn">
    ${x.quote ? `<blockquote class="qquote me">${esc(x.quote)}</blockquote>` : ''}
    <div class="qmsg me">${esc(x.q)}</div>
    <div class="qmsg ai"><div class="qans md">${qaMd(x.a)}</div>
      <div class="qmerge">${x.merged ? `<span class="qdone">${icon('check')}${QA.kind === 'deck' ? L('已并入讲解', 'In the notes') : L('已并入解读', 'In the guide')}</span>` : ''}
        <button class="btn sm ghost" data-qa="merge" data-turn="${i}" title="${L('把这段回答整理进上面的内容，先预览再保存', 'Edit this answer into the notes above; you see a preview first')}">${icon('plus')}${x.merged ? L('再并入一次', 'Add again') : into}</button></div></div></div>`).join('');
  return `<div class="qth ${open ? '' : 'fold'} ${active ? 'active' : ''}" data-tid="${esc(t.id)}">
    <button class="qth-head" data-qa="toggle">${active ? `<span class="qlive">${L('当前对话', 'Current chat')}</span>` : ''}${QA.kind === 'paper' ? `<span class="qpg">${L(`第 ${t.page} 页`, `p.${t.page}`)}</span>` : ''}
      <span class="qtitle">${esc(t.quote ? `“${t.quote.slice(0, 50)}${t.quote.length > 50 ? '…' : ''}” · ${first}` : first)}</span>
      ${t.turns.length > 1 ? `<span class="qcount">${L(`${t.turns.length} 轮`, `${t.turns.length} turns`)}</span>` : ''}<span class="qchev">${icon('right')}</span></button>
    <div class="qth-body">
      ${t.quote ? `<blockquote class="qquote">${esc(t.quote)}</blockquote>` : ''}
      ${turns}
      <div class="qfoot">
        ${active ? '' : `<button class="btn sm ghost" data-qa="reply">${icon('redo')}${L('回到这段对话', 'Continue this chat')}</button>`}
        <button class="btn sm ghost" data-qa="copy" title="${L('复制这段问答', 'Copy this Q&A')}">${icon('copy')}</button>
        <button class="btn sm ghost" data-qa="del" title="${L('删除这段对话', 'Delete this thread')}">${icon('trash')}</button>
        <span class="spacer"></span>
        <small class="muted">${QA.kind === 'paper' ? `<a data-goto="${t.page}">${L(`第 ${t.page} 页`, `p.${t.page}`)}</a> · ` : ''}${esc(last?.by || '')}${last?.at ? ' · ' + new Date(last.at * 1000).toLocaleDateString() : ''}</small>
      </div></div></div>`;
}
function qaSection() {
  if (!QA.kind || !qaHost() || qaHost().id !== QA.id) return '';
  if (QA.kind === 'deck' && R.deck.example) return '';
  if (QA.kind === 'deck' && QA.quote && QA.quotePage !== R.cur) { QA.quote = ''; QA.quotePage = 0; }
  const active = qaActive();
  QA.shown = active ? active.id : null;
  // 当前对话放在最下面、紧挨着输入框，一直展开；别的对话折叠在上面
  const list = qaVisible().filter(t => t !== active);
  const here = body => QA.kind === 'paper' || qaPageOf(body) === R.cur;
  const s = qaHost().settings, web = ['web', 'outline'].includes(s?.provider || 'web');
  const ph = QA.quote ? L('输入问题，或直接发送让 AI 解释这段', 'Ask about it, or just send to have it explained')
    : active ? L('接着问（AI 记得这段对话）…', 'Ask a follow-up (the AI remembers this chat)…')
    : QA.kind === 'deck' ? L('就这一页提问，例如“这个公式怎么用？”', 'Ask about this slide, e.g. “When would I use this?”')
    : L('就正在看的这一页提问（会带上这页原文和 AI 解读）…', 'Ask about the page you are reading (its text and the guide go along)…');
  const total = qaVisible().length;
  const busyHTML = QA.busy && here(QA.busy.body) ? `<div class="qturn qbusy">${QA.busy.body.q ? `<div class="qmsg me">${esc(QA.busy.body.q)}</div>` : ''}
      <div class="qmsg ai"><div class="skel" style="width:92%"></div><div class="skel" style="width:70%"></div><p class="muted small">${icon('spark')} ${L('AI 正在回答…', 'The AI is answering…')}</p></div></div>` : '';
  const busyInActive = QA.busy && active && QA.busy.body.thread === active.id;
  return `<section class="qa" id="qa">
    <h2>${icon('spark')}${L('追问', 'Ask the AI')} ${total ? `<small class="muted">${total}</small>` : ''}</h2>
    ${list.map(t => qaThreadHTML(t, QA.fold[t.id] === false, false)).join('')}
    ${active ? qaThreadHTML(active, true, true).replace(/<div class="qfoot">/, (busyInActive ? busyHTML : '') + '<div class="qfoot">') : ''}
    ${!total && !QA.busy && !QA.pending && !QA.quote ? `<div class="qchips">${QA_SUGGEST()[QA.kind].map(q => `<button class="chip-btn" data-qa="chip">${esc(q)}</button>`).join('')}</div>` : ''}
    ${busyInActive ? '' : busyHTML}
    ${QA.pending && here(QA.pending.body) ? `<div class="qa-paste">
      <p>${L('提问已复制（带上了这页的内容和这段对话）。粘贴到 ChatGPT / Claude，再把回答粘贴到这里：', 'The question is copied with this page’s content and the chat so far. Paste it into ChatGPT or Claude, then paste the answer here:')}</p>
      ${QA.pending.body.q ? `<div class="qq">${esc(QA.pending.body.q)}</div>` : ''}
      <textarea id="qaPaste" rows="5" placeholder="${L('把 AI 的回答粘贴到这里', 'Paste the AI’s answer here')}">${esc(QA.pending.text || '')}</textarea>
      <div class="row"><button class="btn sm ghost" data-qa="recopy">${icon('copy')}${L('再复制一次提问', 'Copy the question again')}</button><span class="spacer"></span>
        <button class="btn sm" data-qa="cancel">${L('取消', 'Cancel')}</button><button class="btn sm primary" data-qa="savepaste">${L('保存回答', 'Save answer')}</button></div></div>` : ''}
    <div class="qa-ask">
      <div class="qa-mode">${active
        ? `<span class="qchip live"><span>${icon('redo')}${L('继续这段对话', 'Continuing this chat')}${active.turns.length > 1 ? L(` · ${active.turns.length} 轮`, ` · ${active.turns.length} turns`) : ''}</span></span>
           <button class="btn sm ghost" data-qa="new" title="${L('换个话题：另开一段对话，AI 不带上面的问答', 'Change topic: start a new chat without the questions above')}">${icon('plus')}${L('新对话', 'New chat')}</button>`
        : (QA.fresh === qaCurPage() && QA.threads.some(t => t.page === qaCurPage())
          ? `<span class="qchip"><span>${L('新对话', 'New chat')}</span><button class="x" data-qa="unfresh" title="${L('回到刚才的对话', 'Back to the last chat')}">${icon('x')}</button></span>` : '')}</div>
      ${QA.quote ? `<div class="qchip"><span>${L('关于', 'About')}：“${esc(QA.quote.slice(0, 80))}${QA.quote.length > 80 ? '…' : ''}”${QA.kind === 'paper' && QA.quotePage ? ` · ${L(`第 ${QA.quotePage} 页`, `p.${QA.quotePage}`)}` : ''}</span><button class="x" data-qa="unquote" title="${L('去掉引用', 'Remove')}">${icon('x')}</button></div>` : ''}
      <div class="qa-box"><textarea id="qaIn" rows="2" placeholder="${esc(ph)}">${esc(QA.draft)}</textarea>
        <button class="btn primary sm" data-qa="send" title="${L('发送 (Enter)；换行用 Shift+Enter', 'Send (Enter); Shift+Enter for a new line')}">${icon('spark')}${L('问', 'Ask')}</button></div>
      <div class="qa-hint muted small">${web ? L('复制粘贴模式：点「问」会复制提问，粘贴到网页版 AI，再把回答贴回来。', 'Copy-paste mode: Ask copies the question for ChatGPT / Claude; paste the answer back here.')
        : L('选中课件或论文里的一段文字，也可以点「问 AI」。', 'You can also select text on the page and choose “Ask AI”.')}</div>
    </div></section>`;
}
const QA_SUGGEST = () => ({
  deck: [L('用更简单的话再讲一遍这一页', 'Explain this slide again in simpler words'), L('举一个具体的例子', 'Give me a concrete example'),
    L('这一页考试可能怎么考？', 'How might this come up in an exam?'), L('这一页和前后几页有什么联系？', 'How does this connect to the slides around it?')],
  paper: [L('这一页主要在讲什么？', 'What is this page mainly about?'), L('这里的公式和符号分别是什么意思？', 'What do the formulas and symbols here mean?'),
    L('这一步为什么要这样设计？', 'Why is this step designed this way?'), L('和已有方法相比，这里新在哪里？', 'What is new here compared with earlier methods?')],
});
// 论文：一段对话属于方法详解的哪一节（该页之前最近的一节）
function qaMethodOf(page) {
  const ms = (P?.brief?.method || []).map((m, i) => [i, +m.page || 0]).filter(([, pg]) => pg && pg <= page);
  if (!ms.length) return -1;
  const last = Math.max(...(P.brief.method || []).map(m => +m.page || 0));
  return page > last + 1 ? -1 : ms.sort((a, b) => b[1] - a[1])[0][0];
}
// 论文解读里：目录上的“追问 N”、方法每一节标题旁的“追问 N”
function qaPaperMarks() {
  if (QA.kind !== 'paper' || !P || QA.id !== P.id) return;
  const toc = $('#brief .btoc [data-sec="qa"]');
  if (toc) toc.textContent = L('追问', 'Q&A') + (QA.threads.length ? ' ' + QA.threads.length : '');
  $$('#brief [data-mi]').forEach(slot => {
    const n = QA.threads.filter(x => qaMethodOf(x.page) === +slot.dataset.mi).length;
    slot.innerHTML = n ? `<button class="qa-anchor" data-qago="${slot.dataset.mi}" title="${L('看这一节的追问', 'See the questions about this section')}">${icon('spark')}${L(`追问 ${n}`, `${n} Q&A`)}</button>` : '';
  });
}
function qaGoSection(mi) {
  const ids = QA.threads.filter(x => qaMethodOf(x.page) === mi).map(x => x.id);
  ids.forEach(id => { QA.fold[id] = false; });
  qaRefresh();
  $(`#qa [data-tid="${ids[0]}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
// 回答 → 讲解要点：“- / •” 开头的是子要点，其余每行一条要点（和服务器 qa._note_lines 一样）
function qaNoteLines(text) {
  const out = [];
  for (const raw of String(text).replace(/\*\*/g, '').split(/\r?\n/)) {
    const m = raw.match(/^\s*[-*•]\s+(.*)$/), line = (m ? m[1] : raw).trim();
    if (line) out.push((m && out.length ? '　• ' : '') + line);
  }
  return out;
}
function qaMergeTargets(t) {
  if (QA.kind === 'deck') return { list: [['points', L('要点（加在最后）', 'Key points (added at the end)')], ['tip', L('考点提示', 'Exam tip')]], def: 'points' };
  const b = P.brief || {}, names = Object.fromEntries(BRIEF_SECS());
  const list = ['problem', 'solution', 'framework'].filter(k => b[k]).map(k => [k, names[k]]);
  (b.method || []).forEach((m, i) => list.push([`method:${i}`, `${names.method} · ${m.section || i + 1}${m.page ? L(`（第 ${m.page} 页）`, ` (p.${m.page})`) : ''}`]));
  const mi = qaMethodOf(t.page);
  return { list, def: mi >= 0 ? `method:${mi}` : (list.find(([k]) => k === 'solution') || list[0] || [''])[0] };
}
function qaMergeDialog(t, i) {
  const tr = t?.turns[i]; if (!tr) return;
  const deck = QA.kind === 'deck', { list, def } = qaMergeTargets(t);
  if (!list.length) return toast(L('这篇论文还没有 AI 解读：先生成解读，再把回答并进去', 'This paper has no AI guide yet. Generate one first.'));
  const dlg = $('#dlg');
  const pre = deck ? qaNoteLines(tr.a).map(x => x.startsWith('　• ') ? '- ' + x.slice(3) : x).join('\n') : tr.a;
  dlg.innerHTML = `<form method="dialog" class="wiz qmerge-dlg">
    <div class="dlg-head"><div><h2>${deck ? L('并入讲解', 'Add to the notes') : L('并入解读', 'Add to the guide')}</h2>
      <p class="sub">${L('先改成你想留下的样子（可以删减），下面是并入后的样子。', 'Trim it to what you want to keep. The preview shows the result.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <label class="field"><span>${L('并到', 'Add to')}</span><select id="mgTo">${list.map(([k, n]) => `<option value="${esc(k)}" ${k === def ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <label class="field"><span>${L('内容', 'Text')}</span><textarea id="mgText" rows="7" spellcheck="false">${esc(pre)}</textarea>
        <small>${deck ? L('每行一条要点；“- ” 开头的是上一条的子要点。', 'One point per line; lines starting with “- ” are sub-points of the line above.') : L('支持 **加粗**；图 3、表 1 会变成链接。', '**Bold** works; “Figure 3” and “Table 1” become links.')}</small></label>
      <div class="field"><span>${L('预览', 'Preview')}</span><div class="mg-prev" id="mgPrev"></div></div>
    </div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button>
      <button class="btn primary" type="button" id="mgSave">${icon('check')}${L('并入', 'Add')}</button></div></form>`;
  const preview = () => {
    const to = $('#mgTo').value, text = $('#mgText').value;
    let html = '';
    if (deck) {
      const d = R.notes[t.page] || { p: [], tip: '' };
      if (to === 'tip') html = `<div class="tip">${icon('bulb')}<div><b>${L('考点提示', 'Exam tip')} · </b>${esc(d.tip || '')} <mark>${esc(qaNoteLines(text).map(x => x.replace(/^　• /, '')).join(' '))}</mark></div></div>`;
      else {
        const old = d.p || [], li = (x, cls) => `<li class="${/^[　\s]*•/.test(x) ? 'sub ' : ''}${cls}">${esc(x.replace(/^[　\s]*•\s*/, ''))}</li>`;
        const skip = old.slice(0, -4).filter(x => !/^[　\s]*•/.test(x)).length;
        html = `<ol class="points" style="counter-reset: p ${skip}">${old.length > 4 ? `<li class="more">… ${L(`前面还有 ${old.length - 4} 条`, `${old.length - 4} more above`)}</li>` : ''}${old.slice(-4).map(x => li(x, '')).join('')}${qaNoteLines(text).map(x => li(x, 'new')).join('')}</ol>`;
      }
    } else {
      const b = P.brief || {};
      const cur = to.startsWith('method:') ? b.method?.[+to.slice(7)]?.text : (typeof b[to] === 'object' ? b[to]?.summary : b[to]);
      const tail = String(cur || '').split(/\n{2,}/).slice(-1)[0];
      html = `<div class="md">${tail ? `<div class="mg-old">${md(tail.length > 260 ? '…' + tail.slice(-260) : tail)}</div>` : ''}<div class="mg-new">${md(text)}</div></div>`;
    }
    $('#mgPrev').innerHTML = html;
    $('#mgSave').disabled = !text.trim();
  };
  $('#mgTo').onchange = preview; $('#mgText').oninput = preview; preview();
  $('#mgSave').onclick = async () => {
    try {
      const r = await api(`qa/${QA.kind}/${encodeURIComponent(QA.id)}/merge`, { method: 'POST', json: { thread: t.id, turn: i, text: $('#mgText').value, target: $('#mgTo').value } });
      dlg.close();
      qaUpsert(r.thread);
      if (deck) { R.notes[t.page] = r.note; if (R.cur === t.page) renderNotes(); else qaRefresh(); updateStrip(); }
      else { P.brief = r.brief; renderBrief(); }
      toast(deck ? L('已并入讲解', 'Added to the notes') : L('已并入解读', 'Added to the guide'));
    } catch (e) { toast(e.message); }
  };
  dlg.showModal();
  $('#mgText').focus();
}
function qaRefresh() {
  const el = $('#qa'); if (!el) return;
  const a = document.activeElement, focusId = a && (a.id === 'qaIn' || a.id === 'qaPaste') ? a.id : null;
  const html = qaSection();
  if (!html) { el.remove(); return; }
  el.outerHTML = html;
  qaPaperMarks();
  if (focusId) { const t = $('#' + focusId); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }
}
async function qaSettings() {
  const h = qaHost();
  if (!h.settings) { try { h.settings = await api('settings'); } catch { h.settings = {}; } }
  return h.settings;
}
// 选中文字 → 问 AI：把这段放进提问框的引用里
function qaAskAbout(text, page) {
  hidePop();
  getSelection()?.removeAllRanges();
  QA.quote = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 3000);
  QA.quotePage = page;   // 选中的段落跟着当前对话一起发，AI 仍记得前面聊过什么；换话题点「新对话」
  if (QA.kind === 'deck') showTab('notes'); else pShowTab('brief');
  qaRefresh();
  const box = $('#qa .qa-ask');
  if (box) { box.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#qaIn')?.focus({ preventScroll: true }); }
}
async function qaSend() {
  if (QA.busy) return toast(L('上一个问题还在回答中…', 'Still answering the last question…'));
  const q = QA.draft.trim(), quote = QA.quote;
  // 用界面上显示的那段对话（QA.shown），避免翻页后接到别的对话上
  const reply = QA.shown ? QA.threads.find(t => t.id === QA.shown) : qaActive();
  if (!q && !quote) { $('#qaIn')?.focus(); return toast(L('先写下你的问题', 'Type your question first')); }
  const body = reply ? { thread: reply.id, q, quote } : { page: QA.kind === 'deck' ? R.cur : (QA.quotePage || P.cur), q, quote };
  const base = `qa/${QA.kind}/${encodeURIComponent(QA.id)}/`, key = QA.id;
  const s = await qaSettings();
  const saved = { draft: QA.draft, quote: QA.quote, quotePage: QA.quotePage, reply: QA.reply, fresh: QA.fresh };
  const clear = () => Object.assign(QA, { draft: '', quote: '', quotePage: 0 });
  if (['web', 'outline'].includes(s.provider || 'web')) {
    try {
      const r = await api(base + 'prompt', { method: 'POST', json: body });
      await copyText(r.prompt);
      clear(); QA.pending = { body, prompt: r.prompt, text: '' }; qaRefresh();
      $('#qaPaste')?.focus();
      toast(L('已复制提问，粘贴到 ChatGPT / Claude', 'Question copied. Paste it into ChatGPT or Claude.'));
    } catch (e) { toast(e.message); }
    return;
  }
  clear(); QA.busy = { body }; qaRefresh();
  const fail = msg => { if (QA.id !== key) return; QA.busy = null; Object.assign(QA, saved); qaRefresh(); toast(msg); };
  try {
    const job = await api(base + 'run', { method: 'POST', json: body });
    pollJob(job.id, j => {
      if (j.status === 'running' || QA.id !== key) return;
      if (j.status !== 'done') return fail(srvMsg(j.message));
      QA.busy = null; qaUpsert(j.result); Object.assign(QA, { reply: j.result.id, fresh: false }); qaRefresh();
    }, 1500);
  } catch (e) { fail(e.message); }
}
async function qaSavePaste() {
  const p = QA.pending; if (!p) return;
  const text = ($('#qaPaste')?.value || '').trim();
  if (!text) return toast(L('先把 AI 的回答粘贴进来', 'Paste the AI’s answer first'));
  try {
    const t = await api(`qa/${QA.kind}/${encodeURIComponent(QA.id)}/save`, { method: 'POST', json: { ...p.body, text } });
    QA.pending = null; qaUpsert(t); Object.assign(QA, { reply: t.id, fresh: false }); qaRefresh(); toast(L('已保存', 'Saved'));
  } catch (e) { toast(e.message); }
}
document.addEventListener('click', async e => {
  const b = e.target.closest('.qa [data-qa]'); if (!b) return;
  const th = b.closest('[data-tid]'), t = th && QA.threads.find(x => x.id === th.dataset.tid);
  switch (b.dataset.qa) {
    case 'send': return qaSend();
    case 'chip': QA.draft = b.textContent; return qaSend();
    case 'merge': return qaMergeDialog(t, +b.dataset.turn);
    case 'toggle': QA.fold[t.id] = !th.classList.contains('fold'); th.classList.toggle('fold'); return;
    case 'reply':
      Object.assign(QA, { reply: t.id, fresh: false }); qaRefresh();
      $('#qaIn')?.focus(); $('#qa .qa-ask')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return;
    case 'new': Object.assign(QA, { reply: null, fresh: qaCurPage() }); qaRefresh(); return $('#qaIn')?.focus();
    case 'unfresh': QA.fresh = false; qaRefresh(); return $('#qaIn')?.focus();
    case 'unquote': QA.quote = ''; QA.quotePage = 0; qaRefresh(); return $('#qaIn')?.focus();
    case 'copy':
      await copyText((t.quote ? `> ${t.quote}\n\n` : '') + t.turns.map(x => `Q: ${x.q}\n\n${x.a}`).join('\n\n---\n\n'));
      return toast(L('已复制', 'Copied'));
    case 'del':
      if (!await ask(L('删除这段对话？', 'Delete this thread?'))) return;
      try {
        await api(`qa/${QA.kind}/${encodeURIComponent(QA.id)}/${encodeURIComponent(t.id)}`, { method: 'DELETE' });
        QA.threads = QA.threads.filter(x => x.id !== t.id);
        if (QA.reply === t.id) QA.reply = null;
        qaRefresh();
      } catch (er) { toast(er.message); }
      return;
    case 'recopy': await copyText(QA.pending.prompt); return toast(L('已复制', 'Copied'));
    case 'cancel': QA.draft = QA.pending.body.q; QA.pending = null; return qaRefresh();
    case 'savepaste': return qaSavePaste();
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'qaIn') QA.draft = e.target.value;
  else if (e.target.id === 'qaPaste' && QA.pending) QA.pending.text = e.target.value;
});
document.addEventListener('keydown', e => {
  if (e.target.id !== 'qaIn' || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  e.preventDefault(); qaSend();
});

/* ---------- 面板 tab / 分栏 ---------- */
function showTab(t) {
  if (!$(`.tabs [data-tab="${t}"]`)) t = 'notes';
  R.tab = t; store.set('reader.tab', t);
  $$('.tabs [data-tab]').forEach(x => x.classList.toggle('on', x.dataset.tab === t));
  ['notes', 'marks', 'vocab'].forEach(k => { $('#' + k).hidden = k !== t; });
  replay($('#' + t), 'tab-in');
  if (t === 'vocab') renderVocab();
  if (t === 'marks') renderMarks();
}
function setupTabs() {
  $$('.tabs [data-tab]').forEach(b => b.onclick = () => { flushNote(); showTab(b.dataset.tab); });
}

/* ---------- 我的标注：重点页 / 本页笔记 / 高亮 ---------- */
const HL = ['yellow', 'green', 'blue', 'pink'];
const HL_NAME = () => L({ yellow: '黄色', green: '绿色', blue: '蓝色', pink: '粉色' }, { yellow: 'Yellow', green: 'Green', blue: 'Blue', pink: 'Pink' });
const pageMarks = n => (R.marks[n] = R.marks[n] || { star: false, note: '', hl: [] });
function marksEmpty(m) { return !m || (!m.star && !(m.note || '').trim() && !(m.hl || []).length); }
async function saveMarks(n) {
  if (!R) return;
  const id = R.id, m = R.marks[n];
  const empty = marksEmpty(m);
  if (empty) delete R.marks[n];
  try {
    await api(`decks/${encodeURIComponent(id)}/marks/${n}`, empty ? { method: 'DELETE' } : { method: 'PUT', json: m });
  } catch (e) { toast(L('标注没保存上：', 'Annotation not saved: ') + e.message); }
  if (!R || R.id !== id) return;
  updateStrip(); updateCount();
}
function toggleStar() {
  const m = pageMarks(R.cur);
  m.star = !m.star;
  saveMarks(R.cur);
  updateStrip();
  if (m.star) replay($('#starBtn'), 'star-pop');
  if (R.tab === 'marks') renderMarks();
  toast(m.star ? L(`第 ${R.cur} 页已标为重点 ★`, `Page ${R.cur} marked as key ★`) : L('已取消重点', 'Key mark removed'));
}
function flushNote() {
  if (!R?.noteTimer) return;
  clearTimeout(R.noteTimer.t); const n = R.noteTimer.n; R.noteTimer = null; saveMarks(n);
}
function renderHl() {
  const el = $('#hl'); if (!el || !R) return;
  const p = R.deck.pages[R.cur - 1], W = p.w, H = p.h, pad = 0.6;
  el.innerHTML = (R.marks[R.cur]?.hl || []).map(h => h.rects.map(([x0, y0, x1, y1]) =>
    `<i class="c-${h.color}" style="left:${(x0 - pad) / W * 100}%;top:${(y0 - pad) / H * 100}%;width:${(x1 - x0 + 2 * pad) / W * 100}%;height:${(y1 - y0 + 2 * pad) / H * 100}%"></i>`).join('')).join('');
}
// 把课件上的选区换算成页面坐标里的矩形（每行合并成一块）
function selHighlight(range) {
  const tl = $('#tl');
  if (!R || R.deck.example || !tl || !tl.contains(range.commonAncestorContainer)) return null;
  const ws = R.words[R.cur - 1] || [];
  const boxes = $$('#tl span').filter(s => range.intersectsNode(s)).map(s => ws[+s.dataset.i]).filter(Boolean);
  if (!boxes.length) return null;
  const rects = [];
  for (const [x0, y0, x1, y1] of boxes) {
    const last = rects[rects.length - 1], h = y1 - y0;
    if (last && Math.abs(last[1] - y0) < h * 0.5 && x0 >= last[0] && x0 - last[2] < h * 1.5) {
      last[1] = Math.min(last[1], y0); last[2] = Math.max(last[2], x1); last[3] = Math.max(last[3], y1);
    } else rects.push([x0, y0, x1, y1]);
  }
  return { text: tlText(range).slice(0, 500), rects };
}
// 课件文字层的选区文字：浏览器会吞掉单词之间看不见的空格，这里按单词 span 重新拼
function tlText(range) {
  return $$('#tl span').filter(s => range.intersectsNode(s)).map(s => {
    const tn = s.firstChild, t = s.textContent;
    const a = tn === range.startContainer ? range.startOffset : 0;
    const b = tn === range.endContainer ? range.endOffset : t.length;
    return t.slice(a, b);
  }).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}
function addHighlight(hl, color) {
  if (P && hl.page) return pAddHighlight(hl, color);
  if (!R) return;
  pageMarks(R.cur).hl.push({ id: 'h' + Date.now().toString(36), text: hl.text, rects: hl.rects, color, note: '', at: Date.now() / 1000 });
  saveMarks(R.cur);
  getSelection()?.removeAllRanges();
  hidePop(); renderHl(); updateStrip();
  if (R.tab === 'marks') renderMarks();
  toast(L('已高亮，可以在“我的标注”里写批注', 'Highlighted. Add a comment under “My marks”.'), { label: L('去写', 'Open'), fn: () => showTab('marks') });
}
const hlDots = (cur, attr = 'data-hl') => HL.map(c => `<button class="hlc c-${c} ${c === cur ? 'on' : ''}" ${attr}="${c}" title="${L(`${HL_NAME()[c]}高亮`, `${HL_NAME()[c]} highlight`)}"></button>`).join('');
function showHlPop(hl, at) {
  pop.innerHTML = `<div class="hlonly"><span>${L('高亮这段', 'Highlight')}</span>${hlDots()}
    <button class="btn sm ghost" data-ask>${icon('spark')}${L('问 AI', 'Ask AI')}</button><button class="x" title="${L('关闭', 'Close')} (Esc)">${icon('x')}</button></div>`;
  pop.hidden = false; placePop(at);
  $('.x', pop).onclick = hidePop;
  $('[data-ask]', pop).onclick = () => qaAskAbout(hl.text, R.cur);
  $$('[data-hl]', pop).forEach(b => b.onclick = () => addHighlight(hl, b.dataset.hl));
}

function renderMarks() {
  const el = $('#marks'); if (!el || !R) return;
  const n = R.cur, m = R.marks[n] || { star: false, note: '', hl: [] };
  const page = R.deck.pages[n - 1];
  const pages = Object.keys(R.marks).map(Number).sort((a, b) => a - b);
  const hls = (m.hl || []).map((h, i) => `<div class="hlitem c-${h.color}" data-i="${i}">
      <div class="hl-top"><span class="hl-text">${esc(h.text)}</span><span class="hl-dots">${hlDots(h.color, 'data-recolor')}</span>
        <button class="ibtn" data-mk="delhl" title="${L('删除这处高亮', 'Delete highlight')}">${icon('trash')}</button></div>
      <input type="text" class="hl-note" value="${esc(h.note)}" placeholder="${L('批注（可空）', 'Comment (optional)')}"></div>`).join('');
  el.innerHTML = `
    <div class="kicker"><span class="num">${pad2(n)}</span><span class="of">/ ${R.N}</span>
      <button class="chip-btn star-chip" data-mk="star" aria-pressed="${!!m.star}">${icon('star')}<span>${m.star ? L('重点页', 'Key page') : L('标为重点', 'Mark as key')}</span></button></div>
    <p class="en-title">${esc(page.title || '')}</p>
    <label class="field"><span>${L('本页笔记', 'Page notes')} <small class="muted">${L('自动保存', 'saved automatically')}</small></span>
      <textarea id="mkNote" rows="5" placeholder="${L('写下自己的理解、老师课上补充的内容、和其他章节的联系…', 'Your own understanding, what the lecturer added, links to other chapters…')}">${esc(m.note)}</textarea></label>
    <h2>${L('本页高亮', 'Highlights on this page')} <small class="muted">${(m.hl || []).length}</small></h2>
    ${hls || `<p class="muted small">${L('在左边课件上拖选一段文字，在弹出的小窗里选颜色就能高亮；单个单词查词时也可以顺手高亮。', 'Drag over text on the slide and pick a colour to highlight it. You can also highlight from the word lookup.')}</p>`}
    <h2>${L('整份课件的标注', 'Marks in this deck')} <small class="muted">${L(`${pages.length} 页`, `${pages.length} pages`)}</small><span class="spacer"></span>
      ${pages.length ? `<button class="btn sm ghost" data-mk="copy">${icon('copy')}${L('复制给 AI', 'Copy for AI')}</button>` : ''}</h2>
    ${pages.length ? `<div class="mklist">${pages.map(p => {
      const x = R.marks[p], t = R.deck.pages[p - 1]?.title || '';
      return `<button class="mkrow ${p === n ? 'on' : ''}" data-goto="${p}"><b>${p}</b>${x.star ? `<span class="st">${icon('star')}</span>` : ''}
        <span class="mk-t">${esc(x.note?.trim() ? x.note.trim().slice(0, 60) : t)}</span>
        ${(x.hl || []).length ? `<span class="mk-n">${x.hl.map(h => `<i class="c-${h.color}"></i>`).join('')}</span>` : ''}</button>`;
    }).join('')}</div>` : `<p class="muted small">${L('还没有标注。按 <kbd>S</kbd> 或点顶部 ☆ 可以把当前页标为重点。', 'No marks yet. Press <kbd>S</kbd> or the ☆ at the top to mark this page as key.')}</p>`}`;
}
function onMarksClick(e) {
  const g = e.target.closest('[data-goto]'); if (g) return go(+g.dataset.goto);
  const rc = e.target.closest('[data-recolor]');
  if (rc) {
    const i = +rc.closest('[data-i]').dataset.i;
    R.marks[R.cur].hl[i].color = rc.dataset.recolor; saveMarks(R.cur); renderHl(); return renderMarks();
  }
  const b = e.target.closest('[data-mk]'); if (!b) return;
  if (b.dataset.mk === 'star') return toggleStar();
  if (b.dataset.mk === 'copy') { flushNote(); return copyExport(`decks/${encodeURIComponent(R.id)}/export`, L('课件内容（含标注）', 'the deck with your marks')); }
  if (b.dataset.mk === 'delhl') {
    const i = +b.closest('[data-i]').dataset.i;
    R.marks[R.cur].hl.splice(i, 1); saveMarks(R.cur); renderHl(); renderMarks();
  }
}
function onMarksInput(e) {
  if (e.target.id !== 'mkNote') return;
  pageMarks(R.cur).note = e.target.value;
  if (R.noteTimer) clearTimeout(R.noteTimer.t);
  const n = R.cur;
  R.noteTimer = { n, t: setTimeout(() => { R && (R.noteTimer = null); saveMarks(n); }, 700) };
}
function onMarksChange(e) {
  if (!e.target.classList.contains('hl-note')) return;
  const i = +e.target.closest('[data-i]').dataset.i;
  R.marks[R.cur].hl[i].note = e.target.value.trim(); saveMarks(R.cur);
}

function setupSplit() {
  const main = $('#reader');
  const set = f => { f = Math.min(.8, Math.max(.45, f)); main.style.setProperty('--left', f * 100 + 'fr'); main.style.setProperty('--right', (1 - f) * 100 + 'fr'); };
  set(store.get('split', .64));
  $('#split').addEventListener('pointerdown', e => {
    const sp = e.currentTarget; sp.setPointerCapture(e.pointerId); sp.classList.add('drag');
    const move = ev => set(ev.clientX / innerWidth);
    const up = ev => { sp.classList.remove('drag'); sp.removeEventListener('pointermove', move); store.set('split', ev.clientX / innerWidth); fitText(); };
    sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up, { once: true });
  });
}

export { QA, qaHost, qaLoad, qaUpsert, qaPageOf, qaLastAt, qaCurPage, qaMd, qaVisible, qaActive, qaThreadHTML, qaSection, QA_SUGGEST, qaMethodOf, qaPaperMarks, qaGoSection, qaNoteLines, qaMergeTargets, qaMergeDialog, qaRefresh, qaSettings, qaAskAbout, qaSend, qaSavePaste, showTab, setupTabs, HL, HL_NAME, pageMarks, marksEmpty, saveMarks, toggleStar, flushNote, renderHl, selHighlight, tlText, addHighlight, hlDots, showHlPop, renderMarks, onMarksClick, onMarksInput, onMarksChange, setupSplit };
