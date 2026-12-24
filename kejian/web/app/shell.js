/* 应用外壳：侧栏、手机底栏、做题页的顶部导航。各页面用 pageBar(当前项) 画出来，再用 wireBar() 接上点击 */
import { api } from './core/api.js';
import { L, langBtnHTML } from './core/i18n.js';
import { switchLang } from './core/lang.js';
import { brandHTML, toggleTheme } from './core/prefs.js';
import { on } from './core/state.js';
import { $, esc, icon, store } from './core/util.js';
import { courseDialog } from './features/library-dialogs.js';
import { phoneDialog } from './features/phone-connect.js';
import { isPhone } from './features/phone-ui.js';
import { KEYS } from './features/search.js';
import { byTerm, isOpen, setFold } from './features/terms.js';
import { VSTAT, loadStats } from './features/vocab-data.js';

/* 导航只在这里写一次：侧栏、做题页顶栏、手机底栏都用它 */
const NAV = () => [['home', '#/', 'home', L('首页', 'Home')], ['quizzes', '#/quizzes', 'check', L('题库', 'Quizzes')], ['sprint', '#/sprint', 'spark', L('冲刺', 'Sprint')],
  ['vocab', '#/vocab', 'cards', L('单词本', 'Words'), VSTAT?.due || 0], ['papers', '#/papers', 'paper', L('论文', 'Papers')]];
