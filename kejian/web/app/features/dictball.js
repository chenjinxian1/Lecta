/* 悬浮词典：右下角一个小球，点开输入单词或句子，查释义、读音和例句（设置里可以关掉） */
import { api, toast } from '../core/api.js';
import { L, LANG, hasCJK } from '../core/i18n.js';
import { speak } from '../core/speech.js';
import { $, esc, icon, store } from '../core/util.js';
import { fetchDict } from './dict.js';
import { addWord, enDef, findWord } from './vocab-data.js';

let root = null, token = 0;
const HIST = 6;
const isOn = () => store.get('dictBall', true) !== false;

function mount() {
  if (root || !isOn()) return;
  root = document.createElement('div');
  root.className = 'dball';
  root.dataset.lang = LANG;
  root.innerHTML = `
    <button class="dball-btn" type="button" title="${L('查词典（/）', 'Dictionary (/)')}" aria-label="${L('查词典', 'Dictionary')}" aria-expanded="false">${icon('search')}</button>
    <div class="dball-panel" role="dialog" aria-label="${L('词典', 'Dictionary')}" hidden>
      <form class="dball-q"><input type="search" enterkeyhint="search" autocomplete="off" spellcheck="false"
        placeholder="${L('输入单词或句子，回车查询', 'Type a word or sentence, then Enter')}"></form>
      <div class="dball-out"></div>
    </div>`;
  document.body.append(root);
  placeBall();
  wire();
}
function unmount() { root?.remove(); root = null; }
function setDictBall(on) { store.set('dictBall', !!on); on ? mount() : unmount(); }
// 每次换页面时调用：按设置显示 / 隐藏；切换了界面语言就重建一次
function syncDictBall() {
  if (!isOn()) return unmount();
  if (root && root.dataset.lang !== LANG) { const open = !$('.dball-panel', root).hidden; unmount(); mount(); if (open) openPanel(); return; }
  mount();
}

/* ---------- 位置：贴在左右边上，可以拖动；位置记在浏览器里 ---------- */
function placeBall() {
  const p = store.get('dball.pos', { side: 'r', y: 20 });
  const y = Math.min(Math.max(16, p.y), innerHeight - 64);
  root.style.top = root.style.bottom = root.style.left = root.style.right = '';
  root.style.bottom = y + 'px';
  root.style[p.side === 'l' ? 'left' : 'right'] = '18px';
  root.classList.toggle('left', p.side === 'l');
  root.classList.toggle('low', y < innerHeight / 2);     // 球在下半屏：面板往上开
}
function wire() {
  const btn = $('.dball-btn', root), panel = $('.dball-panel', root), input = $('input', root);
  let drag = null, dragged = false;
  btn.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: false }; dragged = false; btn.setPointerCapture(e.pointerId); });
  btn.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.moved = true; root.classList.add('dragging');
    root.style.right = root.style.left = ''; root.style.left = (e.clientX - 22) + 'px';
    root.style.bottom = Math.min(Math.max(16, innerHeight - e.clientY - 22), innerHeight - 64) + 'px';
  });
  btn.addEventListener('pointerup', e => {
    if (!drag) return;
    const moved = drag.moved; drag = null; root.classList.remove('dragging');
    if (moved) { dragged = true; store.set('dball.pos', { side: e.clientX < innerWidth / 2 ? 'l' : 'r', y: Math.round(innerHeight - e.clientY - 22) }); placeBall(); }
  });
  // 点击（鼠标或键盘 Enter / 空格）开关面板；刚拖完的那次不算
  btn.addEventListener('click', () => { if (dragged) { dragged = false; return; } panel.hidden ? openPanel() : close(); });
  $('.dball-q', root).addEventListener('submit', e => { e.preventDefault(); search(input.value); });
  input.addEventListener('input', () => { if (!input.value.trim()) paintHistory(); });
  root.addEventListener('click', onOutClick);
  addEventListener('resize', () => root && placeBall());
}
function openPanel(q) {
  const panel = $('.dball-panel', root), input = $('input', root);
  panel.hidden = false; $('.dball-btn', root).setAttribute('aria-expanded', 'true');
  if (q) { input.value = q; search(q); } else if (!input.value.trim()) paintHistory();
  input.focus(); input.select();
}
function close() {
  if (!root) return;
  $('.dball-panel', root).hidden = true; $('.dball-btn', root).setAttribute('aria-expanded', 'false');
  token++;
}
// 点面板外面、按 Esc 关掉；按 / 打开（不在输入框里时）
document.addEventListener('pointerdown', e => { if (root && !root.contains(e.target) && !$('.dball-panel', root).hidden) close(); });
document.addEventListener('keydown', e => {
  if (!root) return;
  if (e.key === 'Escape' && !$('.dball-panel', root).hidden) { e.stopPropagation(); close(); return; }
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, textarea, select, [contenteditable], dialog')) {
    e.preventDefault(); openPanel();
  }
}, true);

