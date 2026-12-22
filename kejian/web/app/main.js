/* 入口：读取语言设置后打开当前页面。依赖方向只有一个：core → components / features → shell → views → router → main */
import { api } from './core/api.js';
import { setLangLocal } from './core/i18n.js';
import { langWelcome } from './core/lang.js';
import { onFresh, startOffline } from './core/offline.js';
import { store } from './core/util.js';
import { phoneWelcome, refreshView } from './features/phone-install.js';
import { route } from './router.js';

// 启动：以服务器上的语言设置为准；第一次打开先选语言
(async function boot() {
  if (new URLSearchParams(location.search).has('app')) history.replaceState(history.state, '', '/' + location.hash);      // 主屏幕图标的启动地址，别把令牌留在地址里
  let s = null;
  try { s = await api('settings'); } catch {}
  if (s) store.set('phoneLink', !!s.phone);
  if (store.get('phoneLink', false)) { document.documentElement.dataset.phoneLink = '1'; startOffline(); onFresh(refreshView); }
  if (s?.language) setLangLocal(s.language);
  if (s && !s.lang_chosen) await langWelcome();
  route();
  phoneWelcome();
})();
