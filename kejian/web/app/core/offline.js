/* 手机本地使用：内容先从手机里读（sw.js），连得上电脑时在后台同步，连不上也照常用。
   这里管三件事：和电脑连没连上、离线时做的修改先记下来（outbox）再补交、把课件下载到手机并保持最新。
   只有 https 地址（或本机调试）才有这些能力，其它情况 canOffline() 为 false，界面会说明原因。 */
import { applyAnswer, mergeDraft } from './answers.js';
import { store } from './util.js';

const linked = () => store.get('phoneLink', false);          // 这个页面是从手机端口打开的
const canOffline = () => linked() && isSecureContext && 'serviceWorker' in navigator && 'caches' in self;
const standalone = () => !!navigator.standalone || matchMedia('(display-mode: standalone)').matches;     // 从主屏幕图标打开的
const isIOS = () => /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const enc = w => encodeURIComponent(w);

/* ---------------------------------------------------------------- 连没连上 */
let offline = false, unpaired = false, lastLive = 0;
const subs = new Set(), freshSubs = new Set();
const ping = () => subs.forEach(f => f(offline));
const onOffline = fn => { subs.add(fn); return () => subs.delete(fn); };
const onFresh = fn => { freshSubs.add(fn); return () => freshSubs.delete(fn); };     // 手机里的某项内容刚从电脑更新过：fn(接口路径)
const isOffline = () => offline;
const isUnpaired = () => unpaired;
function setOffline(v) {
  if (!v) { lastLive = Date.now(); if (unpaired) { unpaired = false; ping(); } } else lastLive = 0;
  if (offline === v) return;
  offline = v; ping();
  if (v) watch(6000); else if (canOffline()) sync();
}
function setUnpaired() { if (!unpaired) { unpaired = true; ping(); } }
// 刚和电脑说过话：读数据时先问电脑，免得刚改完又读到手机里的旧内容
const freshHeader = () => canOffline() && Date.now() - lastLive < 20000 ? { 'X-Lecta-Fresh': '1' } : {};
// 连不上时隔一会儿看看电脑回来了没有（这个地址不经过手机里存的内容），越等越久；重新打开应用时立刻看一次
let watching = 0;
function watch(ms) {
  clearTimeout(watching);
  watching = setTimeout(async () => {
    if (!offline) return;
    if (!document.hidden) { try { if ((await fetch('/manifest.webmanifest', { cache: 'no-store', signal: AbortSignal.timeout(4000) })).ok) return setOffline(false); } catch {} }
    watch(Math.min(ms * 1.6, 60000));
  }, ms);
}
async function startOffline() {
  if (!canOffline()) return false;
  navigator.serviceWorker.addEventListener('message', ({ data: m }) => {
    if (m.net === true) setOffline(false); else if (m.net === false) setOffline(true);
    if (m.unpaired) setUnpaired();
    if (m.fresh) freshSubs.forEach(f => f(m.fresh));
  });
  const wake = () => { if (document.hidden) return; if (offline) watch(0); else sync({ ifOld: true }); };
  addEventListener('online', wake); document.addEventListener('visibilitychange', wake);
  try { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; navigator.storage?.persist?.(); } catch { return false; }
  setTimeout(sync, 1500);
  return true;
}

