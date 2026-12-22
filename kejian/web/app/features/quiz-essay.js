/* 大题的作答区：先写（或者只列要点），再对照采分点，自己勾、自己说会不会。不判分，不用 AI。
   页面（views/quiz.js）负责题干、底栏和右边的课件；这里负责中间这一块，变了就用 on.* 告诉页面。 */
import { api } from '../core/api.js';
import { L, LANG, forLang, pl } from '../core/i18n.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { hints, markAnswer, markModel, mentions, missed, score, words } from '../components/essay.js';
import { quizText } from '../components/quiz-text.js';

/* ---------------------------------------------------------------- 写的内容：先放浏览器里，再交给电脑 */
const KEY = id => 'essay.' + id;
const local = (id, n) => store.get(KEY(id), {})[n];
function keep(id, n, v) { const all = store.get(KEY(id), {}); if (v) all[n] = v; else delete all[n]; Object.keys(all).length ? store.set(KEY(id), all) : localStorage.removeItem('kj.' + KEY(id)); }
const forgetDrafts = id => localStorage.removeItem('kj.' + KEY(id));
const pack = st => ({ text: st.text, ...(st.hit ? { hit: [...st.hit].sort((a, b) => a - b) } : {}) });
// 存到电脑上。旧版后台没有这个接口、或者没连上：留在浏览器里，下次打开还在
let noDraft = false;
async function saveDraft(id, n, st) {
  const v = pack(st); keep(id, n, v); if (noDraft) return false;
  try { await api(`quizzes/${encodeURIComponent(id)}/draft`, { method: 'POST', json: { n, ...v } }); }
  catch (e) { noDraft = e.status === 404 && !(await api('settings').catch(() => ({}))).quiz_types; return false; }
  if (JSON.stringify(local(id, n)) === JSON.stringify(v)) keep(id, n, null);
  return true;
}
/* 一道大题现在的样子。rec 是电脑上的记录；mine 是还没交上去的草稿 */
function essayState(rec = {}, mine = null) {
  const src = mine || rec, hit = Array.isArray(src.hit) ? new Set(src.hit) : rec.a != null ? new Set() : null;
  return { text: src.text || '', hit, stage: hit ? 'check' : 'write', hints: 0, cur: -1, all: false, prev: rec.prev || null };
}

/* ---------------------------------------------------------------- 画出来 */
const pageLabel = p => p.page ? L(`第 ${p.page} 页`, `Slide ${p.page}`) : '';
const marksLabel = p => p.marks ? L(`${p.marks} 分`, pl(p.marks, 'mark')) : '';
const countText = st => { const n = words(st.text); return n ? L(`${n} 词`, pl(n, 'word')) : ''; };