/* ---------- 查询 ---------- */
// 中文少于 9 个字、英文不超过 3 个词且没有句末标点：当成“词”查词典；否则整句翻译
function isWord(q) {
  if (hasCJK(q)) return q.length <= 8 && !/[，。！？；、,.!?;]/.test(q);
  return q.split(/\s+/).length <= 3 && !/[.!?;,:]$|[.!?;:]\s/.test(q) && q.length <= 40;
}
async function search(raw) {
  const q = raw.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
  const out = $('.dball-out', root);
  if (!q) return paintHistory();
  remember(q);
  const t = ++token;
  out.innerHTML = `<div class="skel" style="width:55%"></div><div class="skel" style="width:85%"></div><div class="skel" style="width:70%"></div>`;
  try {
    const html = isWord(q) ? await wordHTML(q) : await sentenceHTML(q);
    if (t !== token) return;
    out.innerHTML = html;
  } catch (e) {
    if (t !== token) return;
    out.innerHTML = `<p class="dball-empty">${L('没查到，可能是网络问题。', 'Nothing found (maybe a network problem).')}</p>`;
  }
}
async function wordHTML(q) {
  const d = await fetchDict(q);
  const word = d.word || q, cn = hasCJK(q);
  const defs = cn ? (d.ce || []).slice(0, 4)
    : LANG === 'en' ? (d.en || []).slice(0, 3)
    : (d.zh || []).slice(0, 3);
  const web = !cn && LANG !== 'en' && !defs.length ? (d.web || []).slice(0, 4) : [];
  if (!defs.length && !web.length) return sentenceHTML(q);       // 词典里没有：当句子翻译
  const ex = (d.ex || []).slice(0, 2);
  const mine = !cn && findWord(word);
  const say = cn ? (defs[0] || '').split(/[;；,，]/)[0].trim() : word;
  return `<div class="db-head"><b class="db-word">${esc(word)}</b>
      ${!cn && d.uk ? `<span class="db-ph">${L('英', 'UK')} /${esc(d.uk)}/</span>` : ''}
      ${say ? `<button class="ibtn" data-say="${esc(say)}" title="${L('英式发音', 'British pronunciation')}">${icon('speak')}</button>` : ''}
      ${cn ? '' : `<button class="ibtn db-save ${mine ? 'on' : ''}" data-save="${esc(word)}" title="${mine ? L('已在单词本里', 'In your word book') : L('加入单词本', 'Add to word book')}">${icon('star')}</button>`}</div>
    ${defs.length ? `<ul class="db-defs">${defs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    ${web.length ? `<div class="db-web">${web.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
    ${ex.length ? `<div class="db-ex">${ex.map(([a, b]) => {
      const en = hasCJK(a) ? b : a, zh = hasCJK(a) ? a : b;
      return `<div><p>${mark(en, cn ? say : word)}<button class="ibtn sm" data-say="${esc(en)}" title="${L('朗读例句', 'Read the example')}">${icon('speak')}</button></p>${LANG === 'zh' && zh ? `<small>${esc(zh)}</small>` : ''}</div>`;
    }).join('')}</div>` : ''}`;
}
async function sentenceHTML(q) {
  const r = await api('translate', { method: 'POST', json: { q } });
  if (!r || r.error || !r.text) throw new Error(r?.error || 'no result');
  const en = r.to === 'en' ? r.text : q;
  return `<div class="db-tr"><p>${esc(r.text)}</p>
    <div class="db-tr-foot"><small>${esc(r.by || '')}</small><button class="ibtn" data-say="${esc(en)}" title="${L('朗读英文', 'Read the English aloud')}">${icon('speak')}</button></div></div>`;
}
// 例句里把查的词标出来
function mark(s, w) {
  const e = esc(s);
  if (!w || hasCJK(w)) return e;
  const re = new RegExp(`\\b(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split(' ').join('\\s+')}\\w*)`, 'gi');
  return e.replace(re, '<mark>$1</mark>');
}
async function onOutClick(e) {
  const s = e.target.closest('[data-say]');
  if (s) return speak(s.dataset.say);
  const h = e.target.closest('[data-hist]');
  if (h) { $('input', root).value = h.dataset.hist; return search(h.dataset.hist); }
  if (e.target.closest('[data-clear]')) { store.set('dball.hist', []); return paintHistory(); }
  const b = e.target.closest('[data-save]');
  if (b && !b.classList.contains('on')) {
    const w = b.dataset.save, d = await fetchDict(w);
    try { await addWord({ w: d.word || w, uk: d.uk || '', m: d.zh?.[0] || d.web?.[0] || '', d: enDef(d) }); }
    catch (err) { return toast(err.message); }
    b.classList.add('on'); b.title = L('已在单词本里', 'In your word book');
    toast(L('已加入单词本', 'Added to word book'));
  }
}

/* ---------- 最近查过的 ---------- */
function remember(q) {
  const h = store.get('dball.hist', []).filter(x => x.toLowerCase() !== q.toLowerCase());
  store.set('dball.hist', [q, ...h].slice(0, HIST));
}
function paintHistory() {
  const h = store.get('dball.hist', []);
  $('.dball-out', root).innerHTML = h.length
    ? `<div class="db-hist"><small>${L('最近查过', 'Recent')}<button type="button" class="linkbtn" data-clear>${L('清空', 'Clear')}</button></small>
        <div>${h.map(x => `<button type="button" data-hist="${esc(x)}">${esc(x.length > 28 ? x.slice(0, 27) + '…' : x)}</button>`).join('')}</div></div>`
    : `<p class="dball-empty">${L('查单词会给出音标、释义和例句；输入句子会整句翻译。按 / 随时打开。', 'Words get phonetics, meanings and examples; sentences are translated. Press / to open any time.')}</p>`;
}

export { setDictBall, syncDictBall, openPanel as openDictBall, close as closeDictBall };
