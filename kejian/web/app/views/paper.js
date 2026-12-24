/* 论文阅读器：左边原文（一节一节读，或整页），右边这一节的讲解。讲解面板见 features/paper-study.js */
import { api } from '../core/api.js';
import { L, langBtnHTML } from '../core/i18n.js';
import { switchLang } from '../core/lang.js';
import { APP, brandHTML, toggleTheme } from '../core/prefs.js';
import { replay } from '../core/motion.js';
import { setupAutoSpeak } from '../core/speech.js';
import { $, $$, esc, icon, pad3, store } from '../core/util.js';
import { hidePop } from '../features/lookup.js';
import { zoomFig } from '../features/fig-zoom.js';
import { onBriefClick, renderBrief, renderFigs } from '../features/paper-brief.js';
import { figById, goFig } from '../features/paper-figs.js';
import { onPMarksChange, onPMarksClick, onPMarksInput, onPageClick, pFlushNote, pRenderMarks, renderPMarks, setPinMode, updatePCount } from '../features/paper-marks.js';
import { flowEl, flowFind, flowHTML, flowMarks } from '../features/paper-flow.js';
import { onStudyChange, onStudyClick, paintRail, renderAsk, renderStudy, resumeAsk, secLabel, setupAsk, studySync, watchSections } from '../features/paper-study.js';
import { sheet, sizeItem, themeItem } from '../features/phone-ui.js';
import { setupSplit } from '../features/qa.js';
import { loadVocab } from '../features/vocab-data.js';
import { arrive, replaceHash, setCleanup } from '../core/nav.js';
import { openSettings } from '../features/ai-settings.js';
import { P, setP } from '../core/state.js';
import { flushReading, loadReading, posOf, track } from '../features/reading-log.js';
import { paperDialog } from './papers.js';

const ZOOM = [.8, .9, 1, 1.12, 1.26, 1.42];      // 原文字号：相对默认值

