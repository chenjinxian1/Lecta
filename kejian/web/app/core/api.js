/* 和服务器通信：api()、toast 提示、后台任务轮询 */
import { L, LANG } from './i18n.js';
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
async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', headers: { ...(opts.headers || {}) } };
  if (opts.json !== undefined) { init.body = JSON.stringify(opts.json); init.headers['Content-Type'] = 'application/json'; }
  if (opts.body) init.body = opts.body;
  const r = await fetch('/api/' + path, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || L(`请求失败 (${r.status})`, `Request failed (${r.status})`));
  return data;
}
let toastTimer;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (action?.label ? ` <a>${esc(action.label)}</a>` : '');
  if (action?.label) $('a', t).onclick = () => { t.classList.remove('show'); action.fn(); };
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
    $('[value="ok"]', d).focus();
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