/* ---------------------------------------------------------------- 待补交的修改 */
const box = () => store.get('outbox', []);
const RULES = [
  ['mark', /^decks\/([^/]+)\/marks\/(\d+)$/, ['PUT', 'DELETE']],
  ['answer', /^quizzes\/([^/]+)\/answer$/, ['POST']],
  ['draft', /^quizzes\/([^/]+)\/draft$/, ['POST']],
  ['review', /^vocab\/([^/]+)\/review$/, ['POST']],
  ['word', /^vocab$/, ['POST']],
  ['word', /^vocab\/([^/]+)$/, ['PUT', 'DELETE']],
  ['ask', /^qa\/([^/]+)\/([^/]+)\/run$/, ['POST']],
  ['read', /^reading\/([^/]+)$/, ['POST']],
];
const RESERVED = /^vocab\/(bulk|migrate|collect|export|where|stats)$/;
const ruleOf = (path, method) => method === 'GET' || RESERVED.test(path) ? null : RULES.find(([, rx, ms]) => rx.test(path) && ms.includes(method))?.[0] || null;
const canQueue = (path, method) => canOffline() && !!ruleOf(path, method);
// 连不上电脑时：能补交的先记下来，返回一个看起来正常的结果；不能的返回 undefined
async function queue(path, opts) {
  const method = opts.method || 'GET', kind = canOffline() && ruleOf(path, method); if (!kind) return undefined;
  let list = box(); const item = { path, method, json: opts.json, kind, at: Date.now() / 1000 }; let out = { ok: true, queued: true };
  if (kind === 'mark') {                                                  // 同一页只留最后一次；“动手之前的样子”用最早那次的
    const first = list.find(x => x.path === path); list = list.filter(x => x !== first);
    if (first && 'base' in (first.json || {})) item.json = { ...item.json, base: first.json.base };
  }
  if (kind === 'draft') {                                                 // 大题写到一半：同一次作答只留最新的一份
    const m = mergeDraft(list, item); list = m.list; item.json = m.item.json;
  }
  if (kind === 'read') {                                                  // 读到哪了：每份课件只留最新的位置
    const old = list.find(x => x.path === path); list = list.filter(x => x !== old);
    if (old) item.json = { ...item.json, reached: Math.max(old.json.reached || 0, item.json.reached || 0) };
  }
  if (kind === 'review' || kind === 'word') {
    const words = (await cachedWords()).reduce((m, v) => m.set(key(v.w), v), new Map()); list.forEach(x => applyWord(words, x));
    const k = key(kind === 'word' && method === 'POST' ? opts.json.w : decodeURIComponent(path.split('/')[1]));
    if (kind === 'review') item.json = { ...opts.json, at: opts.json.at || item.at };
    if (method !== 'POST' || kind === 'review') if (!words.has(k)) return undefined;
    applyWord(words, item); out = words.get(k) || out;
  }
  if (!store.set('outbox', [...list, item])) return undefined;            // 手机没空间了：别假装记下了
  ping();
  return out;
}
const key = w => String(w || '').trim().toLowerCase().replace(/\s+/g, ' ');
const cachedWords = async () => { try { return (await (await caches.match(location.origin + '/api/vocab', { ignoreVary: true })).json()).words || []; } catch { return []; } };
// 服务器给每个词附了四个评分各自的间隔（next），离线时照它排，补交后以服务器算的为准
function reviewed(v, grade, at) {
  const s = v.srs || {}, wait = v.next?.[grade] ?? { again: 60, hard: 360, good: 600, easy: 7 * 86400 }[grade];
  return { ...v, srs: { ...s, reps: (s.reps || 0) + 1, lapses: (s.lapses || 0) + (grade === 'again' ? 1 : 0), last: at, due: at + wait, state: wait < 86400 ? 'learning' : 'review' } };
}
// 把一条没交上去的单词修改套到单词表（Map：小写的词 → 条目）上
function applyWord(words, x) {
  if (x.kind === 'word' && x.method === 'POST') {
    const k = key(x.json.w), old = words.get(k), e = x.json;
    words.set(k, old ? { ...old, m: old.m || e.m || '', d: old.d || e.d || '', uk: old.uk || e.uk || '', src: [...(old.src || []), ...(e.src || [])] }
      : { w: String(e.w).trim(), m: e.m || '', d: e.d || '', uk: e.uk || '', note: '', tags: [], course: e.course || null, src: e.src || [], added: x.at, srs: { state: 'new', level: 0, due: x.at, reps: 0, lapses: 0, last: 0 } });
  } else if (x.kind === 'word' || x.kind === 'review') {
    const k = key(decodeURIComponent(x.path.split('/')[1])), v = words.get(k); if (!v) return;
    if (x.kind === 'review') words.set(k, reviewed(v, x.json.grade, x.json.at || x.at));
    else if (x.method === 'DELETE') words.delete(k); else words.set(k, { ...v, ...x.json });
  }
}
// 还没补交的修改，叠加到读出来的内容上，这样重新打开也看得到
function overlay(path, data) {
  const list = box(); if (!list.length) return data;
  let m;
  if ((m = path.match(/^decks\/([^/]+)\/marks$/))) for (const x of list) { const k = x.kind === 'mark' && x.path.match(RULES[0][1]); if (k && k[1] === m[1]) { const { base: _b, ...pg } = x.json || {}; if (pg.star || pg.note || pg.hl?.length || pg.pins?.length) data[k[2]] = pg; else delete data[k[2]]; } }
  else if ((m = path.match(/^quizzes\/([^/]+)$/))) for (const x of list) {
    const k = x.path.match(/^quizzes\/([^/]+)\/(answer|draft)$/); if (!k || k[1] !== m[1]) continue;
    const q = (data.questions || []).find(q => q.n === x.json.n), r = (data.progress = data.progress || {})[x.json.n] = { tries: 0, wrong: 0, ...data.progress?.[x.json.n] };
    applyAnswer(r, x.json, k[2] === 'draft', q);
  } else if (path === 'vocab') {
    const words = (data.words || []).reduce((a, v) => a.set(key(v.w), v), new Map()), had = new Set(words.keys());
    list.forEach(x => applyWord(words, x));
    const all = [...words.entries()]; data.words = [...all.filter(([k]) => !had.has(k)).reverse(), ...all.filter(([k]) => had.has(k))].map(([, v]) => v);
  }
  return data;
}
// 记下来等着提问的问题
// 交上去了但没问成（比如没填 API Key）：问题留着，写明原因，等用户点“再试”，不自己反复去问
const failAsk = (x, err) => { const l = box(), i = l.findIndex(y => y.at === x.at && y.path === x.path), y = { ...x, err: String(err || '').slice(0, 200) }; if (i < 0) l.push(y); else l[i] = y; store.set('outbox', l); };
const retryAsk = at => { store.set('outbox', box().map(x => { if (x.at !== at) return x; const { err: _e, ...y } = x; return y; })); if (offline) ping(); else flush(); };
const unsent = () => box().filter(x => !x.err);
const unsentEdits = () => unsent().filter(x => x.kind !== 'read');         // 给人看的“还有几处修改没同步”：读到哪了不算
const pendingAsks = (kind, id) => box().filter(x => x.kind === 'ask' && x.path === `qa/${kind}/${enc(id)}/run`);
const dropPending = at => { store.set('outbox', box().filter(x => x.at !== at)); ping(); };
let flushing = null;
function flush() {
  if (flushing || !unsent().length) return flushing || Promise.resolve();
  return (flushing = (async () => {
    while (unsent().length) {
      const x = unsent()[0];
      let r;
      try { r = await fetch('/api/' + x.path, { method: x.method, headers: x.json !== undefined ? { 'Content-Type': 'application/json' } : {}, body: x.json !== undefined ? JSON.stringify(x.json) : undefined, signal: AbortSignal.timeout(20000) }); } catch { break; }
      if (r.status === 401) { setUnpaired(); break; }
      if (r.status >= 500) break;                            // 电脑出错：留着下次再交；其它（比如课件已删）就不再试
      const j = x.kind === 'ask' ? await r.json().catch(() => null) : null;
      if (x.kind === 'ask' && !r.ok) { failAsk(x, j?.error || 'HTTP ' + r.status); ping(); continue; }
      if (j?.id) follow(j.id, x);
      store.set('outbox', box().filter(y => !(y.path === x.path && y.at === x.at)));
      touch(x.path); ping();
    }
  })().finally(() => { flushing = null; }));
}

