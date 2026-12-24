/* 做题时旁边的那一页课件：没答之前是模糊的，答完对上焦，把考点原词划出来；下面是这一页的讲解。
   宽屏放在右栏，窄屏由页面挪到题目里（见 views/quiz.js 的 placePane）。 */
import { api } from '../core/api.js';
import { L, LANG, forLang } from '../core/i18n.js';
import { calm } from '../core/motion.js';
import { esc, icon, pad3 } from '../core/util.js';
import { answerHTML } from '../components/answer.js';
import { onSlide } from '../components/slide-find.js';
import { zoomImages } from './fig-zoom.js';
import { addsOf } from './note-adds.js';

let decks = new Map();                 // 课件 ID → Promise<课件 + 每页文字的位置>。只在这一次做题里留着，免得讲解改了还看旧的
const forgetDecks = () => { decks = new Map(); };
function loadDeck(id) {
  if (!decks.has(id)) decks.set(id, (async () => {
    const deck = await api('decks/' + encodeURIComponent(id));
    deck.words = await fetch(deck.base + 'words.json').then(r => r.json()).catch(() => []);
    return deck;
  })().catch(e => { decks.delete(id); throw e; }));
  return decks.get(id);
}
const img = (deck, n) => `${deck.base}pages/${pad3(n)}.jpg`;

const examOf = (deck, n) => (deck.guide?.summary?.exam || []).filter(e => e.page === n && (e.en || e.zh));
function noteHTML(n, exam = [], raw = '') {
  if (!n && !exam.length && !raw) return '';
  const pts = (n?.p || []).map(x => { const sub = /^[　\s]*•/.test(x); return `<li class="${sub ? 'sub' : ''}">${esc((forLang(x) || x).replace(/^[　\s]*•\s*/, ''))}</li>`; }).join('');
  return `${n?.t ? `<h2>${esc(forLang(n.t) || n.t)}</h2>` : ''}
    ${n?.s ? `<p class="sv-gist">${esc(forLang(n.s) || n.s)}</p>` : ''}
    ${exam.length ? `<div class="sv-exam"><h3>${L('考试可以这样写', 'You could write this in the exam')}</h3>${exam.map(e => `<div>${e.en ? `<p>${esc(e.en)}</p>` : ''}${e.zh && LANG === 'zh' ? `<small>${esc(e.zh)}</small>` : ''}</div>`).join('')}</div>` : ''}
    ${pts ? `<ul>${pts}</ul>` : ''}
    ${n?.tip ? `<p class="sv-tip">${icon('bulb')}<span>${esc(forLang(n.tip) || n.tip)}</span></p>` : ''}
    ${addsOf(n).map(a => `<section class="sv-add">${a.h ? `<h3>${esc(a.h)}</h3>` : ''}<div class="md">${answerHTML(a.md, 'sv' + a.id)}</div></section>`).join('')}
    ${raw ? `<details class="sv-raw"><summary>${L('PPT 备注原文', 'Speaker notes')}${icon('right')}</summary>${raw.split(/\n+/).filter(x => x.trim()).map(x => `<p>${esc(x)}</p>`).join('')}</details>` : ''}`;
}