async function openPaper(id, page) {
  const here = arrive();
  document.body.classList.add('reading');
  const app = $('#app');
  app.innerHTML = `<header class="bar">${brandHTML()}<div class="crumb"><span class="muted">/</span><b>…</b></div></header>`;
  const pid = encodeURIComponent(id);
  let paper, marks = {}, lib = { folders: [] }, sec = { sections: [], explain: {} }, qa = { threads: [] }, read = {};
  try {
    [paper, marks, lib, sec, qa, read] = await Promise.all([api('papers/' + pid), api(`decks/${pid}/marks`).catch(() => ({})),
      api('papers').catch(() => ({ folders: [] })), api(`papers/${pid}/sections`).catch(() => ({ sections: [], explain: {} })),
      api(`qa/paper/${pid}`).catch(() => ({ threads: [] })), loadReading(), loadVocab().catch(() => [])]);
  } catch (e) { if (here()) app.innerHTML += `<main class="lib"><p>${esc(e.message)}</p><a class="btn" href="#/papers">${L('返回论文库', 'Back to papers')}</a></main>`; return; }
  const words = await fetch(paper.base + 'words.json').then(r => r.json()).catch(() => []);
  if (!here()) return;
  const N = paper.pages.length;
  const cur = Math.min(Math.max(1, page || +posOf(id, read[id])?.page || 1), N);
  setP({ id, paper, words, N, cur, marks: marks || {}, folders: lib.folders || [],
        brief: paper.brief_data || {}, figs: paper.figs_list || [], tab: store.get('paper.tab2', 'study'), built: new Set(), pinMode: false,
        settings: null, job: null, noteTimer: null,
        secs: sec.sections || [], explain: sec.explain || {}, secJob: null, threads: qa.threads || [], open: {}, read: new Set(store.get('pread.' + id, [])),
        mode: sec.sections?.length ? store.get('paper.mode', 'sec') : 'page', zoom: store.get('paper.zoom', 2),
        ask: { draft: '', quote: '', on: '', thread: '', busy: null, pending: null },
        curSec, secAt, goSec, pGo, pReveal, pPages, paintBlocks, showSide, showParas, stripBox, showTab: pShowTab, edit: after => paperDialog(P.paper, after) });      // 给批注、解读、讲解面板用
  const last = store.get('psec.' + id, ''), keep = P.secs.find(s => s.id === last);
  P.sec = keep && (!page || keep.strips.some(s => s.page === page)) ? last : (page ? secAt(page) : P.secs[0]?.id) || '';
  api('settings').then(s => { if (P?.id === id) { P.settings = s; renderAsk(); if (P.tab === 'study') renderStudy(); } }).catch(() => {});
  document.title = paper.title + ' · ' + APP();
  const f = P.folders.find(x => x.id === paper.folder);
  app.innerHTML = `
    <header class="bar">${brandHTML()}<a class="mback" href="#/papers" aria-label="${L('返回', 'Back')}">${icon('left')}</a>
      <button class="mtitle" id="mTitle" aria-label="${L('小节目录', 'Sections')}"></button><button class="mmore" id="pMore" aria-label="${L('更多', 'More')}">${icon('dots')}</button>
      <div class="crumb"><span class="muted">/</span><a href="#/papers" class="ccrumb">${L('论文库', 'Papers')}</a><span class="muted">/</span>
        ${f ? `<a href="#/papers?f=${encodeURIComponent(f.id)}" class="ccrumb" style="--cc:${esc(f.color)}">${esc(f.name)}</a><span class="muted">/</span>` : ''}<b title="${esc(paper.title)}">${esc(paper.title)}</b></div>
      <div class="progress"><i id="bar"></i></div>
      <div class="tools">
        <button class="chip-btn" id="pinBtn" title="${L('在论文上贴便签（N）', 'Stick a note on the paper (N)')}">${icon('note')}<span class="lbl">${L('便签', 'Note')}</span></button>
        <button class="chip-btn" id="autoSpeak" title="${L('划词后自动播放英式发音', 'Play British pronunciation after selecting a word')}">${icon('speak')}</button>
        ${langBtnHTML()}
        <button class="chip-btn" id="setBtn" title="${L('AI 设置', 'AI settings')}">${icon('gear')}</button>
        <button class="chip-btn" id="themeBtn" title="${L('切换深浅色', 'Light / dark')}">${icon('moon')}</button>
      </div>
    </header>
    <main class="reader paper-reader" id="reader">
      <section class="left">
        <div class="pbar">
          <button class="ibtn" id="railBtn" title="${L('小节目录', 'Sections')}" aria-expanded="false" aria-controls="prail">${icon('menu')}</button>
          <button class="ibtn" data-step="-1" title="${L('上一节（←）', 'Previous section (←)')}">${icon('left')}</button>
          <button class="pbar-t" id="pbarT" title="${L('小节目录', 'Sections')}"></button>
          <button class="ibtn" data-step="1" title="${L('下一节（→）', 'Next section (→)')}">${icon('right')}</button>
          <span class="spacer"></span>
          <span class="pageno" id="pageNo"></span>
          <span class="pzoom"><button class="ibtn" data-zoom="-1" title="${L('原文小一点', 'Smaller')}">A−</button><button class="ibtn" data-zoom="1" title="${L('原文大一点', 'Larger')}">A+</button></span>
          <div class="seg pmode" role="group" aria-label="${L('原文怎么显示', 'How to show the paper')}"><button data-mode="sec">${L('分段', 'Sections')}</button><button data-mode="page">${L('整页', 'Pages')}</button></div>
        </div>
        <div class="psrc-body"><nav class="prail" id="prail" aria-label="${L('小节', 'Sections')}"></nav><div class="pscroll" id="pscroll"></div></div>
      </section>
      <div class="split" id="split" title="${L('拖动调整宽度', 'Drag to resize')}"></div>
      <aside class="panel">
        <div class="tabs">
          <button data-tab="study">${L('讲解', 'Explained')}</button>
          <button data-tab="brief">${L('全文概览', 'Overview')}</button>
          <button data-tab="pmarks">${L('批注', 'My notes')}<span class="count" id="mcount">0</span></button>
          <button data-tab="figs">${L('图表', 'Figures')}<span class="count">${P.figs.length}</span></button>
        </div>
        <div id="jobbar"></div>
        <div class="pane" id="study"></div>
        <div class="pane" id="brief" hidden></div>
        <div class="pane" id="pmarks" hidden></div>
        <div class="pane" id="figs" hidden></div>
        <div class="askbar" id="askBar"></div>
      </aside>
      <nav class="pswitch" id="pswitch"><button class="ps-step" data-step="-1" aria-label="${L('上一节', 'Previous section')}">${icon('left')}</button><div class="ps-seg"><button data-side="src">${L('原文', 'Paper')}</button><button data-side="ai">${L('讲解', 'Explained')}</button></div><button class="ps-step" data-step="1" aria-label="${L('下一节', 'Next section')}">${icon('right')}</button></nav>
    </main>`;
  $('#setBtn').onclick = openSettings;
  $('#themeBtn').onclick = toggleTheme;
  $('#langBtn').onclick = () => switchLang();
  $('#pinBtn').onclick = () => setPinMode(!P.pinMode);
  setupAutoSpeak();
  setupSplit('psplit', .6);
  $$('.tabs [data-tab]').forEach(b => b.onclick = () => { pFlushNote(); pShowTab(b.dataset.tab); });
  $('#study').addEventListener('click', onStudyClick);
  $('#study').addEventListener('change', onStudyChange);
  $('#brief').addEventListener('click', onBriefClick);
  $('#figs').addEventListener('click', onBriefClick);
  $('#pmarks').addEventListener('click', onPMarksClick);
  $('#pmarks').addEventListener('input', onPMarksInput);
  $('#pmarks').addEventListener('change', onPMarksChange);
  setupAsk();
  // 小节目录：宽屏常驻，窄一些的窗口点按钮滑出来
  const main = $('#reader'), rail = open => { main.classList.toggle('rail-open', open); $('#railBtn').setAttribute('aria-expanded', open); };
  const wide = () => innerWidth >= 1280;
  main.classList.toggle('rail-off', store.get('paper.rail', true) === false);
  $('#pMore').onclick = () => sheet(paper.title, [
    P.secs.length && { icon: 'paper', label: P.mode === 'sec' ? L('看原版整页', 'Show original pages') : L('回到分段阅读', 'Back to sections'), fn: () => { showSide('src'); setMode(P.mode === 'sec' ? 'page' : 'sec'); } },
    { icon: 'note', label: L('贴一张便签', 'Stick a note'), sub: L('选了以后点原文里的位置', 'Then tap a spot in the paper'), fn: () => { showSide('src'); setPinMode(true); } },
    { icon: 'bulb', label: L('全文概览', 'Overview'), fn: () => { pShowTab('brief'); showSide('ai'); } },
    { icon: 'image', label: L('图表', 'Figures'), sub: L(`${P.figs.length} 张`, `${P.figs.length}`), fn: () => { pShowTab('figs'); showSide('ai'); } },
    { icon: 'edit', label: L('原文字号', 'Paper text'), val: () => Math.round(ZOOM[P.zoom] * 100) + '%', step: d => zoomBy(d) }, sizeItem(), themeItem()]);
  $('#railBtn').onclick = $('#pbarT').onclick = $('#mTitle').onclick = () => {
    if (!wide()) return rail(!main.classList.contains('rail-open'));
    const off = main.classList.toggle('rail-off'); store.set('paper.rail', !off);
  };
  $('#prail').addEventListener('click', e => { if (e.target.closest('[data-psec]')) { goSec(e.target.closest('[data-psec]').dataset.psec); rail(false); } else onStudyClick(e); });
  $$('[data-step]').forEach(b => b.onclick = () => stepSec(+b.dataset.step));
  $$('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  $$('[data-zoom]').forEach(b => b.onclick = () => zoomBy(+b.dataset.zoom));
  $$('[data-side]').forEach(b => b.onclick = () => showSide(b.dataset.side));
  const sc = $('#pscroll');
  sc.addEventListener('click', e => {
    const st = e.target.closest('[data-step]'); if (st) return stepSec(+st.dataset.step);
    const gp = e.target.closest('[data-gopage]'); if (gp) { const n = +gp.dataset.gopage; setMode('page'); return requestAnimationFrame(() => pGo(n, true)); }
    const fz = e.target.closest('[data-figzoom]') || (document.documentElement.classList.contains('phone') && !P.pinMode && e.target.closest('.ffig .pstrip')?.parentElement.querySelector('[data-figzoom]'));
    if (fz) { const t = P.rs[+fz.dataset.figzoom]; return zoomFig(figById(t.fig.replace('T', ''), t.fig[0] === 'T' ? 'table' : 'figure')); }
    const fr = e.target.closest('[data-figref]');
    if (fr && !String(getSelection() || '').trim()) { const f = figById(fr.dataset.figref.replace('T', ''), fr.dataset.figref[0] === 'T' ? 'table' : 'figure'); if (f) return goFig(f); }
    const bn = e.target.closest('[data-block]'); if (bn) { e.stopPropagation(); return studySync(bn.dataset.block, true); }
    if (main.classList.contains('rail-open')) rail(false);
    onPageClick(e);
  });
  // 进入视野附近才加载图片和文字层
  P.io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) pBuild(e.target); }), { root: sc, rootMargin: '900px 0px' });
  let rt = 0;
  const ro = new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => P?.built.forEach(pFit), 120); });
  ro.observe(sc);
  let st = 0;
  sc.addEventListener('scroll', () => { if (!st) st = requestAnimationFrame(() => { st = 0; pTrack(); }); }, { passive: true });
  const onKey = e => {
    if (e.target.closest('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { hidePop(); rail(false); if (P.pinMode) setPinMode(false); return; }
    if (e.key.toLowerCase() === 'n') setPinMode(!P.pinMode);
    if (P.mode === 'sec' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); stepSec(e.key === 'ArrowRight' ? 1 : -1); }
  };
  document.addEventListener('keydown', onKey);
  setCleanup(() => { pFlushNote(); flushReading(); P?.io.disconnect(); ro.disconnect(); document.removeEventListener('keydown', onKey); P?.stopPoll?.(); P?.stopSecPoll?.(); setP(null); });
  showSide('src');
  renderSource();
  pShowTab(P.tab);
  updatePCount();
  if (P.mode === 'page') requestAnimationFrame(() => pGo(P.cur, true));
  if (sec.job) watchSections(sec.job);
  resumeAsk(qa.running);
}