/* ---------------------------------------------------------------- 改过以后，手机里存的那份也跟着更新 */
const REL = [
  [/^(decks\/[^/]+)\/marks\//, m => [m[1] + '/marks']], [/^(decks\/[^/]+)\/(notes|generate|paste|guide)/, m => [m[1]]],
  [/^(quizzes\/[^/]+)\//, m => [m[1]]], [/^vocab/, () => ['vocab', 'vocab/stats']], [/^reading\//, () => ['reading']], [/^sprints/, () => ['today']], [/^qa\/paper\/([^/]+)\//, m => [`qa/paper/${m[1]}`, `papers/${m[1]}/sections`]],
  [/^(qa\/[^/]+\/[^/]+)\//, m => [m[1]]], [/^(papers\/[^/]+)/, m => [m[1], m[1] + '/sections', 'papers']], [/^settings/, () => ['settings']], [/^(courses|terms|folders)/, m => [m[1]]],
];
const JOBS = new Map();                    // 后台任务 → 是哪个接口开的，做完后刷新对应内容
let stale = new Set(), staleTimer = 0;
const must = { headers: { 'X-Lecta-Fresh': 'must' } };
function touch(path) {
  if (!canOffline()) return;
  (REL.map(([rx, f]) => { const m = path.match(rx); return m && f(m); }).find(Boolean) || []).concat('manifest').forEach(p => stale.add(p));
  clearTimeout(staleTimer);
  staleTimer = setTimeout(async () => { const l = [...stale]; stale = new Set(); for (const p of l) { try { await fetch('/api/' + p, must); } catch { return; } } }, 1500);
}
async function follow(job, x) {         // 补交的提问：等它答完，把答案存进手机
  for (let i = 0; i < 120; i++) {
    await new Promise(r => setTimeout(r, 3000));
    let j; try { j = await (await fetch('/api/jobs/' + job)).json(); } catch { return; }
    if (j.status === 'running') continue;
    const base = x.path.replace(/\/run$/, '');
    if (j.status === 'error') failAsk(x, j.message || j.errors?.[0]?.error || j.errors?.[0]);
    try { await fetch('/api/' + base, must); } catch {}
    return freshSubs.forEach(f => f(base));
  }
}

/* ---------------------------------------------------------------- 下载到手机 */
const saved = () => store.get('offline', {});
const versions = () => store.get('versions', {});            // 电脑上每份内容的版本和大小，同步时更新
const CACHE = id => 'dl-' + id;
const p3 = n => String(n).padStart(3, '0');
const LISTS = ['manifest', 'vocab', 'vocab/stats', 'reading', 'today', 'mistakes', 'settings', 'papers', 'folders', 'quizzes', 'courses', 'terms', 'decks', 'dict/mini'];
// 全部可以放到手机上的东西
async function catalog() {
  const get = p => fetch('/api/' + p, { headers: freshHeader() }).then(r => r.ok ? r.json() : null).catch(() => null);
  const [m, p] = await Promise.all([get('manifest'), get('papers')]); if (!m) return [];
  const item = (kind, course) => d => ({ kind, id: d.id, title: d.title, course });
  const of = (g, id) => [...g.decks.filter(d => !d.example).map(item('deck', id)), ...g.quizzes.map(item('quiz', id))];
  return [...m.courses.flatMap(c => of(c, c.id)), ...of(m.unassigned, '-'), ...(p?.papers || []).map(item('paper', 'papers'))];
}
// 一份课件 / 一篇论文 / 一套题要存哪些：接口数据顺便由 sw.js 存好，返回图片等文件的地址
async function plan(kind, id) {
  const e = enc(id), get = p => fetch('/api/' + p, must).then(r => { if (r.status >= 500 || r.status === 401) throw new Error('offline'); return r.ok ? r.json() : null; });
  if (kind === 'quiz') { await get('quizzes/' + e); return []; }
  if (kind === 'paper') {
    const p = await get('papers/' + e); if (!p) return [];
    await Promise.all([get(`decks/${e}/marks`), get(`papers/${e}/sections`), get(`qa/paper/${e}`)]);
    return [p.base + 'words.json', ...p.pages.map(x => `${p.base}pages/${p3(x.n)}.jpg`), ...(p.figs_list || []).map(f => p.base + f.img + '?v=' + (p.figs_at || 0))];
  }
  const d = await get('decks/' + e); if (!d) return [];
  await Promise.all([get(`decks/${e}/marks`), get(`decks/${e}/questions`), get(`decks/${e}/vocab`), get(`qa/deck/${e}`)]);
  return [d.base + 'words.json', ...d.pages.flatMap(x => [`${d.base}pages/${p3(x.n)}.jpg`, `${d.base}thumbs/${p3(x.n)}.jpg`])];
}
async function fetchItem(it, onPart) {
  const urls = await plan(it.kind, it.id), c = await caches.open(CACHE(it.id));
  let bytes = 0, k = 0, i = 0;
  const work = async () => {
    while (i < urls.length) {
      if (DL?.stop) return;
      const u = new URL(urls[i++], location.href).href, text = u.endsWith('words.json');
      let r = text ? null : await c.match(u);
      if (!r) { r = await fetch(u, { headers: { 'X-Lecta-Dl': '1' }, signal: AbortSignal.timeout(60000) }); if (!r.ok) { if (r.status === 404) { k++; continue; } throw new Error('HTTP ' + r.status); } await c.put(u, r.clone()); }
      bytes += +(r.headers.get('Content-Length') || 0); k++; onPart?.(k / urls.length);
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  if (DL?.stop) return;
  const v = versions()[it.id] || {};
  store.set('offline', { ...saved(), [it.id]: { kind: it.kind, title: it.title, course: it.course || '', bytes: v.size || bytes, v: v.v, img: v.img, at: Date.now() } });
}
let DL = null;                             // 正在下载：{ items, done, total, part, title, stop, bytes, all }
const downloading = () => DL;
async function download(items) {
  if (!canOffline()) throw new Error('insecure');
  if (DL) return { busy: true };
  const size = it => versions()[it.id]?.size || 1;
  DL = { items, done: 0, total: items.length, part: 0, title: '', stop: false, got: 0, bytes: items.reduce((a, x) => a + size(x), 0) };
  let last = 0, lock = null; const tick = force => { if (force || Date.now() - last > 250) { last = Date.now(); ping(); } };
  tick(true);
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}                 // 下载时别自动锁屏：锁屏后系统会暂停网页
  try {
    for (const it of items) {
      if (DL.stop) break;
      Object.assign(DL, { title: it.title, part: 0 }); tick();
      for (let n = 0; ; n++) {                                                         // 偶尔断一下就再试两次；已经存好的图不用重下
        try { await fetchItem(it, p => { DL.part = p; tick(); }); break; } catch (e) { if (n >= 2 || DL.stop || /quota/i.test(e.name + e.message)) throw e; await new Promise(r => setTimeout(r, 1500 * (n + 1))); }
      }
      if (DL.stop) break;
      DL.got += size(it); DL.part = 0; DL.done++; tick(true);
    }
    return { done: DL.done, stopped: DL.stop };
  } finally { lock?.release?.().catch?.(() => {}); DL = null; ping(); }
}
const stopDownload = () => { if (DL) DL.stop = true; };
async function forget(ids) { const s = saved(); for (const id of ids) { delete s[id]; if ('caches' in self) await caches.delete(CACHE(id)); } store.set('offline', s); ping(); }

/* ---------------------------------------------------------------- 同步：交修改 → 看电脑上哪些变了 → 更新 → 补下新课件 */
const AUTO_MAX = 60e6;                     // 新课件不超过这么多就直接下；更多先问（网页不知道现在用的是不是流量）
const syncedAt = () => store.get('syncedAt', 0);
const wants = () => store.get('keepAll', false);             // 选了“全部放到手机”：以后的新课件也自动下载
const skipped = () => store.get('skip', []);
let syncing = null, more = null;
const waiting = () => more;                // 等用户点头的新内容：{ items, bytes }
function sync({ ifOld = false } = {}) {
  if (!canOffline() || syncing) return syncing || Promise.resolve();
  if (ifOld && Date.now() - syncedAt() < 120e3 && !unsent().length) return Promise.resolve();
  return (syncing = (async () => {
    await flush();
    let v;
    try {
      const r = await fetch('/api/sync', { signal: AbortSignal.timeout(15000) });
      if (r.status === 401) return setUnpaired();
      if (!r.ok) throw new Error('away');
      v = (await r.json()).items;
    } catch { return setOffline(true); }
    offline = false; lastLive = Date.now();
    store.set('versions', v);
    try {
      for (const p of LISTS) await fetch('/api/' + p, must);
      const cat = await catalog(), have = saved(), skip = new Set(skipped());
      // 电脑上删掉的，手机上也去掉；一下子少了一大半多半是课件库没挂上，先不动
      const gone = Object.keys(have).filter(id => !v[id]); if (gone.length && gone.length < Math.max(4, Object.keys(have).length / 2)) await forget(gone);
      for (const it of cat) {
        const h = saved()[it.id], now = v[it.id]; if (!h || !now || (h.v === now.v && h.img === now.img)) continue;
        if (h.img !== now.img && h.img !== undefined) await dropImages(it.id);
        await fetchItem(it); freshSubs.forEach(f => f((it.kind === 'quiz' ? 'quizzes/' : it.kind === 'paper' ? 'papers/' : 'decks/') + enc(it.id)));
      }
      await covers();
      store.set('syncedAt', Date.now());
      const miss = cat.filter(it => !saved()[it.id] && !skip.has(it.id) && v[it.id]), bytes = miss.reduce((a, x) => a + v[x.id].size, 0);
      more = null;
      if (wants() && miss.length) { if (bytes <= AUTO_MAX || store.get('dlOpen', false)) getAll(miss).catch(() => {}); else more = { items: miss, bytes }; }
    } catch {}
  })().finally(() => { syncing = null; ping(); }));
}
async function dropImages(id) {               // 图片换过了（重新导入）：连“看过的”里的旧图一起丢掉
  await caches.delete(CACHE(id));
  for (const n of ['seen', 'covers']) { const c = await caches.open(n); for (const k of await c.keys()) if (k.url.includes(`/library/${enc(id)}/`)) await c.delete(k); }
}
// 首页的课程封面也存一份，没下载的课离线时也不缺图
async function covers() {
  try {
    const m = await (await fetch('/api/manifest', { headers: freshHeader() })).json(), c = await caches.open('covers');
    for (const d of m.courses.flatMap(x => x.decks.slice(0, 3))) { const u = new URL(`${d.base}thumbs/001.jpg`, location.href).href; if (!await caches.match(u, { ignoreVary: true })) { const r = await fetch(u, { headers: { 'X-Lecta-Dl': '1' } }); if (r.ok) await c.put(u, r); } }
  } catch {}
}
// 全部放到手机，以后自动保持。中途断了（锁屏、离开 Wi-Fi）记着 dlOpen，下次打开接着下
async function getAll(items) {
  store.set('keepAll', true); store.set('dlOpen', true); more = null;
  if (!Object.keys(versions()).length) { try { store.set('versions', (await (await fetch('/api/sync')).json()).items || {}); } catch {} }
  const r = await download(items || (store.set('skip', []), (await catalog()).filter(it => !saved()[it.id])));
  if (!r.busy) store.set('dlOpen', false);
  return r;
}

export { JOBS, box, canOffline, canQueue, catalog, download, downloading, dropPending, flush, forget, freshHeader, getAll, isIOS, isOffline, isUnpaired, linked, onFresh, onOffline, overlay, pendingAsks, queue, retryAsk, saved, setOffline, setUnpaired, skipped, standalone, startOffline, stopDownload, sync, syncedAt, touch, unsent, unsentEdits, versions, waiting, wants };
