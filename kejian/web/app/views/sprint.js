/* 考前冲刺：倒计时和每日计划、概念族卡、信号词速配、长题干拆解、限时模拟。设计见 docs/design-sprint.md
   首页：顶部是整份计划的日程条（每天一格，点哪天看哪天），下面是当天任务、今天的数据和各章进度。
   练习页：顶部固定一条进度栏（退出、题号、每题对错格子、计时），题目在中间一栏。 */
import { api, toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { calm } from '../core/motion.js';
import { arrive, setCleanup } from '../core/nav.js';
import { APP } from '../core/prefs.js';
import { $, $$, esc, icon } from '../core/util.js';
import { saveProgress, sprintBase, taskRow } from '../features/sprint-tasks.js';
import { pageBar, refreshNav, wireBar } from '../shell.js';

let SP = null;                                   // 当前打开的冲刺（含 progress）
let SEL = null;                                  // 首页选中的计划天（null = 今天）
const DAY = 864e5;
const today = () => iso(new Date());
function iso(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function parse(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
const examOf = sp => sp.progress?.exam || sp.exam;
const daysLeft = sp => Math.round((parse(examOf(sp)) - parse(today())) / DAY);
// 计划的最后一天是考试前一天
const dateOfDay = (sp, day) => iso(new Date(parse(examOf(sp)) - (sp.plan.length - day + 1) * DAY));
function todayPlan(sp) {
  const n = sp.plan.length; if (!n) return null;
  const idx = n - daysLeft(sp);                  // 0 起：今天对应计划的第几项
  return { idx, day: sp.plan[Math.min(Math.max(idx, 0), n - 1)], before: idx < 0, after: idx >= n };
}
const famById = id => SP.families.find(f => f.id === id);
const chOfFam = id => famById(id)?.ch || '';
const item = k => SP.progress.items[k] || null;
const base = () => sprintBase(SP.id);
const WD = '日一二三四五六';
function fmtDate(s, long) {
  const d = parse(s);
  return L(`${d.getMonth() + 1} 月 ${d.getDate()} 日${long ? ' 周' + WD[d.getDay()] : ''}`,
    d.toLocaleDateString('en-GB', long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' }));
}
const mmss = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const scrollNear = el => el?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });

async function load(id) {
  SP = await api('sprints/' + encodeURIComponent(id));
  return SP;
}
async function rec(ops) {
  try { SP.progress = await saveProgress(SP.id, ops); }
  catch (e) { toast(e.message); }
}
function shell(inner, title) {
  document.body.classList.remove('reading');
  document.title = title + ' · ' + APP();
  $('#app').innerHTML = pageBar('sprint') + `<main class="lib sprint" id="sp">${inner}</main>`;
  wireBar(); refreshNav('sprint');
}
const back = () => `<a class="sp-back" href="${base()}">${icon('left')}${esc(SP.title)}</a>`;

/* ================================================================ 入口 */
async function openSprint(id, sub, qs) {
  if (!id) return showList();
  const here = arrive();
  shell(`<div class="skel h"></div>`, L('考前冲刺', 'Exam sprint'));
  try { await load(id); } catch (e) { if (here()) $('#sp').innerHTML = `<div class="empty-big"><h3>${esc(e.message)}</h3></div>`; return; }
  if (!here()) return;
  $('#sp').onclick = $('#sp').onchange = null;
  if (sub === 'fam') return showFamilies(qs);
  if (sub === 'signal') return runSignal(qs);
  if (sub === 'stem') return runStem(qs);
  showHome();
}

async function showList() {
  const here = arrive();
  shell(`<div class="skel h"></div>`, L('考前冲刺', 'Exam sprint'));
  let list = [];
  try { list = (await api('sprints')).sprints; } catch (e) { toast(e.message); }
  if (!here()) return;
  if (list.length === 1) { location.replace(`#/sprint/${encodeURIComponent(list[0].id)}`); return; }
  $('#sp').innerHTML = `<div class="lib-head"><div><h1>${L('考前冲刺', 'Exam sprint')}</h1>
    <p>${L('每场考试一份冲刺：倒计时、每日任务和读题训练。让 AI 按 docs/design-sprint.md 写好后，用 kejian sprint save 保存。', 'One sprint per exam: a countdown, daily tasks and reading drills. Ask the AI to write one (see docs/design-sprint.md) and save it with kejian sprint save.')}</p></div></div>
    ${list.length ? `<div class="sp-list">${list.map(s => `<a class="sp-card" href="#/sprint/${encodeURIComponent(s.id)}"><b>${esc(s.title)}</b>
      <span>${L(`${s.exam} 考试，${s.days} 天计划，${s.stems} 道长题干`, `Exam on ${s.exam}, ${s.days}-day plan, ${s.stems} long questions`)}</span>${icon('right')}</a>`).join('')}</div>`
      : `<div class="empty-big">${icon('spark')}<h3>${L('还没有冲刺', 'No sprint yet')}</h3></div>`}`;
}

/* ================================================================ 首页 */
function acc(prefix, filter) {
  const ks = Object.entries(SP.progress.items).filter(([k]) => k.startsWith(prefix) && filter(k.slice(2)));
  const n = ks.reduce((a, [, v]) => a + v.n, 0), ok = ks.reduce((a, [, v]) => a + v.ok, 0);
  return { seen: ks.length, n, ok, pct: n ? Math.round(ok / n * 100) : null };
}
// 日程条上每天的小标签：这一天练哪一章
function dayTag(d) {
  if (d.tasks.some(t => t.kind === 'mock')) return L('模拟', 'Mock');
  const chs = new Set();
  d.tasks.forEach(t => { const m = /(?:^|&)ch=([^&]+)/.exec(t.ref || ''); if (m) m[1].split(',').forEach(c => chs.add(c)); });
  if (chs.has('all') || chs.size > 1) return L('混合', 'Mix');
  return chs.size ? [...chs][0] : L('回顾', 'Recap');
}
const doneOn = date => (SP.progress.done || {})[date] || [];

function trackHTML(sel, cur) {
  const t = today();
  return SP.plan.map(d => {
    const date = dateOfDay(SP, d.day), f = d.tasks.filter(x => doneOn(date).includes(x.id)).length, all = d.tasks.length;
    const cls = [f && f >= all ? 'full' : f ? 'part' : '', date === t ? 'now' : '', date < t && !f ? 'miss' : ''].join(' ');
    return `<button class="sp-d ${cls}" data-day="${d.day}" aria-pressed="${d.day === sel}"
      title="${esc(L(`第 ${d.day} 天，${fmtDate(date)}：${d.focus}`, `Day ${d.day}, ${fmtDate(date)}: ${d.focus}`))}">
      <small>${date.slice(5).replace('-', '/')}</small><b>${d.day}</b><em>${esc(dayTag(d))}</em><i style="--p:${all ? f / all : 0}"></i>${d.day === cur ? `<span class="sp-now">${L('今天', 'Today')}</span>` : ''}</button>`;
  }).join('') + `<div class="sp-d exam"><small>${examOf(SP).slice(5).replace('-', '/')}</small><b>${icon('star')}</b><em>${L('考试', 'Exam')}</em></div>`;
}

function dayHTML(sel, cur) {
  const n = SP.plan.length, left = daysLeft(SP);
  if (!n) return `<p class="muted">${L('这份冲刺还没有计划。', 'This sprint has no plan yet.')}</p>`;
  if (left < 0 && sel === cur) return `<div class="sp-dayh"><h2>${L('考试已经过去了', 'The exam is over')}</h2></div>
    <p class="muted">${L('可以在上方改考试日期，或者点日程条上的某一天回看当天的任务。', 'Change the exam date above, or pick a day on the plan to look back at its tasks.')}</p>`;
  const d = SP.plan[sel - 1], date = dateOfDay(SP, d.day), dn = doneOn(date);
  const fin = d.tasks.filter(t => dn.includes(t.id)).length;
  const minsLeft = d.tasks.filter(t => !dn.includes(t.id)).reduce((a, t) => a + (t.min || 0), 0);
  const nextId = d.tasks.find(t => !dn.includes(t.id))?.id;
  const isToday = date === today(), notYet = date > today();
  const when = isToday ? L(`今天，第 ${d.day} 天`, `Today, day ${d.day}`)
    : L(`第 ${d.day} 天，${fmtDate(date, true)}`, `Day ${d.day}, ${fmtDate(date, true)}`);
  const rows = d.tasks.map(t => taskRow(SP, t, date, { done: dn.includes(t.id), next: t.id === nextId, start: !notYet })).join('');
  return `<div class="sp-dayh"><div><p class="sp-when">${when}${notYet ? `<span class="sp-pill">${L('还没到', 'Upcoming')}</span>` : ''}</p>
      <h2>${esc(d.focus)}</h2></div>
      ${sel !== cur ? `<button class="btn sm" id="spToday">${L('回到今天', 'Back to today')}</button>` : ''}</div>
    <div class="sp-meter" role="progressbar" aria-valuemin="0" aria-valuemax="${d.tasks.length}" aria-valuenow="${fin}"><i style="width:${d.tasks.length ? fin / d.tasks.length * 100 : 0}%"></i></div>
    <p class="sp-mline">${fin >= d.tasks.length ? L('这一天的任务都做完了', 'Every task for this day is done')
      : L(`做完 ${fin} / ${d.tasks.length} 项，还要约 ${minsLeft} 分钟`, `${fin} of ${d.tasks.length} done, about ${minsLeft} min to go`)}</p>
    <ol class="sp-tasks">${rows}</ol>`;
}

function chapterHTML(c) {
  const fams = SP.families.filter(f => f.ch === c.key), fid = new Set(fams.map(f => f.id));
  const nS = SP.signals.filter(s => fid.has(s.fam)).length, nQ = SP.stems.filter(s => fid.has(s.fam)).length;
  const sg = acc('s:', id => fid.has(SP.signals.find(s => s.id === id)?.fam)), st = acc('q:', id => fid.has(SP.stems.find(s => s.id === id)?.fam));
  const meter = (label, a, n) => `<div class="sp-m"><span>${label}</span><div class="sp-bar"><i style="width:${n ? a.seen / n * 100 : 0}%"></i></div>
    <small>${L(`做过 ${a.seen}/${n}`, `${a.seen}/${n} done`)}${a.pct != null ? L(`，对 ${a.pct}%`, `, ${a.pct}% right`) : ''}</small></div>`;
  const ch = encodeURIComponent(c.key), b = base();
  const zh = String(c.zh || ''), book = /（教材版）|\(textbook\)/.test(zh);
  return `<article class="sp-ch ${fams.length ? '' : 'empty'}"><span class="sp-chn">${esc(c.key)}</span>
    <div class="sp-cht"><h3>${esc(c.title)}</h3><p>${esc(zh.replace(/（教材版）/, ''))}${book ? `<span class="sp-pill">${L('教材版', 'Textbook')}</span>` : ''}</p></div>
    ${fams.length ? `<div class="sp-chm">${meter(L('信号词', 'Signals'), sg, nS)}${meter(L('长题干', 'Long stems'), st, nQ)}</div>
    <nav class="sp-cha">${c.decks.map((d, i) => `<a href="#/deck/${encodeURIComponent(d)}/intro">${icon('book')}${L('导读', 'Overview')}${c.decks.length > 1 ? ' ' + (i + 1) : ''}</a>`).join('')}
      <a href="${b}/fam?ch=${ch}">${icon('cards')}${L('概念族', 'Families')}</a>
      ${nS ? `<a href="${b}/signal?ch=${ch}">${icon('spark')}${L('信号词', 'Signals')}</a>` : ''}
      ${nQ ? `<a href="${b}/stem?ch=${ch}">${icon('note')}${L('长题干', 'Long stems')}</a>` : ''}</nav>`
    : `<p class="sp-wait">${L('课件还没导入，内容待补', 'Slides not imported yet')}</p>`}</article>`;
}

function showHome() {
  document.title = SP.title + ' · ' + APP();
  const n = SP.plan.length, left = daysLeft(SP), tp = todayPlan(SP);
  const cur = tp ? (tp.before ? 1 : tp.after ? n : tp.day.day) : null;
  const sel = SEL && SEL <= n ? SEL : cur;
  const items = SP.progress.items, lg = SP.progress.log[today()] || { n: 0, ok: 0 };
  const hits = Object.entries(items).filter(([k, v]) => k.startsWith('q:') && 'hit' in v);
  const hitPct = hits.length ? Math.round(hits.filter(([, v]) => v.hit).length / hits.length * 100) : null;
  const ms = Object.entries(items).filter(([k, v]) => k.startsWith('q:') && v.ms).map(([, v]) => v.ms).sort((a, b) => a - b);
  const med = ms.length ? Math.round(ms[ms.length >> 1] / 1000) : null;
  const wrongN = Object.values(items).filter(v => v.n && !v.box).length;
  const countdown = left > 0 ? L(`还有 <b>${left}</b> 天`, `<b>${left}</b> days to go`) : left === 0 ? L('<b>今天</b>考试', 'Exam <b>today</b>') : L('考试已结束', 'Exam over');
  const stat = (v, label) => `<div><dt>${label}</dt><dd>${v}</dd></div>`;
  const trackScroll = $('#spTrack')?.scrollLeft;

  $('#sp').innerHTML = `<header class="sp-hero"><h1>${esc(SP.title)}</h1>
      <p class="sp-exam"><span class="sp-cd">${countdown}</span>
        <span class="sp-datewrap"><button class="sp-date" id="spDate" title="${L('改考试日期', 'Change the exam date')}">${L(`${fmtDate(examOf(SP), true)}考试`, `Exam on ${fmtDate(examOf(SP), true)}`)}${icon('edit')}</button>
        <input type="date" id="spExam" value="${esc(examOf(SP))}" tabindex="-1" aria-label="${L('考试日期', 'Exam date')}"></span></p></header>
    ${n ? `<nav class="sp-track" id="spTrack" aria-label="${L(`${n} 天计划`, `${n}-day plan`)}" style="--n:${n + 1}">${trackHTML(sel, cur)}</nav>` : ''}
    <div class="sp-main">
      <section class="sp-day" id="spDay" aria-live="polite">${dayHTML(sel, cur)}</section>
      <aside class="sp-side">
        <section class="sp-panel sp-stats"><h3>${L('练习数据', 'Practice')}</h3>
          ${lg.n || hits.length || ms.length ? `<dl>${stat(lg.n, L('今天做题', 'Answered today'))}${stat(lg.n ? Math.round(lg.ok / lg.n * 100) + '%' : '—', L('今天正确率', 'Right today'))}
            ${stat(hitPct != null ? hitPct + '%' : '—', L('判据句找对', 'Key sentence found'))}${stat(med != null ? med + 's' : '—', L('每题读题用时', 'Time per question'))}</dl>`
          : `<p class="muted">${L('还没做题。做完第一组，这里会显示正确率、判据句找对的比例和每题用时。', 'Nothing answered yet. After your first set, accuracy, key sentences found and time per question show up here.')}</p>`}
          ${wrongN ? `<a class="sp-wrongl" href="${base()}/stem?wrong=1">${icon('redo')}<span><b>${L(`错题 ${wrongN} 道`, `${wrongN} mistakes`)}</b><small>${L('还没答对过的题，再练一遍', 'Questions not yet answered right')}</small></span>${icon('right')}</a>` : ''}</section>
        ${SP.method.length ? `<details class="sp-panel sp-method" ${cur && cur <= 2 ? 'open' : ''}><summary><h3>${L('读题四步法', 'How to read a question')}</h3>${icon('right')}</summary>
          <ol>${SP.method.map(m => `<li><b>${esc(m.t)}</b><span>${esc(m.d)}</span></li>`).join('')}</ol></details>` : ''}
      </aside>
    </div>
    <section class="sp-sec"><h2>${L('各章', 'Chapters')}</h2><div class="sp-chs">${SP.chapters.map(chapterHTML).join('')}</div></section>
    ${SP.traps.length ? `<section class="sp-sec"><h2>${L('你最常见的出错方式', 'How you usually go wrong')}</h2>
      <div class="sp-traps">${SP.traps.map(t => `<article><h3>${esc(t.t)}</h3><p>${esc(t.d)}</p></article>`).join('')}</div></section>` : ''}`;

  const track = $('#spTrack');
  if (track) {
    if (trackScroll != null) track.scrollLeft = trackScroll;
    else { const c = $('.sp-d[aria-pressed="true"]', track); if (c) track.scrollLeft = c.offsetLeft - track.clientWidth / 2 + c.offsetWidth / 2; }
  }
  const exam = $('#spExam');
  $('#spDate').onclick = () => { try { exam.showPicker(); } catch { exam.focus(); exam.click(); } };
  exam.onchange = async e => { if (!e.target.value) return; await rec([{ op: 'exam', exam: e.target.value }]); SEL = null; showHome(); };
  $('#sp').onclick = e => {
    const d = e.target.closest('.sp-d[data-day]');
    if (d) { SEL = +d.dataset.day === cur ? null : +d.dataset.day; showHome(); $('.sp-d[aria-pressed="true"]')?.focus({ preventScroll: true }); return; }
    if (e.target.closest('#spToday')) { SEL = null; showHome(); }
  };
  $('#sp').onchange = async e => {
    const c = e.target.closest('[data-task]'); if (!c) return;
    c.closest('li').classList.toggle('on', c.checked);
    await rec([{ op: 'task', date: c.dataset.date, task: c.dataset.task, on: c.checked }]);
    showHome();
  };
}

/* ================================================================ 概念族卡 */
function showFamilies(qs) {
  const ch = qs.get('ch') || '', fams = SP.families.filter(f => !ch || f.ch === ch);
  document.title = L('概念族', 'Families') + ' · ' + APP();
  const chs = SP.chapters.filter(c => SP.families.some(f => f.ch === c.key));
  $('#sp').innerHTML = `${back()}<header class="sp-phead"><h1>${L('概念族卡', 'Concept families')}</h1>
      <p>${L('考题的四个选项通常来自同一族。每个成员记三样：一句话定义、题干里会出现的信号词、和兄弟概念的区别。', 'The four options usually come from one family. For each member remember three things: a one-line definition, the signal words a question uses, and how it differs from its siblings.')}</p></header>
    <div class="sp-fbar"><nav class="sp-seg" aria-label="${L('按章筛选', 'Filter by chapter')}">${[['', L('全部', 'All')], ...chs.map(c => [c.key, L(`第 ${c.key} 章`, `Ch. ${c.key}`)])]
      .map(([k, t]) => `<a aria-current="${k === ch ? 'true' : 'false'}" href="${base()}/fam${k ? '?ch=' + encodeURIComponent(k) : ''}">${t}</a>`).join('')}</nav></div>
    ${ch && fams.length > 1 ? `<nav class="sp-ftoc" aria-label="${L('本章概念族', 'Families in this chapter')}">${fams.map(f => `<button data-jump="f-${esc(f.id)}">${esc(f.name)}</button>`).join('')}</nav>` : ''}
    ${fams.map(f => `<section class="sp-fam" id="f-${esc(f.id)}">
      <header><div><h2>${esc(f.name)}</h2><p>${esc(f.zh)}</p></div>${ch ? '' : `<span class="sp-pill">${L(`第 ${esc(f.ch)} 章`, `Ch. ${esc(f.ch)}`)}</span>`}</header>
      ${f.ask ? `<p class="sp-ask"><span>${L('常见问法', 'Typical question')}</span><q>${esc(f.ask)}</q></p>` : ''}
      ${f.tip ? `<div class="sp-tip"><b>${L('怎么区分', 'How to tell them apart')}</b><p>${esc(f.tip)}</p></div>` : ''}
      <div class="sp-mems">${f.members.map(m => `<article data-t="${esc(`${m.term} ${m.zh}`.trim())}"><h3>${esc(m.term)}<small>${esc(m.zh)}</small></h3><p>${esc(m.def)}</p>
        ${m.signals.length ? `<div class="sp-sig"><span>${L('信号词', 'Signals')}</span>${m.signals.map(s => `<mark>${esc(s)}</mark>`).join('')}</div>` : ''}
        ${m.vs ? `<p class="sp-vs"><b>${L('区别', 'vs.')}</b>${esc(m.vs)}</p>` : ''}</article>`).join('')}</div>
      <footer><a class="btn sm" href="${base()}/signal?fam=${encodeURIComponent(f.id)}">${icon('spark')}${L('练这一族的信号词', 'Drill this family')}</a></footer></section>`).join('')
      || `<div class="empty-big"><h3>${L('这一章还没有概念族', 'No families for this chapter yet')}</h3></div>`}`;
  $('#sp').onclick = e => { const j = e.target.closest('[data-jump]'); if (j) document.getElementById(j.dataset.jump)?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); };
  // 从全站搜索点进来：直接翻到那个概念
  const want = qs.get('q'), hit = want && $$('.sp-mems article', $('#sp')).find(a => a.dataset.t === want);
  if (hit) { hit.classList.add('hit'); requestAnimationFrame(() => hit.scrollIntoView({ block: 'center' })); }
}

/* ================================================================ 选题 */
function pick(list, kind, qs) {
  const ch = qs.get('ch'), fam = qs.get('fam'), n = +(qs.get('n') || (kind === 'q' ? 15 : 20));
  const chs = ch && ch !== 'all' ? ch.split(',') : null;
  let pool = list.filter(x => (!fam || x.fam === fam) && (!chs || chs.includes(x.ch || chOfFam(x.fam))));
  if (qs.get('wrong') === '1') pool = pool.filter(x => { const it = item(kind + ':' + x.id); return it && it.n && !it.box; });
  // 没做过的和答错过的（0 号盒）先出，同一盒里打乱
  const score = x => { const it = item(kind + ':' + x.id); return (it ? it.box + 1 : 0) + Math.random() * .9; };
  return pool.map(x => [score(x), x]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}
// 练习范围的说明：第 9 章 / 第 9、11、12 章 / 七章混合 / 某一族 / 错题
function scopeOf(qs) {
  const parts = [], ch = qs.get('ch'), fam = qs.get('fam');
  if (fam) parts.push(famById(fam)?.name || fam);
  else if (ch === 'all') parts.push(L('全部章节', 'All chapters'));
  else if (ch) parts.push(L(`第 ${ch.split(',').join('、')} 章`, `Ch. ${ch.split(',').join(', ')}`));
  if (qs.get('wrong') === '1') parts.push(L('错题', 'mistakes'));
  return parts.join(L('，', ', '));
}
function finishTask(qs) {
  const t = qs.get('t'), d = qs.get('d');
  if (t && d) rec([{ op: 'task', date: d, task: t, on: true }]);
}
// 练习页顶部：退出、标题、计时、题号，下面一排小格子是每题的对错
function runBar(title, qs, i, total, res, { clock = false, hide = false } = {}) {
  const scope = scopeOf(qs);
  return `<header class="sp-runbar"><a class="ibtn" href="${base()}" title="${L('退出练习，回冲刺首页', 'Leave and go back to the sprint')}" aria-label="${L('退出练习', 'Leave')}">${icon('x')}</a>
    <div class="sp-rt"><b>${title}</b>${scope ? `<small>${esc(scope)}</small>` : ''}</div>
    ${clock ? '<span class="sp-clock" id="spClock"></span>' : ''}<span class="sp-rn"><b>${Math.min(i + 1, total)}</b>/${total}</span>
    <div class="sp-ticks" aria-hidden="true">${Array.from({ length: total }, (_, k) => `<i class="${k < res.length ? (hide ? 'done' : res[k].ok ? 'ok' : 'bad') : k === i ? 'cur' : ''}"></i>`).join('')}</div></header>`;
}
function summary(title, res, qs, extra = '') {
  const ok = res.filter(r => r.ok).length, pct = res.length ? Math.round(ok / res.length * 100) : 0;
  const scope = scopeOf(qs);
  $('#sp').innerHTML = `${back()}<section class="sp-result"><p class="sp-when">${esc(title)}${scope ? L(`，${esc(scope)}`, `, ${esc(scope)}`) : ''}</p>
    <h1 class="sp-score"><b>${ok}</b><span>/ ${res.length}</span></h1>
    <p class="sp-mline">${pct === 100 ? L('全部答对', 'All right') : L(`答对 ${pct}%`, `${pct}% right`)}</p>
    <div class="sp-ticks big" aria-hidden="true">${res.map(r => `<i class="${r.ok ? 'ok' : 'bad'}"></i>`).join('')}</div>
    ${extra ? `<dl class="sp-dl">${extra}</dl>` : ''}
    <div class="sp-acts">${res.some(r => !r.ok) ? `<button class="btn primary" id="spAgain">${icon('redo')}${L(`再练错的 ${res.length - ok} 道`, `Retry the ${res.length - ok} wrong`)}</button>` : ''}
      <a class="btn ${res.some(r => !r.ok) ? '' : 'primary'}" href="${base()}">${L('回冲刺首页', 'Back to the sprint')}</a></div></section>`;
  finishTask(qs);
  const again = $('#spAgain');
  if (again) again.onclick = () => { const q = new URLSearchParams(qs); q.set('wrong', '1'); q.delete('t'); q.delete('mock');
    location.hash = location.hash.split('?')[0] + '?' + q.toString(); };
}

/* ================================================================ 信号词速配 */
function runSignal(qs) {
  const list = pick(SP.signals, 's', qs);
  const title = L('信号词速配', 'Signal drill');
  document.title = title + ' · ' + APP();
  if (!list.length) { $('#sp').innerHTML = `${back()}<div class="empty-big"><h3>${L('没有可练的题', 'Nothing to drill')}</h3><p>${qs.get('wrong') === '1' ? L('错题都答对过了。', 'Every mistake has been answered right since.') : ''}</p></div>`; return; }
  let i = 0, answered = false;
  const res = [];
  const show = () => {
    const s = list[i], f = famById(s.fam);
    answered = false;
    $('#sp').innerHTML = `<div class="sp-run">${runBar(title, qs, i, list.length, res)}
      <div class="sp-q"><p class="sp-qfam">${esc(f.name)}<span>${esc(f.zh)}</span></p>
      <p class="sp-scene">${esc(s.text)}</p>
      <p class="sp-prompt">${L('这句话说的是哪一个？', 'Which one is this?')}<small class="k">${L('按数字键选', 'Press a number key')}</small></p>
      <div class="sp-opts">${f.members.map((m, k) => `<button class="sp-opt" data-k="${k}"><kbd>${k + 1}</kbd><span><b>${esc(m.term)}</b><small>${esc(m.zh)}</small></span></button>`).join('')}</div>
      <div id="spFb" aria-live="polite"></div></div></div>`;
  };
  const choose = k => {
    if (answered) return; answered = true;
    const s = list[i], f = famById(s.fam), m = f.members[k], ok = m.term === s.ans, right = f.members.find(x => x.term === s.ans);
    $$('.sp-opt').forEach((b, j) => { b.disabled = true; if (f.members[j].term === s.ans) b.classList.add('ok'); else if (j === k) b.classList.add('bad'); });
    res.push({ ok }); rec([{ op: 'answer', item: 's:' + s.id, ok }]);
    const tick = $$('.sp-ticks i')[i]; if (tick) tick.className = ok ? 'ok' : 'bad';
    $('#spFb').innerHTML = `<div class="sp-fb ${ok ? 'ok' : 'bad'}"><p class="sp-verdict">${icon(ok ? 'check' : 'x')}${ok ? L('答对了', 'Right') : L(`应该是 ${esc(s.ans)}`, `It is ${esc(s.ans)}`)}</p>
      <p>${esc(s.why)}</p>${!ok && right?.vs ? `<p class="sp-vs"><b>${L('区别', 'vs.')}</b>${esc(right.vs)}</p>` : ''}
      <div class="sp-fbact"><button class="btn primary" id="spNext">${i + 1 < list.length ? L('下一题', 'Next') : L('看结果', 'See results')}<kbd>Enter</kbd></button></div></div>`;
    $('#spNext').onclick = next; $('#spNext').focus({ preventScroll: true }); scrollNear($('#spFb'));
  };
  const next = () => { i++; if (i < list.length) { show(); scrollTo(0, 0); } else summary(L('信号词速配完成', 'Signal drill done'), res, qs); };
  $('#sp').onclick = e => { const b = e.target.closest('.sp-opt'); if (b) choose(+b.dataset.k); };
  const onKey = e => {
    if (!$('.sp-run') || e.target.closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-9]$/.test(e.key) && !answered && $(`.sp-opt[data-k="${+e.key - 1}"]`)) choose(+e.key - 1);
    else if (e.key === 'Enter' && answered) { e.preventDefault(); next(); }
  };
  addEventListener('keydown', onKey); setCleanup(() => removeEventListener('keydown', onKey));
  show();
}

/* ================================================================ 长题干：拆解 / 限时模拟 */
function sentences(text) {
  return text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?]["”’)]?)\s+(?=["“(]?[A-Z0-9])/);
}
const isKey = (s, key) => !!key && (key.includes(s.trim()) || s.includes(key.trim()) || key.split(/(?<=[.!?])\s+/).some(k => k.length > 12 && s.includes(k.trim())));
function askOf(q) { const ss = sentences(q.q); const i = ss.map(s => /\?\s*["”]?$/.test(s)).lastIndexOf(true); return i >= 0 ? i : ss.length - 1; }
function famChoices(q) {
  const own = famById(q.fam); if (!own) return [];
  const same = SP.families.filter(f => f.id !== own.id && f.ch === own.ch), rest = SP.families.filter(f => f.id !== own.id && f.ch !== own.ch);
  const others = [...same.sort(() => Math.random() - .5), ...rest.sort(() => Math.random() - .5)].slice(0, 3);
  return [own, ...others].sort(() => Math.random() - .5);
}
function glossHTML(q, course) {
  if (!q.gloss.length) return '';
  return `<div class="sp-gloss">${q.gloss.map(([w, m]) => `<span><b>${esc(w)}</b>${esc(m)}<button class="ibtn" data-add="${esc(w)}" data-m="${esc(m)}" data-c="${esc(course || '')}" title="${L('加入单词本', 'Add to word book')}" aria-label="${esc(L(`把 ${w} 加入单词本`, `Add ${w} to the word book`))}">${icon('plus')}</button></span>`).join('')}</div>`;
}
async function addWord(b) {
  try { await api('vocab', { method: 'POST', json: { w: b.dataset.add, m: b.dataset.m, course: b.dataset.c || null, note: L('冲刺题干生词', 'From a sprint question') } });
    b.outerHTML = `<span class="sp-added" title="${L('已在单词本里', 'In the word book')}">${icon('check')}</span>`; toast(L(`已加入单词本：${b.dataset.add}`, `Added: ${b.dataset.add}`)); }
  catch (e) { toast(e.message); }
}
function stemHTML(q, ai, mark) {      // mark: {key: true 时标出判据句, pick: 点过的句子}
  return sentences(q.q).map((s, k) => `<span class="sp-s ${k === ai ? 'ask' : ''} ${mark.key && isKey(s, q.key) ? 'key' : ''} ${mark.pick === k ? 'pick' : ''}" data-s="${k}"${mark.tap ? ' tabindex="0" role="button"' : ''}>${esc(s)}</span>`).join(' ');
}
function explainHTML(q, ok, after = '') {
  const trap = SP.traps.find(t => t.id === q.trap);
  return `<div class="sp-fb ${ok ? 'ok' : 'bad'}"><p class="sp-verdict">${icon(ok ? 'check' : 'x')}${ok ? L('答对了', 'Right') : L(`答案是 ${String.fromCharCode(65 + q.ans)}：${esc(q.opts[q.ans])}`, `Answer ${String.fromCharCode(65 + q.ans)}: ${esc(q.opts[q.ans])}`)}</p>
    <p>${esc(q.why)}</p>${trap ? `<p class="sp-trap"><b>${L('这题的陷阱', 'The trap')}</b>${esc(trap.t)}</p>` : ''}${glossHTML(q, SP.course)}${after}</div>`;
}
function runStem(qs) {
  const mock = qs.get('mock') === '1', list = pick(SP.stems, 'q', qs);
  const title = mock ? L('限时模拟', 'Timed mock') : L('长题干拆解', 'Long-stem drill');
  document.title = title + ' · ' + APP();
  if (!list.length) { $('#sp').innerHTML = `${back()}<div class="empty-big"><h3>${L('没有可练的题', 'Nothing to practise')}</h3><p>${qs.get('wrong') === '1' ? L('错题都答对过了。', 'Every mistake has been answered right since.') : ''}</p></div>`; return; }
  const per = +(qs.get('s') || 90), res = [], t0 = Date.now();
  let i = 0, st = null, timer = 0, famNote = '';
  const tick = () => {
    const el = $('#spClock'); if (!el) return;
    if (mock) { const left = Math.round((per * list.length * 1000 - (Date.now() - t0)) / 1000); el.textContent = (left < 0 ? '-' : '') + mmss(Math.abs(left)); el.classList.toggle('late', left < 0); el.classList.toggle('low', left >= 0 && left < 120); }
    else el.textContent = mmss(Math.round((Date.now() - st.t) / 1000));
  };
  timer = setInterval(tick, 1000); setCleanup(() => clearInterval(timer));
  const STEPS = () => [L('认概念族', 'Family'), L('找判据句', 'Key sentence'), L('选答案', 'Answer')];
  const stepper = () => {
    const at = { fam: 0, wait: 0, key: 1, opts: 2, done: 3 }[st.stage] ?? 0;
    return `<ol class="sp-steps" id="spSteps">${STEPS().map((t, k) => `<li class="${k < at ? 'done' : k === at ? 'cur' : ''}"${k === at ? ' aria-current="step"' : ''}><span>${k < at ? icon('check') : k + 1}</span>${t}</li>`).join('')}</ol>`;
  };
  const paint = html => { $('#spSteps').outerHTML = stepper(); $('#spStage').innerHTML = html; };
  const optsHTML = q => `<div class="sp-opts col">${q.opts.map((o, k) => `<button class="sp-opt" data-o="${k}"><kbd>${String.fromCharCode(65 + k)}</kbd><span>${esc(o)}</span></button>`).join('')}</div>`;

  const show = () => {
    const q = list[i], ai = askOf(q), ss = sentences(q.q);
    st = { t: Date.now(), stage: mock ? 'opts' : (famById(q.fam) ? 'fam' : 'key'), pick: null, hit: null };
    famNote = '';
    const bar = runBar(title, qs, i, list.length, res, { clock: true, hide: mock });
    if (mock) {
      $('#sp').innerHTML = `<div class="sp-run wide">${bar}<div class="sp-q"><div class="sp-paper sp-stem">${stemHTML(q, ai, {})}</div>
        <p class="sp-prompt">${L('选一个答案', 'Choose an answer')}<small class="k">${L('按 A–D 键选，选了就进下一题', 'Press A–D; the next question follows')}</small></p>${optsHTML(q)}</div></div>`;
    } else {
      $('#sp').innerHTML = `<div class="sp-run wide">${bar}<div class="sp-q">${stepper()}<div id="spStage"></div></div></div>`;
      if (st.stage === 'fam') famStage(q, ss[ai]); else keyStage();
    }
    tick(); scrollTo(0, 0);
  };
  const famStage = (q, ask) => paint(`<p class="sp-prompt">${L('先只读问句：这题考的是哪一族概念？', 'Read only the question: which family is it about?')}</p>
    <blockquote class="sp-paper sp-askq">${esc(ask)}</blockquote>
    <div class="sp-opts">${famChoices(q).map((f, k) => `<button class="sp-opt" data-f="${esc(f.id)}"><kbd>${k + 1}</kbd><span><b>${esc(f.name)}</b><small>${esc(f.zh)}</small></span></button>`).join('')}</div>
    <div id="spFamFb" aria-live="polite"></div>`);
  const keyStage = () => {
    const q = list[i], ai = askOf(q);
    st.stage = 'key';
    paint(`${famNote}<p class="sp-prompt">${L('读题干，点出决定答案的那一句', 'Read the stem and tap the sentence that decides the answer')}<small>${L('人名、公司背景和数字可以跳读', 'Skim past names, company background and numbers')}</small></p>
      <div class="sp-paper sp-stem tap">${stemHTML(q, ai, { tap: true })}</div>
      <div class="sp-tools">${q.gloss.length ? `<button class="btn sm" id="spHint">${icon('bulb')}${L('看生词', 'Show hard words')}</button>` : ''}
        ${q.key ? `<button class="btn sm ghost" id="spSkip">${L('跳过这一步', 'Skip this step')}</button>` : ''}</div><div id="spHintBox"></div>`);
    $('#spHint') && ($('#spHint').onclick = () => { $('#spHintBox').innerHTML = glossHTML(q, SP.course); $('#spHint').remove(); });
    $('#spSkip') && ($('#spSkip').onclick = () => optStage());
    if (!q.key) optStage();
  };
  const optStage = () => {
    const q = list[i], ai = askOf(q);
    st.stage = 'opts';
    paint(`${famNote}<div class="sp-paper sp-stem">${stemHTML(q, ai, { key: st.pick != null, pick: st.pick })}</div>
      ${st.pick != null ? `<p class="sp-note ${st.hit ? 'ok' : 'bad'}">${icon(st.hit ? 'check' : 'x')}${st.hit ? L('判据句找对了', 'You found the key sentence') : L('标黄的那句才是判据句', 'The key sentence is the highlighted one')}</p>` : ''}
      <p class="sp-prompt">${L('用这一句排除选项', 'Use that sentence to rule out options')}<small class="k">${L('按 A–D 键选', 'Press A–D')}</small></p>${optsHTML(q)}<div id="spFb" aria-live="polite"></div>`);
  };
  const answer = k => {
    const q = list[i], ok = k === q.ans, ms = Date.now() - st.t;
    st.stage = 'done';
    $$('.sp-opt').forEach((b, j) => { b.disabled = true; if (!mock) { if (j === q.ans) b.classList.add('ok'); else if (j === k) b.classList.add('bad'); } else if (j === k) b.classList.add('picked'); });
    res.push({ q, k, ok, ms, hit: st.hit });
    const op = { op: 'answer', item: 'q:' + q.id, ok, ms };
    if (st.hit != null) op.hit = st.hit;
    rec([op]);
    const tk = $$('.sp-ticks i')[i]; if (tk) tk.className = mock ? 'done' : ok ? 'ok' : 'bad';
    if (mock) { setTimeout(next, 250); return; }
    $('#spSteps').outerHTML = stepper();
    $('#spFb').innerHTML = explainHTML(q, ok, `<div class="sp-fbact"><button class="btn primary" id="spNext">${i + 1 < list.length ? L('下一题', 'Next') : L('看结果', 'See results')}<kbd>Enter</kbd></button></div>`);
    $('#spNext').onclick = next; $('#spNext').focus({ preventScroll: true }); scrollNear($('#spFb'));
  };
  const next = () => { i++; if (i < list.length) { show(); return; } clearInterval(timer); end(); };
  const end = () => {
    const sec = Math.round((Date.now() - t0) / 1000), hits = res.filter(r => r.hit != null);
    const extra = `<div><dt>${L('总用时', 'Total time')}</dt><dd>${mmss(sec)}</dd></div>
      <div><dt>${L('平均每题', 'Per question')}</dt><dd>${Math.round(sec / res.length)}s</dd></div>
      ${hits.length ? `<div><dt>${L('判据句找对', 'Key sentence found')}</dt><dd>${hits.filter(r => r.hit).length} / ${hits.length}</dd></div>` : ''}`;
    summary(mock ? L('限时模拟结束', 'Mock finished') : L('长题干练习完成', 'Long-stem drill done'), res, qs, extra);
    if (mock) $('#sp').insertAdjacentHTML('beforeend', `<section class="sp-sec sp-review"><h2>${L('逐题复盘', 'Review each question')}</h2>${res.map((r, n) => `<article class="sp-rev ${r.ok ? '' : 'wrong'}">
      <p class="sp-when">${icon(r.ok ? 'check' : 'x')}${L(`第 ${n + 1} 题`, `Question ${n + 1}`)}，${r.ok ? L('答对', 'right') : L(`答错，你选了 ${String.fromCharCode(65 + r.k)}`, `wrong, you chose ${String.fromCharCode(65 + r.k)}`)}，${Math.round(r.ms / 1000)}s</p>
      <div class="sp-paper sp-stem">${stemHTML(r.q, askOf(r.q), { key: true })}</div>
      <ol class="sp-ropts" type="A">${r.q.opts.map((o, j) => `<li class="${j === r.q.ans ? 'ok' : j === r.k ? 'bad' : ''}">${esc(o)}</li>`).join('')}</ol>${explainHTML(r.q, r.ok)}</article>`).join('')}</section>`);
  };
  const pickFam = f => {
    const q = list[i], ok = f.dataset.f === q.fam, fam = famById(q.fam);
    $$('[data-f]').forEach(b => { b.disabled = true; if (b.dataset.f === q.fam) b.classList.add('ok'); else if (b === f) b.classList.add('bad'); });
    const mem = fam.members.map(m => esc(m.term)).join(L('、', ', '));
    famNote = `<p class="sp-note ${ok ? 'ok' : 'bad'}">${icon(ok ? 'check' : 'x')}<span>${L('概念族', 'Family')}：<b>${esc(fam.name)}</b><small>${mem}</small></span></p>`;
    st.stage = 'wait';
    $('#spFamFb').innerHTML = `<div class="sp-fb ${ok ? 'ok' : 'bad'}"><p class="sp-verdict">${icon(ok ? 'check' : 'x')}${ok ? L(`对，就是 ${esc(fam.name)}`, `Yes: ${esc(fam.name)}`) : L(`是 ${esc(fam.name)}`, `It is ${esc(fam.name)}`)}</p>
      <p>${L('这一族的成员', 'Its members')}：${mem}</p><div class="sp-fbact"><button class="btn primary" id="spCont">${L('读题干', 'Read the stem')}<kbd>Enter</kbd></button></div></div>`;
    $('#spCont').onclick = keyStage; $('#spCont').focus({ preventScroll: true }); scrollNear($('#spFamFb'));
  };
  const pickSentence = s => {
    const q = list[i];
    st.pick = +s.dataset.s; st.hit = isKey(sentences(q.q)[st.pick], q.key);
    optStage();
  };
  $('#sp').onclick = e => {
    const add = e.target.closest('[data-add]'); if (add) return addWord(add);
    if (st?.stage === 'fam') { const f = e.target.closest('[data-f]'); if (f) pickFam(f); return; }
    if (st?.stage === 'key') { const s = e.target.closest('.sp-s'); if (s) pickSentence(s); return; }
    if (st?.stage === 'opts') { const o = e.target.closest('[data-o]'); if (o) answer(+o.dataset.o); }
  };
  const onKey = e => {
    if (!$('.sp-run') || e.target.closest('input, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toUpperCase();
    if (st?.stage === 'opts' && /^[A-F]$/.test(k) && $(`[data-o="${k.charCodeAt(0) - 65}"]`)) answer(k.charCodeAt(0) - 65);
    else if (st?.stage === 'fam' && /^[1-9]$/.test(e.key)) { const b = $$('[data-f]')[+e.key - 1]; if (b) pickFam(b); }
    else if (st?.stage === 'key' && (e.key === 'Enter' || e.key === ' ') && e.target.closest('.sp-s')) { e.preventDefault(); pickSentence(e.target.closest('.sp-s')); }
    else if (st?.stage === 'wait' && e.key === 'Enter') { e.preventDefault(); keyStage(); }
    else if (st?.stage === 'done' && e.key === 'Enter' && !mock) { e.preventDefault(); next(); }
  };
  addEventListener('keydown', onKey);
  setCleanup(() => { clearInterval(timer); removeEventListener('keydown', onKey); });
  show();
}

export { openSprint };
