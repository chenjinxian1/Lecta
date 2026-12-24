/* 讲解里的补充：把一轮回答原样并进来（文字、列表、表格、公式、示意图、代码都保留），以后还能改、能删。
   数据在讲解的 add 里（见 library.clean_adds）；显示用和回答同一套排版（components/answer.js）。 */
import { answerHTML, answerPlain, pieces, tableCells, tableText } from '../components/answer.js';
import { api, toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { calm, replay } from '../core/motion.js';
import { R, emit } from '../core/state.js';
import { $, $$, esc, icon } from '../core/util.js';

const addsOf = note => (Array.isArray(note?.add) ? note.add : []).filter(a => a?.md);
const noteEmpty = d => !d?.s && !d?.x && !d?.e && !d?.tip && !(d?.p || []).length && !(d?.k || []).length;
// 这一轮回答并到了哪一条（重新回答过的不算：内容已经不一样了）
const addFrom = (note, tid, i, at) => addsOf(note).find(a => a.src?.t === tid && a.src.i === i && Math.abs((a.src.at || 0) - (at || 0)) < 1);

function addsHTML(note, pos, { readonly = false } = {}) {
  const list = addsOf(note).filter(a => (a.pos || 'p') === pos);
  if (!list.length) return '';
  const act = (k, t, i) => `<button class="ibtn" data-add="${k}" title="${t}" aria-label="${t}">${icon(i)}</button>`;
  return `<section class="adds"><h2>${L('补充', 'Added from your questions')}</h2>${list.map(a => `<article class="nadd" data-aid="${esc(a.id)}">
    <header>${a.h ? `<h3>${esc(a.h)}</h3>` : '<span class="spacer"></span>'}${readonly ? '' : `<span class="acts">${a.src?.t ? act('src', L('看原来的问答', 'Show the original answer'), 'spark') : ''}${act('edit', L('修改这条补充', 'Edit this addition'), 'edit')}${act('del', L('从讲解里移走', 'Remove from the notes'), 'trash')}</span>`}</header>
    <div class="md">${answerHTML(a.md, a.id)}</div></article>`).join('')}</section>`;
}
function showAdd(aid) {
  const el = $(`#notes [data-aid="${CSS.escape(aid)}"]`); if (!el) return;
  el.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: el.offsetHeight > innerHeight * .6 ? 'start' : 'center' });
  replay(el, 'flash');
}

