/* 论文分段精读的右半边：这一节的讲解、就地并入的补充、底部的提问框，以及左边的小节目录。
   追问的回答不堆在最后：AI 回答时会写一段补充，直接显示在它讲清楚的那一块下面，点开是完整对话。 */
import { api, ask, pollJob, srvMsg, toast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { pendingAsks } from '../core/offline.js';
import { $, $$, copyText, esc, icon, store } from '../core/util.js';
import { explainKit } from '../components/explain-html.js';
import { chatLinks, lastChat as savedChat, wireChats } from '../components/webchat.js';
import { md, mdLine } from '../components/text.js';
import { answerHTML, answerPlain, hasDiagram } from '../components/answer.js';
import { P } from '../core/state.js';
import { hidePop } from './lookup.js';
import { cutHTML, follow, liveHTML, metaHTML, settle, stepsHTML, stop } from './answer-live.js';
import { waitingHTML } from './qa.js';
import { figById, figHTML, onFigClick } from './paper-figs.js';

const base = () => `papers/${encodeURIComponent(P.id)}/sections`;
const qaBase = () => `qa/paper/${encodeURIComponent(P.id)}/`;
const isWeb = () => ['web', 'outline'].includes(P.settings?.provider || 'web');
const engineName = () => P.settings?.provider === 'claude-cli' ? 'Claude Code' : (P.settings?.model || 'API');
const secTitle = s => /^abstract$/i.test(s.title) ? L('摘要', 'Abstract') : s.title;
const secLabel = s => [s.num, secTitle(s)].filter(Boolean).join(' ');
const threadsOf = id => P.threads.filter(t => t.sec === id);
const todo = () => P.secs.filter(s => !P.explain[s.id] && !s.appendix);
const writing = id => P.secJob?.status === 'running' && P.secJob.secs.includes(id) && !P.secJob.finished.includes(id) && !P.secJob.errors.some(e => e.sec === id);
const busyLive = () => liveHTML(P.ask.busy.live || { stream: true, id: 'wait', text: '', steps: [], at: P.ask.busy.at });

/* ================================================================ 左边的小节目录 */
function paintRail() {
  const el = $('#prail'); if (!el) return;
  let parent = '';
  const titles = new Set(P.secs.map(s => s.title));
  el.innerHTML = `<div class="rail-list">${P.secs.map((s, i) => {
    const group = s.parent && s.parent !== parent && !titles.has(s.parent) ? `<div class="rail-g">${esc(s.parent)}</div>` : '';
    const app = s.appendix && !P.secs[i - 1]?.appendix ? `<div class="rail-g">${L('附录', 'Appendix')}</div>` : '';
    parent = s.parent;
    const n = threadsOf(s.id).length, st = writing(s.id) ? 'busy' : P.explain[s.id] ? 'has' : '';
    return app + group + `<button class="rail-i ${s.level > 1 ? 'sub' : ''} ${s.id === P.sec ? 'on' : ''} ${P.read.has(s.id) ? 'read' : ''}" data-psec="${esc(s.id)}" ${s.id === P.sec ? 'aria-current="true"' : ''}>
      <i class="st ${st}" title="${st === 'has' ? L('有讲解', 'Explained') : st ? L('正在写', 'Writing') : L('还没有讲解', 'Not explained yet')}"></i><span>${s.num ? `<em>${esc(s.num)}</em>` : ''}${esc(secTitle(s))}</span>${n ? `<small title="${L('问过的问题', 'Questions asked')}">${n}</small>` : ''}</button>`;
  }).join('')}</div>
  ${todo().length ? `<div class="rail-foot"><button class="btn sm" data-st="genall" ${P.secJob?.status === 'running' ? 'disabled' : ''}>${icon('spark')}${P.secJob?.status === 'running' ? L(`正在写 ${P.secJob.done} / ${P.secJob.total}`, `Writing ${P.secJob.done} / ${P.secJob.total}`) : L(`讲解剩下的 ${todo().length} 节`, `Explain the other ${todo().length}`)}</button></div>` : ''}`;
  $('.rail-i.on', el)?.scrollIntoView({ block: 'nearest' });
}

/* ================================================================ 讲解 */
function noteHTML(t) {
  const n = t.note, open = !!P.open[t.id], busy = P.ask.busy?.thread === t.id;
  return `<aside class="st-note ${open ? 'open' : ''}" data-tid="${esc(t.id)}">
    <button class="st-note-h" data-st="toggle" aria-expanded="${open}"><i>${L('补充', 'Added')}</i><b>${mdLine(n?.title || t.turns[0].q)}</b><span class="st-chev">${icon('right')}</span></button>
    ${n ? `<div class="md">${md(n.text)}</div>` : ''}
    ${open ? chatHTML(t, busy) : ''}</aside>`;
}
function chatHTML(t, busy) {
  const spots = partsOf(P.explain[t.sec]), last = t.turns[t.turns.length - 1];
  const next = busy || P.ask.pending ? [] : [last.cut && L('接着写完', 'Go on'), ...(last.next || []), !hasDiagram(last.a) && L('画张示意图', 'Draw a diagram of this')].filter(Boolean);
  return `<div class="st-chat">${t.quote ? `<blockquote class="qquote">${esc(t.quote)}</blockquote>` : ''}
    ${t.turns.map((x, i) => `<div class="st-q">${x.quote ? `<blockquote class="qquote">${esc(x.quote)}</blockquote>` : ''}${esc(x.q)}</div><div class="st-a md">${stepsHTML(x.steps)}${answerHTML(x.a, t.id + i)}${cutHTML(x)}<div class="qmerge">${metaHTML(x)}<span class="spacer"></span><button class="ibtn" data-st="copya" data-turn="${i}" title="${L('复制这个回答', 'Copy this answer')}" aria-label="${L('复制这个回答', 'Copy this answer')}">${icon('copy')}</button>
      ${x === last && !busy && !isWeb() && P.settings?.ask ? `<button class="ibtn" data-st="redo" title="${L('重新回答，换掉这一份', 'Answer again and replace this one')}" aria-label="${L('重新回答', 'Answer again')}">${icon('redo')}</button>` : ''}</div></div>`).join('')}
    ${busy ? `${P.ask.busy.redo ? `<p class="muted small">${L('重新回答：', 'Answering again:')}</p>` : `<div class="st-q">${esc(P.ask.busy.q || L('解释这段话', 'Explain this passage'))}</div>`}<div class="st-a md">${busyLive()}</div>` : ''}
    ${next.length ? `<div class="qchips next">${next.map(q => `<button class="chip-btn" data-st="next">${esc(q)}</button>`).join('')}</div>` : ''}
    <div class="st-chat-f">
      <button class="btn sm" data-st="reply">${icon('redo')}${L('接着问', 'Follow up')}</button>
      ${t.note?.on !== false && t.note ? `<button class="btn sm ghost" data-st="off" title="${L('从讲解里拿掉这段补充，对话还留着', 'Take this out of the explanation; the chat is kept')}">${L('不放进讲解', 'Take out')}</button>`
        : `<button class="btn sm ghost" data-st="on">${L('放进讲解', 'Put in the explanation')}</button>`}
      ${t.note?.on !== false && t.note && spots.length > 1 ? `<select class="sel-sm" data-st="move" aria-label="${L('放在哪一块下面', 'Where it goes')}"><option value="">${L('挪到…', 'Move to…')}</option>${spots.map(([id, name]) => `<option value="${id}" ${id === t.note.at ? 'disabled' : ''}>${esc(name)}</option>`).join('')}</select>` : ''}
      <span class="spacer"></span>
      <button class="ibtn" data-st="copy" title="${L('复制这段问答', 'Copy this Q&A')}">${icon('copy')}</button>
      <button class="ibtn" data-st="del" title="${L('删除这段对话', 'Delete this chat')}">${icon('trash')}</button></div></div>`;
}
const partsOf = e => e ? [['top', L('开头', 'The top')], ...explainKit({ L }).spots(e).map(x => [x.id, x.name])] : [];
// 补充挂在哪里：重新生成讲解后编号可能变了，开头对不上就放到最上面
function spotOf(t, e) {
  const at = t.note.at;
  if (!at || at === 'top' || !e) return 'top';
  const x = explainKit({ L }).spots(e).find(y => y.id === at);
  if (!x) return 'top';
  return !t.note.head || !x.head || x.head === t.note.head ? at : 'top';
}
// 读多深：quick 只看标题和结论，full 细讲，deep 连深挖的问题一起打开
const DEPTHS = () => [['quick', L('速读', 'Skim'), L('只看每一块的标题和结论', 'Only the headings and conclusions')], ['full', L('精读', 'Read'), L('逐块细讲，带公式和图', 'Full explanation with equations and figures')], ['deep', L('深读', 'Think'), L('把深挖的问题和答案也展开', 'Also open the questions that go deeper')]];
const depth = () => store.get('paper.depth', 'full');
const depthHTML = () => `<div class="sx-depth" role="group" aria-label="${L('读多深', 'How deep')}">${DEPTHS().map(([k, n, tip]) => `<button data-st="depth" data-k="${k}" class="${depth() === k ? 'on' : ''}" aria-pressed="${depth() === k}" title="${tip}">${n}</button>`).join('')}</div>`;
// 公式比栏宽长一点就缩小一点（最多缩到八成），还放不下再横向滚动
const fitEq = new ResizeObserver(list => list.forEach(({ target: f }) => {
  f.style.fontSize = '';
  const r = f.clientWidth / f.scrollWidth;
  if (r < 1) f.style.fontSize = `${Math.max(.8, Math.floor(r * 98) / 100)}em`;
}));
function setDepth(k) {
  store.set('paper.depth', k);
  const el = $('#study');
  el.dataset.depth = k;
  $$('.st-b.open', el).forEach(x => x.classList.remove('open'));
  $$('.sx-deep', el).forEach(d => { d.open = k === 'deep' && !d.classList.contains('k-check'); });
  $$('[data-st="depth"]', el).forEach(b => { b.classList.toggle('on', b.dataset.k === k); b.setAttribute('aria-pressed', b.dataset.k === k); });
}
function waitHTML() {
  const b = P.ask.busy;
  return `<aside class="st-note wait" id="stWait"><div class="st-note-h"><i>${icon('spark')}</i><b>${esc(b.q || L('解释这段话', 'Explain this passage'))}</b></div><div class="st-a md">${busyLive()}</div></aside>`;
}
function renderStudy() {
  const el = $('#study'); if (!el || !P) return;
  const s = P.curSec();
  if (!s) { el.innerHTML = `<div class="empty"><h3>${L('这篇论文没能拆成小节', 'This paper could not be split')}</h3><p>${L('它可能是扫描件。可以看“全文概览”。', 'It may be a scan. Try the Overview tab.')}</p></div>`; return; }
  const e = P.explain[s.id], ts = threadsOf(s.id);
  const inPlace = ts.filter(t => t.note && t.note.on !== false), rest = ts.filter(t => !inPlace.includes(t));
  const at = {}; inPlace.forEach(t => { const k = spotOf(t, e); (at[k] = at[k] || []).push(t); });
  const busy = P.ask.busy && P.ask.busy.sec === s.id && !P.ask.busy.thread ? (P.ask.busy.on || 'top') : '';
  const notes = k => (at[k] || []).map(noteHTML).join('') + (busy === k ? waitHTML() : '');
  const askOn = id => `<button class="st-ask" data-askon="${id}" title="${L('就这一块提问', 'Ask about this part')}">${icon('spark')}${L('问', 'Ask')}</button>`;
  const pages = [...new Set(s.strips.filter(t => !t.fig).map(t => t.page))], p0 = pages[0], p1 = pages[pages.length - 1];
  const head = `<header class="st-head">${s.parent ? `<small>${esc(s.parent)}</small>` : ''}<h1>${s.num ? `<span>${esc(s.num)}</span>` : ''}${esc(secTitle(s))}</h1>
    <p>${p0 === p1 ? L(`第 ${p0} 页`, `p. ${p0}`) : L(`第 ${p0}–${p1} 页`, `pp. ${p0}–${p1}`)} · ${L(`原文约 ${s.words} 词`, `about ${s.words} words`)}${e && !e.old ? ` · <a data-st="gen">${L('重新讲解', 'Explain again')}</a>` : ''}</p></header>`;
  if (!e) {
    el.innerHTML = head + (writing(s.id) ? `<div class="st-writing"><p>${icon('spark')}${L('AI 正在读这一节…', 'The AI is reading this section…')}</p>${[92, 78, 85, 60].map(w => `<div class="skel" style="width:${w}%"></div>`).join('')}</div>`
      : `<div class="st-empty"><p>${L('这一节还没有讲解。AI 会照着原文的顺序逐段讲，编号和左边的段落对得上。', 'Not explained yet. The AI goes through the text paragraph by paragraph, numbered to match the left side.')}</p>
        <div class="row"><button class="btn primary" data-st="gen">${icon('spark')}${L('讲解这一节', 'Explain this section')}</button>
        ${todo().length > 1 ? `<button class="btn" data-st="genall">${L(`全部 ${todo().length} 节`, `All ${todo().length} sections`)}</button>` : ''}</div></div>`)
      + notes('top') + restHTML(rest);
    return;
  }
  const kit = explainKit({ L, ask: askOn, notes, fig: id => figHTML(figById(id), false, true) }), layered = kit.layered(e);
  const opened = el.dataset.sec === s.id ? [...$$('.sx-deep[open]', el)].map(x => x.dataset.k) : null, blocks = el.dataset.sec === s.id ? [...$$('.st-b.open', el)].map(x => x.dataset.b) : [];
  if (el.dataset.sec !== s.id) el.scrollTo({ top: 0, behavior: 'instant' });      // 换了一节，从头看起
  el.dataset.sec = s.id; el.dataset.depth = layered ? depth() : 'full';
  el.innerHTML = head + (layered ? depthHTML() : `<p class="st-oldtip">${L('这是以前那种整段的讲解。重新讲解后会分成三层，公式也会放进对应的文字里。', 'This is the earlier, unlayered explanation. Explain it again to get three layers with the equations in place.')}<button class="btn sm" data-st="gen">${icon('spark')}${L('重新讲解', 'Explain again')}</button></p>`)
    + (e.gist ? `<p class="st-gist">${mdLine(e.gist)}</p>` : '') + kit.way(e) + notes('top')
    + `<div class="st-blocks">${e.blocks.map(kit.block).join('')}</div>`
    + (e.formulas?.length ? `<h2>${L('公式', 'Formulas')}</h2>` + e.formulas.map(f => kit.eq({ ...f, say: f.t })).join('') : '')
    + (e.figs?.length ? `<h2>${L('图表', 'Figures')}</h2>` + e.figs.map(f => `<section class="sx-fig" data-b="${f.id}">${figHTML(figById(f.fig)) || `<h3>${esc(f.fig)}</h3>`}<div class="md">${md(f.t)}</div>${askOn(f.id)}</section>${notes(f.id)}`).join('') : '')
    + kit.critique(e) + kit.check(e)
    + (e.terms?.length ? `<section class="sx-terms"><h2>${L('术语', 'Terms')}</h2><dl class="st-terms">${e.terms.map(t => `<div><dt>${esc(t.en)}${t.zh ? ` <small>${esc(t.zh)}</small>` : ''}</dt><dd>${mdLine(t.d)}</dd></div>`).join('')}</dl></section>` : '')
    + restHTML(rest)
    + `<div class="byline">${esc(e.by || '')}${e.at ? ' · ' + new Date(e.at * 1000).toLocaleDateString() : ''}${e.old ? ' · ' + L('来自以前的整篇解读', 'from the earlier whole-paper guide') : ''}</div>`;
  $$('.sx-deep', el).forEach(d => { d.open = opened ? opened.includes(d.dataset.k) : layered && depth() === 'deep' && !d.classList.contains('k-check'); });
  fitEq.disconnect(); $$('.sx-f', el).forEach(f => fitEq.observe(f));
  blocks.forEach(id => $(`.st-b[data-b="${id}"]`, el)?.classList.add('open'));
  settle(el);
}
const restHTML = ts => ts.length ? `<h2>${L('没放进讲解的问答', 'Questions not in the explanation')}</h2>${ts.map(t => noteHTML({ ...t, note: null, title: '' }).replace(`<i>${L('补充', 'Added')}</i>`, `<i class="q">${L('问', 'Q')}</i>`)).join('')}` : '';

// 左边读到哪一块，右边就标出哪一块；jump：点了编号，一定滚过去
function studySync(id, jump) {
  if (P.tab !== 'study') { if (!jump) return; P.showTab('study'); }
  if (jump) P.showSide('ai');
  const pane = $('#study'), el = $(`.st-b[data-b="${id}"]`, pane); if (!el) return;
  if (!jump && (el.classList.contains('on') || pane.matches(':hover') || pane.contains(document.activeElement))) return;
  $$('.st-b.on', pane).forEach(x => x.classList.remove('on')); el.classList.add('on');
  const r = el.getBoundingClientRect(), b = pane.getBoundingClientRect();
  if (jump || r.top < b.top + 10 || r.top > b.bottom - 160) pane.scrollTo({ top: pane.scrollTop + r.top - b.top - 24, behavior: 'smooth' });
}
const upsert = t => { const i = P.threads.findIndex(x => x.id === t.id); if (i >= 0) P.threads[i] = t; else P.threads.push(t); };
async function onStudyClick(ev) {
  const bx = $('#study').dataset.depth === 'quick' && !ev.target.closest('a, button:not(.sx-more), .sx-body, .st-note') && ev.target.closest('.st-b.sx');
  if (bx) return bx.classList.toggle('open');
  const on = ev.target.closest('[data-askon]');
  if (on) { Object.assign(P.ask, { on: on.dataset.askon, thread: '', quote: '' }); renderAsk(); return $('#askIn')?.focus(); }
  const pa = ev.target.closest('[data-para]');
  if (pa) { const b = P.explain[P.sec].blocks.find(x => x.id === pa.dataset.para); $$('.st-b').forEach(x => x.classList.toggle('on', x.dataset.b === b.id)); P.showSide('src'); return P.showParas(b.p, true); }
  const b = ev.target.closest('[data-st]');
  if (!b) return onFigClick(ev);
  if (b.dataset.st === 'move') return;
  const box = b.closest('[data-tid]'), t = box && P.threads.find(x => x.id === box.dataset.tid);
  switch (b.dataset.st) {
    case 'gen': return secDialog([P.sec]);
    case 'depth': return setDepth(b.dataset.k);
    case 'tex': await copyText(b.dataset.tex); return toast(L('已复制 LaTeX', 'LaTeX copied'));
    case 'genall': return secDialog(todo().map(s => s.id));
    case 'toggle': P.open[t.id] = !P.open[t.id]; return renderStudy();
    case 'reply': Object.assign(P.ask, { thread: t.id, on: '', quote: '' }); renderAsk(); return $('#askIn')?.focus();
    case 'off': return patchNote(t.id, { on: false });
    case 'on': return patchNote(t.id, { on: true });
    case 'copy': await copyText((t.quote ? `> ${t.quote}\n\n` : '') + t.turns.map(x => `Q: ${x.q}\n\n${answerPlain(x.a)}`).join('\n\n---\n\n')); return toast(L('已复制', 'Copied'));
    case 'copya': await copyText(answerPlain(t.turns[+b.dataset.turn].a)); return toast(L('已复制', 'Copied'));
    case 'redo': return redo(t);
    case 'next': Object.assign(P.ask, { thread: t.id, on: '', quote: '', draft: b.textContent }); return send();
    case 'del':
      if (!await ask(L('删除这段对话？讲解里的补充也会一起拿掉。', 'Delete this chat? Its note in the explanation goes too.'))) return;
      try { await api(qaBase() + encodeURIComponent(t.id), { method: 'DELETE' }); P.threads = P.threads.filter(x => x !== t); if (P.ask.thread === t.id) P.ask.thread = ''; renderStudy(); renderAsk(); paintRail(); } catch (e) { toast(e.message); }
  }
}
function onStudyChange(ev) { const s = ev.target.closest('[data-st="move"]'); if (s?.value) patchNote(s.closest('[data-tid]').dataset.tid, { at: s.value }); }
async function patchNote(tid, patch) {
  try { upsert(await api(qaBase() + encodeURIComponent(tid) + '/note', { method: 'PUT', json: patch })); renderStudy(); showNote(tid); } catch (e) { toast(e.message); }
}
function showNote(tid) {
  const el = $(`#study [data-tid="${CSS.escape(tid)}"]`); if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('fresh'); setTimeout(() => el.classList.remove('fresh'), 2400);
}

/* ================================================================ 底部的提问框（固定，不随讲解滚动） */
function renderAsk() {
  const el = $('#askBar'); if (!el || !P) return;
  const s = P.curSec(), a = P.ask, show = P.tab === 'study' && !!s;
  el.hidden = !show; if (!show) return;
  const focus = document.activeElement?.id, e = P.explain[P.sec];
  const t = a.thread && P.threads.find(x => x.id === a.thread), part = a.on && partsOf(e).find(([id]) => id === a.on);
  const chip = (label, text, k) => `<div class="qchip ${k}"><span><b>${label}</b> ${esc(text)}</span><button class="x" data-ask="clear" title="${L('去掉', 'Remove')}">${icon('x')}</button></div>`;
  const chips = !a.draft && !t && !a.quote && !a.on && !a.busy && !a.pending ? (e?.ask?.length ? e.ask : [L('这一节的重点是什么？', 'What matters most here?'), L('用更简单的话讲一遍', 'Explain it more simply'), L('为什么要这样设计？', 'Why is it designed this way?')]) : [];
  el.innerHTML = a.pending ? `<div class="qa-paste"><p>${L('提问已复制（带上了这一节的原文和讲解）。粘贴到网页版 AI，再把回答粘贴回来：', 'The question is copied along with this section. Paste it into a web AI, then paste the answer here:')}</p>
      <textarea id="askPaste" rows="4" placeholder="${L('把 AI 的完整回答粘贴到这里', 'Paste the AI’s full answer here')}">${esc(a.pending.text || '')}</textarea>
      <div class="row"><button class="btn sm ghost" data-ask="recopy">${icon('copy')}${L('再复制一次', 'Copy again')}</button><span class="spacer"></span><button class="btn sm" data-ask="cancel">${L('取消', 'Cancel')}</button><button class="btn sm primary" data-ask="savepaste">${L('放进讲解', 'Add it')}</button></div></div>`
    : `${t ? chip(L('接着问', 'Following up'), t.note?.title || t.turns[0].q, 'live') : a.quote ? chip(L('关于原文', 'About'), `“${a.quote.slice(0, 120)}”`, '') : part ? chip(L('关于', 'About'), part[1], 'live') : ''}
      ${chips.length ? `<div class="ask-sug">${chips.map(q => `<button data-ask="sug" data-q="${esc(q)}">${mdLine(q)}</button>`).join('')}</div>` : ''}
      ${waitingHTML(pendingAsks('paper', P.id).filter(x => x.json.sec === P.sec))}
      ${a.busy ? `<p class="ask-busy">${icon('spark')}${L('AI 正在回答，写好后会直接放进讲解里', 'Answering; it goes straight into the explanation')}<span class="spacer"></span>${a.busy.live?.stream ? `<button class="btn sm" data-ask="stop"><i class="sq"></i>${L('停止', 'Stop')}</button>` : ''}</p>` : ''}
      <div class="qa-box"><textarea id="askIn" rows="1" placeholder="${esc(a.quote ? L('问这段话，或直接发送让 AI 解释', 'Ask about it, or just send to have it explained') : L(`问“${secLabel(s)}”这一节`, `Ask about “${secLabel(s)}”`))}">${esc(a.draft)}</textarea>
        <button class="btn primary sm" data-ask="send" ${a.busy ? 'disabled' : ''} title="${L('发送 (Enter)；换行用 Shift+Enter', 'Send (Enter); Shift+Enter for a new line')}">${L('问', 'Ask')}</button></div>`;
  if (focus === 'askIn' || focus === 'askPaste') { const x = $('#' + focus); if (x) { x.focus(); x.setSelectionRange(x.value.length, x.value.length); } }
  grow();
}
function grow() { const x = $('#askIn'); if (x) { x.style.height = 'auto'; x.style.height = Math.min(x.scrollHeight, 140) + 'px'; } }
function setupAsk() {
  const el = $('#askBar');
  el.addEventListener('focusin', () => el.classList.add('near'));
  el.addEventListener('focusout', () => setTimeout(() => { if (!el.contains(document.activeElement) && !P?.ask.draft) el.classList.toggle('near', false); }, 250));      // 等推荐问题的点击先生效
  el.addEventListener('input', e => { if (e.target.id === 'askIn') { P.ask.draft = e.target.value; grow(); } if (e.target.id === 'askPaste') P.ask.pending.text = e.target.value; });
  el.addEventListener('keydown', e => { if (e.target.id === 'askIn' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-ask]'); if (!b) return;
    const a = P.ask;
    switch (b.dataset.ask) {
      case 'send': return send();
      case 'stop': return a.busy?.live && stop(a.busy.live);
      case 'sug': a.draft = b.dataset.q; return send();
      case 'clear': Object.assign(a, { quote: '', on: '', thread: '' }); renderAsk(); return $('#askIn')?.focus();
      case 'recopy': await copyText(a.pending.prompt); return toast(L('已复制', 'Copied'));
      case 'cancel': a.draft = a.pending.body.q; a.pending = null; return renderAsk();
      case 'savepaste': {
        const text = (a.pending.text || '').trim();
        if (!text) return toast(L('先把 AI 的回答粘贴进来', 'Paste the AI’s answer first'));
        try { const t = await api(qaBase() + 'save', { method: 'POST', json: { ...a.pending.body, text } }); a.pending = null; answered(t); } catch (er) { toast(er.message); }
      }
    }
  });
}
// 选中原文 → 问 AI
function pAskAbout(text, sec) {
  hidePop(); getSelection()?.removeAllRanges();
  if (sec && sec !== P.sec) P.goSec(sec, { keepScroll: true });
  Object.assign(P.ask, { quote: String(text || '').replace(/\s+/g, ' ').trim().slice(0, 3000), on: '', thread: '' });
  P.showTab('study'); P.showSide('ai'); renderAsk(); $('#askIn')?.focus();
}
function quoteOf() {
  const a = P.ask, part = a.on && partsOf(P.explain[P.sec]).find(([id]) => id === a.on);
  return a.quote || (part ? L(`讲解里的 [${a.on}] ${part[1]}`, `Part [${a.on}] of the explanation: ${part[1]}`) : '');
}
async function send() {
  const a = P.ask, id = P.id, q = a.draft.trim(), quote = quoteOf();
  if (a.busy) return toast(L('上一个问题还在回答中…', 'Still answering the last question…'));
  if (!q && !a.quote) { $('#askIn')?.focus(); return; }
  const body = { sec: P.sec, page: P.curSec().page, q, quote, ...(a.thread ? { thread: a.thread } : {}) };
  if (!P.settings) { try { P.settings = await api('settings'); } catch { P.settings = {}; } }
  if (isWeb()) {
    try { const r = await api(qaBase() + 'prompt', { method: 'POST', json: body }); await copyText(r.prompt); a.pending = { body, prompt: r.prompt, text: '' }; Object.assign(a, { draft: '', quote: '', on: '', thread: '' }); renderAsk(); $('#askPaste')?.focus(); }
    catch (e) { toast(e.message); }
    return;
  }
  const saved = { draft: a.draft, quote: a.quote, on: a.on, thread: a.thread };
  body.on = a.on;                                                          // 换台设备接着看时，还放在原来那一块下面
  a.busy = { q, sec: P.sec, on: a.on, thread: a.thread, at: Date.now() };
  if (a.thread) P.open[a.thread] = true;
  Object.assign(a, { draft: '', quote: '', on: '', thread: '' });
  renderAsk(); renderStudy();
  ($('#stWait') || (a.busy.thread && $(`#study [data-tid="${CSS.escape(a.busy.thread)}"] .st-chat-f`)))?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await run(body, saved);
}
function watch(job, resumed, back) {
  const id = P.id, over = () => { P.ask.busy = null; if (back) Object.assign(P.ask, back); renderAsk(); renderStudy(); };
  P.ask.busy.live = follow(job, {
    done: t => { if (P?.id !== id) return; P.ask.busy = null; answered(t); },
    fail: async (msg, stopped) => {
      if (P?.id !== id) return;
      over();
      if (!resumed) return toast(stopped ? L('已停止', 'Stopped') : msg, stopped ? undefined : { ms: 6000 });
      try { const r = await api(`qa/paper/${encodeURIComponent(id)}`); if (P?.id === id) { P.threads = r.threads || []; renderStudy(); paintRail(); } } catch {}
    },
  });
  renderAsk(); renderStudy();
}
// 打开论文时有一个回答正在写（刷新了页面，或者是别的设备问的）：接着看
function resumeAsk(list) {
  const j = list?.[list.length - 1]; if (!j?.body?.sec || P.ask.busy) return;
  const b = j.body;
  P.ask.busy = { q: b.q || '', sec: b.sec, on: b.on || '', thread: b.thread || '', redo: b.redo, at: Date.now() };
  if (b.thread) P.open[b.thread] = true;
  watch(j, true);
}
async function redo(t) {
  if (P.ask.busy) return toast(L('上一个问题还在回答中…', 'Still answering the last question…'));
  P.ask.busy = { q: '', sec: t.sec, on: '', thread: t.id, redo: true, at: Date.now() };
  renderAsk(); renderStudy();
  $(`#study [data-tid="${CSS.escape(t.id)}"] .alive`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await run({ thread: t.id, sec: t.sec, page: t.page, redo: true }, null);
}
async function run(body, saved) {
  const id = P.id;
  const fail = msg => { if (P?.id !== id) return; P.ask.busy = null; if (saved) Object.assign(P.ask, saved); renderAsk(); renderStudy(); toast(msg); };
  try {
    const job = await api(qaBase() + 'run', { method: 'POST', json: body });
    if (job.queued) { if (P?.id === id) { P.ask.busy = null; renderAsk(); renderStudy(); } return toast(L('记下了，连上电脑后自动提问', 'Saved. It will be asked once the computer is reachable'), { ms: 4000 }); }
    if (P?.id === id) watch(job, false, saved);
  } catch (e) { fail(e.message); }
}
function answered(t) {
  upsert(t); P.open[t.id] = true;
  paintRail(); renderAsk();
  if (t.sec !== P.sec) return toast(L(`回答好了：${t.note?.title || t.turns[0].q}`, `Answered: ${t.note?.title || t.turns[0].q}`), { label: L('去看', 'Show'), ms: 8000, fn: () => { P.goSec(t.sec); showNote(t.id); } });
  renderStudy(); showNote(t.id);
}

/* ================================================================ 生成讲解 */
function watchSections(job) {
  P.secJob = job;
  const id = P.id, bar = () => {
    const el = $('#jobbar'), j = P.secJob; if (!el) return;
    el.innerHTML = j?.status === 'running' ? `<div class="jobbar">${icon('spark')}<span>${L(`正在讲解 ${j.done} / ${j.total} 节，写好一节放一节`, `Explaining ${j.done} / ${j.total}; each appears as it is done`)}</span><span class="spacer"></span><button class="btn sm ghost" id="secStop">${L('停止', 'Stop')}</button></div>` : '';
    if ($('#secStop')) $('#secStop').onclick = () => api('jobs/' + job.id, { method: 'DELETE' }).catch(() => {});
  };
  bar(); paintRail(); if (P.tab === 'study') renderStudy();
  let had = 0;
  P.stopSecPoll?.();
  P.stopSecPoll = pollJob(job.id, async j => {
    if (P?.id !== id) return;
    j = { ...P.secJob, ...j }; P.secJob = j;
    if (j.finished.length !== had) {
      had = j.finished.length;
      const fresh = j.finished.includes(P.sec) && !P.explain[P.sec];
      try { P.explain = (await api(base())).explain; } catch {}
      if (P?.id !== id) return;
      if (fresh || j.finished.includes(P.sec)) { P.paintBlocks(); if (P.tab === 'study') renderStudy(); renderAsk(); }
    }
    bar(); paintRail();
    if (j.status === 'running') return;
    if (P.tab === 'study') renderStudy();
    if (j.status === 'error') toast(srvMsg(j.message), { ms: 6000 });
    else if (j.errors.length) toast(L(`写好了 ${j.finished.length} 节，${j.errors.length} 节没成功，可以再点一次`, `${j.finished.length} done, ${j.errors.length} failed; try those again`), { ms: 6000 });
    else if (j.total > 1) toast(L('讲解都写好了', 'All sections are explained'));
  }, 2000);
}
async function secDialog(ids) {
  try { P.settings = await api('settings'); } catch {}
  const run = async list => { const job = await api(base() + '/run', { method: 'POST', json: { secs: list } }); P.showTab('study'); watchSections(job); };
  if (!isWeb() && ids.length === 1) { try { return await run(ids); } catch (e) { return toast(e.message); } }
  const dlg = $('#dlg'), sel = new Set(ids), auto = !isWeb();
  let chat = savedChat();
  const rows = P.secs.map(s => `<label class="pr-d"><input type="checkbox" data-s="${esc(s.id)}" ${sel.has(s.id) ? 'checked' : ''}><span style="${s.level > 1 ? 'padding-left:14px' : ''}">${esc(secLabel(s))}</span><small>${P.explain[s.id] ? L('已有讲解', 'Explained') : L(`${s.words} 词`, `${s.words} words`)}</small></label>`).join('');
  dlg.innerHTML = `<form method="dialog" class="wiz studio">
    <div class="dlg-head"><div><h2>${L('分段讲解', 'Explain by section')}</h2><p class="sub">${auto ? L(`${engineName()} 会一节一节写，写好一节就能看一节。`, `${engineName()} writes one section at a time; you can read each as soon as it is done.`) : L('复制提示词给网页版 AI，再把回复粘贴回来。一次选 1–3 节，回复不容易中断。有公式的小节，把论文 PDF 也一起发过去，公式会更准。', 'Copy the prompt into a web AI and paste the reply back. One to three sections at a time works best. For sections with equations, attach the paper PDF too.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      ${ids.length === 1 && !auto ? `<details><summary class="muted small">${L('这一节：', 'This section: ')}${esc(secLabel(P.secs.find(s => s.id === ids[0])))} · ${L('换别的小节', 'choose others')}</summary><div class="sec-pick">${rows}</div></details>` : `<div class="sec-pick">${rows}</div>`}
      ${auto ? '' : `<ol class="steps">
        <li><div class="st-h"><b>${L('复制提示词，粘贴到网页版 AI', 'Copy the prompt into a web AI')}</b></div><div class="row"><button class="btn primary" type="button" id="sCopy">${icon('copy')}${L('复制提示词', 'Copy prompt')}</button><span class="chats">${L('打开', 'Open')} ${chatLinks(chat)}</span></div></li>
        <li><div class="st-h"><b>${L('把完整回复粘贴到这里', 'Paste the full reply here')}</b></div><textarea id="sText" spellcheck="false" placeholder="${L('点 AI 回复下方的“复制”按钮，然后在这里粘贴', 'Click “Copy” under the AI reply, then paste here')}"></textarea></li></ol>`}
      <div class="test-msg" id="sMsg"></div></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" value="cancel">${L('关闭', 'Close')}</button>
      ${auto ? `<button class="btn primary" type="button" id="sRun">${icon('spark')}<span></span></button>` : `<button class="btn primary" type="button" id="sSave" disabled>${L('保存讲解', 'Save')}</button>`}</div></form>`;
  const msg = (cls, t) => { const m = $('#sMsg'); m.className = 'test-msg ' + cls; m.textContent = t; };
  const paint = () => { const b = $('#sRun'); if (b) { b.disabled = !sel.size; $('span', b).textContent = L(`讲解 ${sel.size} 节`, `Explain ${sel.size}`); } };
  const list = () => P.secs.map(s => s.id).filter(id => sel.has(id));
  $$('[data-s]', dlg).forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.s) : sel.delete(c.dataset.s); paint(); });
  wireChats(dlg, n => { chat = n; });
  if (auto) $('#sRun').onclick = async () => { try { await run(list()); dlg.close(); } catch (e) { msg('bad', e.message); } };
  else {
    $('#sCopy').onclick = async () => { try { const r = await api(base() + '/prompt', { method: 'POST', json: { secs: list() } }); await copyText(r.prompt); msg('ok', L(`已复制（${r.prompt.length.toLocaleString()} 字）。去 ${chat} 粘贴发送。`, `Copied (${r.prompt.length.toLocaleString()} characters). Paste it into ${chat}.`)); } catch (e) { msg('bad', e.message); } };
    $('#sText').oninput = () => { $('#sSave').disabled = !$('#sText').value.trim(); };
    $('#sSave').onclick = async () => {
      try {
        const r = await api(base() + '/save', { method: 'POST', json: { secs: list(), text: $('#sText').value, by: chat } });
        P.explain = r.explain; P.paintBlocks(); paintRail(); P.showTab('study');
        const left = list().filter(id => !r.saved.includes(id));
        if (!left.length) { dlg.close(); return toast(L(`已保存 ${r.saved.length} 节讲解`, `Saved ${pl(r.saved.length, 'section')}`)); }
        $('#sText').value = ''; msg('ok', L(`已保存 ${r.saved.length} 节，还差：${left.map(id => secLabel(P.secs.find(s => s.id === id))).join('、')}。对 AI 说“继续”，再粘贴一次。`, `Saved ${r.saved.length}. Still missing: ${left.map(id => secLabel(P.secs.find(s => s.id === id))).join(', ')}. Say “continue” and paste again.`));
      } catch (e) { msg('bad', e.message); }
    };
  }
  paint(); dlg.showModal();
}

export { onStudyChange, onStudyClick, paintRail, pAskAbout, renderAsk, renderStudy, resumeAsk, secDialog, secLabel, setupAsk, studySync, watchSections };
