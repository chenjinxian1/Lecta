/* 论文库：文件夹、列表、导入 */
import { api, ask, pollJob, srvMsg, toast, undoToast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { APP } from '../core/prefs.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { renderPMarks } from '../features/paper-marks.js';
import { cleanup, pageBar, refreshNav, setCleanup, wireBar } from '../router.js';
import { SWATCHES, copyExport } from './home.js';
import { P } from './paper.js';

/* ================================================================ 论文库 */
const pendingPapers = new Map();   // key -> {id, name, job, folder}
let PL = null;                     // 论文库页面状态
const authorsText = (a, n = 4) => !a?.length ? '' : a.slice(0, n).join(', ') + (a.length > n ? L(' 等', ' et al.') : '');

async function showPapers(folder, q) {
  document.body.classList.remove('reading');
  document.title = L('论文库', 'Papers') + ' · ' + APP();
  $('#app').innerHTML = pageBar('papers') + `
    <main class="lib papers-lib">
      <div class="lib-head">
        <div><h1>${L('论文库', 'Papers')}</h1><p>${L('导入 PDF 或填 arXiv 编号，按文件夹收藏。读的时候划词、划句就能翻译，AI 帮你讲清楚问题、方法和框架图。', 'Import a PDF or an arXiv ID and keep papers in folders. Select any word or sentence to translate it, and let AI explain the problem, the method and the framework figure.')}</p></div>
        <div class="row"><button class="btn" id="pAdd">${icon('link')}${L('arXiv / 链接', 'arXiv / link')}</button>
          <button class="btn primary" id="pImport">${icon('upload')}${L('导入 PDF', 'Import PDF')}</button></div>
      </div>
      <div class="plib">
        <aside class="folders" id="folders"></aside>
        <section class="plist-wrap">
          <div class="ptools"><label class="psearch">${icon('search')}<input type="search" id="pq" placeholder="${L('搜索标题、作者、备注', 'Search titles, authors, notes')}"></label>
            <select id="psort"><option value="opened">${L('最近打开', 'Recently opened')}</option><option value="created">${L('最近添加', 'Recently added')}</option><option value="title">${L('标题', 'Title')}</option><option value="year">${L('年份', 'Year')}</option></select></div>
          <div id="plist"></div>
        </section>
      </div>
      <input type="file" id="pfile" accept=".pdf" multiple hidden>
    </main>`;
  wireBar();
  PL = { folder: folder || '', q: q || '', sort: store.get('papers.sort', 'opened'), data: null };
  $('#pq').value = PL.q; $('#psort').value = PL.sort;
  $('#pq').oninput = () => { PL.q = $('#pq').value; renderPaperList(); };
  $('#psort').onchange = () => { PL.sort = $('#psort').value; store.set('papers.sort', PL.sort); renderPaperList(); };
  $('#pImport').onclick = () => $('#pfile').click();
  $('#pAdd').onclick = () => addPaperDialog();
  $('#pfile').onchange = e => { [...e.target.files].forEach(f => importPaper(f, PL.folder && PL.folder !== '-' ? PL.folder : null)); e.target.value = ''; };
  await loadPapers();
  refreshNav('papers');
  const t = setInterval(() => { if (pendingPapers.size) renderPaperList(); }, 1200);
  setCleanup(() => clearInterval(t));
}
async function loadPapers() {
  try { PL.data = await api('papers'); } catch (e) { toast(e.message); return; }
  if (PL.folder && PL.folder !== '-' && !PL.data.folders.some(f => f.id === PL.folder)) PL.folder = '';
  renderFolders(); renderPaperList();
}
const folderOf = id => (PL?.data?.folders || []).find(f => f.id === id);
function renderFolders() {
  const el = $('#folders'); if (!el || !PL.data) return;
  const ps = PL.data.papers, cnt = id => ps.filter(p => (p.folder || '') === id).length;
  const item = (id, label, n, color) => `<div class="fitem ${PL.folder === id ? 'on' : ''}" data-f="${esc(id)}" role="button" tabindex="0">
      ${color ? `<i style="background:${esc(color)}"></i>` : icon(id === '' ? 'paper' : 'folder')}<span class="fname">${esc(label)}</span><em>${n}</em>
      ${color ? `<button class="ibtn" data-fedit="${esc(id)}" title="${L('文件夹设置', 'Folder settings')}">${icon('dots')}</button>` : ''}</div>`;
  el.innerHTML = item('', L('全部论文', 'All papers'), ps.length) + item('-', L('未归档', 'Unfiled'), cnt('')) +
    `<div class="fhead"><span>${L('文件夹', 'Folders')}</span><button class="ibtn" id="newFolder" title="${L('新建文件夹', 'New folder')}">${icon('plus')}</button></div>` +
    PL.data.folders.map(f => item(f.id, f.name, cnt(f.id), f.color)).join('') +
    (PL.data.folders.length ? '' : `<p class="muted small fhint">${L('新建文件夹，按课题、项目或会议整理论文。把论文拖到文件夹上就能移动。', 'Create folders by topic, project or venue. Drag a paper onto a folder to move it.')}</p>`);
  el.onclick = e => {
    const ed = e.target.closest('[data-fedit]');
    if (ed) { e.stopPropagation(); return folderDialog(folderOf(ed.dataset.fedit)); }
    if (e.target.closest('#newFolder')) return folderDialog();
    const f = e.target.closest('[data-f]'); if (!f) return;
    PL.folder = f.dataset.f;
    history.replaceState(null, '', '#/papers' + (PL.folder ? '?f=' + encodeURIComponent(PL.folder) : ''));
    renderFolders(); renderPaperList();
  };
  // 把论文拖到文件夹上
  $$('[data-f]', el).forEach(f => {
    f.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/x-paper')) { e.preventDefault(); f.classList.add('over'); } });
    f.addEventListener('dragleave', () => f.classList.remove('over'));
    f.addEventListener('drop', async e => {
      const pid = e.dataTransfer.getData('text/x-paper'); f.classList.remove('over');
      if (!pid || f.dataset.f === '') return;
      e.preventDefault(); e.stopPropagation();
      const to = f.dataset.f === '-' ? null : f.dataset.f;
      try { await api('papers/' + encodeURIComponent(pid), { method: 'PUT', json: { folder: to } }); } catch (er) { return toast(er.message); }
      toast(to ? L(`已移到「${folderOf(to)?.name}」`, `Moved to “${folderOf(to)?.name}”`) : L('已移出文件夹', 'Moved out of the folder'));
      loadPapers();
    });
  });
}
function filteredPapers() {
  let ps = (PL.data?.papers || []).filter(p => !PL.folder || (PL.folder === '-' ? !p.folder : p.folder === PL.folder));
  const q = PL.q.trim().toLowerCase();
  if (q) ps = ps.filter(p => [p.title, p.note, (p.meta.authors || []).join(' '), p.meta.venue, p.meta.year, p.meta.arxiv].join(' ').toLowerCase().includes(q));
  const by = { opened: (a, b) => Math.max(b.opened, b.created) - Math.max(a.opened, a.created), created: (a, b) => b.created - a.created,
    title: (a, b) => a.title.localeCompare(b.title), year: (a, b) => (b.meta.year || '').localeCompare(a.meta.year || '') }[PL.sort];
  return ps.sort(by);
}
function paperRow(p) {
  const href = `#/paper/${encodeURIComponent(p.id)}`, f = folderOf(p.folder), m = p.meta || {};
  const marks = p.highlights + p.pins;
  return `<article class="prow" draggable="true" data-pid="${esc(p.id)}">
    <a class="pthumb" href="${href}" style="background-image:url('${p.base}thumbs/001.jpg')" aria-label="${esc(p.title)}" draggable="false"></a>
    <div class="pbody">
      <h3><a href="${href}" draggable="false">${esc(p.title)}</a></h3>
      <div class="pauth">${esc([authorsText(m.authors), m.year, m.venue && m.venue.length < 60 ? m.venue : ''].filter(Boolean).join(' · ')) || `<span class="muted">${esc(p.source)}</span>`}</div>
      <div class="pmeta">
        ${f ? `<span class="fchip" style="--fc:${esc(f.color)}"><i></i>${esc(f.name)}</span>` : ''}
        <span class="bchip ${p.brief ? 'on' : ''}">${icon('spark')}${p.brief ? L('已解读', 'Explained') : L('未解读', 'Not explained')}</span>
        <span>${L(`${p.pages} 页`, `${p.pages} pages`)}${p.figs ? L(` · ${p.figs} 个图表`, ` · ${p.figs} figures`) : ''}</span>
        ${marks ? `<span>${icon('note')}${L(`${marks} 处批注`, pl(marks, 'mark'))}</span>` : ''}
        ${m.url ? `<a href="${esc(m.url)}" target="_blank" rel="noopener" class="plink" draggable="false">${icon('link')}${m.arxiv ? 'arXiv ' + esc(m.arxiv) : L('原文', 'Source')}</a>` : ''}
      </div>
      <div class="pnote ${p.note ? '' : 'empty'}" data-pnote="${esc(p.id)}" title="${L('点击编辑备注', 'Click to edit the note')}">${p.note ? esc(p.note) : L('+ 添加备注', '+ Add a note')}</div>
    </div>
    <button class="ibtn" data-pmenu="${esc(p.id)}" title="${L('论文设置', 'Paper settings')}">${icon('dots')}</button></article>`;
}
function pendingPaperRows() {
  return [...pendingPapers.values()].map(p => {
    const j = p.job || {}, failed = j.status === 'error', pct = j.total ? Math.round(j.done / j.total * 100) : 4;
    return `<article class="prow pending ${failed ? 'failed' : ''}"><div class="pthumb"></div><div class="pbody"><h3>${esc(p.name)}</h3>
      <div class="pauth">${esc(srvMsg(failed ? j.message : (j.message || L('正在上传…', 'Uploading…'))))}</div>
      ${failed ? `<div class="row"><button class="btn sm" data-pdismiss="${esc(p.id)}">${L('知道了', 'OK')}</button></div>` : `<span class="meter"><i style="width:${pct}%"></i></span>`}</div></article>`;
  }).join('');
}
function renderPaperList() {
  const el = $('#plist'); if (!el || !PL.data) return;
  const ps = filteredPapers(), pend = pendingPaperRows();
  const all = PL.data.papers.length;
  el.innerHTML = pend + ps.map(paperRow).join('') + (!ps.length && !pend ? (all && (PL.q || PL.folder)
    ? `<p class="vocab-empty">${PL.q ? L('没有找到匹配的论文。', 'No papers match.') : L('这个文件夹还是空的。把论文拖进来，或者在论文的 ⋯ 菜单里移动。', 'This folder is empty. Drag papers onto it, or move them from their ⋯ menu.')}</p>`
    : `<button class="drop" id="pDrop"><span class="big">${icon('paper')}</span><b>${L('导入第一篇论文', 'Add your first paper')}</b>
        <span>${L('把 PDF 拖到这里，或者点击选择文件', 'Drop a PDF here, or click to choose a file')}</span>
        <small>${L('也可以点右上角「arXiv / 链接」，比如填 2504.15278', 'Or use “arXiv / link” above, e.g. 2504.15278')}</small></button>`) : '');
  $('#pDrop') && ($('#pDrop').onclick = () => $('#pfile').click());
  $$('[data-pdismiss]', el).forEach(b => b.onclick = () => { pendingPapers.delete(b.dataset.pdismiss); renderPaperList(); });
  $$('[data-pmenu]', el).forEach(b => b.onclick = e => { e.preventDefault(); paperDialog(PL.data.papers.find(p => p.id === b.dataset.pmenu)); });
  $$('[data-pnote]', el).forEach(n => n.onclick = () => editRowNote(n));
  $$('.prow[draggable]', el).forEach(r => r.addEventListener('dragstart', e => { e.dataTransfer.setData('text/x-paper', r.dataset.pid); e.dataTransfer.effectAllowed = 'move'; }));
}
function editRowNote(n) {
  if (n.querySelector('textarea')) return;
  const p = PL.data.papers.find(x => x.id === n.dataset.pnote); if (!p) return;
  n.classList.remove('empty');
  n.innerHTML = `<textarea rows="3" placeholder="${L('为什么收藏这篇？读到哪了？和你的课题有什么关系？', 'Why you saved it, how far you got, how it relates to your work…')}">${esc(p.note)}</textarea>
    <div class="row"><span class="muted small">${L('Ctrl+Enter 保存 · Esc 取消', 'Ctrl+Enter to save · Esc to cancel')}</span><span class="spacer"></span><button class="btn sm" data-x>${L('取消', 'Cancel')}</button><button class="btn sm primary" data-ok>${L('保存', 'Save')}</button></div>`;
  const ta = $('textarea', n); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  const save = async () => {
    try { await api('papers/' + encodeURIComponent(p.id), { method: 'PUT', json: { note: ta.value } }); p.note = ta.value.trim() ? ta.value : ''; } catch (e) { toast(e.message); }
    renderPaperList();
  };
  $('[data-ok]', n).onclick = e => { e.stopPropagation(); save(); };
  $('[data-x]', n).onclick = e => { e.stopPropagation(); renderPaperList(); };
  ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(); if (e.key === 'Escape') renderPaperList(); };
  n.onclick = null;
}
function watchPaperJob(key, job, open) {
  pendingPapers.get(key).job = job;
  pollJob(job.id, j => {
    const p = pendingPapers.get(key); if (!p) return;
    p.job = j;
    if (j.status === 'done') {
      pendingPapers.delete(key);
      if ($('#plist')) loadPapers();
      const go = () => location.hash = `#/paper/${encodeURIComponent(j.result)}`;
      if (j.existing) { toast(L('这篇论文已经在论文库里了', 'This paper is already in your library'), { label: L('打开', 'Open'), fn: go }); return; }
      toast(L(`《${j.name || p.name}》已导入`, `“${j.name || p.name}” imported`), { label: L('打开', 'Open'), fn: go });
      if (open) go();
    } else if (j.status === 'error' && $('#plist')) renderPaperList();
  });
}
async function importPaper(file, folder) {
  if (!/\.pdf$/i.test(file.name)) return toast(L(`论文请导入 PDF：${file.name}`, `Papers must be PDFs: ${file.name}`));
  const key = 'pp-' + Math.random().toString(36).slice(2);
  pendingPapers.set(key, { id: key, name: file.name, folder, job: { message: L('正在上传…', 'Uploading…') } });
  renderPaperList();
  try {
    const headers = { 'X-Filename': encodeURIComponent(file.name) };
    if (folder) headers['X-Folder'] = encodeURIComponent(folder);
    watchPaperJob(key, await api('papers/import', { method: 'POST', body: file, headers }));
  } catch (e) { pendingPapers.get(key).job = { status: 'error', message: e.message }; renderPaperList(); }
}
function folderSelect(cur, id = 'pFolder') {
  return `<select id="${id}"><option value="">${L('未归档', 'Unfiled')}</option>${(PL?.data?.folders || []).map(f => `<option value="${esc(f.id)}" ${f.id === cur ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>`;
}
async function ensureFolders() { if (!PL?.data) { PL = PL || { folder: '', q: '', sort: 'opened' }; try { PL.data = await api('papers'); } catch {} } }
async function addPaperDialog() {
  await ensureFolders();
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog"><div class="dlg-head"><h2>${L('从 arXiv / 链接添加论文', 'Add a paper from arXiv or a link')}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <label class="field"><span>${L('arXiv 编号或链接', 'arXiv ID or link')}</span><input type="text" id="pUrl" placeholder="2504.15278  ·  https://arxiv.org/abs/2504.15278  ·  https://…/paper.pdf" autofocus>
        <small>${L('arXiv 论文会自动带上标题、作者、摘要。其它网站请填 PDF 的直接下载链接。', 'arXiv papers come with title, authors and abstract. For other sites, use a direct link to the PDF.')}</small></label>
      <label class="field"><span>${L('放进文件夹', 'Folder')}</span>${folderSelect(PL.folder && PL.folder !== '-' ? PL.folder : '')}</label>
      <div class="test-msg" id="pMsg"></div></div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="pGo" type="submit" value="ok">${L('添加', 'Add')}</button></div></form>`;
  $('#pGo').onclick = async e => {
    e.preventDefault();
    const url = $('#pUrl').value.trim(), folder = $('#pFolder').value || null;
    if (!url) return;
    try {
      const job = await api('papers/fetch', { method: 'POST', json: { url, folder } });
      const key = 'pp-' + Math.random().toString(36).slice(2);
      pendingPapers.set(key, { id: key, name: url, folder, job });
      dlg.close(); renderPaperList();
      watchPaperJob(key, job);
    } catch (er) { $('#pMsg').className = 'test-msg bad'; $('#pMsg').textContent = er.message; }
  };
  dlg.showModal();
}
async function folderDialog(f) {
  const dlg = $('#dlg');
  let color = f?.color || SWATCHES[(PL?.data?.folders.length || 0) % SWATCHES.length];
  dlg.innerHTML = `<form method="dialog"><div class="dlg-head"><h2>${f ? L('文件夹设置', 'Folder settings') : L('新建文件夹', 'New folder')}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <label class="field"><span>${L('名称', 'Name')}</span><input type="text" id="fName" value="${esc(f?.name || '')}" placeholder="${L('例如：3D 重建、毕业论文、CVPR 2025', 'e.g. 3D reconstruction, Thesis, CVPR 2025')}" autofocus></label>
      <div class="field"><span>${L('颜色', 'Colour')}</span><div class="swatches">${SWATCHES.map(c => `<button type="button" class="sw ${c === color ? 'on' : ''}" data-c="${c}" style="background:${c}"></button>`).join('')}</div></div>
      ${f ? `<p class="muted small">${L('删除文件夹不会删除论文，里面的论文会回到“未归档”。', 'Deleting a folder keeps its papers; they become unfiled.')}</p>` : ''}</div>
    <div class="dlg-foot">${f ? `<button class="btn ghost danger" type="button" id="fDel">${L('删除文件夹', 'Delete folder')}</button>` : ''}<span class="spacer"></span>
      <button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="fOk" value="ok">${L('保存', 'Save')}</button></div></form>`;
  $$('.sw', dlg).forEach(b => b.onclick = () => { color = b.dataset.c; $$('.sw', dlg).forEach(x => x.classList.toggle('on', x === b)); });
  $('#fOk').onclick = async e => {
    e.preventDefault();
    const name = $('#fName').value.trim(); if (!name) return $('#fName').focus();
    try {
      const r = f ? await api('folders/' + encodeURIComponent(f.id), { method: 'PUT', json: { name, color } }) : await api('folders', { method: 'POST', json: { name, color } });
      dlg.close();
      if (PL && $('#plist')) { if (!f) PL.folder = r.id; loadPapers(); }
      if (P) { P.folders = (await api('papers')).folders; renderPMarks(); }
    } catch (er) { toast(er.message); }
  };
  if ($('#fDel')) $('#fDel').onclick = async () => {
    if (!await ask(L(`删除文件夹「${f.name}」？里面的论文会回到“未归档”。`, `Delete the folder “${f.name}”? Its papers become unfiled.`))) return;
    try { await api('folders/' + encodeURIComponent(f.id), { method: 'DELETE' }); } catch (er) { return toast(er.message); }
    dlg.close(); if (PL.folder === f.id) PL.folder = ''; loadPapers();
  };
  dlg.showModal();
}
async function paperDialog(p, after) {
  await ensureFolders();
  const dlg = $('#dlg'), m = p.meta || {};
  dlg.innerHTML = `<form method="dialog"><div class="dlg-head"><h2>${L('论文信息', 'Paper details')}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      <label class="field"><span>${L('标题', 'Title')}</span><input type="text" id="eTitle" value="${esc(p.title)}"></label>
      <label class="field"><span>${L('作者', 'Authors')} <small>${L('用逗号分隔', 'comma-separated')}</small></span><input type="text" id="eAuth" value="${esc((m.authors || []).join(', '))}"></label>
      <div class="two"><label class="field"><span>${L('年份', 'Year')}</span><input type="text" id="eYear" value="${esc(m.year || '')}"></label>
        <label class="field"><span>${L('发表在', 'Venue')}</span><input type="text" id="eVenue" value="${esc(m.venue || '')}" placeholder="CVPR 2025"></label></div>
      <div class="two"><label class="field"><span>${L('文件夹', 'Folder')}</span>${folderSelect(p.folder, 'eFolder')}</label>
        <label class="field"><span>${L('链接', 'Link')}</span><input type="text" id="eUrl" value="${esc(m.url || '')}"></label></div>
      <label class="field"><span>${L('备注', 'Note')}</span><textarea id="eNote" rows="4" placeholder="${L('为什么收藏这篇？读到哪了？和你的课题有什么关系？', 'Why you saved it, how far you got, how it relates to your work…')}">${esc(p.note || '')}</textarea></label>
    </div>
    <div class="dlg-foot"><button class="btn ghost danger" type="button" id="eDel">${icon('trash')}${L('删除', 'Delete')}</button>
      <button class="btn ghost" type="button" id="eCopy">${icon('copy')}${L('复制给 AI', 'Copy for AI')}</button><span class="spacer"></span>
      <button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="eOk" value="ok">${L('保存', 'Save')}</button></div></form>`;
  $('#eOk').onclick = async e => {
    e.preventDefault();
    try {
      await api('papers/' + encodeURIComponent(p.id), { method: 'PUT', json: { title: $('#eTitle').value, folder: $('#eFolder').value || null, note: $('#eNote').value,
        meta: { authors: $('#eAuth').value, year: $('#eYear').value, venue: $('#eVenue').value, url: $('#eUrl').value } } });
      dlg.close(); toast(L('已保存', 'Saved'));
      if ($('#plist')) loadPapers();
      after?.();
    } catch (er) { toast(er.message); }
  };
  $('#eCopy').onclick = () => copyExport(`papers/${encodeURIComponent(p.id)}/export`, L('论文内容（含解读和批注）', 'the paper with its notes and marks'));
  $('#eDel').onclick = async () => {
    let r;
    try { r = await api('papers/' + encodeURIComponent(p.id), { method: 'DELETE' }); } catch (er) { return toast(er.message); }
    dlg.close();
    const again = () => { if ($('#plist')) loadPapers(); };
    undoToast(L(`已删除《${p.title}》`, `Deleted “${p.title}”`), r.key, again);
    if ($('#plist')) loadPapers(); else location.hash = '#/papers';
  };
  dlg.showModal();
}

export { pendingPapers, PL, authorsText, showPapers, loadPapers, folderOf, renderFolders, filteredPapers, paperRow, pendingPaperRows, renderPaperList, editRowNote, watchPaperJob, importPaper, folderSelect, ensureFolders, addPaperDialog, folderDialog, paperDialog };
