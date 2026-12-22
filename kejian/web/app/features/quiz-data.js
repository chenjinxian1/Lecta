/* 题库的公用小函数：章节名、统计、把旧版存在浏览器里的作答搬进课件库 */
import { api, toast } from '../core/api.js';
import { L, LANG } from '../core/i18n.js';
import { store } from '../core/util.js';

const chTitle = c => ((LANG === 'en' ? (c.title || c.title_zh) : (c.title_zh || c.title)) || '');
function quizStats(questions, ans) {
  let right = 0, wrong = 0;
  for (const q of questions) { const a = ans[q.n]; if (a == null) continue; a === q.ans ? right++ : wrong++; }
  return { right, wrong, todo: questions.length - right - wrong, total: questions.length };
}
const ansOf = prog => Object.fromEntries(Object.entries(prog || {}).filter(([, r]) => r.a != null).map(([k, r]) => [k, r.a]));
// 旧版把作答存在浏览器里，第一次打开时搬到课件库
async function migrateQuiz(id) {
  const old = store.get('quiz.' + id, null);
  if (!old || !Object.keys(old).length) return false;
  try { await api(`quizzes/${encodeURIComponent(id)}/migrate`, { method: 'POST', json: { answers: old } }); localStorage.removeItem('kj.quiz.' + id); return true; }
  catch { return false; }
}
async function migrateOldQuizzes(m) {
  const ids = [...m.courses.flatMap(c => c.quizzes), ...m.unassigned.quizzes].map(z => z.id);
  let moved = 0;
  for (const id of ids) if (await migrateQuiz(id)) moved++;
  if (moved) toast(L('已把浏览器里的旧作答记录搬进课件库', 'Old answers from this browser were moved into the library'));
  return moved > 0;
}
function stackBar(st) {
  const w = x => (st.total ? x / st.total * 100 : 0) + '%';
  return `<span class="stack"><i class="ok" style="width:${w(st.right)}"></i><i class="bad" style="width:${w(st.wrong)}"></i></span>`;
}

export { chTitle, quizStats, ansOf, migrateQuiz, migrateOldQuizzes, stackBar };
