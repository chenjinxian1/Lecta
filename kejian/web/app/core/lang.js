/* 切换语言、第一次打开时选语言 */
import { api, toast } from './api.js';
import { L, LANG, setLangLocal } from './i18n.js';
import { rerender } from './nav.js';
import { $, $$ } from './util.js';

async function switchLang(to) {
  to = to || (LANG === 'en' ? 'zh' : 'en');
  try { await api('settings', { method: 'PUT', json: { language: to, lang_chosen: true } }); } catch (e) { return toast(e.message); }
  setLangLocal(to);
  rerender();
  toast(L('已切换到中文：界面、释义和 AI 讲解都用中文', 'Switched to English: interface, definitions and AI notes are now in English'));
}
function langWelcome() {
  return new Promise(res => {
    const dlg = $('#dlg');
    dlg.innerHTML = `<form method="dialog" class="welcome">
      <div class="wl-logo"><span class="logo"><i></i></span><b>Lecta</b><small>课读</small></div>
      <h2>选择学习语言 <span>Choose your study language</span></h2>
      <p class="sub">之后随时可以在右上角切换 · You can switch any time from the top bar</p>
      <div class="wl-opts">
        <button type="button" class="wl-opt" data-l="zh"><b>中文</b>
          <ul><li>中文界面</li><li>查词、单词本、复习卡片显示中文释义</li><li>AI 用中文讲解课件（保留英文术语）</li><li>题目可以显示中文对照和中文解析</li></ul></button>
        <button type="button" class="wl-opt" data-l="en"><b>English</b>
          <ul><li>English interface</li><li>English–English definitions in the dictionary, word book and flashcards</li><li>AI writes slide notes in English</li><li>Quizzes in English only</li></ul></button>
      </div></form>`;
    dlg.addEventListener('cancel', e => e.preventDefault(), { once: true });
    $$('.wl-opt', dlg).forEach(b => b.onclick = async () => {
      try { await api('settings', { method: 'PUT', json: { language: b.dataset.l, lang_chosen: true } }); } catch {}
      setLangLocal(b.dataset.l); dlg.close(); res();
    });
    dlg.showModal();
  });
}

export { langWelcome, switchLang };
