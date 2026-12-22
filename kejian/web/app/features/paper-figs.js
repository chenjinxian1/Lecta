/* 论文里的图和表：找到、画出来、点了跳过去 */
import { toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { P } from '../core/state.js';
import { $, esc, icon } from '../core/util.js';
import { capText } from './fig-zoom.js';

const figById = (id, kind) => {
  id = String(id ?? ''); if (/^T\d+$/i.test(id)) { kind = 'table'; id = id.slice(1); }
  kind = kind || 'figure';
  return P.figs.find(f => f.id === id && f.kind === kind) || P.figs.find(f => f.id === id);
};
function figHTML(f, big, short) {      // short：讲解里已经说了看什么，图注只留编号
  if (!f) return '';
  return `<figure class="pfig ${big ? 'big' : ''}"><button class="fimg" data-figgo="${f.page}" data-y="${f.rect[1]}" title="${L(`在论文第 ${f.page} 页查看`, `Show on page ${f.page}`)}"><img loading="lazy" src="${P.paper.base}${f.img}?v=${P.paper.figs_at || 0}" alt="" style="aspect-ratio:auto ${Math.max(1, f.rect[2] - f.rect[0]).toFixed(1)} / ${Math.max(1, f.rect[3] - f.rect[1]).toFixed(1)}"></button>
    <figcaption><b>${f.kind === 'table' ? L('表', 'Table') : L('图', 'Figure')} ${esc(f.id)}</b> · ${L(`第 ${f.page} 页`, `p.${f.page}`)}${short ? '' : ` · ${esc(capText(f.caption).replace(/^(Figure|Fig\.|Table|Tab\.)\s*\d+\s*[.:|]\s*/i, '').replace(/^(.{0,220})\b.*$/s, (m, a) => a.length < m.length ? a.trimEnd() + '…' : m))}`}</figcaption></figure>`;
}
const pageLink = n => n ? `<a class="pglink" data-goto="${n}">${L(`第 ${n} 页`, `p.${n}`)}</a>` : '';
// 去看一张图：这一节里有就滚过去；在别的节就弹出来看，不打断正在读的地方
function goFig(f) {
  const id = (f.kind === 'table' ? 'T' : '') + f.id, here = P.mode === 'page' || P.curSec()?.strips.some(t => t.fig === id);
  if (here) { const el = $(`#pscroll [data-figid="${id}"]`); if (el) { P.showSide('src'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); return setTimeout(() => el.classList.remove('flash'), 1600); } }
  if (here) return P.pReveal(f.page, (f.rect[1] + f.rect[3]) / 2, null, (f.rect[0] + f.rect[2]) / 2);
  const own = P.secs.find(s => s.figs.includes(id)), dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog" class="figdlg"><div class="dlg-head"><h2>${f.kind === 'table' ? L('表', 'Table') : L('图', 'Figure')} ${esc(f.id)}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">${figHTML(f, true)}</div>${own ? `<div class="dlg-foot"><span class="spacer"></span><button class="btn" type="button" id="figGo">${L('去它所在的小节', 'Go to its section')}${icon('right')}</button></div>` : ''}</form>`;
  if (own) $('#figGo').onclick = () => { dlg.close(); P.goSec(own.id); P.pReveal(f.page, (f.rect[1] + f.rect[3]) / 2, null, (f.rect[0] + f.rect[2]) / 2); };
  dlg.showModal();
}
// 讲解和概览里点到页码、图、图号：处理了就返回 true
function onFigClick(e) {
  const g = e.target.closest('[data-goto]'); if (g) { P.pGo(+g.dataset.goto); return true; }
  const fg = e.target.closest('[data-figgo]'); if (fg) { goFig(P.figs.find(f => f.page === +fg.dataset.figgo && String(f.rect[1]) === fg.dataset.y)); return true; }
  const fr = e.target.closest('[data-fig]'); if (!fr) return false;
  const f = figById(fr.dataset.fig, fr.dataset.kind);
  f ? goFig(f) : toast(L('没找到这张图', 'Figure not found'));
  return true;
}

export { figById, figHTML, goFig, onFigClick, pageLink };
