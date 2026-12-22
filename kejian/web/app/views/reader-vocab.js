/* 阅读器侧栏：本课件生词 */
import { L } from '../core/i18n.js';
import { speak } from '../core/speech.js';
import { $, esc, icon } from '../core/util.js';
import { collectTerms, studioDialog } from '../features/ai-tasks.js';
import { VOCAB, findWord, meaningOf } from '../features/vocab-data.js';
import { R } from '../core/state.js';
import { wordDialog } from '../features/word-dialog.js';

/* ---------- 阅读器侧栏：本课件生词 ---------- */
function deckWords() {
  if (!R || !VOCAB) return [];
  return VOCAB.filter(v => (v.src || []).some(s => s.kind === 'deck' && s.id === R.id))
    .map(v => ({ v, pages: [...new Set(v.src.filter(s => s.kind === 'deck' && s.id === R.id).map(s => s.page).filter(Boolean))].sort((a, b) => a - b) }))
    .sort((a, b) => (a.pages[0] || 0) - (b.pages[0] || 0));
}
function alsoInDeck() {
  if (!R || !R.inDeck) return [];
  const mine = new Set(deckWords().map(x => x.v.w.toLowerCase()));
  return R.inDeck.filter(x => !mine.has(x.w.toLowerCase())).map(x => ({ v: findWord(x.w), pages: x.pages })).filter(x => x.v);
}
function updateCount() {
  const c = $('#vcount'); if (c) c.textContent = deckWords().length + alsoInDeck().length;
  const m = $('#mcount'); if (m && R) m.textContent = Object.keys(R.marks || {}).length;
}
function renderVocab() {
  const el = $('#vocab'); if (!el || !R) return;
  const list = deckWords(), also = alsoInDeck();
  const hasTerms = Object.values(R.notes || {}).some(n => n && (n.k || []).length);
  const head = `<div class="pane-head"><b>${L('本课件的生词', 'Saved here')} ${list.length}</b><span class="spacer"></span>
    <a class="btn sm" href="#/vocab/review${R.deck.course ? '?course=' + encodeURIComponent(R.deck.course) : ''}">${icon('cards')}${L('复习', 'Review')}</a><a class="btn sm ghost" href="#/vocab">${L('单词本', 'Word book')}</a></div>
    <div class="pane-tools">${hasTerms ? `<button class="btn sm ghost" id="vTerms" title="${L('把讲解卡片里的关键术语收进单词本，不用 AI', 'Save the key terms from the notes (no AI needed)')}">${icon('plus')}${L('收集讲解里的术语', 'Save key terms from notes')}</button>` : ''}
      <button class="btn sm ghost" id="vAI">${icon('spark')}${L('AI 挑生词', 'Pick words with AI')}</button></div>`;
  const row = ({ v, pages }) => `<div class="vrow" data-w="${esc(v.w)}"><span class="w">${esc(v.w)}</span>
    <span class="ph">${v.uk ? '/' + esc(v.uk) + '/' : ''} ${pages.map(p => `<button class="pg ${p === R.cur ? 'on' : ''}" data-pg="${p}">${L(`第 ${p} 页`, `p.${p}`)}</button>`).join('')}</span>
    <div class="act"><button class="ibtn" data-vs title="${L('英式发音', 'British pronunciation')}">${icon('speak')}</button><button class="ibtn" data-ve title="${L('编辑', 'Edit')}">${icon('edit')}</button></div>
    <span class="m">${esc(meaningOf(v))}</span></div>`;
  el.innerHTML = head + (list.length ? list.map(row).join('') : `<div class="vocab-empty"><b>${L('还没有生词', 'No words yet')}</b>${L('在课件上划词，查到的单词点“收藏”就会出现在这里，并记住是第几页。也可以用上面的按钮一次收进一批。', 'Select a word on the slide and click “Save”, or use the buttons above to add a batch.')}</div>`) +
    (also.length ? `<div class="pane-sub">${L(`单词本里的其他词，也出现在这份课件 · ${also.length}`, `Also in these slides, from your word book · ${also.length}`)}</div>` + also.map(row).join('') : '');
  $('#vTerms') && ($('#vTerms').onclick = () => collectTerms({ deck: R.id }).then(() => R?.refresh()));
  $('#vAI').onclick = () => studioDialog('words', [{ id: R.id, title: R.deck.title }], [R.id], R.deck.course || null);
  el.onclick = e => {
    const row = e.target.closest('[data-w]'); if (!row) return;
    const w = row.dataset.w;
    if (e.target.closest('[data-pg]')) return R.go(+e.target.closest('[data-pg]').dataset.pg);
    if (e.target.closest('[data-vs]')) return speak(w);
    if (e.target.closest('[data-ve]')) return wordDialog(findWord(w), renderVocab);
  };
}

export { deckWords, alsoInDeck, updateCount, renderVocab };
