/* 编辑单词的对话框，以及单词本的分组方式、复习方式（设置页和页面本身共用） */
import { api, toast } from '../core/api.js';
import { L, LANG } from '../core/i18n.js';
import { setBack } from '../core/back.js';
import { $, $$, esc, icon } from '../core/util.js';
import { ensureEnglish, fetchDict } from './dict.js';
import { courseOptions } from './library-dialogs.js';
import { NAMES, enDef, loadNames, patchWord, putLocal, srcChip } from './vocab-data.js';

async function wordDialog(v, after) {
  if (!NAMES.courses.length) await loadNames();
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog">
    <div class="dlg-head"><h2>${esc(v.w)}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      ${(() => {
        const mF = `<label class="field"><span>${L('中文释义', 'Chinese meaning')}</span><input type="text" id="wM" value="${esc(v.m)}"></label>`;
        const dF = `<label class="field"><span>${L('英文释义', 'English definition')}</span><textarea id="wD" rows="2">${esc(v.d)}</textarea></label>`;
        return LANG === 'en' ? dF + mF : mF + dF;   // 当前语言的释义放前面
      })()}
      <div class="two"><label class="field"><span>${L('英式音标', 'British IPA')}</span><input type="text" id="wUk" value="${esc(v.uk)}" placeholder="${L('可空', 'optional')}"></label>
        <label class="field"><span>${L('所属课程', 'Course')}</span><select id="wCourse">${courseOptions(NAMES.courses, v.course)}</select></label></div>
      <label class="field"><span>${L('备注 / 例句 / 记忆方法', 'Notes / example / memory aid')}</span><textarea id="wNote" rows="3">${esc(v.note)}</textarea></label>
      <label class="field"><span>${L('标签（空格分隔）', 'Tags (space separated)')}</span><input type="text" id="wTags" value="${esc((v.tags || []).join(' '))}" placeholder="${L('例如 Mintzberg 考点', 'e.g. Mintzberg exam')}"></label>
      ${(v.src || []).length ? `<div class="note-box">${L('出处', 'Sources')}: ${v.src.map(srcChip).join(' ')}</div>` : ''}
    </div>
    <div class="dlg-foot"><button class="btn ghost sm" type="button" id="wReset" title="${L('把这个词当成新词重新学', 'Learn this word again from scratch')}">${icon('redo')}${L('重新学', 'Relearn')}</button>
      <button class="btn ghost sm" type="button" id="wLook">${icon('spark')}${L('查词补全', 'Fill from dictionary')}</button>
      <span class="spacer"></span><button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="wSave">${L('保存', 'Save')}</button></div></form>`;
  $('#wLook').onclick = async () => {
    const d = await fetchDict(v.w); await ensureEnglish(d, v.w);
    if (!$('#wM').value.trim() && (d.zh?.[0] || d.web?.[0])) $('#wM').value = d.zh?.[0] || d.web[0];
    if (!$('#wD').value.trim() && enDef(d)) $('#wD').value = enDef(d);
    if (!$('#wUk').value.trim() && d.uk) $('#wUk').value = d.uk;
  };
  $('#wSave').onclick = async e => {
    e.preventDefault();
    try {
      await patchWord(v.w, { m: $('#wM').value.trim(), d: $('#wD').value.trim(), uk: $('#wUk').value.trim(), note: $('#wNote').value.trim(),
        tags: $('#wTags').value.split(/[\s,，]+/).filter(Boolean), course: $('#wCourse').value || null });
    } catch (err) { return toast(err.message); }
    dlg.close(); after?.(); toast(L('已保存', 'Saved'));
  };
  $('#wReset').onclick = async () => {
    // 用一次“忘了”把它退回 0 级
    try { putLocal(await api(`vocab/${encodeURIComponent(v.w)}/review`, { method: 'POST', json: { grade: 'again' } })); } catch (err) { return toast(err.message); }
    dlg.close(); after?.(); toast(L('已退回新学阶段，10 分钟后出现在复习里', 'Reset to new. It will come up for review in 10 minutes.'));
  };
  $$('a[data-back]', dlg).forEach(a => a.onclick = () => { setBack(L('回到单词本', 'Back to words')); dlg.close(); });
  dlg.showModal();
}
const VB_GROUPS = () => [['deck', L('按课件', 'By lecture')], ['course', L('按课程', 'By course')], ['status', L('按掌握程度', 'By progress')],
  ['letter', L('按首字母', 'A–Z')], ['added', L('按加入时间', 'By date added')], ['none', L('不分组', 'No groups')]];
const RV_MODES = () => [['flash', L('闪卡', 'Flashcards'), L('看词回想意思，自己打分', 'See the word, recall it, grade yourself')],
  ['spell', L('拼写', 'Spelling'), L('看释义、听发音，拼出单词', 'Read the meaning, hear it, type the word')],
  ['choice', L('选择', 'Choice'), L('四选一选出正确释义', 'Pick the right meaning of four')]];

export { RV_MODES, VB_GROUPS, wordDialog };
