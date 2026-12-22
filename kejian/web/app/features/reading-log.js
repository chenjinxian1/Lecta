/* 读到哪了：先记在这台设备上，停下来几秒后再存进课件库（换电脑、换手机都能接着读）。
   两边不一样时，用时间新的那个位置；“读到过的最远一页”取大的。 */
import { api } from '../core/api.js';
import { store } from '../core/util.js';

const local = () => store.get('read', {});
const near = p => (typeof p === 'number' ? p : 0);
const now = () => Date.now() / 1000;
// 旧版本只记了页码（kj.page.<id>）和最近打开过的课件（kj.recent）
const oldRecent = () => store.get('recent', []);
function legacy(id) {
  const page = store.get('page.' + id, null); if (page == null) return null;
  return { page, max: near(page), at: (oldRecent().find(r => r.id === id)?.at || 0) / 1000 };
}
/* 这份课件 / 论文读到哪了：{ page: 12 | 'intro' | 'summary', max, at }，没读过是 null。remote 是课件库里的记录 */
function posOf(id, remote) {
  const mine = local()[id] || legacy(id);
  if (!mine || !remote) return mine || remote || null;
  const { page, at } = mine.at >= remote.at ? mine : remote;
  return { page, at, max: Math.max(mine.max || 0, remote.max || 0) };
}
// 读过的占多少（按到过的最远一页算）
const readPct = (d, pos) => (pos && d.pages ? Math.round(Math.min(pos.max || 0, d.pages) / d.pages * 100) : 0);

let timer = 0, todo = null, off = false;                  // off：电脑上的 Lecta 还是旧版本，没有这个接口
function track(id, page, total) {
  const all = local(), old = all[id] || legacy(id);
  all[id] = { page, at: now(), max: Math.max(old?.max || 0, page === 'summary' ? total : near(page)) };
  store.set('read', all);
  if (todo && todo !== id) flushReading();
  todo = id; clearTimeout(timer); timer = setTimeout(flushReading, 3000);
}
const push = (id, r) => api('reading/' + encodeURIComponent(id), { method: 'POST', json: { page: r.page, reached: r.max, at: r.at }, keepalive: true });
async function flushReading() {
  clearTimeout(timer);
  const id = todo; todo = null;
  if (id && !off) try { await push(id, local()[id]); } catch (e) { if (e.status === 404) off = true; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushReading(); });

// 课件库里每份课件的位置：{ id: { page, max, at } }；旧版本的服务器没有这个接口，就只用这台设备上的
const loadReading = () => api('reading').catch(() => ({}));
/* 把这台设备以前记的位置补进课件库（只补库里没有的） */
async function shareOldReading(remote) {
  if (off || store.get('read.shared', false)) return;
  for (const { id } of oldRecent()) {
    const r = !remote[id] && legacy(id); if (!r) continue;
    try { await push(id, r); } catch (e) { if (e.status === 404) { off = !Object.keys(remote).length; if (off) return; } }
  }
  store.set('read.shared', true);
}

export { flushReading, loadReading, posOf, readPct, shareOldReading, track };
