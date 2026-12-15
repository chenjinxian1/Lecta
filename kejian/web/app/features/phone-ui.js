/* 手机界面：底部标签栏、离线提示条、阅读器的底部工具条 / 页面总览 / 放大查看 */
import { L } from '../core/i18n.js';
import { canOffline, isOffline, linked, onOffline } from '../core/offline.js';
import { toggleTheme } from '../core/prefs.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { VSTAT } from './vocab-data.js';

const MQ = matchMedia('(max-width: 640px), (max-height: 500px) and (pointer: coarse)');
const isPhone = () => MQ.matches;
const paintMode = () => document.documentElement.classList.toggle('phone', MQ.matches);
paintMode();
let onFlip = () => {};
MQ.addEventListener('change', () => { paintMode(); onFlip(); });
const setFlip = fn => { onFlip = fn; };      // 旋转 / 改窗口大小，跨过手机和电脑界面时重画

function tabbarHTML(active) {
  const due = VSTAT?.due || 0;
  const a = (k, href, ic, label, extra = '') => `<a href="${href}" class="${active === k ? 'on' : ''}" ${active === k ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span>${extra}</a>`;
  return `<nav class="tabbar" aria-label="${L('主导航', 'Main')}">${a('home', '#/', 'book', L('课程', 'Courses'))}${a('quizzes', '#/quizzes', 'check', L('题库', 'Quizzes'))}${a('vocab', '#/vocab', 'cards', L('单词', 'Words'), due ? `<em>${due > 99 ? '99+' : due}</em>` : '')}${a('papers', '#/papers', 'paper', L('论文', 'Papers'))}${a('me', '#/me', 'gear', L('我的', 'Me'))}</nav>`;
}

/* 提示条：只有“必须连着电脑”的 http 地址才需要说连不上。装到手机上的不打扰，同步情况在“我的”里 */
function paintNet() {
  if (!linked()) return;
  let el = $('#netbar');
  if (canOffline() || !isOffline()) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'netbar'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = L('连不上电脑', 'Cannot reach the computer');
}
onOffline(paintNet);
addEventListener('error', e => { if (e.target.matches?.('.cc-cover img')) e.target.classList.add('gone'); }, true);

/* ---------------------------------------------------------------- 底部弹出的菜单 */
function sheet(title, items) {
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog" class="psheet"><h2>${esc(title)}</h2>${items.filter(Boolean).map((x, i) => x.step ? `<div class="ps-row">${icon(x.icon)}<span>${esc(x.label)}</span><button type="button" data-dec="${i}" aria-label="${L('小一点', 'Smaller')}">A−</button><output>${x.val()}</output><button type="button" data-inc="${i}" aria-label="${L('大一点', 'Larger')}">A+</button></div>` : `<button type="button" data-i="${i}" class="${x.on ? 'on' : ''}">${icon(x.icon)}<span>${esc(x.label)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.on ? icon('check') : ''}</button>`).join('')}<button value="cancel" class="psheet-x">${L('关闭', 'Close')}</button></form>`;
  const list = items.filter(Boolean);
  $$('[data-i]', dlg).forEach(b => b.onclick = e => { dlg.close(); list[+b.dataset.i].fn(e); });
  $$('[data-dec], [data-inc]', dlg).forEach(b => b.onclick = () => { const x = list[+(b.dataset.dec ?? b.dataset.inc)]; x.step(b.dataset.dec ? -1 : 1); $('output', b.parentElement).textContent = x.val(); });
  dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
  dlg.addEventListener('close', () => { dlg.onclick = null; }, { once: true });
  dlg.showModal();
}
const SIZES = [.9, 1, 1.12, 1.25, 1.4];
function sizeBy(d) { const v = SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(store.get('noteSize', 1)) + d))]; store.set('noteSize', v); document.documentElement.style.setProperty('--note-zoom', v); }
const sizeItem = () => ({ icon: 'edit', label: L('讲解字号', 'Notes text'), val: () => `${Math.round(store.get('noteSize', 1) * 100)}%`, step: sizeBy });
const themeItem = () => ({ icon: 'moon', label: L('深色 / 浅色', 'Dark / light'), fn: e => toggleTheme(e) });
const commonItems = () => [sizeItem(), themeItem()];

