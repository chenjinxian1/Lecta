/* 和服务器通信：api()、toast 提示、后台任务轮询 */
import { L, LANG } from './i18n.js';
import { JOBS, canOffline, canQueue, flush, freshHeader, isOffline, overlay, queue, setOffline, setUnpaired, touch, unsent } from './offline.js';
import { $, esc } from './util.js';

// 服务器返回的导入进度是中文，英文模式下翻一下
function srvMsg(m) {
  if (LANG !== 'en' || !m) return m;
  let x;
  if (m === '正在转换为 PDF…') return 'Converting to PDF…';
  if (m === '正在读取 PDF…') return 'Reading PDF…';
  if (m === '导入完成') return 'Import finished';
  if (m === '正在识别图表…') return 'Finding figures and tables…';
  if (m === '正在读取 arXiv 信息…') return 'Reading arXiv details…';
  if (m === '正在下载 PDF…') return 'Downloading the PDF…';
  if ((x = m.match(/正在下载 PDF… (\d+)%/))) return `Downloading the PDF… ${x[1]}%`;
  if (m === '这篇论文已经在论文库里了') return 'This paper is already in your library';
  if ((x = m.match(/正在处理第 (\d+) \/ (\d+) 页/))) return `Processing page ${x[1]} / ${x[2]}`;
  return m;
}
// 每一页标注“动手之前的样子”：保存时一起交上去，服务器就能和别的设备改过的内容合并，而不是整页覆盖
const SEEN = new Map(), MARKS = /^(decks\/[^/]+\/marks)\/(\d+)$/;
// 一个页面里好几处同时要同一份数据（侧栏和首页都要课程清单）：只问服务器一次，各拿一份拷贝。改过东西后重新问
const flying = new Map();
async function api(path, opts = {}) {
  if (opts.method && opts.method !== 'GET') { flying.clear(); try { return await call(path, opts); } finally { flying.clear(); } }
  if (flying.has(path)) return structuredClone(await flying.get(path));
  const p = call(path, opts); flying.set(path, p);
  try { return await p; } finally { if (flying.get(path) === p) flying.delete(path); }
}
async function call(path, opts) {
  const mk = opts.method && path.match(MARKS), seen = mk && SEEN.get(mk[1]);
  const remember = out => { if (seen) { const { base: _b, ...pg } = opts.json; seen[mk[2]] = structuredClone(pg); } return out; };
  if (seen) opts = { method: 'PUT', json: { ...(opts.json || { star: false, note: '', hl: [] }), base: seen[mk[2]] || null } };
  const init = { method: opts.method || 'GET', headers: { ...(opts.headers || {}) } }, get = init.method === 'GET', later = !get && canQueue(path, init.method);
  if (get) Object.assign(init.headers, freshHeader());
  if (later && path.endsWith('/review') && !opts.json.at) opts = { ...opts, json: { ...opts.json, at: Date.now() / 1000 } };      // 交两遍时服务器认得出是同一次
  if (later && isOffline()) { const saved = await queue(path, opts); if (saved !== undefined) return remember(saved); }
  if (!get && unsent().length) await flush();                                                              // 按先后顺序交
  if (later) init.signal = AbortSignal.timeout(12000);
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers['Content-Type'] = 'application/json'; }
  if (opts.body) init.body = opts.body;
  if (opts.keepalive) init.keepalive = true;                                                                // 关页面时也要发出去
  let r;
  try {
    r = await fetch('/api/' + path, init);
    if (canOffline() && [502, 503, 504].includes(r.status)) throw new Error('away');                    // 电脑开着、Lecta 没开
  } catch {
    if (canOffline()) setOffline(true);
    const saved = await queue(path, opts); if (saved !== undefined) return remember(saved);             // 先记下来，连上后补交
    throw new Error(L('连不上电脑', 'Cannot reach the computer') + (init.method === 'GET' ? L('，这部分也没有下载过', ', and this was not downloaded') : ''));
  }
  const local = r.headers.get('X-Lecta-Cache') === '1';                       // 手机里存的：连没连上由 sw.js 在后台告诉我们
  if (!local && r.status !== 401) setOffline(false);
  if (r.status === 401 && canOffline()) {                                      // 登录失效：手机里的照样能看，修改先记着
    setUnpaired();
    const saved = await queue(path, opts); if (saved !== undefined) return remember(saved);
    throw new Error(L('要重新连接电脑才能用这个', 'Reconnect to your computer to use this'));
  }
  if (r.status === 401 && document.documentElement.dataset.phoneLink) { location.href = '/pair?to=' + encodeURIComponent('/' + location.hash); return new Promise(() => {}); }
  let data = await r.json().catch(() => ({}));
  if (r.ok && get) {
    if (/^decks\/[^/]+\/marks$/.test(path)) SEEN.set(path, structuredClone(data));
    data = overlay(path, data);
    const job = path.startsWith('jobs/') && data.status === 'done' && JOBS.get(path.slice(5)); if (job) { JOBS.delete(path.slice(5)); touch(job); }
  } else if (r.ok) {
    remember(); touch(path);
    if (data?.id && data.status === 'running') JOBS.set(data.id, path);
  }
  if (!r.ok) throw Object.assign(new Error(data.error || L(`请求失败 (${r.status})`, `Request failed (${r.status})`)), { status: r.status });
  return data;
}
let toastTimer;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (action?.label ? ` <button type="button">${esc(action.label)}</button>` : '');
  if (action?.label) $('button', t).onclick = () => { t.classList.remove('show'); action.fn(); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action?.ms || (action?.label ? 5000 : 1800));
}
/* 应用内确认框（代替浏览器原生 confirm）：返回 Promise<boolean>。
   ask('删除这段对话？', { ok: '删除', danger: true }) */
