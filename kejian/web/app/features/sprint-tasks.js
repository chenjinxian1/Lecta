/* 冲刺计划里的一条任务：图标、点了去哪、怎么打勾。冲刺页和首页的“今天”共用 */
import { api } from '../core/api.js';
import { L } from '../core/i18n.js';
import { esc, icon } from '../core/util.js';

const KIND = () => ({ read: [L('读导读', 'Read'), 'book'], family: [L('概念族', 'Families'), 'cards'], signal: [L('信号词', 'Signals'), 'spark'],
  stem: [L('长题干', 'Long stems'), 'note'], mock: [L('限时模拟', 'Timed mock'), 'check'], vocab: [L('单词', 'Words'), 'speak'], wrong: [L('错题', 'Mistakes'), 'redo'] });
const sprintBase = id => `#/sprint/${encodeURIComponent(id)}`;
// sp 只要有 id 和 course；date 是这条任务属于哪一天（练完自动打勾要用）
function taskHref(sp, t, date) {
  const b = sprintBase(sp.id), tag = `t=${encodeURIComponent(t.id)}&d=${date}`;
  if (t.kind === 'read') return t.ref ? `#/deck/${t.ref.split('/').map(encodeURIComponent).join('/')}` : `#/course/${encodeURIComponent(sp.course || '')}`;
  if (t.kind === 'vocab') return `#/vocab/review?course=${encodeURIComponent(t.ref || sp.course || '')}`;
  if (t.kind === 'family') return `${b}/fam?${t.ref}`;
  if (t.kind === 'signal') return `${b}/signal?${t.ref}&${tag}`;
  if (t.kind === 'mock') return `${b}/stem?mock=1&${t.ref}&${tag}`;
  if (t.kind === 'wrong') return `${b}/${/signal/.test(t.ref) ? 'signal' : 'stem'}?wrong=1&${tag}`;
  return `${b}/stem?${t.ref}&${tag}`;
}
/* 一行任务。next：接下来该做的那条（显示“开始”按钮），start：这一天到了没有 */
function taskRow(sp, t, date, { done, next, start = true } = {}) {
  const [name, ic] = KIND()[t.kind] || [t.kind, 'note'];
  return `<li class="${done ? 'on' : ''} ${next ? 'next' : ''}">
      <label class="sp-ck" title="${done ? L('标为没做完', 'Mark as not done') : L('标为做完了', 'Mark as done')}"><input type="checkbox" data-task="${esc(t.id)}" data-sprint="${esc(sp.id)}" data-date="${date}" ${done ? 'checked' : ''}
        aria-label="${esc(L(`做完了：${t.label}`, `Done: ${t.label}`))}"><span>${icon('check')}</span></label>
      <a class="sp-tk" href="${taskHref(sp, t, date)}"><span class="sp-ic">${icon(ic)}</span>
        <span class="sp-tt"><b>${esc(t.label)}</b><small>${name}${t.min ? L(`，约 ${t.min} 分钟`, `, about ${t.min} min`) : ''}</small></span>
        ${next && start ? `<span class="btn sm primary">${L('开始', 'Start')}</span>` : `<span class="sp-go">${icon('right')}</span>`}</a></li>`;
}
const saveProgress = (id, ops) => api(`sprints/${encodeURIComponent(id)}/progress`, { method: 'POST', json: { ops } });

export { saveProgress, sprintBase, taskRow };