/* ---------- 挑选和修改的窗口：看到的就是并入以后的样子 ---------- */
const TEXT = new Set(['md', 'quote', 'h']);
const POS = () => [['p', L('要点后面', 'After the key points')], ['x', L('难点讲解和例子后面', 'After the explanation and example')], ['end', L('这页讲解的最后', 'At the end of the notes')]];
const bare = s => String(s || '').replace(/\*\*|`/g, '').trim();
function titleFor(q, list) {
  if (list[0]?.k === 'h' && list.length > 1) return bare(list.shift().t);
  const fig = list.find(x => x.k === 'svg' && x.t);
  if (fig && /画|示意图|diagram|draw/i.test(q)) return bare(fig.t);
  return String(q || '').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/[？?。.！!]+$/, '');
}
// 改字时不用看见的记号先去掉，存的时候加回来
const raw = x => x.k === 'h' ? x.src.replace(/^\s*#+\s*/, '') : x.k === 'quote' ? x.src.replace(/^\s*>\s?/gm, '') : x.src;
const back = (x, v) => !v.trim() ? '' : x.k === 'h' ? '### ' + v.replace(/\s*\n\s*/g, ' ').trim() : x.k === 'quote' ? v.trim().replace(/^/gm, '> ') : v.trim();

/* o: { head, title, md, rest（原来的整个回答：没留下的块也列出来）, pos, tip（能不能并到考点提示）, save({title, md, pos}) } */
function addDialog(o) {
  const dlg = $('#dlg'), list = pieces(o.md);
  const title = o.title ?? titleFor(o.q, list);
  const items = list.map(x => ({ ...x, on: true }));
  if (o.rest) {                                           // 重新挑选：现在的内容（改过的字也在）勾着，原回答里没留下的按原来的位置列出来
    const all = pieces(o.rest); if (all[0]?.k === 'h' && all.length > 1) all.shift();
    let at = 0;
    for (const x of all) { const i = items.findIndex(y => y.on && y.src === x.src); if (i >= 0) at = i + 1; else items.splice(at++, 0, { ...x, on: false }); }
  }
  let open = null;                                        // 正在改的那一块
  const no = L('留下这一块', 'Keep this part');
  dlg.innerHTML = `<form method="dialog" class="wiz mg">
    <div class="dlg-head"><div><h2>${o.head}</h2><p class="sub">${L('下面就是并入以后的样子。不要的点一下去掉，铅笔可以改字。', 'This is how it will look. Click a part to leave it out; use the pencil to edit.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <input id="mgTitle" class="mg-title" maxlength="120" value="${esc(title)}" placeholder="${L('给这条补充起个标题（可以不写）', 'Title (optional)')}" aria-label="${L('标题', 'Title')}" autocomplete="off">
      <div class="mg-list" id="mgList"></div>
      <button type="button" class="btn sm ghost mg-more" data-mg="new">${icon('plus')}${L('加一段自己的话', 'Add a note of your own')}</button>
    </div>
    <div class="dlg-foot"><label class="mg-pos"><span>${L('放在', 'Place')}</span><select id="mgTo">${[...POS(), ...(o.tip ? [['tip', L('考点提示里（只放文字）', 'In the exam tip (text only)')]] : [])].map(([k, n]) => `<option value="${k}" ${k === (o.pos || 'p') ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" type="button" id="mgSave">${icon('check')}<span></span></button></div></form>`;
  const form = $('form', dlg), box = $('#mgList'), to = $('#mgTo'), save = $('#mgSave');
  const tip = () => to.value === 'tip', fits = x => !tip() || TEXT.has(x.k), kept = () => items.filter(x => x.on && x.src.trim() && fits(x));
  const editor = x => x.k === 'table'
    ? `<div class="mg-grid"><table>${tableCells(x.src).map((r, i) => `<tr>${r.map(c => `<${i ? 'td' : 'th'} contenteditable="true" spellcheck="false">${esc(c)}</${i ? 'td' : 'th'}>`).join('')}<td class="mg-x">${i ? `<button type="button" class="ibtn" data-mg="row" title="${L('删掉这一行', 'Delete this row')}" aria-label="${L('删掉这一行', 'Delete this row')}">${icon('x')}</button>` : ''}</td></tr>`).join('')}</table></div>`
    : `<textarea spellcheck="false" aria-label="${L('内容', 'Text')}">${esc(raw(x))}</textarea>${x.k === 'md' ? `<small>${L('“- ” 开头是列表，**两边加星号**是加粗，$…$ 是公式', '“- ” starts a list item, **stars** make bold, $…$ is a formula')}</small>` : ''}`;
  const row = (x, i) => {
    const ok = fits(x), on = x.on && ok, edit = open === x, can = x.k !== 'svg';
    return `<div class="mg-b ${on ? 'on' : ''} ${edit ? 'edit' : ''} ${ok ? '' : 'no'}" data-i="${i}">
      <button type="button" class="mg-ck" role="checkbox" aria-checked="${on}" aria-label="${no}" data-mg="pick" ${ok ? '' : 'disabled'}>${icon('check')}</button>
      <div class="mg-c md">${edit ? editor(x) : answerHTML(x.src, 'mg' + i)}</div>
      ${can ? `<button type="button" class="ibtn mg-ed" data-mg="edit" title="${edit ? L('改好了', 'Done') : L('改字', 'Edit')}" aria-label="${edit ? L('改好了', 'Done') : L('改字', 'Edit')}">${icon(edit ? 'check' : 'edit')}</button>` : '<span class="mg-ed"></span>'}</div>`;
  };
  const count = () => { const n = kept().length; $('span', save).textContent = n < items.length && n ? L(`${o.verb}（${n} 块）`, `${o.verb} (${n})`) : o.verb; save.disabled = !n; };
  const grow = t => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
  const paint = () => {
    const y = box.parentElement.scrollTop;
    box.innerHTML = items.map(row).join('');
    box.parentElement.scrollTop = y;
    const t = $('textarea', box); if (t) { grow(t); t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); }
    $('#mgTitle').hidden = tip();
    count();
  };
  const done = () => { if (open && !open.src.trim()) items.splice(items.indexOf(open), 1); open = null; };
  const readGrid = () => { open.src = tableText($$('tr', box.querySelector('.mg-grid')).map(r => $$('[contenteditable]', r).map(c => c.textContent.replace(/\s+/g, ' ').trim()))); };
  // 窗口里点页码、点图都只是挑选，不跳走也不放大
  form.addEventListener('click', e => {
    const b = e.target.closest('.mg-b'), k = e.target.closest('[data-mg]')?.dataset.mg, x = b && items[+b.dataset.i];
    if (!b && !k) return;
    e.stopPropagation();
    if (k === 'new') { done(); open = { k: 'md', src: '', on: true }; items.push(open); paint(); return $('textarea', box)?.scrollIntoView({ block: 'nearest' }); }
    if (k === 'row') { e.target.closest('tr').remove(); readGrid(); return count(); }
    if (k === 'edit') { const same = open === x; done(); if (!same) { open = x; x.on = true; } return paint(); }
    if (x === open && k !== 'pick' || !fits(x) || String(getSelection() || '').trim()) return;
    x.on = !x.on;
    b.classList.toggle('on', x.on); $('.mg-ck', b).setAttribute('aria-checked', x.on);
    count();
  });
  box.addEventListener('input', e => {
    if (!open) return;
    if (e.target.matches('textarea')) { open.src = back(open, e.target.value); grow(e.target); } else readGrid();
    count();
  });
  box.addEventListener('paste', e => { if (!e.target.closest('[contenteditable]')) return; e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' ')); });
  form.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input, [contenteditable]')) e.preventDefault(); });
  to.onchange = () => { done(); paint(); };
  save.onclick = async () => {
    const md = kept().map(x => x.src.trim()).join('\n\n');
    save.disabled = true;
    try { await o.save({ title: $('#mgTitle').value.trim(), md: tip() ? answerPlain(md, { diagrams: false }) : md, pos: to.value }); dlg.close(); o.after?.(); }
    catch (e) { toast(e.message, { ms: 5000 }); save.disabled = false; }
  };
  paint();
  dlg.showModal();
  box.parentElement.scrollTop = 0;
  save.focus({ preventScroll: true });
}

/* ---------- 改、移走 ---------- */
const putNote = (n, note) => { if (note) R.notes[n] = note; else delete R.notes[n]; if (R.cur === n) emit('notes'); emit('strip'); };
function addAct(k, aid) {
  const id = R.id, n = R.cur, all = addsOf(R.notes[n]), i = all.findIndex(a => a.id === aid), a = all[i]; if (!a) return;
  const url = `decks/${encodeURIComponent(id)}/notes/${n}/add/${encodeURIComponent(aid)}`;
  const put = async json => { const r = await api(url, { method: 'PUT', json }); if (R?.id === id) putNote(n, r.note); };
  if (k === 'edit') return addDialog({ head: L('修改补充', 'Edit this addition'), verb: L('保存', 'Save'), title: a.h || '', md: a.md, pos: a.pos, save: v => put({ h: v.title, md: v.md, pos: v.pos }), after: () => showAdd(aid) });
  if (k === 'del') return api(url, { method: 'DELETE' }).then(r => {
    if (R?.id === id) putNote(n, r.note);
    toast(L('已从讲解里移走', 'Removed from the notes'), { label: L('撤销', 'Undo'), ms: 8000, fn: () => put({ ...a, index: i }).then(() => showAdd(aid)).catch(e => toast(e.message)) });
  }).catch(e => toast(e.message));
}
document.addEventListener('click', e => {
  const b = e.target.closest('#notes [data-add]'); if (b && b.dataset.add !== 'src') addAct(b.dataset.add, b.closest('[data-aid]').dataset.aid);
});

export { addDialog, addFrom, addsHTML, addsOf, noteEmpty, putNote, showAdd };
