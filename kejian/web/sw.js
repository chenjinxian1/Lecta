/* 手机离线：只在手机端口的 https 地址上注册（见 app/core/offline.js）。
   - 界面文件：整套预存，版本由服务器填进来；有新版本时整套换，不会新旧混用
   - 接口 GET：手机里有就先给手机里的，同时在后台问电脑；内容变了再告诉页面（message: fresh）。
     页面刚和电脑说过话时带 X-Lecta-Fresh，就先等电脑（最多 4 秒），免得刚改完又读到旧的；
     值是 must 时只要电脑上的（下载、同步用）
   - 课件图片：看过的留最近 400 张；下载过的课件单独存在 dl-<id> 里，直到用户删除 */
const VERSION = '__VERSION__', FILES = ['__FILES__'];
const SHELL = 'shell-' + VERSION, DATA = 'data', SEEN = 'seen', MAX_SEEN = 400;
const KEEP = /^\/api\/(manifest|settings|courses|terms|decks|quizzes|sprints|today|mistakes|reading|vocab|papers|folders|usage|qa\/|dict\/mini)/;
const SKIP = /\/(export|package|where|csv)$|\/jobs\//;
const FONTS = 'fonts';

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  await c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith('shell-') && k !== SHELL);      // 留着上一版：正在打开的页面可能还要用它的文件
  for (const k of old.slice(0, -1)) await caches.delete(k);
  await self.clients.claim();
})()));

const marked = async r => {                       // 告诉页面这是存下来的内容
  const h = new Headers(r.headers); h.set('X-Lecta-Cache', '1'); h.delete('Content-Encoding'); h.delete('Content-Length');
  return new Response(await r.blob(), { status: r.status, headers: h });
};
const timeout = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); p.then(v => { clearTimeout(t); ok(v); }, x => { clearTimeout(t); no(x); }); });

const tell = async msg => { for (const c of await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })) c.postMessage(msg); };
const steady = s => s.replace(/"(generated|at)":[\d.]+/g, '').replace(/"next":\{[^}]*\}/g, '');       // 每次都会变、但不算内容变了的部分
const away = s => s === 502 || s === 503 || s === 504;      // 电脑开着、Lecta 没开：Tailscale 回 502

async function data(e) {
  const req = e.request, want = req.headers.get('X-Lecta-Fresh'), path = req.url.slice(req.url.indexOf('/api/') + 5);
  const c = await caches.open(DATA), old = want === 'must' ? null : await c.match(req.url, { ignoreVary: true });
  const net = (async () => {
    let r;
    try { r = await timeout(fetch(req), old ? 15000 : 12000); if (away(r.status)) throw new Error('away'); } catch (x) { tell({ net: false }); throw x; }
    if (r.status === 401) { tell({ unpaired: true }); return r; }
    tell({ net: true });
    if (r.ok) {
      const copy = r.clone();
      if (old && !want) { const [a, b] = await Promise.all([old.clone().text(), r.clone().text()]); if (steady(a) !== steady(b)) { await c.put(req.url, copy); tell({ fresh: path }); return r; } }
      await c.put(req.url, copy).catch(() => {});
    }
    return r;
  })();
  if (old && !want) { e.waitUntil(net.catch(() => {})); return marked(old.clone()); }
  if (!old) return net;
  e.waitUntil(net.catch(() => {}));
  try { const r = await timeout(net, 4000); return r.status === 401 ? marked(old.clone()) : r; } catch { tell({ net: false }); return marked(old.clone()); }
}
async function file(req, name = SEEN) {
  const hit = await caches.match(req.url, { ignoreVary: true }); if (hit) return hit;
  const r = await fetch(req);
  if (r.status === 200 || (name === FONTS && r.type === 'opaque')) {
    const c = await caches.open(name); await c.put(req.url, r.clone()).catch(() => {});
    const keys = name === SEEN ? await c.keys() : []; if (keys.length > MAX_SEEN) for (const k of keys.slice(0, keys.length - MAX_SEEN)) await c.delete(k);
  }
  return r;
}
async function shell(path, req) {
  const c = await caches.open(SHELL);
  return (await c.match(path, { ignoreSearch: true, ignoreVary: true })) || (await caches.match(path, { ignoreSearch: true, ignoreVary: true })) || fetch(req);
}

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || req.headers.has('range') || req.headers.has('X-Lecta-Dl')) return;      // X-Lecta-Dl：页面自己存，不用再记一份
  if (u.origin !== location.origin) {
    if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) e.respondWith(file(req, FONTS).catch(() => Response.error()));
    return;
  }
  const p = u.pathname;
  if (p.startsWith('/api/')) { if (KEEP.test(p) && !SKIP.test(p)) e.respondWith(data(e)); return; }
  if (p.startsWith('/library/') || p.startsWith('/examples/')) { if (/\.(jpe?g|png|webp|json|svg)$/i.test(p)) e.respondWith(file(req)); return; }
  if (p === '/pair' || p === '/manifest.webmanifest' || p === '/sw.js') return;
  if (req.mode === 'navigate') {
    // 主屏幕图标的启动地址带着这台手机的令牌：界面直接用手机里的，顺便让电脑把登录续上
    if (u.searchParams.has('app')) e.waitUntil(fetch(u.href, { credentials: 'same-origin' }).catch(() => {}));
    return e.respondWith(shell('/index.html', req));
  }
  if (FILES.includes(p)) e.respondWith(shell(p, req));
});
