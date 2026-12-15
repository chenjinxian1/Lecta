/* 学期：放课程的文件夹。首页按学期分组、拖课程归档、新建 / 改名 / 删除学期 */
import { api, ask, toast } from '../core/api.js';
import { L, pl } from '../core/i18n.js';
import { $, $$, esc, icon, store } from '../core/util.js';

/* 把课程按学期分组：[{id, name, current, items}]；没有学期的放最后一组（id 为 ''）。
   groups 是 renderHome 里的课程组，loose（未分类课件）跟着“未归学期”走。 */
function byTerm(terms, groups) {
  const out = (terms || []).map(t => ({ ...t, items: groups.filter(g => !g.loose && g.term === t.id) }));
  const known = new Set(out.map(t => t.id)), rest = groups.filter(g => g.loose || !known.has(g.term));
  if (rest.length) out.push({ id: '', name: L('未归学期', 'No semester'), items: rest });
  return out;
}
// 默认展开当前学期（没设就第一个）和“未归学期”；手动开合过的以手动为准
const folds = () => store.get('term.fold', {});
const isOpen = (t, terms) => folds()[t.id || '-'] ?? (!t.id || t.current || (!terms.some(x => x.current) && terms[0]?.id === t.id));
const setFold = (id, open) => store.set('term.fold', { ...folds(), [id || '-']: open });

const termOptions = (terms, cur) => `<option value="">${L('不归学期', 'No semester')}</option>` +
  terms.map(t => `<option value="${esc(t.id)}" ${t.id === cur ? 'selected' : ''}>${esc(t.name)}${t.current ? L('（当前）', ' (current)') : ''}</option>`).join('') +
  `<option value="__new">${L('+ 新建学期…', '+ New semester…')}</option>`;

/* 一个学期文件夹。card(g) 画一张课程卡片，tail 是放在网格最后的内容（例如“新建课程”） */
function termHTML(t, terms, card, tail = '') {
  const open = isOpen(t, terms), decks = t.items.reduce((a, g) => a + g.decks.length, 0);
  return `<section class="term ${open ? 'open' : ''} ${t.current ? 'cur' : ''}" data-term="${esc(t.id)}">
    <header class="term-h">
      <button class="term-t" data-tfold aria-expanded="${open}">
        <span class="term-ic">${icon('folder')}</span>
        <span class="term-n"><b>${esc(t.name)}</b>${t.current ? `<em>${L('当前学期', 'Current')}</em>` : ''}</span>
        <small>${L(`${t.items.length} 门课 · ${decks} 份课件`, `${pl(t.items.length, 'course')} · ${pl(decks, 'deck')}`)}</small>
        <span class="term-dots" aria-hidden="true">${t.items.slice(0, 8).map(g => `<i style="background:${esc(g.color)}"></i>`).join('')}</span>
        <span class="term-chev">${icon('right')}</span></button>
      ${t.id ? `<button class="ibtn" data-tmenu="${esc(t.id)}" title="${L('学期设置', 'Semester settings')}">${icon('dots')}</button>` : ''}
    </header>
    <div class="cgrid" ${open ? '' : 'hidden'}>${t.items.map(card).join('')}${!t.items.length && !tail ? `<p class="term-empty">${L('把课程卡片拖到这里，或在课程设置里选这个学期。', 'Drag a course card here, or choose this semester in the course settings.')}</p>` : ''}${tail}</div>
  </section>`;
}

/* 开合、菜单、把课程卡片拖到别的学期 */
function wireTerms(el, terms, refresh) {
  $$('[data-tfold]', el).forEach(b => b.onclick = () => {
    const sec = b.closest('.term'), open = !sec.classList.contains('open');
    sec.classList.toggle('open', open); b.setAttribute('aria-expanded', open);
    $('.cgrid', sec).hidden = !open; setFold(sec.dataset.term, open);
  });
  $$('[data-tmenu]', el).forEach(b => b.onclick = () => termDialog(terms.find(t => t.id === b.dataset.tmenu), refresh, terms));
  $$('.ccard[data-cid]', el).forEach(c => {
    c.draggable = true;
    c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/lecta-course', c.dataset.cid); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging-course'); });
    c.addEventListener('dragend', () => el.classList.remove('dragging-course'));
  });
  $$('.term', el).forEach(sec => {
    const mine = e => e.dataTransfer.types.includes('text/lecta-course');
    sec.addEventListener('dragover', e => { if (mine(e)) { e.preventDefault(); sec.classList.add('over'); } });
    sec.addEventListener('dragleave', e => { if (!sec.contains(e.relatedTarget)) sec.classList.remove('over'); });
    sec.addEventListener('drop', async e => {
      if (!mine(e)) return;
      e.preventDefault(); e.stopPropagation(); sec.classList.remove('over');
      const cid = e.dataTransfer.getData('text/lecta-course');
      if ($(`.ccard[data-cid="${CSS.escape(cid)}"]`, sec)) return;
      try {
        await api('courses/' + encodeURIComponent(cid), { method: 'PUT', json: { term: sec.dataset.term || null } });
        setFold(sec.dataset.term, true); await refresh();
        toast(sec.dataset.term ? L(`已放进「${$('.term-n b', sec).textContent}」`, `Moved to “${$('.term-n b', sec).textContent}”`) : L('已移出学期', 'Moved out of the semester'));
      } catch (err) { toast(err.message); }
    });
  });
}

