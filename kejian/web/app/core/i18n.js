/* 界面语言：L('中文','English')、切换语言、首次选择语言 */
import { store } from './util.js';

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
const langBtnHTML = () => `<button class="chip-btn lang-btn" id="langBtn" title="${L('切换语言 / Switch to English', 'Switch language / 切换到中文')}">${LANG === 'en' ? 'EN' : '中'}<span class="lbl">${LANG === 'en' ? '中文' : 'English'}</span></button>`;

export { LANG, L, pl, hasCJK, forLang, setLangLocal, langBtnHTML };
