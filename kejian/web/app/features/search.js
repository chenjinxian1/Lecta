/* 全站搜索：Ctrl+K（Mac 是 ⌘K）、侧栏顶上的搜索框、手机首页的放大镜都打开这里。
   课程、课件、每一页的原文和讲解、题目、单词、论文、冲刺概念一起找，在服务器上查（GET search） */
import { api } from '../core/api.js';
import { L } from '../core/i18n.js';
import { $, $$, esc, icon, store } from '../core/util.js';

const KIND = () => ({ course: [L('课程', 'Courses'), 'folder'], deck: [L('课件', 'Decks'), 'book'], concept: [L('冲刺概念', 'Sprint concepts'), 'spark'], word: [L('单词', 'Words'), 'cards'],
  page: [L('课件里的页', 'Slides'), 'image'], question: [L('题目', 'Questions'), 'check'], paper: [L('论文', 'Papers'), 'paper'] });
const KEYS = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
let S = null;                              // 打开时：{ q, only, groups, at, seq }

const words = q => q.trim().split(/\s+/).filter(Boolean);
function hit(text, q) {
  const ws = words(q).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); if (!ws.length) return esc(text);
  return String(text || '').split(new RegExp(`(${ws.join('|')})`, 'ig')).map((s, i) => (i % 2 ? `<mark>${esc(s)}</mark>` : esc(s))).join('');
}
function where(kind, x) {                  // 标题下面那行小字：在哪里找到的
  const at = kind === 'page' ? L(`第 ${x.page} 页`, `p. ${x.page}`) : kind === 'question' ? L(`第 ${x.n} 题`, `Q${x.n}`) : kind === 'concept' && x.ch ? L(`第 ${x.ch} 章`, `Ch. ${x.ch}`) : '';
  return [at, kind === 'concept' ? '' : x.sub].filter(Boolean).map(esc).join(L('，', ', '));
}
function rowHTML(kind, x, i) {
  const pic = x.thumb ? `<span class="fd-pic" style="background-image:url('${esc(x.thumb)}')"></span>`
    : `<span class="fd-ic" ${x.color ? `style="color:${esc(x.color)}"` : ''}>${icon(KIND()[kind][1])}</span>`;
  const sub = where(kind, x), h = x.hit && x.hit !== x.title ? hit(x.hit, S.q) : '';
  return `<a class="fd-i" role="option" id="fd-${i}" href="${esc(x.href)}" aria-selected="${i === S.at}" tabindex="-1">${pic}
    <span class="fd-t"><b>${hit(x.title, S.q)}</b>${h ? `<span>${h}</span>` : ''}${sub ? `<small>${sub}</small>` : ''}</span></a>`;
}
function paint() {
  const el = $('#fdList'); if (!el) return;
  if (!S.q.trim()) {
    const old = store.get('finds', []);
    el.innerHTML = old.length ? `<p class="fd-h">${L('最近搜过', 'Recent')}</p><div class="fd-old">${old.map(q => `<button type="button" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`
      : `<p class="fd-none">${L('搜课件里的一句话、一个术语、一道题，中文英文都可以。', 'Search for a sentence on a slide, a term or a question, in English or Chinese.')}</p>`;
    return;
  }
  if (S.err) { el.innerHTML = `<p class="fd-none">${esc(S.err)}</p>`; return; }
  if (!S.groups) return;
  if (!S.groups.length) { el.innerHTML = `<p class="fd-none">${words(S.q).length > 1 ? L('没有找到。几个词要同时出现才算，试试少写一个。', 'Nothing found. Every word has to appear; try fewer words.') : L('没有找到。换个说法，或者试试英文原词。', 'Nothing found. Try another word.')}</p>`; return; }
  let i = 0;
  const K = KIND();
  el.innerHTML = (S.only ? `<button type="button" class="fd-back" data-all>${icon('left')}${L('全部结果', 'All results')}</button>` : '') +
    S.groups.filter(g => K[g.kind]).map(g => `<div role="group" aria-label="${K[g.kind][0]}"><p class="fd-h">${K[g.kind][0]}<span>${g.total}</span></p>${g.items.map(x => rowHTML(g.kind, x, i++)).join('')}
      ${!S.only && g.total > g.items.length ? `<button type="button" class="fd-more" data-only="${g.kind}">${L(`再看 ${g.total - g.items.length} 条`, `${g.total - g.items.length} more`)}</button>` : S.only && g.total > g.items.length ? `<p class="fd-none">${L(`只显示前 ${g.items.length} 条，多写一个词可以缩小范围。`, `Showing the first ${g.items.length}. Add a word to narrow it down.`)}</p>` : ''}</div>`).join('');
  mark(0);
}
function mark(i) {
  const list = $$('.fd-i', $('#fdList')); if (!list.length) return $('#fdQ').removeAttribute('aria-activedescendant');
  S.at = (i + list.length) % list.length;
  list.forEach((a, k) => a.setAttribute('aria-selected', k === S.at));
  $('#fdQ').setAttribute('aria-activedescendant', 'fd-' + S.at);
  if (i) list[S.at].scrollIntoView({ block: 'nearest' }); else $('#fdList').scrollTop = 0;
}
let wait = 0;
function look(now) {
  clearTimeout(wait);
  if (!S.q.trim()) { S.groups = null; S.err = ''; return paint(); }
  wait = setTimeout(async () => {
    const me = S, seq = ++S.seq;
    let r, err = '';
    try { r = await api(`search?q=${encodeURIComponent(S.q.trim())}&limit=${S.only ? 50 : 5}`); }
    catch (e) { err = e.status === 404 ? L('电脑上运行的还是旧版本的 Lecta，关掉再打开就能搜索了。', 'The computer is still running an older Lecta. Close it and open it again to search.') : e.message; }
    if (S !== me || seq !== me.seq) return;          // 已经关掉，或者又打了新的字
    S.err = err; S.groups = r ? r.groups.filter(g => !S.only || g.kind === S.only) : null; paint();
  }, now ? 0 : 140);
}
function openSearch(q) {
  let d = $('#find');
  if (!d) {
    d = Object.assign(document.createElement('dialog'), { id: 'find', className: 'find' });
    d.setAttribute('aria-label', L('搜索', 'Search')); document.body.append(d);
  }
  if (d.open) return $('#fdQ').select();
  S = { q: typeof q === 'string' ? q : S?.last || '', only: '', groups: null, at: 0, seq: 0, err: '' };
  d.innerHTML = `<div class="fd-top">${icon('search')}<input type="search" id="fdQ" role="combobox" aria-expanded="true" aria-controls="fdList" aria-autocomplete="list" autocomplete="off" spellcheck="false" enterkeyhint="search"
      placeholder="${L('搜课件、讲解、题目、单词…', 'Search slides, notes, questions, words…')}" aria-label="${L('搜索', 'Search')}" value="${esc(S.q)}"><button type="button" class="btn sm ghost" data-close>${L('关闭', 'Close')}</button></div>
    <div class="fd-list" id="fdList" role="listbox" aria-label="${L('搜索结果', 'Results')}"></div>
    <p class="fd-foot"><span><kbd>↑</kbd><kbd>↓</kbd> ${L('选择', 'move')}</span><span><kbd>Enter</kbd> ${L('打开', 'open')}</span><span><kbd>Esc</kbd> ${L('关闭', 'close')}</span></p>`;
  const input = $('#fdQ');
  input.oninput = () => { S.q = input.value; S.only = ''; look(); };
  input.onkeydown = e => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark(S.at + (e.key === 'ArrowDown' ? 1 : -1)); }
    else if (e.key === 'Enter') { e.preventDefault(); $$('.fd-i', d)[S.at]?.click(); }
  };
  d.onclick = e => {
    const b = e.target.closest('button, a');
    if (!b) { if (e.target === d) d.close(); return; }
    if (b.dataset.close !== undefined) return d.close();
    if (b.dataset.q !== undefined) { S.q = input.value = b.dataset.q; input.focus(); return look(true); }
    if (b.dataset.only) { S.only = b.dataset.only; input.focus(); return look(true); }
    if (b.dataset.all !== undefined) { S.only = ''; input.focus(); return look(true); }
    if (b.classList.contains('fd-i')) {
      const q0 = S.q.trim(); store.set('finds', [q0, ...store.get('finds', []).filter(x => x !== q0)].slice(0, 8));
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) d.close();
    }
  };
  d.onclose = () => { S = { last: S.q }; };
  d.showModal(); input.focus(); input.select();
  paint(); look(true);
}
document.addEventListener('keydown', e => {
  const go = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k';
  if (!go || $('dialog[open]:not(#find)')) return;
  e.preventDefault(); openSearch();
});

document.addEventListener('click', e => { if (e.target.closest('[data-find]')) openSearch(); });      // 页面上任何带 data-find 的按钮

export { KEYS, openSearch };