/* ---------------------------------------------------------------- 页面总览：缩略图铺成网格 */
function pagesSheet(on = !document.body.classList.contains('pages-open')) {
  document.body.classList.toggle('pages-open', on);
  if (on) requestAnimationFrame(() => $('#strip .on')?.scrollIntoView({ block: 'center' }));
}

/* ---------------------------------------------------------------- 放大看幻灯片：全屏，双指缩放，双击放大 */
function setupZoom(stage, slide, step) {
  let z = 1, start = null, lastTap = 0, tapTimer = 0;
  const open = () => stage.classList.contains('zoomed');
  const base = () => { const ar = +getComputedStyle(slide).getPropertyValue('--ar') || 1.78; return Math.min(innerWidth, innerHeight * ar); };
  const size = (v, cx = innerWidth / 2, cy = innerHeight / 2) => {
    const r = slide.getBoundingClientRect(), fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
    z = Math.max(1, Math.min(5, v)); slide.style.width = base() * z + 'px';
    const q = slide.getBoundingClientRect(); stage.scrollLeft += q.left + fx * q.width - cx; stage.scrollTop += q.top + fy * q.height - cy;
  };
  const toggle = on => {
    stage.classList.toggle('zoomed', on); document.body.classList.toggle('zoom-open', on); z = 1;
    if (on) { slide.style.width = base() + 'px'; stage.scrollTo(0, 0); } else slide.style.width = '';
  };
  const close = document.createElement('button');
  close.className = 'zoom-x'; close.type = 'button'; close.innerHTML = icon('x'); close.setAttribute('aria-label', L('退出放大', 'Exit full screen'));
  close.onclick = e => { e.stopPropagation(); toggle(false); };
  stage.append(close);
  // 没放大时，点一下幻灯片 = 全屏；全屏后点单词照常查词
  slide.addEventListener('click', e => {
    if (!isPhone()) return;
    if (!open()) { if (String(getSelection() || '').trim()) return; e.stopPropagation(); e.preventDefault(); return toggle(true); }
    const now = Date.now();
    if (now - lastTap < 320) { clearTimeout(tapTimer); e.stopPropagation(); size(z > 1.2 ? 1 : 2.5, e.clientX, e.clientY); lastTap = 0; } else lastTap = now;
  }, true);
  const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  stage.addEventListener('touchstart', e => { if (open() && e.touches.length === 2) start = { d: gap(e.touches), z }; }, { passive: true });
  stage.addEventListener('touchmove', e => { if (!start || e.touches.length !== 2) return; e.preventDefault(); size(start.z * gap(e.touches) / start.d, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2); }, { passive: false });
  stage.addEventListener('touchend', () => { start = null; });
  stage.addEventListener('gesturestart', e => { if (open()) e.preventDefault(); });
  const onSize = () => { if (open()) size(z); };
  addEventListener('resize', onSize);
  return { open, zoomed: () => open() && z > 1.05, close: () => toggle(false), destroy: () => { removeEventListener('resize', onSize); document.body.classList.remove('zoom-open', 'pages-open'); } };
}

/* 往下读讲解时，上面的课件图缩小，把地方让给文字；回到顶部再变回来 */
function setupSlim(reader, pane) {
  let last = 0;
  pane.addEventListener('scroll', () => {
    if (!isPhone() || Date.now() - last < 350) return;
    const slim = reader.classList.contains('slim'), want = slim ? pane.scrollTop > 4 : pane.scrollTop > 70 && pane.scrollHeight - pane.clientHeight > 260;
    if (want !== slim) { last = Date.now(); reader.classList.toggle('slim', want); }
  }, { passive: true });
}

export { commonItems, isPhone, pagesSheet, paintNet, setFlip, setupSlim, setupZoom, sheet, sizeItem, tabbarHTML, themeItem };
