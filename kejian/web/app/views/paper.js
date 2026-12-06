/* 论文阅读器 */
import { api } from '../core/api.js';
import { L, langBtnHTML, switchLang } from '../core/i18n.js';
import { APP, brandHTML, toggleTheme } from '../core/prefs.js';
import { setupAutoSpeak } from '../core/speech.js';
import { $, $$, esc, icon, pad3, store } from '../core/util.js';
import { hidePop } from '../features/lookup.js';
import { briefDialog, onBriefClick, pShowTab } from '../features/paper-brief.js';
import { onPMarksChange, onPMarksClick, onPMarksInput, onPageClick, pFlushNote, pRenderMarks, setPinMode, updatePCount } from '../features/paper-marks.js';
import { qaLoad, qaRefresh, setupSplit } from '../features/qa.js';
import { loadVocab } from '../features/vocab-data.js';
import { cleanup, setCleanup } from '../router.js';
import { openSettings } from './settings.js';

/* ================================================================ 论文阅读器 */
let P = null;  // 当前论文

async function openPaper(id, page) {
  document.body.classList.add('reading');
  const app = $('#app');
  app.innerHTML = `<header class="bar">${brandHTML()}<div class="crumb"><span class="muted">/</span><b>…</b></div></header>`;
  let paper, marks = {}, lib = { folders: [] };
  try {
    [paper, marks, lib] = await Promise.all([api('papers/' + encodeURIComponent(id)), api(`decks/${encodeURIComponent(id)}/marks`).catch(() => ({})),
      api('papers').catch(() => ({ folders: [] })), loadVocab().catch(() => [])]);
  } catch (e) { app.innerHTML += `<main class="lib"><p>${esc(e.message)}</p><a class="btn" href="#/papers">${L('返回论文库', 'Back to papers')}</a></main>`; return; }
  const words = await fetch(paper.base + 'words.json').then(r => r.json()).catch(() => []);
  const N = paper.pages.length;
  P = { id, paper, words, N, cur: Math.min(Math.max(1, page || store.get('page.' + id, 1)), N), marks: marks || {}, folders: lib.folders || [],
        brief: paper.brief_data || {}, figs: paper.figs_list || [], tab: store.get('paper.tab', 'brief'), built: new Set(), pinMode: false,
        settings: null, job: null, noteTimer: null };
  api('settings').then(s => { if (P?.id === id) { P.settings = s; qaRefresh(); } }).catch(() => {});
  qaLoad('paper', id);
  document.title = paper.title + ' · ' + APP();
  const f = P.folders.find(x => x.id === paper.folder);
  const toc = (paper.toc || []).filter(t => t[0] <= 2);
  app.innerHTML = `
    <header class="bar">${brandHTML()}
      <div class="crumb"><span class="muted">/</span><a href="#/papers" class="ccrumb">${L('论文库', 'Papers')}</a><span class="muted">/</span>
        ${f ? `<a href="#/papers?f=${encodeURIComponent(f.id)}" class="ccrumb" style="--cc:${esc(f.color)}">${esc(f.name)}</a><span class="muted">/</span>` : ''}<b title="${esc(paper.title)}">${esc(paper.title)}</b></div>
      <div class="progress"><i id="bar"></i></div>
      <div class="tools">
        ${toc.length ? `<select class="chip-sel" id="pToc" title="${L('跳到章节', 'Jump to a section')}"><option value="">${L('目录', 'Contents')}</option>${toc.map(t => `<option value="${t[2]}">${t[0] > 1 ? '　' : ''}${esc(t[1].slice(0, 60))}</option>`).join('')}</select>` : ''}
        <span class="pageno" id="pageNo"></span>
        <button class="chip-btn" id="pinBtn" title="${L('在论文上贴便签（N）', 'Stick a note on the paper (N)')}">${icon('note')}<span class="lbl">${L('便签', 'Note')}</span></button>
        <button class="chip-btn" id="briefBtn" title="${L('AI 解读这篇论文', 'Explain this paper with AI')}">${icon('spark')}<span class="lbl">${L('AI 解读', 'AI guide')}</span></button>
        <button class="chip-btn" id="autoSpeak" title="${L('划词后自动播放英式发音', 'Play British pronunciation after selecting a word')}">${icon('speak')}</button>
        ${langBtnHTML()}
        <button class="chip-btn" id="setBtn" title="${L('AI 设置', 'AI settings')}">${icon('gear')}</button>
        <button class="chip-btn" id="themeBtn" title="${L('切换深浅色', 'Light / dark')}">${icon('moon')}</button>
      </div>
    </header>
    <main class="reader paper-reader" id="reader">
      <section class="left"><div class="pscroll" id="pscroll">${paper.pages.map(p => `<div class="ppage" data-n="${p.n}" style="aspect-ratio:${p.w} / ${p.h}">
        <img alt="" draggable="false"><div class="hl"></div><div class="tl"></div><div class="pins"></div><em class="pnum">${p.n}</em></div>`).join('')}</div></section>
      <div class="split" id="split" title="${L('拖动调整宽度', 'Drag to resize')}"></div>
      <aside class="panel">
        <div class="tabs">
          <button data-tab="brief">${L('AI 解读', 'AI guide')}</button>
          <button data-tab="pmarks">${L('我的批注', 'My notes')}<span class="count" id="mcount">0</span></button>
          <button data-tab="figs">${L('图表', 'Figures')}<span class="count">${P.figs.length}</span></button>
        </div>
        <div id="jobbar"></div>
        <div class="pane" id="brief"></div>
        <div class="pane" id="pmarks" hidden></div>
        <div class="pane" id="figs" hidden></div>
      </aside>
    </main>`;
  $('#setBtn').onclick = openSettings;
  $('#themeBtn').onclick = toggleTheme;
  $('#langBtn').onclick = () => switchLang();
  $('#briefBtn').onclick = () => briefDialog();
  $('#pinBtn').onclick = () => setPinMode(!P.pinMode);
  $('#pToc') && ($('#pToc').onchange = e => { if (e.target.value) pGo(+e.target.value); e.target.value = ''; });
  setupAutoSpeak();
  setupSplit();
  $$('.tabs [data-tab]').forEach(b => b.onclick = () => { pFlushNote(); pShowTab(b.dataset.tab); });
  $('#brief').addEventListener('click', onBriefClick);
  $('#figs').addEventListener('click', onBriefClick);
  $('#pmarks').addEventListener('click', onPMarksClick);
  $('#pmarks').addEventListener('input', onPMarksInput);
  $('#pmarks').addEventListener('change', onPMarksChange);
  const sc = $('#pscroll');
  sc.addEventListener('click', onPageClick);
  // 页面进入视野附近才加载图片和文字层
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) pBuild(+e.target.dataset.n); }), { root: sc, rootMargin: '900px 0px' });
  $$('.ppage', sc).forEach(pg => io.observe(pg));
  let rt = 0;
  const ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => P?.built.forEach(pFit), 120); });
  ro.observe(sc);
  let st = 0;
  sc.addEventListener('scroll', () => { if (!st) st = requestAnimationFrame(() => { st = 0; pTrack(); }); }, { passive: true });
  const onKey = e => {
    if (e.target.closest('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { hidePop(); if (P.pinMode) setPinMode(false); return; }
    if (e.key.toLowerCase() === 'n') setPinMode(!P.pinMode);
  };
  document.addEventListener('keydown', onKey);
  setCleanup(() => { pFlushNote(); io.disconnect(); ro.disconnect(); document.removeEventListener('keydown', onKey); P?.stopPoll?.(); P = null; });
  pShowTab(P.tab);
  updatePCount();
  requestAnimationFrame(() => { pGo(P.cur, true); pTrack(); });
}

function pPage(n) { return $(`#pscroll .ppage[data-n="${n}"]`); }
function pGo(n, instant) {
  const pg = pPage(Math.max(1, Math.min(P.N, n))); if (!pg) return;
  $('#pscroll').scrollTo({ top: pg.offsetTop - 12, behavior: instant ? 'auto' : 'smooth' });
}
// 让页面上的某个位置（页面坐标）出现在视野里，并闪一下
function pReveal(n, y, flash) {
  const pg = pPage(n); if (!pg) return;
  pBuild(n);
  const h = P.paper.pages[n - 1].h, top = pg.offsetTop + (y != null ? y / h * pg.offsetHeight - 140 : -12);
  $('#pscroll').scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  if (flash) setTimeout(() => { flash.classList?.add('flash'); setTimeout(() => flash.classList?.remove('flash'), 1600); }, 350);
}
function pTrack() {
  if (!P) return;
  const sc = $('#pscroll'), mid = sc.scrollTop + sc.clientHeight * 0.35;
  let cur = 1;
  for (const pg of $$('.ppage', sc)) { if (pg.offsetTop <= mid) cur = +pg.dataset.n; else break; }
  const max = sc.scrollHeight - sc.clientHeight;
  $('#bar').style.width = (max > 0 ? sc.scrollTop / max * 100 : 100) + '%';
  if (cur === P.cur && $('#pageNo').textContent) return;
  P.cur = cur;
  $('#pageNo').textContent = `${cur} / ${P.N}`;
  store.set('page.' + P.id, cur);
  const h = `#/paper/${encodeURIComponent(P.id)}/${cur}`;
  if (location.hash !== h) history.replaceState(null, '', h);
}
function pBuild(n) {
  if (!P || P.built.has(n)) return;
  P.built.add(n);
  const pg = pPage(n); if (!pg) return;
  $('img', pg).src = `${P.paper.base}pages/${pad3(n)}.jpg`;
  const tl = $('.tl', pg), page = P.paper.pages[n - 1], W = page.w, H = page.h;
  const frag = document.createDocumentFragment();
  (P.words[n - 1] || []).forEach(([x0, y0, x1, y1, text], i) => {
    const word = text.replace(/\s+$/, '');
    if (!word) return;
    const h = y1 - y0, fs = h * 0.86;
    const s = document.createElement('span');
    s.textContent = word;
    s.style.left = (x0 / W * 100) + '%'; s.style.top = (y0 / H * 100) + '%'; s.style.height = (h / H * 100) + '%';
    s.style.fontSize = (fs / W * 100) + 'cqw'; s.style.lineHeight = h / fs;
    s.dataset.w = (x1 - x0) / W; s.dataset.i = i;
    frag.appendChild(s);
    frag.appendChild(document.createTextNode(text.endsWith(' ') ? ' ' : '\n'));
  });
  tl.appendChild(frag);
  pFit(n);
  pRenderMarks(n);
}
function pFit(n) {
  const pg = pPage(n); if (!pg) return;
  const cw = pg.clientWidth; if (!cw) return;
  const spans = $$('.tl span', pg);
  spans.forEach(s => { s.style.transform = ''; });
  const ws = spans.map(s => s.offsetWidth);          // 先统一量，再统一写，避免反复排版
  spans.forEach((s, i) => { if (ws[i] > 0) s.style.transform = `scaleX(${(s.dataset.w * cw) / ws[i]})`; });
}

export { P, openPaper, pPage, pGo, pReveal, pTrack, pBuild, pFit };
