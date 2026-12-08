/* 入口：按顺序加载所有模块，读取语言设置后打开当前页面 */
import './core/api.js';
import './core/i18n.js';
import './core/motion.js';
import './core/prefs.js';
import './core/speech.js';
import './core/util.js';
import './features/ai-tasks.js';
import './features/dict.js';
import './features/dictball.js';
import './features/lookup.js';
import './features/paper-brief.js';
import './features/paper-marks.js';
import './features/qa.js';
import './features/vocab-data.js';
import './views/home.js';
import './views/paper.js';
import './views/papers.js';
import './views/quiz.js';
import './views/quizzes.js';
import './views/reader-vocab.js';
import './views/reader.js';
import './views/review.js';
import './views/settings.js';
import './views/vocab.js';
import './router.js';
import { api } from './core/api.js';
import { langWelcome, setLangLocal } from './core/i18n.js';
import { route } from './router.js';

// 启动：以服务器上的语言设置为准；第一次打开先选语言
(async function boot() {
  let s = null;
  try { s = await api('settings'); } catch {}
  if (s?.language) setLangLocal(s.language);
  if (s && !s.lang_chosen) await langWelcome();
  route();
})();


