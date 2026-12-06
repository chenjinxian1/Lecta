/* 界面语言：L('中文','English')、切换语言、首次选择语言 */
import { api, toast } from './api.js';
import { $, $$, store } from './util.js';
import { route } from '../router.js';

/* ================================================================ 语言（中文 / English） */
// 界面、词典释义、单词本、复习卡片、AI 讲解都跟着这个语言走。服务器设置里的 language 是准，localStorage 只是首屏缓存。
let LANG = store.get('lang', 'zh') === 'en' ? 'en' : 'zh';
const L = (zh, en) => LANG === 'en' ? en : zh;
const pl = (n, one, many) => `${n} ${n === 1 ? one : (many || one + 's')}`;  // 英文单复数
const hasCJK = s => /[㐀-鿿]/.test(s || '');
// 英文模式下只显示不含中文的文字
const forLang = s => (LANG === 'en' && hasCJK(s)) ? '' : (s || '');
function setLangLocal(l) {
  LANG = l === 'en' ? 'en' : 'zh';
  store.set('lang', LANG);
  document.documentElement.lang = L('zh-CN', 'en');
}
setLangLocal(LANG);
async function switchLang(to) {
  to = to || (LANG === 'en' ? 'zh' : 'en');
  try { await api('settings', { method: 'PUT', json: { language: to, lang_chosen: true } }); } catch (e) { return toast(e.message); }
  setLangLocal(to);
  route();
  toast(L('已切换到中文：界面、释义和 AI 讲解都用中文', 'Switched to English: interface, definitions and AI notes are now in English'));
}
const langBtnHTML = () => `<button class="chip-btn lang-btn" id="langBtn" title="${L('切换语言 / Switch to English', 'Switch language / 切换到中文')}">${LANG === 'en' ? 'EN' : '中'}<span class="lbl">${LANG === 'en' ? '中文' : 'English'}</span></button>`;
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

export { LANG, L, pl, hasCJK, forLang, setLangLocal, switchLang, langBtnHTML, langWelcome };
