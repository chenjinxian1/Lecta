/* 首页最上面的“今天”：考试计划里今天的任务、该复习的单词、没解决的错题；旁边是上次读到的地方 */
import { api, toast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { $, esc, icon, pad3 } from '../core/util.js';
import { posOf } from './reading-log.js';
import { saveProgress, sprintBase, taskRow } from './sprint-tasks.js';
import { vbNewPerDay } from './vocab-data.js';

const dateText = () => { const d = new Date(); return L(`${d.getMonth() + 1} 月 ${d.getDate()} 日，周${'日一二三四五六'[d.getDay()]}`, d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })); };
// 旧版本的服务器没有 today 接口：就不显示冲刺任务
const loadToday = () => api('today').then(r => r.sprints).catch(() => []);

/* 最近读的课件，新的在前：[{ d, pos }] */
const lastRead = decks => [...new Map(decks.map(d => [d.id, d])).values()].map(d => ({ d, pos: posOf(d.id, d.read) })).filter(x => x.pos?.at).sort((a, b) => b.pos.at - a.pos.at).slice(0, 4);

function sprintHTML(s) {
  const left = s.tasks.filter(t => !t.done), next = left[0]?.id, mins = left.reduce((a, t) => a + (t.min || 0), 0);
  return `<div class="td-h"><a href="${sprintBase(s.id)}"><b>${esc(s.title)}</b></a>
      <span>${s.left ? L(`离考试还有 ${s.left} 天`, `${pl(s.left, 'day')} to the exam`) : L('今天考试', 'The exam is today')}</span></div>
    <p class="td-sub">${esc(s.focus)}${left.length ? L(`，还剩 ${left.length} 项，约 ${mins} 分钟`, `, ${left.length} to go, about ${mins} min`) : L('，今天的都做完了', ', all done for today')}</p>
    <ol class="sp-tasks">${s.tasks.map(t => taskRow(s, t, s.date, { done: t.done, next: t.id === next })).join('')}</ol>`;
}
function rowHTML(href, ic, title, sub, go) {
  return `<li><a class="sp-tk" href="${href}"><span class="sp-ic">${icon(ic)}</span><span class="sp-tt"><b>${title}</b><small>${sub}</small></span>${go ? `<span class="btn sm primary">${L('开始', 'Start')}</span>` : `<span class="sp-go">${icon('right')}</span>`}</a></li>`;
}
/* 每天都有的两件事：单词和错题。冲刺任务里已经排了单词，就不再重复 */
function dailyHTML(sprints, words, mistakes) {
  const due = words.due || 0, fresh = Math.min(words.new || 0, Math.max(0, vbNewPerDay() - (words.today_new || 0)));
  const rows = [];
  if (due + fresh && !sprints.some(s => s.tasks.some(t => t.kind === 'vocab')))
    rows.push(rowHTML('#/vocab/review', 'cards', L(`复习 ${due + fresh} 个单词`, `Review ${pl(due + fresh, 'word')}`), [due && L(`${due} 个到期`, `${due} due`), fresh && L(`${fresh} 个新词`, `${fresh} new`)].filter(Boolean).join(L('，', ', ')), !sprints.length));
  if (mistakes) rows.push(rowHTML('#/mistakes', 'redo', L('再做一轮错题', 'Go over your mistakes'), L(`错题本里有 ${mistakes} 道`, `${pl(mistakes, 'question')} in Mistakes`), !sprints.length && !rows.length));
  return rows.length ? `<ul class="sp-tasks td-daily ${sprints.length ? 'in' : ''}">${rows.join('')}</ul>` : '';
}
function readHTML(list) {
  const where = ({ d, pos }) => {
    const doc = typeof pos.page === 'string' ? pos.page : '', n = doc ? (doc === 'intro' ? 1 : d.pages || 1) : Math.min(pos.page || 1, d.pages || 1);
    return { n, href: `#/deck/${encodeURIComponent(d.id)}/${doc || n}`, text: doc === 'intro' ? L('读到导读', 'At the overview') : doc ? L('读到总结', 'At the summary') : L(`第 ${n} / ${d.pages} 页`, `Page ${n} of ${d.pages}`),
      pct: Math.round((doc === 'intro' ? 0 : n) / (d.pages || 1) * 100) };
  };
  const [first, ...rest] = list, w = where(first);
  return `<h2>${L('接着读', 'Keep reading')}</h2>
    <a class="td-main" href="${w.href}"><span class="td-pic"><img src="${first.d.base}pages/${pad3(w.n)}.jpg" alt="" width="640" height="360"></span>
      <b>${esc(first.d.title)}</b><small>${first.d.cname ? `<i style="background:${esc(first.d.ccolor)}"></i><span>${esc(first.d.cname)}</span>` : ''}<em>${w.text}</em></small>
      <span class="meter"><i style="width:${w.pct}%"></i></span></a>
    ${rest.length ? `<ul class="td-more">${rest.map(x => { const y = where(x); return `<li><a href="${y.href}"><span class="td-th" style="background-image:url('${x.d.base}thumbs/${pad3(y.n)}.jpg')"></span><b>${esc(x.d.title)}</b><small>${y.text}</small></a></li>`; }).join('')}</ul>` : ''}`;
}

/* data = { sprints, words: 单词统计, mistakes: 错题数, decks: 全部课件（带 cname / ccolor） }；没有任何内容时返回 '' */
function todayHTML(data) {
  const read = lastRead(data.decks), todo = data.sprints.map(sprintHTML).join('') + dailyHTML(data.sprints, data.words, data.mistakes);
  if (!todo && !read.length) return '';
  return `<div class="today ${todo && read.length ? '' : 'one'}">${todo ? `<section class="td-do" aria-label="${L('今天要做的', 'To do today')}">${todo}</section>` : ''}
    ${read.length ? `<section class="td-read">${readHTML(read)}</section>` : ''}</div>`;
}
/* 打勾：先改画面，再存 */
function wireToday(el, data) {
  el.addEventListener('change', async e => {
    const c = e.target.closest('[data-task]'); if (!c) return;
    const s = data.sprints.find(x => x.id === c.dataset.sprint), t = s?.tasks.find(x => x.id === c.dataset.task); if (!t) return;
    t.done = c.checked; $('.td-do', el).innerHTML = data.sprints.map(sprintHTML).join('') + dailyHTML(data.sprints, data.words, data.mistakes);
    $(`[data-task="${CSS.escape(t.id)}"]`, el)?.focus();
    try { await saveProgress(s.id, [{ op: 'task', date: s.date, task: t.id, on: t.done }]); } catch (err) { toast(err.message); }
  });
}

export { dateText, loadToday, todayHTML, wireToday };