function ask(message, { ok, cancel, danger = false, title = '' } = {}) {
  const d = $('#ask');
  d.innerHTML = `<form method="dialog" class="ask-box">
    ${title ? `<h3>${esc(title)}</h3>` : ''}
    <p>${esc(message).replace(/\n/g, '<br>')}</p>
    <div class="ask-actions">
      <button class="btn" value="cancel">${esc(cancel || L('取消', 'Cancel'))}</button>
      <button class="btn ${danger ? 'danger' : 'primary'}" value="ok">${esc(ok || L('确定', 'OK'))}</button>
    </div></form>`;
  return new Promise(resolve => {
    d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true });
    d.returnValue = '';
    d.showModal();
    $(danger ? '[value="cancel"]' : '[value="ok"]', d).focus();             // 删东西的确认框：直接按回车是“取消”
  });
}

/* 删除的东西进了回收站：提示一下，8 秒内可以撤销。keys 是回收站条目 key（一个或多个）。 */
function undoToast(msg, keys, onRestored) {
  keys = [].concat(keys || []).filter(Boolean);
  if (!keys.length) return toast(msg);
  toast(msg, {
    label: L('撤销', 'Undo'), ms: 8000,
    fn: async () => {
      try {
        const r = await api('trash/restore', { method: 'POST', json: { keys } });
        if (r.failed?.length) toast(r.failed[0].error);
        else toast(L('已恢复', 'Restored'));
        onRestored?.(r);
      } catch (e) { toast(e.message); }
    },
  });
}

function pollJob(id, onUpdate, interval = 800) {
  let stop = false;
  (async function tick() {
    if (stop) return;
    try {
      const j = await api('jobs/' + id);
      onUpdate(j);
      if (j.status === 'running') setTimeout(tick, interval);
    } catch (e) { onUpdate({ status: 'error', message: e.message, errors: [] }); }
  })();
  return () => { stop = true; };
}

export { srvMsg, api, toastTimer, toast, ask, undoToast, pollJob };