function navLinks(items, active, badge = 'dot-n') {
  return items.map(([k, href, ic, label, n]) => `<a href="${href}" class="${active === k ? 'on' : ''}" ${active === k ? 'aria-current="page"' : ''} title="${label}">${icon(ic)}<span>${label}</span>${n ? `<em class="${badge}" title="${L('今天待复习', 'Due today')}">${n > 99 ? '99+' : n}</em>` : ''}</a>`).join('');
}
const navHTML = active => `<nav class="topnav" aria-label="${L('主导航', 'Main')}">${navLinks(NAV(), active)}</nav>`;
const sideNavHTML = active => `<nav class="side-nav" aria-label="${L('主导航', 'Main')}">${navLinks(NAV(), active)}</nav>`;
const tabbarHTML = active => `<nav class="tabbar" aria-label="${L('主导航', 'Main')}">${navLinks([...NAV(), ['me', '#/me', 'gear', L('我的', 'Me')]], active, '')}</nav>`;
// 侧边栏里的课程列表（缓存在浏览器里，打开页面时先画缓存，再从服务器刷新）
let SIDE_COURSES = store.get('side.courses', []), SIDE_TERMS = store.get('side.terms', []);
function sideCoursesHTML() {
  const m = location.hash.match(/^#\/course\/([^/?]+)/), cur = m ? decodeURIComponent(m[1]) : null;
  if (!SIDE_COURSES.length) return `<p class="side-empty">${L('还没有课程', 'No courses yet')}</p>`;
  const link = c => `<a href="#/course/${encodeURIComponent(c.id)}" class="${cur === c.id ? 'on' : ''}" title="${esc(c.loose ? L('未分类', 'Unsorted') : c.name)}">
    <i style="background:${esc(c.color)}"></i><span>${esc(c.loose ? L('未分类', 'Unsorted') : c.name)}</span>${c.n ? `<small>${c.n}</small>` : ''}</a>`;
  if (!SIDE_TERMS.length) return SIDE_COURSES.map(link).join('');
  // 有学期：按学期分组，能折叠（和首页共用开合状态）；正在看的课程所在的学期总是展开
  return byTerm(SIDE_TERMS, SIDE_COURSES).filter(t => t.items.length).map(t => {
    const open = isOpen(t, SIDE_TERMS) || t.items.some(c => c.id === cur);
    return `<div class="side-term ${open ? 'open' : ''}"><button data-sterm="${esc(t.id)}" aria-expanded="${open}" title="${esc(t.name)}">${icon('right')}<span>${esc(t.name)}</span></button>${open ? t.items.map(link).join('') : ''}</div>`;
  }).join('');
}
function sideFromManifest(m) {
  SIDE_TERMS = m.terms || []; store.set('side.terms', SIDE_TERMS);
  SIDE_COURSES = m.courses.map(c => ({ id: c.id, name: c.name, color: c.color, term: c.term || '', n: c.decks.filter(d => !d.example).length }));
  const un = m.unassigned;
  if (un.decks.some(d => !d.example) || un.quizzes.length) SIDE_COURSES.push({ id: '-', loose: true, color: 'var(--muted)', n: un.decks.filter(d => !d.example).length });
  store.set('side.courses', SIDE_COURSES);
  const el = $('#sideCourses'); if (el) el.innerHTML = sideCoursesHTML();
}
async function sideRefresh() { try { sideFromManifest(await api('manifest')); } catch {} }
function pageBar(active) {
  const b = document.body.classList;
  b.add('shell'); b.remove('side-open');
  if (isPhone()) return tabbarHTML(active); b.toggle('side-mini', !!store.get('side.mini', false));
  return `<div class="mtop">${brandHTML()}<span class="spacer"></span><button class="ibtn" data-find aria-label="${L('搜索', 'Search')}">${icon('search')}</button><button class="ibtn" id="sideOpen" aria-label="${L('菜单', 'Menu')}">${icon('menu')}</button></div>
  <aside class="side" id="side">
    <div class="side-head">${brandHTML()}<button class="ibtn" id="sideMini" title="${L('收起 / 展开侧边栏', 'Collapse / expand the sidebar')}">${icon('panel')}</button></div>
    <button class="side-find" data-find title="${L('搜索', 'Search')}">${icon('search')}<span>${L('搜索', 'Search')}</span><kbd>${KEYS}</kbd></button>
    ${sideNavHTML(active)}
    <div class="side-sec"><span>${L('我的课程', 'My courses')}</span><button class="ibtn" id="sideNew" title="${L('新建课程', 'New course')}">${icon('plus')}</button></div>
    <div class="side-courses" id="sideCourses">${sideCoursesHTML()}</div>
    <div class="side-foot">
      <a href="#/usage" class="side-set ${active === 'usage' ? 'on' : ''}" title="${L('用量与费用', 'Usage and cost')}">${icon('chart')}<span>${L('用量与费用', 'Usage and cost')}</span></a>
      <a href="#/settings" class="side-set ${active === 'settings' ? 'on' : ''}" title="${L('设置', 'Settings')}">${icon('gear')}<span>${L('设置', 'Settings')}</span></a>
      <button class="side-set" id="sidePhone" title="${L('用手机看 Lecta', 'Use Lecta on your phone')}">${icon('phone')}<span>${L('连接手机', 'Connect a phone')}</span></button>
      <div class="side-tools">${langBtnHTML()}<button class="chip-btn" id="themeBtn" title="${L('切换深浅色', 'Light / dark')}">${icon('moon')}</button></div>
    </div>
  </aside><div class="side-scrim" id="sideScrim"></div>`;
}
function wireBar() {
  $('#themeBtn') && ($('#themeBtn').onclick = toggleTheme);
  $('#langBtn') && ($('#langBtn').onclick = () => switchLang());
  if (!$('#side')) return;
  const bc = document.body.classList;
  $('#sideMini').onclick = () => { const on = !bc.contains('side-mini'); store.set('side.mini', on); bc.toggle('side-mini', on); };
  $('#sideOpen').onclick = () => bc.add('side-open');
  $('#sideScrim').onclick = () => bc.remove('side-open');
  $('#side').addEventListener('click', e => {
    const st = e.target.closest('[data-sterm]');
    if (st) { setFold(st.dataset.sterm, st.getAttribute('aria-expanded') !== 'true'); $('#sideCourses').innerHTML = sideCoursesHTML(); return; }
    if (e.target.closest('a')) bc.remove('side-open');
  });
  $('#sideNew').onclick = () => courseDialog();
  $('#sidePhone').onclick = phoneDialog;
  sideRefresh();
}
function paintNav(active) {
  const t = $('.tabbar'); if (t) t.outerHTML = tabbarHTML(active || { '': 'home' }[location.hash.slice(2)] || location.hash.slice(2).split(/[/?]/)[0]);
  const n = $('.topnav'); if (n) n.outerHTML = navHTML(active);
  const s = $('.side-nav'); if (s) s.outerHTML = sideNavHTML(active || $('.side-nav a.on')?.getAttribute('href')?.slice(2) || '');
}
// 更新导航上“今天待复习”的数字
function refreshNav(active) { loadStats().then(() => paintNav(active)).catch(() => {}); }
on('courses', sideRefresh);

export { navHTML, pageBar, paintNav, refreshNav, sideFromManifest, sideRefresh, wireBar };