function hintsHTML(q, st) {
  return hints(q).slice(0, st.hints).map(h => h.frame
    ? `<li class="es-frame"><b>${L('可以这样组织', 'One way to organise it')}</b><ol>${h.frame.map(x => `<li>${esc(x)}</li>`).join('')}</ol></li>`
    : `<li><b>${L(`要点 ${h.i + 1}`, `Point ${h.i + 1}`)}</b><span>${esc(h.point.t)}${LANG === 'zh' && h.point.zh ? `<small>${esc(h.point.zh)}</small>` : ''}</span></li>`).join('');
}
function writeHTML(q, st) {
  const gone = missed(q, st.prev?.hit).length;
  return `<div class="es-write">
    ${gone ? `<p class="es-prev">${icon('bulb')}${L(`上次漏了 ${gone} 条采分点，这次看看能不能写全。`, `You missed ${pl(gone, 'point')} last time. See if you can cover them all.`)}</p>` : ''}
    <textarea id="esText" rows="7" spellcheck="false" aria-label="${L('你的答案', 'Your answer')}" placeholder="${L('像考试那样写一段，或者只列几个关键词。在心里答也行，想好了就点“对照采分点”。', 'Write it as you would in the exam, or just list key words. You can also answer in your head and then check the points.')}">${esc(st.text)}</textarea>
    <p class="es-count"><span id="esCount">${countText(st)}</span><span id="esSaved" role="status"></span></p>
    <ol class="es-hints" aria-live="polite">${hintsHTML(q, st)}</ol></div>`;
}
function gotText(q, st) {
  const s = score(q, st.hit), n = st.hit.size, N = q.points.length;
  return L(`写到 ${n} / ${N} 条${s ? `，按勾选是 ${s.got} / ${s.all} 分` : ''}`, `${n} of ${N} points${s ? `, ${s.got} / ${s.all} marks by your ticks` : ''}`);
}
function pointHTML(q, st, found, p, i) {
  const on = st.hit.has(i), was = missed(q, st.prev?.hit).includes(i), en = p.en || '', why = LANG === 'zh' ? p.why : forLang(p.why);
  return `<li class="es-pt ${on ? 'got' : ''} ${i === st.cur ? 'on' : ''}" data-row="${i}">
    <button type="button" class="es-tick" role="checkbox" aria-checked="${on}" data-tick="${i}" aria-label="${L('写到了：', 'I wrote: ')}${esc(p.t)}">${icon('check')}</button>
    <button type="button" class="es-name" data-open="${i}" aria-expanded="${i === st.cur}"><span><b>${i + 1}. ${esc(p.t)}</b>${LANG === 'zh' && p.zh ? `<span class="zh">${esc(p.zh)}</span>` : ''}</span>
      <small>${was ? `<em>${L('上次漏了', 'missed last time')}</em>` : ''}${[marksLabel(p), pageLabel(p)].filter(Boolean).map(x => `<i>${x}</i>`).join('')}</small></button>
    <div class="es-more"><div>
      ${en ? `<p class="es-en">${esc(en)}</p>` : ''}${why ? `<p class="es-why">${esc(why)}</p>` : ''}
      ${found[i] ? `<p class="es-auto">${L(`你写到了“${esc(found[i].key)}”，先替你勾上了。不对就点掉。`, `You wrote “${esc(found[i].key)}”, so this is ticked for you. Untick it if that is wrong.`)}</p>` : ''}
      <div class="es-slot" data-slot="${i}"></div></div></div></li>`;
}
function checkHTML(q, st, found, extra) {
  const about = LANG === 'zh' ? q.exp_zh : q.exp_en || forLang(q.exp_zh), n = found.filter(Boolean).length;
  return `<div class="es-check">
    ${st.text.trim() ? `<section class="es-mine"><header><h2>${L('我写的', 'My answer')}</h2><small>${[countText(st), n && L(`提到 ${n} 条采分点`, `mentions ${pl(n, 'point')}`)].filter(Boolean).join(L('，', ', '))}</small>
      <button type="button" class="btn sm ghost" data-es="edit">${icon('edit')}${L('接着写', 'Keep writing')}</button></header><div class="es-text">${markAnswer(st.text, found)}</div></section>` : ''}
    <header class="es-ph"><h2>${L('采分点', 'Points to cover')}</h2><small id="esGot">${gotText(q, st)}</small><button type="button" class="btn sm ghost" data-es="all" aria-pressed="${st.all}">${st.all ? L('只看一条', 'One at a time') : L('全部展开', 'Show all')}</button></header>
    <ol class="es-pts ${st.all ? 'all' : ''}">${q.points.map((p, i) => pointHTML(q, st, found, p, i)).join('')}</ol>
    ${about ? `<section><h2>${L('这题在考什么', 'What this tests')}</h2><div class="qrich">${quizText(about)}</div></section>` : ''}
    ${q.frame?.length ? `<section><h2>${L('怎么组织', 'How to organise it')}</h2><ol class="es-way">${q.frame.map(x => `<li>${esc(x)}</li>`).join('')}</ol></section>` : ''}
    ${q.model ? `<details class="es-model"><summary>${icon('right')}<b>${L('参考答案', 'Model answer')}</b><small>${L(`${words(q.model)} 词，编号对应采分点`, `${pl(words(q.model), 'word')}; numbers match the points`)}</small></summary>
      <div class="es-en">${markModel(q.model, q.points.length)}</div>${LANG === 'zh' && q.model_zh ? `<div class="es-why">${markModel(q.model_zh, q.points.length)}</div>` : ''}</details>` : ''}
    ${q.pitfalls?.length ? `<section class="es-pit"><h2>${L('容易丢分', 'Easy marks to lose')}</h2><ul>${q.pitfalls.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
    ${extra}</div>`;
}

/* 放进 root 里。on：{ change() 底栏要更新, save(立刻存吗) 内容变了, point(i, 用户点的吗) 换到第 i 个采分点 }；extra() 是最后的关键词表 */
function mountEssay(root, q, st, { on, extra = () => '' }) {
  let found = [];
  const paint = () => {
    if (st.stage === 'check') { found = mentions(q, st.text); root.innerHTML = checkHTML(q, st, found, extra()); return; }
    root.innerHTML = writeHTML(q, st); grow();
  };
  const grow = () => { const t = $('#esText', root); if (t && !CSS.supports('field-sizing', 'content')) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; } };
  function select(i, by = false) {
    if (i < 0 || i >= q.points.length) return;
    st.cur = i;
    $$('.es-pt', root).forEach((li, k) => { li.classList.toggle('on', k === i); $('.es-name', li).setAttribute('aria-expanded', k === i || st.all); });
    if (by) $$('.es-pt', root)[i].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    on.point(i, by);
  }
  function tick(i) {
    if (st.stage !== 'check' || !q.points[i]) return;
    const li = $$('.es-pt', root)[i], had = st.hit.has(i);
    had ? st.hit.delete(i) : st.hit.add(i);
    li.classList.toggle('got', !had); $('.es-tick', li).setAttribute('aria-checked', !had);
    $('#esGot', root).textContent = gotText(q, st);
    on.change(); on.save(true);
  }
  // 去对照：提到关键词的先勾上，从第一条没写到的开始看
  function compare() {
    if (st.stage === 'check') return;
    st.stage = 'check'; st.hit = new Set(mentions(q, st.text).flatMap((m, i) => m ? [i] : []));
    paint(); root.firstElementChild.classList.add('just');
    const first = q.points.findIndex((_, i) => !st.hit.has(i));
    on.change(); on.save(true); select(first < 0 ? 0 : first);
  }
  function hint() {
    if (st.stage !== 'write' || st.hints >= hints(q).length) return;
    st.hints++; $('.es-hints', root).innerHTML = hintsHTML(q, st);
    const last = $('.es-hints', root).lastElementChild; last.classList.add('new'); last.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    on.change();
  }
  const input = e => {
    if (e.target.id !== 'esText') return;
    st.text = e.target.value; grow(); $('#esCount', root).textContent = countText(st); $('#esSaved', root).textContent = ''; on.save();
  };
  const click = e => {
    const tk = e.target.closest('[data-tick]'), op = e.target.closest('[data-open]'), pt = e.target.closest('[data-pt]'), act = e.target.closest('[data-es]')?.dataset.es;
    if (tk) return tick(+tk.dataset.tick);
    if (op) { const i = +op.dataset.open; if (i === st.cur && !st.all) { st.cur = -1; return $$('.es-pt', root).forEach(li => { li.classList.remove('on'); $('.es-name', li).setAttribute('aria-expanded', 'false'); }); } return select(i); }
    if (pt) return select(+pt.dataset.pt, true);
    if (act === 'edit') { st.stage = 'write'; st.hit = null; paint(); on.change(); on.save(true); const t = $('#esText', root); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
    if (act === 'all') { st.all = !st.all; $('.es-pts', root).classList.toggle('all', st.all); const b = $('[data-es="all"]', root); b.setAttribute('aria-pressed', st.all); b.textContent = st.all ? L('只看一条', 'One at a time') : L('全部展开', 'Show all'); $$('.es-name', root).forEach((x, k) => x.setAttribute('aria-expanded', st.all || k === st.cur)); }
  };
  // 键盘：1–9 勾选，↑ ↓ 换采分点。用掉了就返回 true
  function key(k) {
    if (st.stage !== 'check') return false;
    if (/^[1-9]$/.test(k) && q.points[k - 1]) { tick(k - 1); return true; }
    if (k === 'ArrowDown' || k === 'ArrowUp') { select(Math.max(0, Math.min(q.points.length - 1, st.cur + (k === 'ArrowDown' ? 1 : -1))), true); return true; }
    return false;
  }
  root.addEventListener('input', input); root.addEventListener('click', click);
  paint();
  return {
    compare, hint, key, paint, select,
    saved: ok => { const s = $('#esSaved', root); if (s) s.textContent = ok ? L('已保存', 'Saved') : L('先存在这个浏览器里', 'Kept in this browser'); },
    got: () => gotText(q, st), left: () => hints(q).length - st.hints, slot: () => $(`.es-pt.on .es-slot`, root),
  };
}

export { essayState, forgetDrafts, keep as keepDraft, local as localDraft, mountEssay, pack as packDraft, saveDraft };
