/* 单词本页面与单词详情 */
import { api, ask, toast } from '../core/api.js';
import { L, LANG } from '../core/i18n.js';
import { APP } from '../core/prefs.js';
import { speak } from '../core/speech.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { ensureEnglish, fetchDict } from '../features/dict.js';
import { NAMES, VLOG, VOCAB, dayKey, dueText, enDef, fillWord, findWord, fmtDays, isDue, isNew, levelDots, loadNames, loadVocab, markWord, meaningOf, patchWord, putLocal, removeWord, shortTitle, srcChip, srsOf, statusOf, studyQueue, todayLog, vbGoal, vbNewPerDay, vbStreak } from '../features/vocab-data.js';
import { cleanup, pageBar, refreshNav, setCleanup, wireBar } from '../router.js';
import { copyExport, courseOptions } from './home.js';
import { setBack } from './quiz.js';
import { updateCount } from './reader-vocab.js';

/* ================================================================ 单词本页面 */
let VB = null;
async function showVocab(course) {
  document.body.classList.remove('reading');
  document.title = L('单词本', 'Word book') + ' · ' + APP();
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  VB = { course: course || '', q: qs.get('q') || '', st: store.get('vb.st', 'all'), sort: store.get('vb.sort', 'new'), sel: null,
    group: store.get('vb.group', 'deck'), view: store.get('vb.view', 'list'), open: null };
  $('#app').innerHTML = pageBar('vocab') + `
    <main class="lib vb">
      <div class="lib-head">
        <div><h1>${L('单词本', 'Word book')}</h1><p>${L('读课件、做题时收藏的词都在这里，记着出处。用 FSRS 记忆模型安排复习：没记牢的词很快再见，记牢的词间隔越来越长；可以用闪卡、拼写、选择三种方式练。', 'Every word you saved from slides and quizzes, with where it came from. Reviews are scheduled with the FSRS memory model: shaky words come back soon, solid ones less and less often. Practise with flashcards, spelling or multiple choice.')}</p></div>
        <div class="row"><button class="btn" id="vFill" style="display:none"></button><button class="btn" id="vSel">${icon('check')}${L('批量管理', 'Select')}</button><button class="btn" id="vExport">${icon('copy')}${L('复制给 AI', 'Copy for AI')}</button><button class="btn" id="vCsv">${L('导出 CSV', 'Export CSV')}</button></div>
      </div>
      <div class="vb-hero" id="vHero"></div>
      <div class="vb-tools">
        <input type="search" id="vQ" placeholder="${L('搜索单词、释义、备注、标签…', 'Search words, definitions, notes, tags…')}" value="${esc(VB.q)}">
        <select id="vCourse"></select>
        <span class="vb-break"></span>
        <div class="seg" id="vSt"></div>
        <span class="spacer"></span>
        <label class="vb-lab">${L('分组', 'Group')}<select id="vGroup">${VB_GROUPS().map(([k, l]) => `<option value="${k}" ${VB.group === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="vb-lab">${L('排序', 'Sort')}<select id="vSort">${[['new', L('最近加入', 'Recently added')], ['az', L('字母顺序', 'A–Z')], ['lapse', L('最常忘记', 'Most forgotten')], ['hard', L('最难', 'Hardest')], ['due', L('下次复习', 'Next review')]].map(([k, l]) => `<option value="${k}" ${VB.sort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <div class="seg ico" id="vView"><button data-view="list" class="${VB.view === 'list' ? 'on' : ''}" title="${L('紧凑列表', 'Compact list')}">${icon('menu')}</button><button data-view="cards" class="${VB.view === 'cards' ? 'on' : ''}" title="${L('卡片（带原句和出处）', 'Cards (with context and sources)')}">${icon('cards')}</button></div>
      </div>
      <div id="vList"><div class="skel h"></div></div>
    </main>`;
  wireBar();
  try { await Promise.all([loadVocab(true), loadNames()]); } catch (e) { toast(e.message); return; }
  if (!$('#vList')) return;
  $('#vCourse').innerHTML = `<option value="">${L('全部课程', 'All courses')}</option>` + NAMES.courses.map(c => `<option value="${esc(c.id)}" ${VB.course === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('') + `<option value="-" ${VB.course === '-' ? 'selected' : ''}>${L('未分类', 'Unsorted')}</option>`;
  $('#vQ').oninput = e => { VB.q = e.target.value; renderVocabList(); };
  $('#vCourse').onchange = e => { VB.course = e.target.value; renderVocabPage(); };
  $('#vSort').onchange = e => { VB.sort = e.target.value; store.set('vb.sort', VB.sort); renderVocabList(); };
  $('#vGroup').onchange = e => { VB.group = e.target.value; store.set('vb.group', VB.group); renderVocabList(); };
  $('#vView').onclick = e => { const b = e.target.closest('[data-view]'); if (!b) return; VB.view = b.dataset.view; store.set('vb.view', VB.view); $$('#vView button').forEach(x => x.classList.toggle('on', x === b)); renderVocabList(); };
  const onKey = e => {
    if (!VB?.open || e.target.closest('input, textarea, select, dialog') || $('#dlg')?.open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') closeWordPanel();
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); stepWord(-1); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); stepWord(1); }
    else if (e.key.toLowerCase() === 'r') startCustomReview([VB.open]);
    else if (e.key.toLowerCase() === 'p') speak(VB.open);
  };
  document.addEventListener('keydown', onKey);
  setCleanup(() => { document.removeEventListener('keydown', onKey); $('#wpanel')?.remove(); document.body.classList.remove('wp-on'); });
  $('#vSt').onclick = e => { const b = e.target.closest('[data-st]'); if (!b) return; VB.st = b.dataset.st; store.set('vb.st', VB.st); renderVocabPage(); };
  $('#vExport').onclick = () => copyExport('vocab/export', L('单词本', 'the word book'));
  $('#vCsv').onclick = exportCsv;
  $('#vFill').onclick = fillMissing;
  $('#vSel').onclick = () => { VB.sel = VB.sel ? null : new Set(); $('#vSel').classList.toggle('on', !!VB.sel); renderVocabList(); };
  $('#vHero').addEventListener('change', e => {
    if (e.target.id === 'vNew') { store.set('vb.newPerDay', +e.target.value); renderVocabPage(); }
    if (e.target.id === 'vGoal') { store.set('vb.goal', +e.target.value); renderVocabPage(); }
  });
  $('#vList').addEventListener('click', onVocabClick);
  $('#vList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.vrow')) openWordPanel(e.target.dataset.w); });
  $('#vList').addEventListener('change', e => { if (e.target.id === 'vbMove' && e.target.value !== '__') { const c = e.target.value || null; e.target.value = '__'; vbBulk('move', c); } });
  renderVocabPage();
  refreshNav('vocab');
  api('vocab/where').then(w => { if (VB) { VB.where = w; renderVocabList(); } }).catch(() => {});
}
// 单词本卡片：除了收藏时的出处，还列出它在同一门课里出现的其他地方
function alsoChips(v) {
  const hits = VB?.where?.[v.w]; if (!hits) return '';
  const src = v.src || [];
  const chips = hits.map(h => {
    if (h.kind === 'deck') {
      const ps = h.pages.filter(p => !src.some(s => s.kind === 'deck' && s.id === h.id && s.page === p));
      if (!ps.length) return '';
      const t = NAMES.decks[h.id] || h.id;
      const shown = ps.slice(0, 4).join(', ') + (ps.length > 4 ? '…' : '');
      return `<a class="src also" href="#/deck/${encodeURIComponent(h.id)}/${ps[0]}" data-back title="${esc(t)}">${icon('book')}${esc(shortTitle(t))} · ${L(`第 ${shown} 页`, `p.${shown}`)}</a>`;
    }
    const ns = h.n.filter(n => !src.some(s => s.kind === 'quiz' && s.id === h.id && s.n === n));
    if (!ns.length) return '';
    const t = NAMES.quizzes[h.id] || h.id;
    return `<a class="src also" href="#/quiz/${encodeURIComponent(h.id)}/${ns[0]}" data-back title="${esc(t)}">${icon('check')}${esc(shortTitle(t))} · ${ns.slice(0, 4).map(n => 'Q' + n).join(', ')}${ns.length > 4 ? '…' : ''}</a>`;
  }).filter(Boolean);
  return chips.length ? `<span class="also-l">${L('也出现在', 'Also in')}</span>${chips.join('')}` : '';
}
const inCourse = v => !VB.course || (VB.course === '-' ? !v.course : v.course === VB.course);
function renderVocabPage() {
  const words = VOCAB.filter(inCourse);
  const due = words.filter(isDue).length;
  const cnt = k => words.filter(v => statusOf(v) === k).length;
  const lapse = words.filter(v => (srsOf(v).lapses || 0) >= 2).length;
  const cq = VB.course ? `course=${encodeURIComponent(VB.course)}&` : '';
  const queue = studyQueue(words), newToday = queue.filter(isNew).length;
  const t = todayLog(), goal = vbGoal(), streak = vbStreak();
  $('#vHero').innerHTML = `
    <div class="vb-today">
      <div class="vb-due"><b>${queue.length}</b><span>${L('今天要学', 'to study today')}</span>
        <small>${L(`复习 ${due} · 新词 ${newToday}`, `${due} reviews · ${newToday} new`)}</small></div>
      <div class="vb-goal">
        <div class="row"><span>${L(`今天已复习 ${t.n} 次`, `${t.n} reviews today`)}</span><span class="spacer"></span>${streak ? `<span class="streak" title="${L('连续每天都复习的天数', 'Days in a row with reviews')}">🔥 ${L(`连续 ${streak} 天`, `${streak}-day streak`)}</span>` : ''}</div>
        <span class="meter"><i style="width:${Math.min(100, t.n / goal * 100)}%"></i></span>
        <div class="vb-set"><label>${L('每天新词', 'New per day')} <select id="vNew">${[5, 10, 15, 20, 30, 50].map(n => `<option ${n === vbNewPerDay() ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label>${L('每天目标', 'Daily goal')} <select id="vGoal">${[10, 20, 30, 50, 100].map(n => `<option ${n === goal ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      </div>
      <div class="row vb-go">${queue.length ? `<a class="btn primary" href="#/vocab/review?${cq}">${icon('cards')}${L(`开始学习 ${queue.length} 个`, `Study ${queue.length} now`)}</a>` : `<span class="muted">${L('今天的任务完成了 ✓', 'All done for today ✓')}</span>`}
        ${words.length ? `<a class="btn" href="#/vocab/review?${cq}all=1" title="${L('不管有没有到期，全部过一遍（考前突击）', 'Go through every word, due or not (exam cramming)')}">${L('全部过一遍', 'Review all')}</a>` : ''}</div>
    </div>
    <div class="vb-side">
      <div class="qnums sm"><div><b>${words.length}</b><span>${L('总数', 'Total')}</span></div><div><b>${cnt('new')}</b><span>${L('新词', 'New')}</span></div>
        <div><b>${cnt('learning')}</b><span>${L('学习中', 'Learning')}</span></div><div><b class="ok">${cnt('mastered')}</b><span>${L('已掌握', 'Mastered')}</span></div></div>
      ${heatmapHTML()}
    </div>`;
  const sb = (k, l, c) => `<button data-st="${k}" class="${VB.st === k ? 'on' : ''}">${l}<span>${c}</span></button>`;
  $('#vSt').innerHTML = sb('all', L('全部', 'All'), words.length) + sb('due', L('待复习', 'Due'), due) + sb('new', L('新词', 'New'), cnt('new')) + sb('learning', L('学习中', 'Learning'), cnt('learning')) + sb('mastered', L('已掌握', 'Mastered'), cnt('mastered')) + sb('lapse', L('易忘', 'Often forgotten'), lapse);
  // 有词缺当前语言的释义：给一个一键补全
  const miss = missingWords().length, fb = $('#vFill');
  if (fb) { fb.style.display = miss ? '' : 'none'; fb.innerHTML = `${icon('spark')}${L(`补全中文释义 ${miss}`, `Add English definitions (${miss})`)}`; }
  renderVocabList();
  if (VB.open) paintWordPanel();
}
// 最近 18 周每天复习了多少次（像 GitHub 的贡献图）
function heatmapHTML() {
  const weeks = 18, today = new Date(); today.setHours(12, 0, 0, 0);
  const start = new Date(today); start.setDate(start.getDate() - (weeks * 7 - 1));
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));     // 从周一开始
  const cells = [];
  for (let d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    const k = dayKey(d.getTime()), n = VLOG[k]?.n || 0;
    const lv = !n ? 0 : n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4;
    cells.push(`<i class="h${lv}" title="${k}${n ? L(` · 复习 ${n} 次`, ` · ${n} reviews`) : ''}"></i>`);
  }
  const total = Object.values(VLOG).reduce((a, x) => a + (x.n || 0), 0);
  return `<div class="heat"><div class="heat-grid">${cells.join('')}</div><small class="muted">${L(`累计复习 ${total} 次`, `${total} reviews in total`)}</small></div>`;
}
const missingWords = () => (VOCAB || []).filter(v => LANG === 'en' ? !v.d : !v.m);
async function fillMissing() {
  const list = missingWords(), fb = $('#vFill');
  if (!list.length) return;
  fb.disabled = true;
  let done = 0, got = 0;
  for (const v of list) {
    fb.textContent = L(`正在查词 ${done + 1}/${list.length}…`, `Looking up ${done + 1}/${list.length}…`);
    try { const r = await fillWord(v); if (LANG === 'en' ? r.d : r.m) got++; } catch {}
    done++;
  }
  fb.disabled = false;
  if (!$('#vList')) return;
  renderVocabPage();
  toast(L(`补全了 ${got} 个词的释义`, `Definitions added for ${got} words`) + (got < list.length ? L(`，${list.length - got} 个没查到，可以手动编辑`, `; ${list.length - got} not found, edit them by hand`) : ''));
}
function filteredWords() {
  const q = VB.q.trim().toLowerCase();
  let list = VOCAB.filter(inCourse).filter(v => {
    if (VB.st === 'due' && !isDue(v)) return false;
    if (VB.st === 'lapse' && (srsOf(v).lapses || 0) < 2) return false;
    if (['new', 'learning', 'mastered'].includes(VB.st) && statusOf(v) !== VB.st) return false;
    if (!q) return true;
    return [v.w, v.m, v.d, v.note, ...(v.tags || [])].some(x => String(x || '').toLowerCase().includes(q));
  });
  const by = {
    new: (a, b) => (b.added || 0) - (a.added || 0),
    az: (a, b) => a.w.localeCompare(b.w, 'en', { sensitivity: 'base' }),
    lapse: (a, b) => (srsOf(b).lapses || 0) - (srsOf(a).lapses || 0) || (srsOf(a).level || 0) - (srsOf(b).level || 0),
    hard: (a, b) => (srsOf(b).difficulty || 0) - (srsOf(a).difficulty || 0) || (srsOf(b).lapses || 0) - (srsOf(a).lapses || 0),
    due: (a, b) => (srsOf(a).due || 0) - (srsOf(b).due || 0),
  }[VB.sort];
  return list.sort(by);
}
const VB_GROUPS = () => [['deck', L('按课件', 'By lecture')], ['course', L('按课程', 'By course')], ['status', L('按掌握程度', 'By progress')],
  ['letter', L('按首字母', 'A–Z')], ['added', L('按加入时间', 'By date added')], ['none', L('不分组', 'No groups')]];
const ST_LABEL = () => ({ due: L('今天要复习', 'Due today'), new: L('新词', 'New'), learning: L('学习中', 'Learning'), mastered: L('已掌握', 'Mastered') });
function groupWords(list) {
  const g = VB.group;
  if (g === 'none') return [{ key: 'all', name: '', items: list, order: 0 }];
  const map = new Map();
  const add = (k, name, v, order) => { if (!map.has(k)) map.set(k, { key: k, name, items: [], order }); map.get(k).items.push(v); };
  const AGE = { today: L('今天加入', 'Added today'), week: L('最近 7 天', 'Last 7 days'), month: L('最近 30 天', 'Last 30 days'), older: L('更早', 'Older') };
  for (const v of list) {
    if (g === 'deck') {
      const src = v.src || [], d = src.find(x => x.kind === 'deck') || src[0];
      if (!d) add('~', L('没有出处', 'No source'), v, 3);
      else if (d.kind === 'deck') add('d:' + d.id, NAMES.decks[d.id] || d.id, v, NAMES.papers?.has(d.id) ? 1 : 0);
      else add('q:' + d.id, NAMES.quizzes[d.id] || d.id, v, 2);
    } else if (g === 'course') {
      const c = NAMES.courses.find(x => x.id === v.course);
      add(c ? c.id : '~', c ? c.name : L('未分类', 'Unsorted'), v, c ? NAMES.courses.indexOf(c) : 1e6);
    } else if (g === 'status') {
      const k = isDue(v) ? 'due' : statusOf(v);
      add(k, ST_LABEL()[k], v, ['due', 'new', 'learning', 'mastered'].indexOf(k));
    } else if (g === 'letter') {
      const ch = (v.w[0] || '#').toUpperCase(), k = /[A-Z]/.test(ch) ? ch : '#';
      add(k, k, v, k === '#' ? 99 : k.charCodeAt(0));
    } else {
      const d = (Date.now() / 1000 - (v.added || 0)) / 86400;
      const k = d < 1 ? 'today' : d < 7 ? 'week' : d < 31 ? 'month' : 'older';
      add(k, AGE[k], v, ['today', 'week', 'month', 'older'].indexOf(k));
    }
  }
  return [...map.values()].sort((a, b) => (a.order - b.order) || String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
}
const foldKey = () => 'vb.fold.' + VB.group;
const visibleWords = () => groupWords(filteredWords()).flatMap(g => g.items).map(v => v.w);
function vRowHTML(v) {
  const sel = VB.sel, st = isDue(v) ? 'due' : statusOf(v);
  return `<div class="vrow ${sel?.has(v.w) ? 'picked' : ''} ${VB.open === v.w ? 'open' : ''}" data-w="${esc(v.w)}" tabindex="0">
    ${sel ? `<input type="checkbox" class="vpick" ${sel.has(v.w) ? 'checked' : ''}>` : `<span class="vst st-${st}" title="${ST_LABEL()[st]}"></span>`}
    <span class="vr-w"><b>${esc(v.w)}</b>${v.uk ? `<small>/${esc(v.uk)}/</small>` : ''}</span>
    <span class="vr-m">${esc(meaningOf(v)) || `<span class="muted">${L('（还没有释义）', '(no definition yet)')}</span>`}</span>
    <span class="vr-due ${isDue(v) ? 'duet' : ''}">${dueText(v)}</span>
    <button class="ibtn" data-v="say" title="${L('英式发音', 'British pronunciation')}">${icon('speak')}</button></div>`;
}
function vCardHTML(v) {
  const s = srsOf(v), c = NAMES.courses.find(x => x.id === v.course), sel = VB.sel;
  const ctx = (v.src || []).find(x => x.ctx)?.ctx;
  return `<article class="vcard ${isDue(v) ? 'due' : ''} ${sel?.has(v.w) ? 'picked' : ''} ${VB.open === v.w ? 'open' : ''}" data-w="${esc(v.w)}">
    ${sel ? `<input type="checkbox" class="vpick" ${sel.has(v.w) ? 'checked' : ''}>` : ''}
    <div class="vc-main">
      <div class="vc-w"><b>${esc(v.w)}</b>${v.uk ? `<span class="ph">/${esc(v.uk)}/</span>` : ''}
        <button class="ibtn" data-v="say" title="${L('英式发音', 'British pronunciation')}">${icon('speak')}</button></div>
      <div class="vc-m">${esc(meaningOf(v)) || `<span class="muted">${L('（还没有释义，点“编辑”补上）', '(No English definition yet. Click “Edit” or “Add English definitions”.)')}</span>`}</div>
      ${ctx ? `<div class="vc-ctx">${markWord(ctx, v.w)}</div>` : ''}
      ${v.note ? `<div class="vc-note">${icon('edit')}${esc(v.note)}</div>` : ''}
      <div class="vc-src">${c ? `<span class="ctag" style="--cc:${esc(c.color)}">${esc(c.name)}</span>` : ''}${(v.tags || []).map(t => `<span class="tag">#${esc(t)}</span>`).join('')}${(v.src || []).map(srcChip).join('')}${alsoChips(v)}</div>
    </div>
    <div class="vc-side">
      ${levelDots(v)}
      <small class="${isDue(v) ? 'duet' : 'muted'}">${dueText(v)}${s.lapses ? L(` · 忘过 ${s.lapses} 次`, ` · forgotten ${s.lapses}×`) : ''}</small>
      <div class="row"><button class="btn sm ghost" data-v="edit">${icon('edit')}${L('编辑', 'Edit')}</button><button class="ibtn" data-v="del" title="${L('删除', 'Delete')}">${icon('trash')}</button></div>
    </div></article>`;
}
function renderVocabList() {
  const el = $('#vList'); if (!el) return;
  const list = filteredWords();
  if (!VOCAB.length) {
    el.innerHTML = `<div class="empty-big">${icon('cards')}<h3>${L('单词本还是空的', 'Your word book is empty')}</h3><p>${L('读课件或做题时划一下不认识的词，在弹出的词典里点“收藏”，它就会带着出处出现在这里。', 'Select an unfamiliar word on a slide or in a quiz and click “Save” in the dictionary. It shows up here with its source.')}</p></div>`;
    return;
  }
  if (!list.length) { el.innerHTML = `<p class="muted center">${L('没有符合条件的单词。', 'No words match.')}</p>`; return; }
  const sel = VB.sel, folded = new Set(store.get(foldKey(), []));
  el.classList.toggle('selecting', !!sel);
  const groups = groupWords(list);
  el.innerHTML = (sel ? `<div class="vb-bulk"><label class="check"><input type="checkbox" id="vAll" ${list.length && list.every(v => sel.has(v.w)) ? 'checked' : ''}><span>${L(`全选（${list.length}）`, `All (${list.length})`)}</span></label>
      <b>${L(`已选 ${sel.size} 个`, `${sel.size} selected`)}</b><span class="spacer"></span>
      <select id="vbMove" ${sel.size ? '' : 'disabled'}><option value="__">${L('移到课程…', 'Move to…')}</option>${courseOptions(NAMES.courses, '__none__')}</select>
      <button class="btn sm" id="vbReset" ${sel.size ? '' : 'disabled'}>${icon('redo')}${L('重新学', 'Relearn')}</button>
      <button class="btn sm danger ghost" id="vbDel" ${sel.size ? '' : 'disabled'}>${icon('trash')}${L('删除', 'Delete')}</button></div>` : '') +
    groups.map(g => {
      const fold = g.name && folded.has(g.key), due = g.items.filter(isDue).length;
      const body = g.items.map(VB.view === 'cards' ? vCardHTML : vRowHTML).join('');
      return `<section class="vgroup ${fold ? 'fold' : ''}" data-g="${esc(g.key)}">
        ${g.name ? `<header class="vg-head"><button class="vg-t" data-fold="${esc(g.key)}" aria-expanded="${!fold}">${icon('right')}<b>${esc(g.name)}</b><span class="vg-n">${g.items.length}</span>${due ? `<span class="vg-due">${L(`${due} 个待复习`, `${due} due`)}</span>` : ''}</button>
          <span class="spacer"></span>${sel ? `<button class="btn sm ghost" data-gpick="${esc(g.key)}">${L('选中这组', 'Select group')}</button>` : `<button class="btn sm ghost" data-greview="${esc(g.key)}" title="${L('把这一组的词全部复习一遍', 'Review every word in this group')}">${icon('cards')}${L('复习这组', 'Review group')}</button>`}</header>` : ''}
        <div class="vg-body ${VB.view === 'cards' ? 'vcards' : 'vrows'}">${fold ? '' : body}</div></section>`;
    }).join('');
}
// ---------- 单词详情：右侧抽屉，可以直接复习这个词
function startCustomReview(words) {
  if (!words.length) return;
  sessionStorage.setItem('kj.rvCustom', JSON.stringify({ words, back: location.hash.startsWith('#/vocab') ? location.hash.replace(/[?&]t=\d+/, '') : '#/vocab' }));
  location.hash = `#/vocab/review?custom=1&t=${Date.now()}`;
}
function closeWordPanel() {
  if (VB) VB.open = null;
  document.body.classList.remove('wp-on');
  const p = $('#wpanel'); if (p) { p.classList.remove('on'); setTimeout(() => { if (!VB?.open) p.remove(); }, 200); }
  $$('#vList .open').forEach(x => x.classList.remove('open'));
}
function stepWord(d) {
  const list = visibleWords(), i = list.indexOf(VB.open);
  const w = list[i + d]; if (w) openWordPanel(w);
}
function openWordPanel(w) {
  VB.open = w;
  let p = $('#wpanel');
  if (!p) {
    p = document.createElement('aside'); p.id = 'wpanel'; p.className = 'wpanel'; document.body.appendChild(p);
    p.addEventListener('click', onWordPanelClick);
    requestAnimationFrame(() => p.classList.add('on'));
  }
  document.body.classList.add('wp-on');
  paintWordPanel();
  $$('#vList [data-w]').forEach(x => x.classList.toggle('open', x.dataset.w === w));
  $(`#vList [data-w="${CSS.escape(w)}"]`)?.scrollIntoView({ block: 'nearest' });
}
function paintWordPanel() {
  const p = $('#wpanel'), v = VB?.open && findWord(VB.open);
  if (!p) return;
  if (!v) return closeWordPanel();
  const s = srsOf(v), st = isDue(v) ? 'due' : statusOf(v), c = NAMES.courses.find(x => x.id === v.course);
  const other = LANG === 'en' ? v.m : v.d, list = visibleWords(), i = list.indexOf(v.w);
  const ctxs = (v.src || []).filter(x => x.ctx), bare = (v.src || []).filter(x => !x.ctx), also = alsoChips(v);
  const tile = (b, l) => `<div><b>${b}</b><span>${l}</span></div>`;
  p.innerHTML = `
    <div class="wp-head">
      <button class="ibtn" data-wp="prev" ${i <= 0 ? 'disabled' : ''} title="${L('上一个（←）', 'Previous (←)')}">${icon('left')}</button>
      <small class="muted">${i >= 0 ? `${i + 1} / ${list.length}` : ''}</small>
      <button class="ibtn" data-wp="next" ${i < 0 || i >= list.length - 1 ? 'disabled' : ''} title="${L('下一个（→）', 'Next (→)')}">${icon('right')}</button>
      <span class="spacer"></span><button class="ibtn" data-wp="close" title="${L('关闭（Esc）', 'Close (Esc)')}">${icon('x')}</button></div>
    <div class="wp-body">
      <span class="vpill st-${st}">${ST_LABEL()[st]}</span>
      <div class="wp-word"><h2>${esc(v.w)}</h2><button class="ibtn" data-wp="say" title="${L('英式发音（P）', 'British pronunciation (P)')}">${icon('speak')}</button></div>
      ${v.uk ? `<div class="ph">/${esc(v.uk)}/</div>` : ''}
      <div class="wp-m">${esc(meaningOf(v)) || `<span class="muted">${L('还没有释义', 'No definition yet')}</span>`}</div>
      ${other ? `<div class="wp-m2">${esc(other)}</div>` : ''}
      <div class="wp-acts">
        <button class="btn primary" data-wp="review" title="${L('马上复习这个词（R）', 'Review this word now (R)')}">${icon('cards')}${L('复习这个词', 'Review this word')}</button>
        <button class="btn" data-wp="edit">${icon('edit')}${L('编辑', 'Edit')}</button>
        <button class="ibtn" data-wp="del" title="${L('删除', 'Delete')}">${icon('trash')}</button></div>
      <div class="wp-srs">
        ${tile(dueText(v), L('下次复习', 'Next review'))}
        ${tile(s.stability && !isNew(v) ? fmtDays(s.stability) : '—', L('记忆稳定性', 'Memory'))}
        ${tile(s.difficulty && !isNew(v) ? (+s.difficulty).toFixed(1) + '<small>/10</small>' : '—', L('难度', 'Difficulty'))}
        ${tile(s.reps || 0, L('复习次数', 'Reviews'))}
        ${tile(s.lapses || 0, L('忘记次数', 'Forgotten'))}
      </div>
      ${ctxs.length ? `<h4>${L('原句', 'In context')}</h4>${ctxs.map(x => `<div class="wp-ctx"><p>${markWord(x.ctx, v.w)}</p>${srcChip(x)}</div>`).join('')}` : ''}
      ${bare.length ? `<h4>${L('出处', 'Sources')}</h4><div class="vc-src">${bare.map(srcChip).join('')}</div>` : ''}
      ${also ? `<h4>${L('同一门课里还出现在', 'Also in this course')}</h4><div class="vc-src">${also}</div>` : ''}
      ${v.note ? `<h4>${L('备注', 'Notes')}</h4><p class="wp-note">${esc(v.note)}</p>` : ''}
      ${c || (v.tags || []).length ? `<div class="vc-src wp-tags">${c ? `<span class="ctag" style="--cc:${esc(c.color)}">${esc(c.name)}</span>` : ''}${(v.tags || []).map(t => `<span class="tag">#${esc(t)}</span>`).join('')}</div>` : ''}
      ${v.added ? `<p class="muted small">${L('加入于', 'Added')} ${new Date(v.added * 1000).toLocaleDateString()}</p>` : ''}
    </div>`;
}
async function onWordPanelClick(e) {
  if (e.target.closest('a[data-back]')) { setBack(L('回到单词本', 'Back to words')); return; }
  const b = e.target.closest('[data-wp]'); if (!b || !VB?.open) return;
  const w = VB.open, v = findWord(w), a = b.dataset.wp;
  if (a === 'close') return closeWordPanel();
  if (a === 'prev') return stepWord(-1);
  if (a === 'next') return stepWord(1);
  if (a === 'say') return speak(w);
  if (a === 'review') return startCustomReview([w]);
  if (a === 'edit') return wordDialog(v, () => { renderVocabPage(); paintWordPanel(); });
  if (a === 'del') {
    if (!await ask(L(`从单词本删除 “${w}”？复习记录也会一起删除。`, `Remove “${w}” from your word book? Its review history goes too.`))) return;
    const list = visibleWords(), next = list[list.indexOf(w) + 1] || list[list.indexOf(w) - 1];
    await removeWord(w); renderVocabPage(); toast(L('已删除', 'Deleted'));
    next && next !== w ? openWordPanel(next) : closeWordPanel();
  }
}
async function vbBulk(action, course) {
  const words = [...VB.sel];
  if (action === 'delete' && !await ask(L(`删除选中的 ${words.length} 个词？复习记录也会一起删除。`, `Delete ${words.length} words? Their review history goes too.`))) return;
  if (action === 'reset' && !await ask(L(`把 ${words.length} 个词当成新词重新学？之前的复习记录会清空。`, `Relearn ${words.length} words from scratch? Their review history is cleared.`))) return;
  try {
    const r = await api('vocab/bulk', { method: 'POST', json: { action, words, course } });
    VB.sel = new Set();
    await loadVocab(true); updateCount(); renderVocabPage();
    toast(L(`已处理 ${r.done} 个词`, `${r.done} words updated`));
  } catch (e) { toast(e.message); }
}
async function onVocabClick(e) {
  const a = e.target.closest('a[data-back]');
  if (a) { setBack(L('回到单词本', 'Back to words')); return; }
  const fold = e.target.closest('[data-fold]');
  if (fold) {
    const f = new Set(store.get(foldKey(), [])), k = fold.dataset.fold;
    f.has(k) ? f.delete(k) : f.add(k); store.set(foldKey(), [...f]);
    return renderVocabList();
  }
  const gr = e.target.closest('[data-greview], [data-gpick]');
  if (gr) {
    const g = groupWords(filteredWords()).find(x => x.key === (gr.dataset.greview ?? gr.dataset.gpick)); if (!g) return;
    if (gr.dataset.gpick != null) { const all = g.items.every(v => VB.sel.has(v.w)); g.items.forEach(v => all ? VB.sel.delete(v.w) : VB.sel.add(v.w)); return renderVocabList(); }
    return startCustomReview(g.items.map(v => v.w));
  }
  if (VB.sel) {
    if (e.target.id === 'vAll') { const list = filteredWords(); e.target.checked ? list.forEach(v => VB.sel.add(v.w)) : VB.sel.clear(); return renderVocabList(); }
    if (e.target.id === 'vbReset') return vbBulk('reset');
    if (e.target.id === 'vbDel') return vbBulk('delete');
    if (e.target.closest('.vb-bulk')) return;
    const card = e.target.closest('[data-w]');
    if (card && !e.target.closest('[data-v], a')) { const w = card.dataset.w; VB.sel.has(w) ? VB.sel.delete(w) : VB.sel.add(w); return renderVocabList(); }
  }
  const b = e.target.closest('[data-v]');
  if (!b) { const row = e.target.closest('[data-w]'); if (row && !e.target.closest('a, button, input')) openWordPanel(row.dataset.w); return; }
  const w = b.closest('[data-w]').dataset.w, v = findWord(w);
  if (b.dataset.v === 'say') return speak(w);
  if (b.dataset.v === 'edit') return wordDialog(v, () => renderVocabPage());
  if (b.dataset.v === 'del') {
    if (!await ask(L(`从单词本删除 “${w}”？复习记录也会一起删除。`, `Remove “${w}” from your word book? Its review history goes too.`))) return;
    await removeWord(w); renderVocabPage(); paintWordPanel(); toast(L('已删除', 'Deleted'));
  }
}
async function wordDialog(v, after) {
  if (!NAMES.courses.length) await loadNames();
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog">
    <div class="dlg-head"><h2>${esc(v.w)}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      ${(() => {
        const mF = `<label class="field"><span>${L('中文释义', 'Chinese meaning')}</span><input type="text" id="wM" value="${esc(v.m)}"></label>`;
        const dF = `<label class="field"><span>${L('英文释义', 'English definition')}</span><textarea id="wD" rows="2">${esc(v.d)}</textarea></label>`;
        return LANG === 'en' ? dF + mF : mF + dF;   // 当前语言的释义放前面
      })()}
      <div class="two"><label class="field"><span>${L('英式音标', 'British IPA')}</span><input type="text" id="wUk" value="${esc(v.uk)}" placeholder="${L('可空', 'optional')}"></label>
        <label class="field"><span>${L('所属课程', 'Course')}</span><select id="wCourse">${courseOptions(NAMES.courses, v.course)}</select></label></div>
      <label class="field"><span>${L('备注 / 例句 / 记忆方法', 'Notes / example / memory aid')}</span><textarea id="wNote" rows="3">${esc(v.note)}</textarea></label>
      <label class="field"><span>${L('标签（空格分隔）', 'Tags (space separated)')}</span><input type="text" id="wTags" value="${esc((v.tags || []).join(' '))}" placeholder="${L('例如 Mintzberg 考点', 'e.g. Mintzberg exam')}"></label>
      ${(v.src || []).length ? `<div class="note-box">${L('出处', 'Sources')}: ${v.src.map(srcChip).join(' ')}</div>` : ''}
    </div>
    <div class="dlg-foot"><button class="btn ghost sm" type="button" id="wReset" title="${L('把这个词当成新词重新学', 'Learn this word again from scratch')}">${icon('redo')}${L('重新学', 'Relearn')}</button>
      <button class="btn ghost sm" type="button" id="wLook">${icon('spark')}${L('查词补全', 'Fill from dictionary')}</button>
      <span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="wSave">${L('保存', 'Save')}</button></div></form>`;
  $('#wLook').onclick = async () => {
    const d = await fetchDict(v.w); await ensureEnglish(d, v.w);
    if (!$('#wM').value.trim() && (d.zh?.[0] || d.web?.[0])) $('#wM').value = d.zh?.[0] || d.web[0];
    if (!$('#wD').value.trim() && enDef(d)) $('#wD').value = enDef(d);
    if (!$('#wUk').value.trim() && d.uk) $('#wUk').value = d.uk;
  };
  $('#wSave').onclick = async e => {
    e.preventDefault();
    try {
      await patchWord(v.w, { m: $('#wM').value.trim(), d: $('#wD').value.trim(), uk: $('#wUk').value.trim(), note: $('#wNote').value.trim(),
        tags: $('#wTags').value.split(/[\s,，]+/).filter(Boolean), course: $('#wCourse').value || null });
    } catch (err) { return toast(err.message); }
    dlg.close(); after?.(); toast(L('已保存', 'Saved'));
  };
  $('#wReset').onclick = async () => {
    // 用一次“忘了”把它退回 0 级
    try { putLocal(await api(`vocab/${encodeURIComponent(v.w)}/review`, { method: 'POST', json: { grade: 'again' } })); } catch (err) { return toast(err.message); }
    dlg.close(); after?.(); toast(L('已退回新学阶段，10 分钟后出现在复习里', 'Reset to new. It will come up for review in 10 minutes.'));
  };
  $$('a[data-back]', dlg).forEach(a => a.onclick = () => { setBack(L('回到单词本', 'Back to words')); dlg.close(); });
  dlg.showModal();
}
function exportCsv() {
  const cell = x => `"${String(x ?? '').replace(/"/g, '""')}"`;
  const rows = [['word', 'meaning_zh', 'definition_en', 'uk', 'note', 'tags', 'course', 'sources', 'level', 'lapses', 'due']];
  for (const v of filteredWords()) {
    const s = srsOf(v);
    rows.push([v.w, v.m, v.d, v.uk, v.note, (v.tags || []).join(' '), NAMES.courses.find(c => c.id === v.course)?.name || '',
      (v.src || []).map(x => x.kind === 'deck' ? `${NAMES.decks[x.id] || x.id} p${x.page}` : `${NAMES.quizzes[x.id] || x.id} Q${x.n}`).join('; '),
      s.level || 0, s.lapses || 0, s.due ? new Date(s.due * 1000).toLocaleDateString() : '']);
  }
  const blob = new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: L('单词本.csv', 'word-book.csv') });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export { VB, showVocab, alsoChips, inCourse, renderVocabPage, heatmapHTML, missingWords, fillMissing, filteredWords, VB_GROUPS, ST_LABEL, groupWords, foldKey, visibleWords, vRowHTML, vCardHTML, renderVocabList, startCustomReview, closeWordPanel, stepWord, openWordPanel, paintWordPanel, onWordPanelClick, vbBulk, onVocabClick, wordDialog, exportCsv };