// 按今天的日期给新学期起个默认名字：8 月以后是“今年/明年 学期一”，2 月以后是“学期二”
function suggestName(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth() + 1, [a, s] = m >= 8 ? [y, 1] : m >= 2 ? [y - 1, 2] : [y - 1, 1];
  return L(`${a}/${a + 1} 学期${s === 1 ? '一' : '二'}`, `${a}/${a + 1} Semester ${s}`);
}

/* 新建 / 设置学期。返回 Promise<学期 | null>（课程设置里“新建学期”要拿到结果） */
function termDialog(t, refresh, terms = []) {
  return new Promise(resolve => {
    const dlg = $('#ask'), i = terms.findIndex(x => x.id === t?.id);
    dlg.innerHTML = `<form method="dialog" class="ask-box term-box">
      <h3>${t ? L('学期设置', 'Semester settings') : L('新建学期', 'New semester')}</h3>
      <label class="field"><span>${L('名称', 'Name')}</span><input type="text" id="tName" maxlength="60" value="${esc(t?.name || (terms.length ? '' : suggestName()))}" placeholder="${esc(suggestName())}"></label>
      <label class="check"><input type="checkbox" id="tCur" ${t ? (t.current ? 'checked' : '') : 'checked'}><span>${L('设为当前学期（首页默认展开，新课程默认放进来）', 'Make it the current semester (opened by default; new courses go here)')}</span></label>
      ${t ? `<div class="row"><button class="btn sm" type="button" id="tUp" ${i <= 0 ? 'disabled' : ''}>${L('往前挪', 'Move up')}</button><button class="btn sm" type="button" id="tDown" ${i < 0 || i >= terms.length - 1 ? 'disabled' : ''}>${L('往后挪', 'Move down')}</button>
        <span class="spacer"></span><button class="btn sm ghost danger" type="button" id="tDel">${icon('trash')}${L('删除学期', 'Delete')}</button></div>` : ''}
      <div class="ask-actions"><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="tSave">${t ? L('保存', 'Save') : L('创建', 'Create')}</button></div></form>`;
    let out = null;
    const run = async fn => { try { out = await fn(); dlg.close(); await refresh?.(); } catch (e) { toast(e.message); } };
    const url = t && 'terms/' + encodeURIComponent(t.id);
    $('#tSave').onclick = e => {
      e.preventDefault();
      const json = { name: $('#tName').value, current: $('#tCur').checked };
      run(() => api(t ? url : 'terms', { method: t ? 'PUT' : 'POST', json }));
    };
    if (t) {
      $('#tUp').onclick = () => run(() => api(url, { method: 'PUT', json: { move: -1 } }));
      $('#tDown').onclick = () => run(() => api(url, { method: 'PUT', json: { move: 1 } }));
      $('#tDel').onclick = async () => {
        dlg.close();
        if (!await ask(L(`删除学期「${t.name}」？里面的课程、课件和题库都会保留，变成“未归学期”。`, `Delete the semester “${t.name}”? Its courses, decks and quizzes are kept.`), { ok: L('删除学期', 'Delete'), danger: true })) return;
        try { await api(url, { method: 'DELETE' }); await refresh?.(); } catch (e) { toast(e.message); }
      };
    }
    dlg.addEventListener('close', () => resolve(out), { once: true });
    dlg.showModal();
    $('#tName').select();
  });
}

export { byTerm, isOpen, setFold, termOptions, termHTML, wireTerms, termDialog, suggestName };
