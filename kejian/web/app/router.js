/* 导航与路由：侧栏、顶栏、按地址打开页面；每个页面离开时的清理函数 */
import { api } from './core/api.js';
import { L, langBtnHTML, switchLang } from './core/i18n.js';
import { markNav } from './core/motion.js';
import { brandHTML, toggleTheme } from './core/prefs.js';
import { $, esc, icon, store } from './core/util.js';
import { byTerm, isOpen, setFold } from './features/terms.js';
import { syncDictBall } from './features/dictball.js';
import { hidePop } from './features/lookup.js';
import { phoneDialog } from './features/phone-connect.js';
import { isPhone, paintNet, setFlip, tabbarHTML } from './features/phone-ui.js';
import { VSTAT, loadVocab } from './features/vocab-data.js';
import { courseDialog, showLibrary } from './views/home.js';
import { showMe } from './views/me.js';
import { openPaper } from './views/paper.js';
import { showPapers } from './views/papers.js';
import { openQuiz } from './views/quiz.js';
import { showQuizzes } from './views/quizzes.js';
import { openReader } from './views/reader.js';
import { openReview } from './views/review.js';
import { openSettings, showSettings } from './views/settings.js';
import { showVocab } from './views/vocab.js';

  // 单词本统计（导航上的待复习数字）
function navHTML(active) {
  const due = VSTAT?.due || 0;
  const a = (k, href, ic, label, extra = '') => `<a href="${href}" class="${active === k ? 'on' : ''}">${icon(ic)}<span>${label}</span>${extra}</a>`;
  return `<nav class="topnav">${a('home', '#/', 'book', L('课程', 'Courses'))}${a('papers', '#/papers', 'paper', L('论文', 'Papers'))}${a('quizzes', '#/quizzes', 'check', L('题库', 'Quizzes'))}${a('vocab', '#/vocab', 'cards', L('单词本', 'Words'), due ? `<em class="dot-n" title="${L('今天待复习', 'Due today')}">${due}</em>` : '')}</nav>`;
}
function sideNavHTML(active) {
  const due = VSTAT?.due || 0;
  const a = (k, href, ic, label, extra = '') => `<a href="${href}" class="${active === k ? 'on' : ''}" title="${label}">${icon(ic)}<span>${label}</span>${extra}</a>`;
  return `<nav class="side-nav">${a('home', '#/', 'book', L('课程', 'Courses'))}${a('quizzes', '#/quizzes', 'check', L('题库', 'Quizzes'))}${a('vocab', '#/vocab', 'cards', L('单词本', 'Words'), due ? `<em class="dot-n" title="${L('今天待复习', 'Due today')}">${due}</em>` : '')}${a('papers', '#/papers', 'paper', L('论文', 'Papers'))}</nav>`;
}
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
  if (un.decks.some(d => !d.example) || un.quizzes.length) SIDE_COURSES.push({ id: '-', loose: true, color: '#847e72', n: un.decks.filter(d => !d.example).length });
  store.set('side.courses', SIDE_COURSES);
  const el = $('#sideCourses'); if (el) el.innerHTML = sideCoursesHTML();
}
async function sideRefresh() { try { sideFromManifest(await api('manifest')); } catch {} }
function pageBar(active) {
  const b = document.body.classList;
  b.add('shell'); b.remove('side-open');
  if (isPhone()) return tabbarHTML(active); b.toggle('side-mini', !!store.get('side.mini', false));
  return `<div class="mtop">${brandHTML()}<span class="spacer"></span><button class="ibtn" id="sideOpen" aria-label="${L('菜单', 'Menu')}">${icon('menu')}</button></div>
  <aside class="side" id="side">
    <div class="side-head">${brandHTML()}<button class="ibtn" id="sideMini" title="${L('收起 / 展开侧边栏', 'Collapse / expand the sidebar')}">${icon('panel')}</button></div>
    ${sideNavHTML(active)}
    <div class="side-sec"><span>${L('我的课程', 'My courses')}</span><button class="ibtn" id="sideNew" title="${L('新建课程', 'New course')}">${icon('plus')}</button></div>
    <div class="side-courses" id="sideCourses">${sideCoursesHTML()}</div>
    <div class="side-foot">
      <a href="#/settings" class="side-set ${active === 'settings' ? 'on' : ''}" title="${L('设置', 'Settings')}">${icon('gear')}<span>${L('设置', 'Settings')}</span></a>
      <button class="side-set" id="sidePhone" title="${L('用手机看 Lecta', 'Use Lecta on your phone')}">${icon('phone')}<span>${L('连接手机', 'Connect a phone')}</span></button>
      <div class="side-tools">${langBtnHTML()}<button class="chip-btn" id="themeBtn" title="${L('切换深浅色', 'Light / dark')}">${icon('moon')}</button></div>
    </div>
  </aside><div class="side-scrim" id="sideScrim"></div>`;
}
function wireBar() {
  $('#setBtn') && ($('#setBtn').onclick = openSettings);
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
function refreshNav(active) {
  loadVocab(true).then(() => paintNav(active)).catch(() => {});
}

let cleanup = () => {};
function route() {
  cleanup(); cleanup = () => {};
  hidePop();
  markNav();
  document.body.classList.remove('shell', 'side-open');
  const h = location.hash;
  const qs = new URLSearchParams(h.split('?')[1] || '');
  let m;
  if ((m = h.match(/^#\/deck\/([^/?]+)(?:\/(\d+|intro|summary))?/))) openReader(decodeURIComponent(m[1]), /^\d+$/.test(m[2] || '') ? +m[2] : (m[2] || 0));
  else if ((m = h.match(/^#\/quiz\/([^/?]+)(?:\/(\d+))?/))) openQuiz(decodeURIComponent(m[1]), +(m[2] || 0), qs.get('f'));
  else if ((m = h.match(/^#\/paper\/([^/?]+)(?:\/(\d+))?/))) openPaper(decodeURIComponent(m[1]), +(m[2] || 0));
  else if (h.startsWith('#/papers')) showPapers(qs.get('f') || '', qs.get('q') || '');
  else if (h.startsWith('#/quizzes')) showQuizzes();
  else if (h.startsWith('#/me')) isPhone() ? showMe() : showSettings();
  else if (h.startsWith('#/settings')) isPhone() ? showMe() : showSettings();
  else if (h.startsWith('#/vocab/review')) openReview(qs.get('course') || '', qs.get('all') === '1', qs.get('custom') === '1');
  else if (h.startsWith('#/vocab')) showVocab(qs.get('course') || '');
  else { m = h.match(/^#\/course\/([^/?]+)/); showLibrary(m ? decodeURIComponent(m[1]) : ''); }
  syncDictBall(); paintNet();
}
addEventListener('hashchange', route);
setFlip(route);

export function setCleanup(v) { return (cleanup = v); }
export { navHTML, sideNavHTML, SIDE_COURSES, sideCoursesHTML, sideFromManifest, sideRefresh, pageBar, wireBar, paintNav, refreshNav, cleanup, route };
