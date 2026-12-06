/* 外观偏好：主题色、深浅色、字号 */
import { L, LANG } from './i18n.js';
import { themeSwitch } from './motion.js';
import { $$, store } from './util.js';

/* ================================================================ 外观偏好（主题、主题色、字号、动画） */
// 都存在浏览器里；设置页可以改，启动时先套用，避免闪一下
const ACCENTS = () => [['teal', '#0e5d6f', L('青', 'Teal')], ['indigo', '#3d4fa8', L('靛蓝', 'Indigo')], ['green', '#2f6b3f', L('松绿', 'Green')],
  ['plum', '#7a3b69', L('梅紫', 'Plum')], ['rust', '#a4462a', L('砖红', 'Rust')], ['graphite', '#3d434b', L('石墨', 'Graphite')]];
function applyPrefs() {
  const r = document.documentElement;
  const t = store.get('theme', null);
  if (t === 'light' || t === 'dark') r.dataset.theme = t; else delete r.dataset.theme;
  const a = store.get('accent', 'teal');
  if (a && a !== 'teal') r.dataset.accent = a; else delete r.dataset.accent;
  r.style.setProperty('--ui-zoom', store.get('uiSize', 1));
  r.style.setProperty('--note-zoom', store.get('noteSize', 1));
  r.classList.toggle('calm', !!store.get('calm', false));
}
applyPrefs();
function toggleTheme(e) {
  const dark = getComputedStyle(document.documentElement).colorScheme === 'dark';
  themeSwitch(e, () => {                       // 从点的位置圆形扩散成新主题
    store.set('theme', dark ? 'light' : 'dark');
    applyPrefs();
    $$('[data-pref="theme"] button').forEach(b => b.classList.toggle('on', b.dataset.v === store.get('theme', 'auto')));
  });
}
const APP = () => L('Lecta · 课读', 'Lecta');
const brandHTML = () => `<a class="brand" href="#/"><span class="logo"><i></i></span><b>Lecta</b>${LANG === 'zh' ? '<small>课读</small>' : ''}</a>`;

export { ACCENTS, applyPrefs, toggleTheme, APP, brandHTML };
