/* 手机上第一次打开：在 Safari 里就教怎么“添加到主屏幕”；从图标打开就问要不要把课件都放进来。
   另外：手机先显示存下来的内容，后台从电脑取到新的以后，在这里把正在看的页面换新。 */
import { toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { canOffline, catalog, getAll, isIOS, saved, standalone, versions } from '../core/offline.js';
import { $, esc, icon, store } from '../core/util.js';
import { route } from '../router.js';
import { loadVocab } from './vocab-data.js';

const mb = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
const total = items => items.reduce((a, x) => a + (versions()[x.id]?.size || 0), 0);

function installGuide() {
  const dlg = $('#dlg'), step = (t, sub) => `<li><i></i><div><b>${t}</b>${sub ? `<p>${sub}</p>` : ''}</div></li>`;
  const ios = isIOS();
  dlg.innerHTML = `<form method="dialog" class="inst"><img src="/icons/apple-touch-icon.png" alt="" width="64" height="64">
    <h2>${L('还差一步：放到主屏幕', 'One step left: add it to your Home Screen')}</h2>
    <p>${L('以后点图标就能打开，电脑关着、没有网也能用。', 'Then open it from its icon, even with the computer off and no internet.')}</p>
    <ol class="ph-steps">${ios ? step(L(`点 Safari 的分享按钮 ${icon('share')}`, `Tap Share ${icon('share')} in Safari`), L('在屏幕底部；看不到的话先点“⋯”。', 'At the bottom of the screen. If it isn’t there, tap “⋯” first.')) : step(L('打开浏览器的菜单“⋮”', 'Open the browser menu “⋮”'))}
      ${step(L('选“添加到主屏幕”', 'Choose Add to Home Screen'), ios ? L('要往下滑一点。“作为网页 App 打开”保持打开。', 'Scroll down a little. Keep “Open as Web App” on.') : '')}
      ${step(L('回到主屏幕，点 Lecta 图标', 'Go to the Home Screen and tap Lecta'), L('课件在那里下载。这个网页可以关掉。', 'Download your courses there. You can close this page.'))}</ol>
    <button class="btn ghost">${L('先在这里看看', 'Just look around here')}</button></form>`;
  dlg.showModal();
}
async function firstDownload() {
  const items = await catalog(); if (!items.length) return;
  if (!Object.keys(versions()).length) { try { store.set('versions', (await (await fetch('/api/sync')).json()).items || {}); } catch { return; } }
  const n = k => items.filter(x => x.kind === k).length, dlg = $('#dlg');
  store.set('asked', true);
  dlg.innerHTML = `<form method="dialog" class="inst"><img src="/icons/apple-touch-icon.png" alt="" width="64" height="64">
    <h2>${L('把课件都放到手机上？', 'Keep everything on this phone?')}</h2>
    <p>${L(`${n('deck')} 份课件、${n('quiz')} 套题${n('paper') ? `、${n('paper')} 篇论文` : ''}，约 ${mb(total(items))}。下好以后，电脑关着、没有网也能用。新加的课件会自动补上。`,
    `${n('deck')} decks, ${n('quiz')} quizzes${n('paper') ? ` and ${n('paper')} papers` : ''}, about ${mb(total(items))}. After that it works with the computer off and no internet. New decks are added on their own.`)}</p>
    <button class="btn primary" value="all">${L('全部放到手机', 'Keep everything')}</button><button class="btn ghost" value="pick">${L('我自己选', 'Let me choose')}</button>
    <small>${L('下载时保持屏幕亮着，用 Wi-Fi 更快。', 'Keep the screen on while it downloads. Wi-Fi is faster.')}</small></form>`;
  dlg.addEventListener('close', () => {
    if (!dlg.returnValue || dlg.returnValue === 'cancel') return;
    location.hash = '#/me';
    if (dlg.returnValue === 'all') runAll();
  }, { once: true });
  dlg.returnValue = ''; dlg.showModal();
}
async function runAll(items) {
  try { const r = await getAll(items); if (!r.busy) toast(r.stopped ? L('停下了，已经下好的还在', 'Stopped. Finished items are kept') : L('都在手机里了，电脑可以关了', 'All on your phone. You can turn the computer off'), { ms: 5000 }); } catch (e) { downloadFailed(e); }
}
function downloadFailed(e) {
  toast(/quota/i.test(e.name + e.message) ? L('手机空间不够了', 'Not enough space on the phone') : L('下载断了。已经下好的都在，连上电脑后会接着下', 'Interrupted. Finished items are kept; it continues once the computer is reachable'), { ms: 6000 });
}
function phoneWelcome() {
  if (!canOffline() || $('#dlg').open) return;
  if (!standalone()) { if (document.documentElement.classList.contains('phone') && !sessionStorage.kjInst) { sessionStorage.kjInst = 1; installGuide(); } return; }
  if (!store.get('asked', false) && !Object.keys(saved()).length) firstDownload().catch(() => {});
}

/* ---------------------------------------------------------------- 后台更新到了新内容：换掉正在显示的旧内容 */
let timer = 0, got = new Set();
function refreshView(path) {
  got.add(path); clearTimeout(timer);
  timer = setTimeout(() => {
    const l = [...got], h = location.hash, id = decodeURIComponent((h.match(/^#\/(?:deck|quiz|paper)\/([^/?]+)/) || [])[1] || ''); got = new Set();
    if (l.includes('vocab') && !h.startsWith('#/vocab/review')) loadVocab(true).catch(() => {});
    if (id) {                                                            // 正在看课件 / 做题：不打断，让用户自己换
      if (l.some(p => decodeURIComponent(p).split('/').includes(id)) && !/^#\/quiz\//.test(h)) toast(L('电脑上有新内容', 'Newer content from your computer'), { label: L('更新', 'Update'), ms: 8000, fn: route });
      return;
    }
    const uses = h.startsWith('#/vocab') ? ['vocab'] : h.startsWith('#/papers') ? ['papers', 'folders'] : h.startsWith('#/quizzes') ? ['manifest', 'quizzes'] : h.startsWith('#/me') ? [] : ['manifest', 'terms', 'courses'];
    if (h.startsWith('#/vocab/review') || $('#dlg').open || document.activeElement?.matches('input, textarea') || !l.some(p => uses.includes(p))) return;
    const y = scrollY; route(); if (y) { let n = 0; const back = () => { scrollTo(0, y); if (++n < 20 && Math.abs(scrollY - y) > 4) setTimeout(back, 50); }; setTimeout(back, 30); }
  }, 400);
}
export { downloadFailed, firstDownload, installGuide, mb, phoneWelcome, refreshView, runAll, total };