/* 建一个课件栏。onPeek：没答就点开看；onLeave(课件, 页)：去阅读页 */
function slidePane({ onPeek = () => {}, onLeave = () => {} } = {}) {
  const el = document.createElement('section');
  el.className = 'sv'; el.setAttribute('aria-label', L('课件', 'Slide'));
  let spec = null, deck = null, page = 0, open = false, turn = 0;

  const marks = () => {
    const box = el.querySelector('.sv-hl'), pg = deck?.pages[page - 1]; if (!box || !pg) return;
    const hits = open && page === spec.page ? onSlide(deck.words[page - 1], spec.phrases, spec.near, spec.text) : [];
    const p = (v, all) => (v / all * 100).toFixed(2) + '%';
    box.innerHTML = hits.map((b, i) => `<i style="left:${p(b.x0 - 2, pg.w)};top:${p(b.y0, pg.h)};width:${p(b.x1 - b.x0 + 4, pg.w)};height:${p(b.y1 - b.y0, pg.h)};--i:${i}"></i>`).join('');
  };
  const paintBody = () => {
    const body = el.querySelector('.sv-b'); if (!body) return;
    body.innerHTML = !open ? '' : deck ? noteHTML(deck.notes?.[page], examOf(deck, page), deck.pages[page - 1]?.notes || '') : noteHTML(spec.note);
  };
  // 换页：图、页码、划线、讲解
  const paint = () => {
    const N = deck.pages.length, pg = deck.pages[page - 1], away = page !== spec.page;
    el.innerHTML = `<header class="sv-h"><b>${L(`第 ${page} 页`, `Slide ${page}`)}</b><span class="sv-t" title="${esc(deck.title)}">${esc(deck.title)}</span>
        ${away ? `<button type="button" class="sv-home" data-sv="home">${icon('redo')}${L(`回到第 ${spec.page} 页`, `Back to ${spec.page}`)}</button>` : ''}
        <button type="button" class="ibtn" data-sv="-1" ${page > 1 ? '' : 'disabled'} aria-label="${L('上一页课件', 'Previous slide')}">${icon('left')}</button><button type="button" class="ibtn" data-sv="1" ${page < N ? '' : 'disabled'} aria-label="${L('下一页课件', 'Next slide')}">${icon('right')}</button>
        <button type="button" class="ibtn" data-sv="leave" title="${L('在课件里打开这一页', 'Open this slide in the reader')}" aria-label="${L('在课件里打开这一页', 'Open this slide in the reader')}">${icon('book')}</button></header>
      <div class="sv-fig" style="--ar:${(pg.w / pg.h).toFixed(4)}"><img src="${img(deck, page)}" alt="${open ? esc(pg.title || L(`课件第 ${page} 页`, `Slide ${page}`)) : ''}" draggable="false"><div class="sv-hl"></div>
        <button type="button" class="sv-zoom" data-sv="zoom" aria-label="${L('放大这一页', 'Enlarge this slide')}">${icon('expand')}</button>
        <button type="button" class="sv-veil" data-sv="peek"><span>${L('答完会自动显示', 'Shown after you answer')}</span><b>${L('现在就看', 'Look now')}<kbd>S</kbd></b></button></div>
      <div class="sv-b"></div>`;
    el.classList.toggle('open', open); marks(); paintBody(); sync();
  };
  // 没打开时，被盖住的按钮不参与键盘切换
  const sync = () => { el.querySelectorAll('[data-sv]:not([data-sv="peek"])').forEach(b => { b.tabIndex = open ? 0 : -1; }); const v = el.querySelector('.sv-veil'); if (v) v.hidden = open; };
  const to = n => { if (!deck || n < 1 || n > deck.pages.length) return; page = n; paint(); };

  /* 换一道题。s：{ deck, page, phrases / near / text（在课件上划什么，见 slide-find.js）, note（没有课件时用题库里存的讲解）, open }。返回这道题有没有东西可看 */
  async function show(s) {
    const t = ++turn, had = deck?.id === s.deck; spec = s; page = s.page; open = !!s.open;
    if (!had) deck = null;
    if (!s.deck) return only();
    if (!had) el.innerHTML = `<header class="sv-h"><b>${L(`第 ${page} 页`, `Slide ${page}`)}</b></header><div class="sv-fig skel" style="--ar:1.6"></div>`;
    let d; try { d = await loadDeck(s.deck); } catch { return t === turn && only(); }
    if (t !== turn) return true;
    if (!d.pages[s.page - 1]) return only();
    deck = d; paint();
    return true;
  }
  const only = () => { deck = null; el.innerHTML = spec.note ? `<header class="sv-h"><b>${L(`课件第 ${spec.page} 页`, `Slide ${spec.page}`)}</b></header><div class="sv-b"></div>` : ''; el.classList.toggle('open', open); paintBody(); return !!spec.note; };
  // 答完：对上焦，划出考点。anim：只在刚答完那一下播放
  function reveal(anim = true) {
    if (!spec || open) return; open = true;
    el.classList.toggle('focus', anim && !calm()); el.classList.add('open');
    const pic = el.querySelector('.sv-fig img'); if (pic && deck) pic.alt = deck.pages[page - 1]?.title || '';
    marks(); paintBody(); sync();
    setTimeout(() => el.classList.remove('focus'), 1400);
  }
  // 大题：换到某个采分点的那一页，重新划线
  function point(s) {
    const same = deck && page === s.page && spec.deck === s.deck; spec = { ...spec, ...s };
    if (!deck || !deck.pages[s.page - 1]) return;
    if (same) { marks(); el.querySelector('.sv-home')?.remove(); return; }
    to(s.page);
  }
  const ahead = async (id, n) => { try { const d = await loadDeck(id); if (d.pages[n - 1]) new Image().src = img(d, n); } catch {} };      // 下一题的课件先取好

  el.addEventListener('click', e => {
    const b = e.target.closest('[data-sv]'); if (!b) return;
    const k = b.dataset.sv;
    if (k === 'peek') { reveal(); onPeek(); }
    else if (k === 'home') to(spec.page);
    else if (k === 'leave') onLeave(deck.id, page);
    else if (k === 'zoom') zoomImages(page - 1, deck.pages.length, i => ({ name: L(`第 ${i + 1} 页`, `Slide ${i + 1}`), sub: deck.title, src: img(deck, i + 1), cap: deck.notes?.[i + 1]?.s || '' }), i => { if (i + 1 !== page) to(i + 1); });
    else to(page + +k);
  });
  return { el, show, reveal, point, ahead, get open() { return open; } };
}

export { forgetDecks, slidePane };
