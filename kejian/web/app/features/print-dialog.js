/* 总结导出 PDF：选课件（当前这份 / 整门课 / 自己组合）、选纸张，直接下载 */
import { api, toast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { byChapter } from './library-dialogs.js';

const DEF = { paper: 'A4', orient: 'portrait', density: 'normal', color: true, intro: false };
const COLS = { 'A4-portrait': 2, 'A4-landscape': 3, 'A3-portrait': 3, 'A3-landscape': 4 };

/* decks：一开始就勾上的课件；course：展开并排在最前面的课程。只给 course 就勾上整门课。 */
async function printDialog({ decks = [], course = '' } = {}) {
  let m;
  try { m = await api('manifest'); } catch (e) { return toast(e.message); }
  const groups = [...m.courses.map(c => ({ id: c.id, name: c.name, color: c.color, decks: c.decks })),
    { id: '', name: L('未分类', 'Unsorted'), color: 'var(--muted)', decks: m.unassigned.decks }]
    .map(g => ({ ...g, decks: g.decks.slice().sort(byChapter) })).filter(g => g.decks.length)
    .sort((a, b) => (b.id === course) - (a.id === course));
  const all = groups.flatMap(g => g.decks), can = new Set(all.filter(d => d.guide).map(d => d.id));
  if (!can.size) return toast(L('还没有课件写过总结。打开课件，在最后的“总结”页用 AI 生成。', 'No deck has a summary yet. Open a deck and write one on its Summary page.'), { ms: 5000 });
  const want = decks.length ? decks : (groups.find(g => g.id === course)?.decks || []).map(d => d.id);
  const sel = new Set(want.filter(id => can.has(id)));
  const o = { ...DEF, ...store.get('print', {}) };
  const dlg = $('#dlg');

  const same = t => all.filter(d => d.title === t).length > 1;      // 同名的课件补上原文件名
  const row = d => `<label class="pr-d ${can.has(d.id) ? '' : 'off'}"><input type="checkbox" data-prd="${esc(d.id)}" ${sel.has(d.id) ? 'checked' : ''} ${can.has(d.id) ? '' : 'disabled'}>
    <span>${esc(d.title)}${same(d.title) && d.source ? `<em>${esc(d.source)}</em>` : ''}</span>${can.has(d.id) ? '' : `<small>${L('还没有总结', 'No summary')}</small>`}</label>`;
  const group = g => {
    const n = g.decks.filter(d => can.has(d.id)).length, open = g.id === course || g.decks.some(d => sel.has(d.id));
    return `<details class="pr-g" ${open ? 'open' : ''}><summary><i style="background:${esc(g.color)}"></i><b>${esc(g.name)}</b><small>${L(`${n} / ${g.decks.length} 份有总结`, `${n} of ${g.decks.length} ready`)}</small>
      ${n ? `<button type="button" class="linkbtn" data-prall="${esc(g.id)}"></button>` : ''}</summary><div>${g.decks.map(row).join('')}</div></details>`;
  };
  const seg = (k, opts) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button type="button" data-o="${k}" data-v="${v}" class="${String(o[k]) === String(v) ? 'on' : ''}" aria-pressed="${String(o[k]) === String(v)}">${t}</button>`).join('')}</div>`;
  dlg.innerHTML = `<form method="dialog" class="prd">
    <div class="dlg-head"><div><h2>${L('导出总结 PDF', 'Export summaries as PDF')}</h2>
      <p class="sub">${L('勾选要放进同一个 PDF 的课件。选多份时会自动加封面目录，每份另起一页。', 'Tick the decks to put in one PDF. With more than one, a contents page is added and each deck starts on a new page.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body pr-body">
      <div class="pr-list">${groups.map(group).join('')}</div>
      <div class="pr-set">
        <div class="pr-prev" id="prPrev" aria-hidden="true"></div>
        <div class="pr-row"><span>${L('纸张', 'Paper')}</span>${seg('paper', [['A4', 'A4'], ['A3', 'A3']])}</div>
        <div class="pr-row"><span>${L('方向', 'Layout')}</span>${seg('orient', [['portrait', L('纵向', 'Portrait')], ['landscape', L('横向', 'Landscape')]])}</div>
        <div class="pr-row"><span>${L('字号', 'Text')}</span>${seg('density', [['normal', L('标准', 'Normal')], ['compact', L('紧凑', 'Compact')]])}</div>
        <div class="pr-row"><span>${L('颜色', 'Colour')}</span>${seg('color', [['true', L('彩色', 'Colour')], ['false', L('黑白', 'B & W')]])}</div>
        <label class="check"><input type="checkbox" id="prIntro" ${o.intro ? 'checked' : ''}><span>${L('总结前面加上导读', 'Add the overview before each summary')}</span></label>
      </div>
    </div>
    <div class="dlg-foot"><span class="pr-n" id="prN" aria-live="polite"></span><span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button>
      <button class="btn primary" type="button" id="prGo">${icon('download')}<span>${L('导出 PDF', 'Export PDF')}</span></button></div></form>`;

  const paint = () => {
    $('#prN').textContent = sel.size ? L(`已选 ${sel.size} 份`, `${pl(sel.size, 'deck')} selected`) : L('先勾选课件', 'Tick at least one deck');
    $('#prGo').disabled = !sel.size;
    $$('[data-prall]', dlg).forEach(b => {
      const g = groups.find(x => x.id === b.dataset.prall), ids = g.decks.filter(d => can.has(d.id)).map(d => d.id), every = ids.every(id => sel.has(id));
      b.textContent = every ? L('取消全选', 'Clear') : L('选整门课', 'Whole course');
    });
    const n = COLS[`${o.paper}-${o.orient}`];
    $('#prPrev').innerHTML = `<div class="pp ${o.paper} ${o.orient} ${String(o.color) === 'false' ? 'mono' : ''}" style="--c:${n}"><b></b><em></em><div>${'<i></i>'.repeat(n * (o.density === 'compact' ? 13 : 9))}</div></div>
      <small>${o.paper} · ${o.orient === 'portrait' ? L('纵向', 'portrait') : L('横向', 'landscape')} · ${L(`${n} 栏`, `${n} columns`)}</small>`;
  };
  dlg.querySelector('form').addEventListener('click', e => {
    const s = e.target.closest('[data-o]'), a = e.target.closest('[data-prall]');
    if (s) {
      o[s.dataset.o] = s.dataset.o === 'color' ? s.dataset.v === 'true' : s.dataset.v;
      $$(`[data-o="${s.dataset.o}"]`, dlg).forEach(x => { x.classList.toggle('on', x === s); x.setAttribute('aria-pressed', x === s); });
      paint();
    }
    if (a) {
      e.preventDefault();
      const ids = groups.find(x => x.id === a.dataset.prall).decks.filter(d => can.has(d.id)).map(d => d.id), every = ids.every(id => sel.has(id));
      ids.forEach(id => { every ? sel.delete(id) : sel.add(id); $(`[data-prd="${CSS.escape(id)}"]`, dlg).checked = !every; });
      a.closest('details').open = true; paint();
    }
  });
  $$('[data-prd]', dlg).forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.prd) : sel.delete(c.dataset.prd); paint(); });
  $('#prIntro').onchange = e => { o.intro = e.target.checked; };
  $('#prGo').onclick = async () => {
    const b = $('#prGo'), ids = all.map(d => d.id).filter(id => sel.has(id));
    store.set('print', o);
    b.disabled = true; $('span', b).textContent = L('正在排版…', 'Laying out…');
    try {
      const r = await api('print', { method: 'POST', json: { ...o, decks: ids } });
      dlg.close();
      if (r.fallback) {      // 本机没有 Edge / Chrome：打开打印页，用系统打印“另存为 PDF”
        if (!window.open(r.fallback, '_blank')) location.href = r.fallback;
        return toast(L('在打印窗口里选“另存为 PDF”', 'Choose “Save as PDF” in the print window'), { ms: 6000 });
      }
      const url = '/api/print/' + r.id, el = Object.assign(document.createElement('a'), { href: url, download: r.name });
      document.body.appendChild(el); el.click(); el.remove();
      toast(L(`已导出 ${r.pages} 页 PDF`, `Exported ${pl(r.pages, 'page')}`), { label: L('打开看看', 'Open'), ms: 9000, fn: () => window.open(url + '?inline=1', '_blank') });
    } catch (e) { toast(e.message); b.disabled = false; $('span', b).textContent = L('导出 PDF', 'Export PDF'); }
  };
  paint();
  dlg.showModal();
}

export { printDialog };