/* ================================================================ 左边：原文 */
// 右边的标签页：讲解 / 概览 / 批注 / 图表
/* ---------- AI 解读面板 ---------- */
function pShowTab(t) {
  if (!$(`.tabs [data-tab="${t}"]`)) t = 'study';
  P.tab = t; store.set('paper.tab2', t);
  $$('.tabs [data-tab]').forEach(x => x.classList.toggle('on', x.dataset.tab === t));
  ['study', 'brief', 'pmarks', 'figs'].forEach(k => { $('#' + k).hidden = k !== t; });
  replay($('#' + t), 'tab-in');
  if (t === 'study') renderStudy();
  if (t === 'brief') renderBrief();
  if (t === 'pmarks') renderPMarks();
  if (t === 'figs') renderFigs();
  renderAsk();
}
const curSec = () => P.secs.find(s => s.id === P.sec);
// 页面上某处属于哪一节（和服务器 paper_split.section_at 一样）
function secAt(page, y) {
  let best = '';
  for (const s of P.secs) {
    if (s.strips.some(t => t.page === page && !t.fig && (y == null || (y >= t.rect[1] && y <= t.rect[3])))) return s.id;
    if (s.page <= page) best = s.id;
  }
  return best || P.secs[0]?.id || '';
}
const pageInner = clip => `<img alt="" draggable="false" ${clip ? `style="clip-path:inset(${clip})"` : ''}><div class="hl"></div><div class="phl"></div><div class="tl"></div><div class="pins"></div>`;
function stripHTML(t, i, cls = t.fig ? 'fig' : '') {
  const p = P.paper.pages[t.page - 1], [x0, y0, x1, y1] = t.rect, w = x1 - x0, h = y1 - y0;
  return `<div class="pstrip ${cls}" data-i="${i}" style="--w:${w.toFixed(1)};aspect-ratio:${w.toFixed(1)} / ${h.toFixed(1)}"><div class="pclip">
    <div class="ppage" data-n="${t.page}" data-i="${i}" style="width:${p.w / w * 100}%;aspect-ratio:${p.w} / ${p.h};left:${-x0 / w * 100}%;top:${-y0 / h * 100}%">${pageInner([y0 / p.h, 1 - x1 / p.w, 1 - y1 / p.h, x0 / p.w].map(v => (v * 100).toFixed(3) + '%').join(' '))}</div></div></div>`;
}
function renderSource() {
  const sc = $('#pscroll'); if (!sc) return;
  P.io.disconnect(); P.built.clear();
  const sec = P.mode === 'sec';
  $('#reader').classList.toggle('by-sec', sec);
  $$('[data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === P.mode); b.setAttribute('aria-pressed', b.dataset.mode === P.mode); });
  const s = curSec();
  P.flow = sec && !!s?.flow?.length;
  P.rs = sec ? s.strips : [];
  applyZoom();
  if (sec) {
    const i = P.secs.indexOf(s), nx = P.secs[i + 1];
    const text = s.strips.map((t, k) => [t, k]).filter(([t]) => !t.fig), figs = s.strips.map((t, k) => [t, k]).filter(([t]) => t.fig);
    let pg = 0;
    const nav = `<div class="psec-nav">${nx ? `<button class="btn primary" data-step="1"><span><small>${L('下一节', 'Next section')}</small>${esc(secLabel(nx))}</span>${icon('right')}</button>` : `<p class="muted">${L('读完了。右边“全文概览”可以再串一遍。', 'That was the last section. The Overview tab ties it together.')}</p>`}</div>`;
    if (P.flow) {
      const front = s.flow[0].k === 'title';
      sc.innerHTML = flowHTML(s, stripHTML).replace(/(<article[^>]*>)/, front ? '$1' : `$1<header class="fhead-s"><small>${esc([s.parent, L(`第 ${s.page} 页`, `p. ${s.page}`)].filter(Boolean).join(' · '))}</small><h2>${s.num ? `<em>${esc(s.num)}</em>` : ''}${esc(s.title)}</h2></header>`) + nav;
      flowMarks();
    } else sc.innerHTML = text.map(([t, k]) => { const br = t.page !== pg ? `<span class="pbreak">${L(`第 ${t.page} 页`, `page ${t.page}`)}</span>` : ''; pg = t.page; return br + stripHTML(t, k); }).join('')
      + (figs.length ? `<h3 class="pfig-h">${L('这一节的图表', 'Figures in this section')}</h3>` + figs.map(([t, k]) => stripHTML(t, k)).join('') : '')
      + nav;
    sc.scrollTop = 0;
  } else {
    sc.innerHTML = P.paper.pages.map(p => `<div class="ppage" data-n="${p.n}" style="aspect-ratio:${p.w} / ${p.h}">${pageInner('')}<em class="pnum">${p.n}</em></div>`).join('');
  }
  $$('.ppage', sc).forEach(pg => P.io.observe(pg));
  paintBlocks(); paintRail(); paintBar(); pTrack();
}
const applyZoom = () => { $('#pscroll').style.setProperty('--ppt', 2.1 * (ZOOM[P.zoom] || 1)); $('#pscroll').style.setProperty('--fz', ZOOM[P.zoom] || 1); requestAnimationFrame(() => P?.built.forEach(pFit)); };
const zoomBy = d => { P.zoom = Math.max(0, Math.min(ZOOM.length - 1, P.zoom + d)); store.set('paper.zoom', P.zoom); applyZoom(); };
function paintBar() {
  const s = curSec(), i = P.secs.indexOf(s);
  $('#pbarT').innerHTML = s ? `<b>${esc(secLabel(s))}</b><small>${i + 1} / ${P.secs.length}</small>` : '';
  $('#mTitle').innerHTML = s ? `<b>${esc(secLabel(s))}</b><small>${P.mode === 'page' ? L(`第 ${P.cur} / ${P.N} 页`, `p. ${P.cur} of ${P.N}`) : L(`第 ${i + 1} / ${P.secs.length} 节`, `${i + 1} of ${P.secs.length}`)}${icon('right')}</small>` : `<b>${esc(P.paper.title)}</b>`;
  $$('.pbar [data-step], .pswitch [data-step]').forEach(b => { b.disabled = !P.secs[i + +b.dataset.step]; });
}
function setMode(m) {
  if (m === P.mode || !P.secs.length) return;
  const at = P.mode === 'sec' ? P.cur : 0;
  P.mode = m; store.set('paper.mode', m);
  renderSource();
  if (m === 'page') requestAnimationFrame(() => { const t = curSec()?.strips[0]; pGo(at || t?.page || 1, true, t && t.page === at ? t.rect[1] : null); });
}
// 换到某一节。整页模式下滚到这一节开头
function goSec(id, { keepScroll = false } = {}) {
  if (!P.secs.some(s => s.id === id)) return;
  const same = id === P.sec;
  P.sec = id; store.set('psec.' + P.id, id);
  if (P.mode === 'sec') { if (!same || !keepScroll) renderSource(); }
  else { paintRail(); paintBar(); if (!keepScroll) { const t = curSec().strips[0]; pGo(t.page, false, t.rect[1]); } }
  if (!same) { P.ask.on = ''; P.ask.thread = ''; renderAsk(); }
  if (P.tab === 'study') renderStudy(); else if (!keepScroll) pShowTab('study');
}
function stepSec(d) { const n = P.secs[P.secs.indexOf(curSec()) + d]; if (n) { if (d > 0) markRead(P.sec); goSec(n.id); } }
function markRead(id) { if (P.read.has(id)) return; P.read.add(id); store.set('pread.' + P.id, [...P.read]); paintRail(); }
function showSide(s) {       // 手机：原文和讲解一次看一边
  $('#reader').dataset.side = s;
  $$('[data-side]').forEach(b => b.classList?.toggle('on', b.dataset.side === s));
  if (s === 'src') requestAnimationFrame(() => P?.built.forEach(pFit));
}
/* 讲解的编号贴在对应段落旁边；点编号，右边跳到那一块 */
function paintBlocks() {
  $$('#pscroll .bmark').forEach(x => x.remove());
  if (P.mode !== 'sec') return;
  const s = curSec(); if (!s) return;
  const seen = {};
  if (P.flow) return (P.explain[P.sec]?.blocks || []).forEach((b, i) => {
    const p = (b.p || [])[0], el = p && $(`#pscroll .flow [data-p="${p}"][data-first]`); if (!el) return;
    seen[p] = (seen[p] || 0) + 1;
    el.insertAdjacentHTML('afterbegin', `<button type="button" class="bmark" data-block="${b.id}" style="top:${(seen[p] - 1) * 28 + 4}px" title="${esc(b.h || L('看讲解', 'See the explanation'))}">${i + 1}</button>`);
  });
  (P.explain[P.sec]?.blocks || []).forEach((b, i) => {
    const r = s.paras[(b.p || [])[0] - 1]?.[0]; if (!r) return;
    const k = s.strips.findIndex(t => !t.fig && t.page === r.page && r.rect[1] >= t.rect[1] - 2 && r.rect[1] <= t.rect[3] && r.rect[0] >= t.rect[0] - 4 && r.rect[0] <= t.rect[2]);
    const el = $(`#pscroll .pstrip[data-i="${k}"]`); if (!el) return;
    const t = s.strips[k], key = k + ':' + Math.round(r.rect[1]); seen[key] = (seen[key] || 0) + 1;
    el.insertAdjacentHTML('beforeend', `<button class="bmark" data-block="${b.id}" style="top:calc(${(r.rect[1] - t.rect[1]) / (t.rect[3] - t.rect[1]) * 100}% + ${(seen[key] - 1) * 26}px)" title="${esc(b.h || L('看讲解', 'See the explanation'))}">${i + 1}</button>`);
  });
}
// 给讲解的某一块对应的段落打底色；scroll：滚过去
function showParas(ps, scroll) {
  $$('#pscroll .phl').forEach(x => { x.innerHTML = ''; });
  $$('#pscroll .flow .pon').forEach(x => x.classList.remove('pon'));
  const s = curSec(); if (!s || !ps?.length) return;
  if (P.flow) {
    const els = $$('#pscroll .flow [data-p]').filter(x => ps.includes(+x.dataset.p));
    els.forEach(x => x.classList.add('pon'));
    if (scroll && els[0]) scrollTo(els[0], 70);
    return;
  }
  let first = null;
  for (const r of ps.flatMap(p => s.paras[p - 1] || [])) {
    const page = P.paper.pages[r.page - 1], [x0, y0, x1, y1] = r.rect;
    const pg = P.mode === 'sec' ? $$(`#pscroll .ppage[data-n="${r.page}"]`).find(e => { const t = P.rs[+e.dataset.i].rect; return y0 >= t[1] - 4 && y0 <= t[3] && x0 >= t[0] - 4 && x0 <= t[2]; }) : pPage(r.page);
    if (!pg) continue;
    $('.phl', pg).insertAdjacentHTML('beforeend', `<i style="left:${(x0 - 3) / page.w * 100}%;top:${(y0 - 2) / page.h * 100}%;width:${(x1 - x0 + 6) / page.w * 100}%;height:${(y1 - y0 + 4) / page.h * 100}%"></i>`);
    first = first || $('.phl', pg).lastElementChild;
  }
  if (scroll && first) scrollTo(first, 90);
}
function scrollTo(el, off, instant) {
  const sc = $('#pscroll');
  P.auto = Date.now();
  sc.scrollTo({ top: sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - off, behavior: instant ? 'auto' : 'smooth' });
}

const pPages = n => $$(`#pscroll .ppage[data-n="${n}"]`);
// 某一页（上的某个位置）对应的元素；分段模式下一页可能拆成好几条
function pPage(n, y, x) {
  const all = pPages(n);
  if (P.mode !== 'sec' || y == null) return all[0];
  return all.find(e => { const [x0, y0, x1, y1] = P.rs[+e.dataset.i].rect; return y >= y0 - 3 && y <= y1 + 3 && (x == null || (x >= x0 - 3 && x <= x1 + 3)); });
}
function pGo(n, instant, y) {
  n = Math.max(1, Math.min(P.N, n));
  if (P.mode === 'sec' && !(P.flow ? flowFind(n) : pPages(n).length)) { P.sec = secAt(n); store.set('psec.' + P.id, P.sec); renderSource(); if (P.tab === 'study') renderStudy(); }
  if (P.flow) { const el = flowFind(n, y); if (el) scrollTo(el, 60, instant); return; }
  const pg = pPages(n)[0]; if (!pg) return;
  scrollTo(P.mode === 'sec' ? pg.closest('.pstrip') : pg, y != null && P.mode === 'page' ? 12 - y / P.paper.pages[n - 1].h * pg.offsetHeight : 12, instant);
}
// 让页面上的某个位置（页面坐标）出现在视野里，并闪一下
function pReveal(n, y, flash, x) {
  showSide('src');
  if (P.flow ? !flowFind(n, y, x) : P.mode === 'sec' && !pPage(n, y ?? null, x)) {
    const own = P.secs.find(s => s.strips.some(t => t.page === n && (y == null || (y >= t.rect[1] - 3 && y <= t.rect[3] + 3)) && (x == null || (x >= t.rect[0] - 3 && x <= t.rect[2] + 3))));
    if (own) goSec(own.id); else { setMode('page'); }        // 参考文献这类没拆进小节的地方：回到整页
  }
  const fl = () => setTimeout(() => { const el = typeof flash === 'function' ? flash() : flash; el?.classList?.add('flash'); setTimeout(() => el?.classList?.remove('flash'), 1600); }, 350);
  if (P.flow) { const el = flowFind(n, y, x); if (el) scrollTo(el, 140); if (flash) fl(); return; }
  const pg = pPage(n, y, x) || pPages(n)[0]; if (!pg) return;
  pBuild(pg);
  scrollTo(pg, 140 - (y != null ? y / P.paper.pages[n - 1].h * pg.offsetHeight : 0));
  if (flash) fl();
}
let secTimer = 0;
function pTrack() {
  if (!P) return;
  const sc = $('#pscroll'), box = sc.getBoundingClientRect(), mid = box.top + sc.clientHeight * 0.35;
  const list = P.flow ? [...flowEl().children] : P.mode === 'sec' ? $$('.pstrip', sc) : $$('.ppage', sc);
  let hit = list[0];
  for (const el of list) { if (el.getBoundingClientRect().top <= mid) hit = el; else break; }
  if (!hit) return;
  const pg = P.flow ? null : hit.classList.contains('ppage') ? hit : $('.ppage', hit);
  let cur = pg ? +pg.dataset.n : curSec().page;
  if (P.flow) for (const el of $$('.fpg', sc)) if (el.getBoundingClientRect().top <= mid) cur = +el.dataset.gopage;
  const max = sc.scrollHeight - sc.clientHeight, i = P.secs.indexOf(curSec());
  const part = max > 0 ? Math.min(1, sc.scrollTop / max) : 1;
  $('#bar').style.width = (P.mode === 'sec' ? (i + part) / P.secs.length : part) * 100 + '%';
  if (P.mode === 'sec' && part > .9 && max > 40) markRead(P.sec);
  const r = pg?.getBoundingClientRect(), y = r ? (mid - r.top) / r.height * P.paper.pages[cur - 1].h : 0;
  if (P.flow) { if (Date.now() - (P.auto || 0) > 900 && +hit.dataset.p) syncPara(+hit.dataset.p); }
  else if (P.mode === 'sec') { if (Date.now() - (P.auto || 0) > 900) syncBlock(cur, y, +pg.dataset.i); }
  else if (P.secs.length) {
    clearTimeout(secTimer);
    secTimer = setTimeout(() => { if (!P || P.mode !== 'page') return; const id = secAt(cur, y); if (id && id !== P.sec && Date.now() - (P.auto || 0) > 900) goSec(id, { keepScroll: true }); }, 260);
  }
  if (cur === P.cur && $('#pageNo').textContent) return;
  P.cur = cur; if (P.mode === 'page') paintBar();
  $('#pageNo').textContent = L(`第 ${cur} / ${P.N} 页`, `p. ${cur} / ${P.N}`);
  track(P.id, cur, P.N);
  const h = `#/paper/${encodeURIComponent(P.id)}/${cur}`;
  replaceHash(h);
}
// 正在读的段落 → 右边对应的那一块
function syncBlock(page, y, i) {
  const s = curSec(), t = P.rs[i]; if (!t || t.fig) return;
  let para = 0;
  s.paras.forEach((rs, k) => rs.forEach(r => { if (r.page === page && r.rect[0] >= t.rect[0] - 4 && r.rect[0] <= t.rect[2] && r.rect[1] <= y && r.rect[3] >= t.rect[1]) para = k + 1; }));
  syncPara(para);
}
function syncPara(para) {
  const b = para && (P.explain[P.sec]?.blocks || []).find(x => (x.p || []).includes(para));
  if (b) studySync(b.id, false);
}
function pBuild(pg) {
  if (!P || P.built.has(pg)) return;
  P.built.add(pg);
  const n = +pg.dataset.n;
  $('img', pg).src = `${P.paper.base}pages/${pad3(n)}.jpg`;
  const tl = $('.tl', pg), page = P.paper.pages[n - 1], W = page.w, H = page.h;
  const box = P.mode === 'sec' ? P.rs[+pg.dataset.i].rect : null;       // 分段：只放这一条里的文字，别处的选不到
  const frag = document.createDocumentFragment();
  (P.words[n - 1] || []).forEach(([x0, y0, x1, y1, text], i) => {
    const word = text.replace(/\s+$/, '');
    if (!word) return;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (box && (cx < box[0] || cx > box[2] || cy < box[1] || cy > box[3])) return;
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
  pFit(pg);
  pRenderMarks(n);
}
function pFit(pg) {
  const cw = pg.clientWidth; if (!cw) return;
  const spans = $$('.tl span', pg);
  spans.forEach(s => { s.style.transform = ''; });
  const ws = spans.map(s => s.offsetWidth);          // 先统一量，再统一写，避免反复排版
  spans.forEach((s, i) => { if (ws[i] > 0) s.style.transform = `scaleX(${(s.dataset.w * cw) / ws[i]})`; });
}

// 分段模式下这一条原文的范围（页面坐标）；整页模式没有
const stripBox = pg => P.mode === 'sec' ? P.rs?.[+pg.dataset.i]?.rect : null;


export { openPaper };
