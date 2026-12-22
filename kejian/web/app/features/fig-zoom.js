/* 全屏看一张图：双指或滚轮缩放，双击放大，左右换图 */
import { L } from '../core/i18n.js';
import { $, esc, icon } from '../core/util.js';
import { P } from '../core/state.js';

// PDF 换行时拆开的词接回去：rev- olute → revolute；real- world 这类本来就带连字符的留着
const KEEP = /^(real|state|non|self|multi|high|low|end|large|small|long|short|single|two|three|fine|ground|well|pre|post|co|semi|open|zero|few|hand|time|data|image|text|human|object|in|on|of|the)$/i;
const capText = s => String(s || '').replace(/([A-Za-z]+)- ([a-z])/g, (m, a, b) => KEEP.test(a) ? `${a}-${b}` : a + b);
const zoomFig = f => f && zoomImages(P.figs.indexOf(f), P.figs.length, k => {
  const g = P.figs[k];
  return { name: `${g.kind === 'table' ? L('表', 'Table') : L('图', 'Figure')} ${g.id}`, sub: L(`第 ${g.page} 页`, `p. ${g.page}`), src: `${P.paper.base}${g.img}?v=${P.paper.figs_at || 0}`, cap: capText(g.caption).slice(0, 600) };
});
/* 从第 i 张开始看，一共 n 张；get(k) → { name, sub, src, cap }。关掉时把停在哪一张告诉 done */
function zoomImages(i, n, get, done = () => {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'figzoom';
  document.body.append(dlg);
  let z = 1, pinch = null, tap = 0;
  const paint = () => {
    const { name, sub, src, cap } = get(i);
    dlg.innerHTML = `<div class="fz-top"><b>${esc(name)}</b><small>${esc(sub)}</small><span class="spacer"></span>
        <button type="button" data-fz="-1" ${i ? '' : 'disabled'} aria-label="${L('上一张', 'Previous')}">${icon('left')}</button><button type="button" data-fz="1" ${i < n - 1 ? '' : 'disabled'} aria-label="${L('下一张', 'Next')}">${icon('right')}</button>
        <button type="button" data-fz="x" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
      <div class="fz-view"><img src="${esc(src)}" alt="${esc(name)}" draggable="false"></div>
      <p class="fz-cap">${esc(cap)}</p>`;
    z = 1;
    const view = $('.fz-view', dlg), img = $('img', dlg);
    const fit = () => Math.min(view.clientWidth - 24, (view.clientHeight - 24) * (img.naturalWidth / img.naturalHeight || 1.5));
    const size = (v, cx, cy) => {
      const r = img.getBoundingClientRect(), fx = (cx - r.left) / r.width, fy = (cy - r.top) / r.height;
      z = Math.max(1, Math.min(6, v)); img.style.width = fit() * z + 'px';
      const q = img.getBoundingClientRect(); view.scrollLeft += q.left + fx * q.width - cx; view.scrollTop += q.top + fy * q.height - cy;
    };
    img.onload = () => { img.style.width = fit() + 'px'; };
    view.addEventListener('wheel', e => { e.preventDefault(); size(z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });
    view.ondblclick = e => size(z > 1.2 ? 1 : 2.5, e.clientX, e.clientY);
    const gap = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    view.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = { d: gap(e.touches), z }; }, { passive: true });
    view.addEventListener('touchmove', e => { if (pinch && e.touches.length === 2) { e.preventDefault(); size(pinch.z * gap(e.touches) / pinch.d, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2); } }, { passive: false });
    view.addEventListener('touchend', e => {
      const was = pinch; pinch = null;
      if (was || e.touches.length) return;
      const now = Date.now(), t = e.changedTouches[0];
      if (now - tap < 300) { e.preventDefault(); size(z > 1.2 ? 1 : 2.5, t.clientX, t.clientY); tap = 0; } else tap = now;
    });
    view.addEventListener('gesturestart', e => e.preventDefault());
    view.onclick = e => { if (e.target === view && z < 1.05) dlg.close(); };
  };
  const step = d => { if (i + d >= 0 && i + d < n) { i += d; paint(); } };
  dlg.addEventListener('click', e => { const b = e.target.closest('[data-fz]'); if (b) b.dataset.fz === 'x' ? dlg.close() : step(+b.dataset.fz); });
  dlg.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); step(e.key === 'ArrowRight' ? 1 : -1); } });
  dlg.addEventListener('close', () => { dlg.remove(); done(i); });
  paint(); dlg.showModal();
}
export { capText, zoomFig, zoomImages };
