/* 换页：离开时的清理、重画当前页、记住每一页滚到哪。
   滚动位置跟着浏览历史走：点链接打开的新页面从头看起，按“返回”回到离开时的地方（刷新也一样）。 */
let cleanup = () => {}, draw = () => {};
const setCleanup = fn => { cleanup = fn; };
let turn = 0;
function leave() { turn++; const f = cleanup; cleanup = () => {}; f(); }
/* 打开页面要等数据，等的时候可能已经去了别处。开头写 const here = arrive()，数据回来后 here() 为假就别再画，免得盖掉新页面 */
const arrive = () => { const t = turn; return () => t === turn; };
const setDraw = fn => { draw = fn; };                     // router.js 告诉这里怎么画当前页
const rerender = () => draw();                            // 语言、外观、数据变了：原地重画，不丢滚动位置

/* 同一页里换地址（翻页、换题、换筛选），不留历史记录 */
function replaceHash(h) { if (location.hash !== h) history.replaceState(history.state, '', h); }

const KEY = 'kj.scroll';
let pos = {}, cur = '', stop = () => {};
try { pos = JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch {}
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const keep = () => { if (cur) pos[cur] = Math.round(scrollY); };
addEventListener('pagehide', () => { keep(); try { sessionStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(pos).slice(-60)))); } catch {} });

/* 换页时先调用它：记下旧页的位置，返回新页面该滚到哪 */
function turnPage() {
  keep(); stop();
  const seen = history.state?.k;
  cur = seen || Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (!seen) history.replaceState({ ...history.state, k: cur }, '');
  return seen ? pos[cur] || 0 : 0;
}
/* 页面内容多半是取到数据后才画出来的：页面够长了再滚过去；用户自己先动了就不抢 */
function settle(y) {
  scrollTo(0, 0);
  if (!y) return;
  let raf = 0; const until = performance.now() + 4000, evs = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
  stop = () => { cancelAnimationFrame(raf); evs.forEach(e => removeEventListener(e, stop)); stop = () => {}; };
  evs.forEach(e => addEventListener(e, stop, { passive: true, once: true }));
  const tick = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max >= y || performance.now() > until) { scrollTo({ top: Math.min(y, max), behavior: 'instant' }); return stop(); }
    raf = requestAnimationFrame(tick);
  };
  tick();
}

export { arrive, leave, rerender, replaceHash, setCleanup, setDraw, settle, turnPage };
