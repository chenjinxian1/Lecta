/* 追问：针对一页课件继续问 AI（论文的在 paper-study.js） */
import { api, ask, toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { dropPending, pendingAsks, retryAsk } from '../core/offline.js';
import { calm, replay } from '../core/motion.js';
import { $, $$, copyText, esc, icon, pad2, store } from '../core/util.js';
import { hidePop, placePop, pop } from './lookup.js';
import { answerHTML, answerPlain, hasDiagram } from '../components/answer.js';
import { cutHTML, follow, liveHTML, metaHTML, settle, stepsHTML, stop } from './answer-live.js';
import { copyExport } from './library-dialogs.js';
import { addDialog, addFrom, addsOf, putNote, showAdd } from './note-adds.js';
import { R, emit } from '../core/state.js';

/* ---------- 追问 ---------- */
// 问答按“对话”保存在 library/<id>/qa.json；只显示当前页的对话
let QA = { kind: '', id: '', threads: [], fold: {}, draft: '', quote: '', quotePage: 0, reply: null, fresh: false, shown: null, pending: null, busy: null };
const qaHost = () => R;
async function qaLoad(kind, id) {
  QA = { kind, id, threads: [], fold: {}, draft: '', quote: '', quotePage: 0, reply: null, fresh: false, shown: null, pending: null, busy: null };
  try {
    const r = await api(`qa/${kind}/${encodeURIComponent(id)}`);
    if (QA.kind === kind && QA.id === id) { QA.threads = r.threads || []; if (r.running?.length) qaFollow(r.running[r.running.length - 1], true); qaRefresh(); }
  } catch {}
}
function qaUpsert(t) {
  const i = QA.threads.findIndex(x => x.id === t.id);
  if (i >= 0) QA.threads[i] = t; else QA.threads.push(t);
}
const qaPageOf = body => body.thread ? (QA.threads.find(t => t.id === body.thread)?.page || 0) : +body.page;
const qaLastAt = t => t.turns[t.turns.length - 1]?.at || t.at || 0;
const qaCurPage = () => R.cur;
function qaVisible() {
  return QA.threads.filter(t => t.page === R.cur);
}
// 当前对话：默认接着这一页最近的那段问下去（像聊天一样），点「新对话」才另起一段
function qaActive() {
  if (QA.fresh && QA.fresh === qaCurPage()) return null;   // 「新对话」只管点它的那一页
  const ok = t => t && t.page === R.cur;
  const picked = QA.reply && QA.threads.find(x => x.id === QA.reply);
  if (ok(picked)) return picked;
  return QA.threads.filter(t => t.page === R.cur).sort((a, b) => qaLastAt(b) - qaLastAt(a))[0] || null;
}
function qaThreadHTML(t, open, active) {
  const first = t.turns[0]?.q || '';
  const last = t.turns[t.turns.length - 1], busy = QA.busy && QA.busy.body.thread === t.id;
  const s = qaHost()?.settings, live = s && !['web', 'outline'].includes(s.provider || 'web');
  const turns = t.turns.map((x, i) => { const add = addFrom(R.notes[t.page], t.id, i, x.at), old = x.merged && x.merged.to !== 'add'; return `<div class="qturn">
    ${x.quote ? `<blockquote class="qquote me">${esc(x.quote)}</blockquote>` : ''}
    <div class="qmsg me">${esc(x.q)}</div>
    <div class="qmsg ai">${stepsHTML(x.steps)}<div class="qans md">${answerHTML(x.a, t.id + i)}</div>${cutHTML(x)}
      <div class="qmerge">${metaHTML(x)}<span class="spacer"></span>${old ? `<span class="qdone">${icon('check')}${L('已并入', 'Added')}</span>` : ''}
        <button class="ibtn" data-qa="copya" data-turn="${i}" title="${L('复制这个回答', 'Copy this answer')}" aria-label="${L('复制这个回答', 'Copy this answer')}">${icon('copy')}</button>
        ${x === last && active && live && s.ask && !busy ? `<button class="ibtn" data-qa="redo" title="${L('重新回答，换掉这一份', 'Answer again and replace this one')}" aria-label="${L('重新回答', 'Answer again')}">${icon('redo')}</button>` : ''}
        ${add ? `<button class="btn sm ghost qdone" data-qa="seeadd" data-aid="${esc(add.id)}" title="${L('看看并到了哪里', 'Show it in the notes')}">${icon('check')}${L('已在讲解里', 'In the notes')}</button>` : ''}
        <button class="btn sm ghost" data-qa="merge" data-turn="${i}" title="${L('把这个回答（包括表格和图）放进上面的讲解，可以只挑几块', 'Put this answer, tables and diagrams included, into the notes above. You can pick parts of it.')}">${add ? L('重新挑选', 'Choose again') : icon('plus') + L('并入讲解', 'Add to notes')}</button></div></div></div>`; }).join('');
  return `<div class="qth ${open ? '' : 'fold'} ${active ? 'active' : ''}" data-tid="${esc(t.id)}">
    <button class="qth-head" data-qa="toggle">${active ? `<span class="qlive">${L('当前对话', 'Current chat')}</span>` : ''}
      <span class="qtitle">${esc(t.quote ? `“${t.quote.slice(0, 50)}${t.quote.length > 50 ? '…' : ''}” · ${first}` : first)}</span>
      ${t.turns.length > 1 ? `<span class="qcount">${L(`${t.turns.length} 轮`, `${t.turns.length} turns`)}</span>` : ''}<span class="qchev">${icon('right')}</span></button>
    <div class="qth-body">
      ${t.quote ? `<blockquote class="qquote">${esc(t.quote)}</blockquote>` : ''}
      ${turns}
      ${active && !busy && !QA.pending ? qaNextHTML(last) : ''}
      <div class="qfoot">
        ${active ? '' : `<button class="btn sm ghost" data-qa="reply">${icon('redo')}${L('回到这段对话', 'Continue this chat')}</button>`}
        <button class="btn sm ghost" data-qa="copy" title="${L('复制这段问答', 'Copy this Q&A')}">${icon('copy')}</button>
        <button class="btn sm ghost" data-qa="del" title="${L('删除这段对话', 'Delete this thread')}">${icon('trash')}</button>
      </div></div></div>`;
}
// 回答下面的几个按钮：没写完的接着写，AI 推荐接着问的，还没有图的可以要一张
function qaNextHTML(x) {
  const list = [x.cut && L('接着写完', 'Go on'), ...(x.next || []), !hasDiagram(x.a) && L('画张示意图', 'Draw a diagram of this')].filter(Boolean);
  return list.length ? `<div class="qchips next">${list.map(q => `<button class="chip-btn" data-qa="chip">${esc(q)}</button>`).join('')}</div>` : '';
}
function qaSection() {
  if (!QA.kind || !qaHost() || qaHost().id !== QA.id) return '';
  if (R.deck.example) return '';
  if (QA.quote && QA.quotePage !== R.cur) { QA.quote = ''; QA.quotePage = 0; }
  const active = qaActive();
  QA.shown = active ? active.id : null;
  requestAnimationFrame(() => settle($('#qa')));
  // 当前对话放在最下面、紧挨着输入框，一直展开；别的对话折叠在上面
  const list = qaVisible().filter(t => t !== active);
  const here = body => qaPageOf(body) === R.cur;
  const s = qaHost().settings, web = ['web', 'outline'].includes(s?.provider || 'web');
  const ph = QA.quote ? L('输入问题，或直接发送让 AI 解释这段', 'Ask about it, or just send to have it explained')
    : active ? L('接着问（AI 记得这段对话）…', 'Ask a follow-up (the AI remembers this chat)…')
    : L('就这一页提问，例如“这个公式怎么用？”', 'Ask about this slide, e.g. “When would I use this?”');
  const total = qaVisible().length;
  const busyHTML = QA.busy && here(QA.busy.body) ? `<div class="qturn qbusy">${QA.busy.body.quote ? `<blockquote class="qquote me">${esc(QA.busy.body.quote)}</blockquote>` : ''}${QA.busy.body.q ? `<div class="qmsg me">${esc(QA.busy.body.q)}</div>` : QA.busy.body.redo ? `<p class="muted small">${L('重新回答：', 'Answering again:')}</p>` : ''}
      <div class="qmsg ai"><div class="qans md">${liveHTML(QA.busy.live || { stream: true, id: 'wait', text: '', steps: [], at: QA.busy.at })}</div></div></div>` : '';
  const busyInActive = QA.busy && active && QA.busy.body.thread === active.id;
  return `<section class="qa" id="qa">
    <h2>${icon('spark')}${L('追问', 'Ask the AI')} ${total ? `<small class="muted">${total}</small>` : ''}</h2>
    ${list.map(t => qaThreadHTML(t, QA.fold[t.id] === false, false)).join('')}
    ${active ? qaThreadHTML(active, true, true).replace(/<div class="qfoot">/, (busyInActive ? busyHTML : '') + '<div class="qfoot">') : ''}
    ${!total && !QA.busy && !QA.pending && !QA.quote ? `<div class="qchips">${QA_SUGGEST().map(q => `<button class="chip-btn" data-qa="chip">${esc(q)}</button>`).join('')}</div>` : ''}
    ${busyInActive ? '' : busyHTML}
    ${waitingHTML(pendingAsks(QA.kind, QA.id).filter(x => qaPageOf(x.json) === R.cur))}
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
      ${QA.quote ? `<div class="qchip"><span>${L('关于', 'About')}：“${esc(QA.quote.slice(0, 80))}${QA.quote.length > 80 ? '…' : ''}”</span><button class="x" data-qa="unquote" title="${L('去掉引用', 'Remove')}">${icon('x')}</button></div>` : ''}
      <div class="qa-box"><textarea id="qaIn" rows="2" placeholder="${esc(ph)}">${esc(QA.draft)}</textarea>
        ${QA.busy?.live?.stream ? `<button class="btn sm" data-qa="stop" title="${L('停止，已经写出来的会留着', 'Stop. What is already written is kept')}"><i class="sq"></i>${L('停止', 'Stop')}</button>`
          : `<button class="btn primary sm" data-qa="send" title="${L('发送 (Enter)；换行用 Shift+Enter', 'Send (Enter); Shift+Enter for a new line')}">${icon('spark')}${L('问', 'Ask')}</button>`}</div>
      <div class="qa-hint muted small">${web ? L('复制粘贴模式：点「问」会复制提问，粘贴到网页版 AI，再把回答贴回来。', 'Copy-paste mode: Ask copies the question for ChatGPT / Claude; paste the answer back here.')
        : L('选中课件里的一段文字，也可以点「问 AI」。', 'You can also select text on the page and choose “Ask AI”.')}</div>
    </div></section>`;
}
// 连不上电脑时先记下的问题：连上后自动提问
const waitingHTML = list => list.map(x => `<div class="qwait"><span>${esc(x.json.q || x.json.quote?.slice(0, 80) || '')}</span><small>${x.err ? `${L('没问成：', 'Not asked: ')}${esc(x.err)} <a data-qretry="${x.at}" role="button" tabindex="0">${L('再试', 'Retry')}</a>` : L('连上电脑后自动提问', 'Asked once the computer is reachable')}</small><button class="ibtn" data-qdrop="${x.at}" aria-label="${L('不问了', 'Don’t ask')}">${icon('x')}</button></div>`).join('');
document.addEventListener('click', e => {
  const re = e.target.closest('[data-qretry]'); if (re) { retryAsk(+re.dataset.qretry); re.parentElement.textContent = L('正在重新提问', 'Asking again'); return; }
  const b = e.target.closest('[data-qdrop]'); if (!b) return;
  dropPending(+b.dataset.qdrop); b.closest('.qwait').remove();
});
const QA_SUGGEST = () => [L('用更简单的话再讲一遍这一页', 'Explain this slide again in simpler words'), L('画张示意图讲清楚这一页', 'Draw a diagram that explains this slide'), L('举一个具体的例子', 'Give me a concrete example'),
  L('这一页考试可能怎么考？', 'How might this come up in an exam?'), L('这一页和前后几页有什么联系？', 'How does this connect to the slides around it?')];
/* 并入讲解：选好的几块原样放进这页讲解的“补充”（见 note-adds.js），或者只把文字接到考点提示后面 */
async function qaMerge(t, i) {
  const tr = t?.turns[i], page = t?.page, id = QA.id; if (!tr) return;
  const s = await qaSettings();
  if (s.version && !(s.ask >= 3)) return toast(L('Lecta 刚更新过，重启一次才能并入讲解', 'Lecta was updated. Restart it once to add answers to the notes.'), { ms: 6000 });
  const was = addFrom(R.notes[page], t.id, i, tr.at);
  let aid = '';
  addDialog({
    head: L('并入讲解', 'Add to the notes'), verb: was ? L('更新', 'Update') : L('并入', 'Add'), q: tr.q, md: was?.md || tr.a, tip: !was, pos: was?.pos,
    ...(was ? { title: was.h, rest: tr.a } : {}),
    save: async v => {
      const r = await api(`qa/${QA.kind}/${encodeURIComponent(id)}/merge`, { method: 'POST', json: { thread: t.id, turn: i, text: v.md, ...(v.pos === 'tip' ? { target: 'tip' } : { target: 'add', title: v.title, pos: v.pos, replace: was?.id || '' }) } });
      if (QA.id !== id || !R) return;
      qaUpsert(r.thread); aid = r.add; putNote(page, r.note);
    },
    after: () => {
      if (R?.cur !== page) return;
      if (aid) showAdd(aid); else $('#notes .tip')?.scrollIntoView({ block: 'center' });
      toast(L('已并入讲解', 'Added to the notes'), { label: L('回到问答', 'Back to the chat'), fn: () => qaShowTurn(t.id, i) });
    },
  });
}
function qaShowTurn(tid, i) {
  const th = $(`#qa [data-tid="${CSS.escape(tid)}"]`), el = th && $$('.qturn', th)[i];
  if (!el) return toast(L('这段问答已经删掉了', 'That chat was deleted'));
  if (th.classList.contains('fold')) { QA.fold[tid] = false; th.classList.remove('fold'); }
  el.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); replay(el, 'flash');
}
function qaRefresh() {
  const el = $('#qa'); if (!el) return;
  const a = document.activeElement, focusId = a && (a.id === 'qaIn' || a.id === 'qaPaste') ? a.id : null;
  const html = qaSection();
  if (!html) { el.remove(); return; }
  el.outerHTML = html;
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
  showTab('notes');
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
  const body = reply ? { thread: reply.id, q, quote } : { page: R.cur, q, quote };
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
  clear(); QA.busy = { body, at: Date.now() }; qaRefresh(); qaShowBusy();
  await qaRun(body, saved);
}
// 新问题滚到面板上方，回答在眼前往下长；不追着最后一行跑，免得读到一半被推走
function qaShowBusy() { $('#qa .qbusy')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function qaFollow(job, resumed, back) {
  const key = QA.id;
  QA.busy = { body: job.body || QA.busy?.body, at: QA.busy?.at || Date.now() };
  QA.busy.live = follow(job, {
    done: t => { if (QA.id !== key) return; QA.busy = null; qaUpsert(t); Object.assign(QA, { reply: t.id, fresh: false }); qaRefresh(); },
    fail: (msg, stopped) => { if (QA.id !== key) return; QA.busy = null; if (back) Object.assign(QA, back); if (resumed) qaReload(key); qaRefresh(); if (!resumed) toast(stopped ? L('已停止', 'Stopped') : msg, stopped ? undefined : { ms: 6000 }); },
  });
}
// 页面打开时接着看的那个回答没接上（多半是已经写完了）：重新取一次
async function qaReload(key) { try { const r = await api(`qa/${QA.kind}/${encodeURIComponent(key)}`); if (QA.id === key) { QA.threads = r.threads || []; qaRefresh(); } } catch {} }
async function qaRedo(t) {
  if (QA.busy) return toast(L('上一个问题还在回答中…', 'Still answering the last question…'));
  const body = { thread: t.id, redo: true };
  QA.busy = { body, at: Date.now() }; qaRefresh(); qaShowBusy();
  await qaRun(body, null);
}
async function qaRun(body, saved) {
  const base = `qa/${QA.kind}/${encodeURIComponent(QA.id)}/`, key = QA.id;
  const fail = msg => { if (QA.id !== key) return; QA.busy = null; if (saved) Object.assign(QA, saved); qaRefresh(); toast(msg); };
  try {
    const job = await api(base + 'run', { method: 'POST', json: body });
    if (job.queued) { if (QA.id === key) { QA.busy = null; qaRefresh(); } return toast(L('记下了，连上电脑后自动提问', 'Saved. It will be asked once the computer is reachable'), { ms: 4000 }); }
    if (QA.id === key) { qaFollow({ ...job, body: job.body && body }, false, saved); qaRefresh(); }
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
  const from = e.target.closest('#notes [data-add=src]');
  if (from) { const a = addsOf(R.notes[R.cur]).find(x => x.id === from.closest('[data-aid]').dataset.aid); return a && qaShowTurn(a.src.t, a.src.i); }
  const b = e.target.closest('.qa [data-qa]'); if (!b) return;
  const th = b.closest('[data-tid]'), t = th && QA.threads.find(x => x.id === th.dataset.tid);
  switch (b.dataset.qa) {
    case 'send': return qaSend();
    case 'chip': QA.draft = b.textContent; return qaSend();
    case 'stop': return QA.busy?.live && stop(QA.busy.live);
    case 'redo': return qaRedo(t);
    case 'copya': await copyText(answerPlain(t.turns[+b.dataset.turn].a)); return toast(L('已复制', 'Copied'));
    case 'merge': return qaMerge(t, +b.dataset.turn);
    case 'seeadd': return showAdd(b.dataset.aid);
    case 'toggle': QA.fold[t.id] = !th.classList.contains('fold'); th.classList.toggle('fold'); return;
    case 'reply':
      Object.assign(QA, { reply: t.id, fresh: false }); qaRefresh();
      $('#qaIn')?.focus(); $('#qa .qa-ask')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return;
    case 'new': Object.assign(QA, { reply: null, fresh: qaCurPage() }); qaRefresh(); return $('#qaIn')?.focus();
    case 'unfresh': QA.fresh = false; qaRefresh(); return $('#qaIn')?.focus();
    case 'unquote': QA.quote = ''; QA.quotePage = 0; qaRefresh(); return $('#qaIn')?.focus();
    case 'copy':
      await copyText((t.quote ? `> ${t.quote}\n\n` : '') + t.turns.map(x => `Q: ${x.q}\n\n${answerPlain(x.a)}`).join('\n\n---\n\n'));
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
  if (t === 'vocab') emit('words');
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
  emit('strip'); emit('words');
}
function toggleStar() {
  const m = pageMarks(R.cur);
  m.star = !m.star;
  saveMarks(R.cur);
  emit('strip');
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
  if (!R) return;
  pageMarks(R.cur).hl.push({ id: 'h' + Date.now().toString(36), text: hl.text, rects: hl.rects, color, note: '', at: Date.now() / 1000 });
  saveMarks(R.cur);
  getSelection()?.removeAllRanges();
  hidePop(); renderHl(); emit('strip');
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
  const g = e.target.closest('[data-goto]'); if (g) return R.go(+g.dataset.goto);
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

function setupSplit(key = 'split', def = .64) {
  const main = $('#reader');
  const set = f => { f = Math.min(.8, Math.max(.45, f)); main.style.setProperty('--left', f * 100 + 'fr'); main.style.setProperty('--right', (1 - f) * 100 + 'fr'); };
  set(store.get(key, def));
  $('#split').addEventListener('pointerdown', e => {
    const sp = e.currentTarget; sp.setPointerCapture(e.pointerId); sp.classList.add('drag');
    const move = ev => set(ev.clientX / innerWidth);
    const up = ev => { sp.classList.remove('drag'); sp.removeEventListener('pointermove', move); store.set(key, ev.clientX / innerWidth); if (R) R.fit(); };
    sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up, { once: true });
  });
}

export { waitingHTML, QA, qaHost, qaLoad, qaUpsert, qaPageOf, qaLastAt, qaCurPage, qaVisible, qaActive, qaThreadHTML, qaSection, QA_SUGGEST, qaMerge, qaRefresh, qaSettings, qaAskAbout, qaSend, qaSavePaste, showTab, setupTabs, HL, HL_NAME, pageMarks, marksEmpty, saveMarks, toggleStar, flushNote, renderHl, selHighlight, tlText, addHighlight, hlDots, showHlPop, renderMarks, onMarksClick, onMarksInput, onMarksChange, setupSplit };
