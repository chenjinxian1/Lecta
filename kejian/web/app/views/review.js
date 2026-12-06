/* 复习：闪卡 / 拼写 */
import { api, toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { APP } from '../core/prefs.js';
import { autoSpeak, speak } from '../core/speech.js';
import { $, esc, icon, store } from '../core/util.js';
import { VLOG, VOCAB, dayKey, findWord, fmtDays, isNew, levelDots, loadNames, loadVocab, markWord, meaningOf, nextInterval, putLocal, srcChip, srsOf, studyQueue, todayLog, vbGoal, vbStreak, vkey } from '../features/vocab-data.js';
import { cleanup, pageBar, paintNav, setCleanup, wireBar } from '../router.js';
import { setBack } from './quiz.js';

/* ================================================================ 复习：闪卡 / 拼写 / 选择 */
// 排期用 FSRS（服务器算）。三种练法都落到同一个评分：忘了 / 模糊 / 认识 / 太简单
let RV = null;
const RV_MODES = () => [['flash', L('闪卡', 'Flashcards'), L('看词回想意思，自己打分', 'See the word, recall it, grade yourself')],
  ['spell', L('拼写', 'Spelling'), L('看释义、听发音，拼出单词', 'Read the meaning, hear it, type the word')],
  ['choice', L('选择', 'Choice'), L('四选一选出正确释义', 'Pick the right meaning of four')]];
async function openReview(course, all, customFlag) {
  document.body.classList.remove('reading');
  document.title = L('复习单词', 'Review') + ' · ' + APP();
  $('#app').innerHTML = pageBar('vocab') + `<main class="review" id="rv"><div class="skel h"></div></main>`;
  wireBar();
  try { await Promise.all([loadVocab(true), loadNames()]); } catch (e) { toast(e.message); return; }
  let custom = null;
  if (customFlag) { try { custom = JSON.parse(sessionStorage.getItem('kj.rvCustom') || 'null'); } catch {} }
  const pool = custom ? VOCAB : VOCAB.filter(v => !course || (course === '-' ? !v.course : v.course === course));
  const queue = custom ? custom.words.map(findWord).filter(Boolean) : all ? pool.slice().sort(() => Math.random() - .5) : studyQueue(pool);
  RV = { queue: queue.map(v => v.w), done: 0, total: queue.length, again: new Set(), grades: { again: 0, hard: 0, good: 0, easy: 0 },
         shown: false, rev: store.get('rv.rev', false), mode: store.get('rv.mode', 'flash'), course, all, pool,
         back: custom?.back || `#/vocab${course ? '?course=' + encodeURIComponent(course) : ''}`, startToday: todayLog().n, custom: !!custom };
  const onKey = e => {
    if (!RV || !RV.queue.length) return;
    if (e.target.id === 'rvIn') {                                   // 拼写框里：Enter 检查 / 提交
      if (e.key === 'Enter') { e.preventDefault(); RV.shown ? grade(RV.suggest || 'good') : checkSpell(); }
      return;
    }
    if (e.target.closest('input, textarea, select, dialog') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    if (k === 'Escape') { location.hash = RV.back; return; }
    if (k.toLowerCase() === 'p') return speak(RV.queue[0]);
    if (!RV.shown) {
      if (RV.mode === 'choice' && RV.opts && /^[1-4]$/.test(k)) return pickChoice(+k - 1);
      if ((k === ' ' || k === 'Enter') && RV.mode !== 'spell') { e.preventDefault(); reveal(); }
      return;
    }
    if (/^[1-4]$/.test(k)) grade(['again', 'hard', 'good', 'easy'][+k - 1]);
    else if ((k === 'Enter' || k === ' ') && RV.suggest) { e.preventDefault(); grade(RV.suggest); }
  };
  document.addEventListener('keydown', onKey);
  setCleanup(() => { document.removeEventListener('keydown', onKey); RV = null; });
  $('#rv').addEventListener('click', onReviewClick);
  renderCard();
}
// 选择题的干扰项：同课程里别的词的释义
function choiceOptions(v) {
  const mean = meaningOf(v); if (!mean) return null;
  const others = [...new Set((RV.pool.length >= 8 ? RV.pool : VOCAB).filter(x => vkey(x.w) !== vkey(v.w)).map(meaningOf).filter(m => m && m !== mean))];
  if (others.length < 3) return null;
  const pick = others.sort(() => Math.random() - .5).slice(0, 3);
  const opts = [...pick, mean].sort(() => Math.random() - .5);
  return { opts, ans: opts.indexOf(mean) };
}
const blankWord = (ctx, w) => esc(ctx).replace(new RegExp(esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '<span class="blank">＿＿＿</span>');
function renderCard() {
  const el = $('#rv'); if (!el || !RV) return;
  if (!RV.queue.length) return renderSummary();
  const v = findWord(RV.queue[0]);
  if (!v) { RV.queue.shift(); return renderCard(); }
  let mode = RV.mode;
  if (mode === 'choice' && !RV.shown && !RV.opts) { RV.opts = choiceOptions(v); if (!RV.opts) mode = 'flash'; }
  if (mode === 'choice' && !RV.opts) mode = 'flash';
  if (mode === 'spell' && !meaningOf(v) && !(v.src || []).some(s => s.ctx)) mode = 'flash';   // 没有释义也没有原句，拼不了
  const pct = RV.total ? Math.round(RV.done / RV.total * 100) : 0;
  const ctxs = (v.src || []).filter(s => s.ctx).slice(0, 2);
  const mean = meaningOf(v), fresh = isNew(v);
  const wordHTML = `<div class="fc-w">${esc(v.w)}</div>${v.uk ? `<div class="ph">/${esc(v.uk)}/</div>` : ''}`;
  let front;
  if (mode === 'spell') {
    front = `<div class="fc-m big">${esc(mean) || ''}</div>${ctxs[0] ? `<div class="vc-ctx">${blankWord(ctxs[0].ctx, v.w)}</div>` : ''}
      <div class="spell ${RV.shown ? (RV.suggest === 'again' ? 'bad' : 'ok') : ''}">
        <input id="rvIn" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${L('拼出这个词，回车检查', 'Type the word, press Enter')}" value="${esc(RV.typed || '')}" ${RV.shown ? 'readonly' : ''}>
        ${RV.shown ? '' : `<button class="btn sm ghost" data-r="hint" title="${L('提示一个字母（会记为“模糊”）', 'Reveal a letter (counts as “hard”)')}">${L('提示', 'Hint')}${RV.hint ? ` ${RV.hint}` : ''}</button>`}
      </div>
      ${RV.hint && !RV.shown ? `<div class="hintw">${esc(v.w.slice(0, RV.hint))}${'·'.repeat(Math.max(0, v.w.length - RV.hint))}</div>` : ''}`;
  } else if (mode === 'choice') {
    const o = RV.opts;
    front = `${wordHTML}<div class="choices">${o.opts.map((m, i) => {
      const cls = !RV.shown ? '' : i === o.ans ? 'right' : i === RV.picked ? 'wrong' : 'other';
      return `<button class="opt ${cls}" data-c="${i}" ${RV.shown ? 'disabled' : ''}><span class="key">${i + 1}</span><span class="txt">${esc(m)}</span></button>`;
    }).join('')}</div>`;
  } else {
    front = RV.rev
      ? `<div class="fc-m big">${esc(mean) || `<span class="muted">${L('（没有释义）', '(no definition)')}</span>`}</div><p class="muted">${L('想一想英文怎么说', 'Which word is this?')}</p>`
      : wordHTML;
  }
  const back = `
    ${mode === 'spell' || (mode === 'flash' && RV.rev) ? wordHTML : ''}
    ${mode === 'spell' && RV.typed && RV.suggest === 'again' ? `<div class="spell-diff">${L('你拼的', 'You typed')}：<s>${esc(RV.typed)}</s></div>` : ''}
    ${mode === 'flash' && !RV.rev ? `<div class="fc-m">${esc(mean) || `<span class="muted">${L('（没有释义，复习完可以在单词本里补上）', '(No definition yet. Add one in the word book after reviewing.)')}</span>`}</div>` : ''}
    ${mode === 'choice' ? '' : ''}
    ${v.note ? `<div class="vc-note">${icon('edit')}${esc(v.note)}</div>` : ''}
    ${ctxs.map(s => `<div class="vc-ctx">${markWord(s.ctx, v.w)}</div>`).join('')}
    <div class="vc-src">${(v.src || []).map(srcChip).join('')}</div>`;
  const g = (k, l, n) => `<button class="grade g-${k} ${RV.suggest === k ? 'sug' : ''}" data-g="${k}"><b>${l}</b><small>${fmtDays(nextInterval(v, k))}</small><kbd>${n}</kbd></button>`;
  const modeBtns = RV_MODES().map(([k, l, t]) => `<button data-mode="${k}" class="${RV.mode === k ? 'on' : ''}" title="${t}">${l}</button>`).join('');
  el.innerHTML = `
    <div class="rv-top"><a class="btn ghost sm" href="${RV.back}">${icon('left')}${L('结束', 'Finish')}</a>
      <span class="meter"><i style="width:${pct}%"></i></span><span class="muted">${RV.done} / ${RV.total}${RV.again.size ? L(` · 再来 ${RV.again.size}`, ` · again ${RV.again.size}`) : ''}</span>
      <div class="seg rv-modes">${modeBtns}</div>
      ${mode === 'flash' ? `<button class="chip-btn" id="rvRev" aria-pressed="${RV.rev}" title="${L('先看中文，回想英文', 'See the definition first, recall the word')}">${L('中→英', 'Def → word')}</button>` : ''}</div>
    <article class="flash ${RV.shown ? 'shown' : ''} m-${mode}">
      ${fresh ? `<span class="new-badge">${L('新词', 'New')}</span>` : ''}
      <div class="fc-front">${front}<button class="ibtn" data-r="say" title="${L('发音', 'Pronounce')} (P)">${icon('speak')}</button>${levelDots(v)}</div>
      ${RV.shown ? `<div class="fc-back">${back}</div>`
        : mode === 'flash' ? `<button class="btn primary reveal" data-r="show">${L('显示答案', 'Show answer')} <kbd>${L('空格', 'Space')}</kbd></button>`
        : mode === 'spell' ? `<button class="btn primary reveal" data-r="check">${L('检查', 'Check')} <kbd>Enter</kbd></button>`
        : `<button class="btn ghost reveal" data-r="show">${L('不知道，看答案', 'I don’t know, show me')}</button>`}
    </article>
    ${RV.shown ? `<div class="grades">${g('again', L('忘了', 'Forgot'), 1)}${g('hard', L('模糊', 'Hard'), 2)}${g('good', L('认识', 'Good'), 3)}${g('easy', L('太简单', 'Easy'), 4)}</div>
      ${RV.suggest ? `<p class="muted center small">${L('按 Enter 采用高亮的评分，也可以自己改', 'Enter takes the highlighted grade; you can pick another')}</p>` : ''}` : ''}`;
  RV.cur = mode;
  if (!RV.shown && autoSpeak && (mode === 'spell' || (mode !== 'flash' || !RV.rev))) speak(v.w);
  $('#rvRev') && ($('#rvRev').onclick = () => { RV.rev = !RV.rev; store.set('rv.rev', RV.rev); renderCard(); });
  if (mode === 'spell' && !RV.shown) $('#rvIn')?.focus();
}
function reveal() {
  RV.shown = true;
  if (RV.cur === 'choice') RV.suggest = 'again';
  if (RV.cur === 'spell') { RV.typed = $('#rvIn')?.value || ''; RV.suggest = 'again'; }
  renderCard();
  if (RV.rev && autoSpeak) speak(RV.queue[0]);
}
const normW = s => String(s || '').trim().toLowerCase().replace(/[\s\-‐–]+/g, ' ').replace(/[’']/g, "'");
function checkSpell() {
  const v = findWord(RV.queue[0]); if (!v) return;
  RV.typed = $('#rvIn')?.value || '';
  if (!RV.typed.trim()) return $('#rvIn')?.focus();
  const ok = normW(RV.typed) === normW(v.w);
  RV.suggest = !ok ? 'again' : RV.hint ? 'hard' : 'good';
  RV.shown = true;
  renderCard();
  speak(v.w);
}
function pickChoice(i) {
  if (RV.shown || !RV.opts) return;
  RV.picked = i;
  RV.suggest = i === RV.opts.ans ? 'good' : 'again';
  RV.shown = true;
  renderCard();
}
async function grade(g) {
  const w = RV.queue[0];
  let v;
  try { v = await api(`vocab/${encodeURIComponent(w)}/review`, { method: 'POST', json: { grade: g } }); }
  catch (e) { return toast(e.message); }
  if (!RV) return;
  putLocal(v);
  const day = (VLOG[dayKey()] = VLOG[dayKey()] || { n: 0, new: 0, again: 0 });
  day.n++; if (g === 'again') day.again++;
  if (srsOf(v).reps === 1) day.new++;
  RV.grades[g]++;
  RV.queue.shift();
  // 还在“刚学 / 重学”的短间隔里：过几张卡再出现一次
  const wait = (srsOf(v).due || 0) - Date.now() / 1000;
  if (wait < 20 * 60 && ['learning', 'relearning'].includes(srsOf(v).state)) {
    RV.again.add(w);
    RV.queue.splice(Math.min(g === 'again' ? 3 : 6, RV.queue.length), 0, w);
  } else { RV.done++; RV.again.delete(w); }
  Object.assign(RV, { shown: false, suggest: null, opts: null, picked: null, typed: '', hint: 0 });
  renderCard();
}
function onReviewClick(e) {
  if (e.target.closest('a[data-back]')) return setBack(L('回到复习', 'Back to review'));
  const m = e.target.closest('[data-mode]');
  if (m) { RV.mode = m.dataset.mode; store.set('rv.mode', RV.mode); Object.assign(RV, { shown: false, suggest: null, opts: null, picked: null, typed: '', hint: 0 }); return renderCard(); }
  const c = e.target.closest('[data-c]');
  if (c && !c.disabled) return pickChoice(+c.dataset.c);
  const b = e.target.closest('[data-r], [data-g]'); if (!b) return;
  if (b.dataset.g) return grade(b.dataset.g);
  if (b.dataset.r === 'say') return speak(RV.queue[0]);
  if (b.dataset.r === 'show') return reveal();
  if (b.dataset.r === 'check') return checkSpell();
  if (b.dataset.r === 'hint') {
    const v = findWord(RV.queue[0]);
    RV.typed = $('#rvIn')?.value || '';
    RV.hint = Math.min((RV.hint || 0) + 1, v.w.length - 1);
    renderCard();
  }
}
function renderSummary() {
  const el = $('#rv'), G = RV.grades;
  paintNav('vocab');
  const pool = VOCAB.filter(v => !RV.course || (RV.course === '-' ? !v.course : v.course === RV.course));
  const left = RV.custom ? 0 : studyQueue(pool).length;
  const t = todayLog(), goal = vbGoal(), streak = vbStreak();
  const ok = RV.total ? Math.round((G.good + G.easy + G.hard) / Math.max(1, G.again + G.hard + G.good + G.easy) * 100) : 0;
  el.innerHTML = `<div class="rv-done">
    <div class="art">${icon('check')}</div>
    <h2>${RV.total ? L(`这一轮完成：${RV.total} 个词`, `Session done: ${RV.total} words`) : L('现在没有要复习的词', 'Nothing to review right now')}</h2>
    ${RV.total ? `<div class="qnums sm"><div><b class="bad">${G.again}</b><span>${L('忘了', 'Forgot')}</span></div><div><b>${G.hard}</b><span>${L('模糊', 'Hard')}</span></div>
      <div><b class="ok">${G.good}</b><span>${L('认识', 'Good')}</span></div><div><b class="ok">${G.easy}</b><span>${L('太简单', 'Easy')}</span></div><div><b>${ok}%</b><span>${L('记得', 'Recalled')}</span></div></div>` : ''}
    <div class="rv-today"><span>${icon('cards')}${L(`今天复习了 ${t.n} 次 / 目标 ${goal}`, `${t.n} reviews today / goal ${goal}`)}</span>
      <span class="meter"><i style="width:${Math.min(100, t.n / goal * 100)}%"></i></span>
      ${streak ? `<span class="streak">🔥 ${L(`连续 ${streak} 天`, `${streak}-day streak`)}</span>` : ''}</div>
    <p class="muted">${RV.total ? L('排期用 FSRS 记忆模型：记得牢的词间隔拉长，常忘的词更快再见。', 'Scheduling uses the FSRS memory model: solid words come back later, shaky ones sooner.')
      : L('收藏的词会在到期那天出现在这里；新词每天按上限放进来。也可以点“全部过一遍”考前突击。', 'Saved words appear on the day they are due, and new words come in up to your daily limit. Use “Review all” to cram before an exam.')}</p>
    <div class="row center">${left ? `<a class="btn primary" href="#/vocab/review?${RV.course ? 'course=' + encodeURIComponent(RV.course) + '&' : ''}t=${Date.now()}">${L(`继续 ${left} 个`, `${left} more`)}</a>` : ''}
      <a class="btn" href="${RV.back}">${L('回单词本', 'Back to words')}</a></div></div>`;
}

export { RV, RV_MODES, openReview, choiceOptions, blankWord, renderCard, reveal, normW, checkSpell, pickChoice, grade, onReviewClick, renderSummary };
