/* 下拉菜单：<div class="mwrap"><button data-menu>…</button><div class="menu-pop" hidden>…</div></div>
   写成这个样子就能用：点按钮开合，点别处或按 Esc 关掉，↑↓ 在菜单项之间移动 */
import { $$, esc, icon } from '../core/util.js';

const open = () => $$('.menu-pop:not([hidden])');
function set(pop, on) { pop.hidden = !on; pop.previousElementSibling?.setAttribute('aria-expanded', on); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-menu]'), mine = b?.nextElementSibling;
  open().forEach(p => { if (p !== mine) set(p, false); });            // 点了菜单里的某一项，也会在它自己的处理之后收起来
  if (mine) { set(mine, mine.hidden); if (!mine.hidden && e.detail === 0) mine.querySelector('button, a')?.focus(); }
});
document.addEventListener('keydown', e => {
  const p = open()[0]; if (!p) return;
  if (e.key === 'Escape') { e.stopPropagation(); set(p, false); return p.previousElementSibling?.focus(); }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const items = $$('button, a', p), i = items.indexOf(document.activeElement);
  items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
}, true);

/* items: [{ id | data, icon, label, sub }]；btn 是按钮里的 HTML，cls 是按钮的样式 */
function menuHTML(btn, items, { cls = 'btn', title = '' } = {}) {
  return `<div class="mwrap"><button class="${cls}" data-menu aria-haspopup="true" aria-expanded="false" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''}>${btn}</button>
    <div class="menu-pop" hidden>${items.filter(Boolean).map(x => `<button type="button" ${x.id ? `id="${x.id}"` : ''} ${x.data || ''}>${icon(x.icon)}<span>${x.label}${x.sub ? `<small>${x.sub}</small>` : ''}</span></button>`).join('')}</div></div>`;
}

export { menuHTML };
