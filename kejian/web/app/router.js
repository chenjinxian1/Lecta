/* 路由：地址 → 页面。加一个页面只要在 ROUTES 里加一行 */
import { leave, setDraw, settle, turnPage } from './core/nav.js';
import { markNav } from './core/motion.js';
import { syncDictBall } from './features/dictball.js';
import { hidePop } from './features/lookup.js';
import { isPhone, paintNet, setFlip } from './features/phone-ui.js';
import './features/select.js';
import { showLibrary } from './views/home.js';
import { showMe } from './views/me.js';
import { openPaper } from './views/paper.js';
import { showPapers } from './views/papers.js';
import { openMistakes, openQuiz } from './views/quiz.js';
import { showQuizzes } from './views/quizzes.js';
import { openReader } from './views/reader.js';
import { openReview } from './views/review.js';
import { showSettings } from './views/settings.js';
import { openSprint } from './views/sprint.js';
import { showUsage } from './views/usage.js';
import { showVocab } from './views/vocab.js';

const settings = () => (isPhone() ? showMe() : showSettings());
/* 每行：地址的样子，怎么打开。打开函数拿到括号里匹配到的各段（已解码，没有就是 ''）和 ? 后面的参数；从上往下第一个对上的生效 */
const ROUTES = [
  [/^#\/deck\/([^/?]+)(?:\/(\d+|intro|summary))?/, ([id, at]) => openReader(id, /^\d+$/.test(at) ? +at : at || 0)],
  [/^#\/quiz\/([^/?]+)(?:\/(\d+))?/, ([id, n], q) => openQuiz(id, +n, q.get('f'))],
  [/^#\/mistakes/, (_, q) => openMistakes(q.get('course') || '', +q.get('n'))],
  [/^#\/paper\/([^/?]+)(?:\/(\d+))?/, ([id, n]) => openPaper(id, +n)],
  [/^#\/papers/, (_, q) => showPapers(q.get('f') || '', q.get('q') || '')],
  [/^#\/quizzes/, (_, q) => showQuizzes(q.get('f'))],
  [/^#\/usage/, (_, q) => showUsage(q)],
  [/^#\/(?:me|settings)/, settings],
  [/^#\/sprint(?:\/([^/?]+))?(?:\/(fam|signal|stem))?/, ([id, view], q) => openSprint(id, view, q)],
  [/^#\/vocab\/review/, (_, q) => openReview(q.get('course') || '', q.get('all') === '1', q.get('custom') === '1')],
  [/^#\/vocab/, (_, q) => showVocab(q.get('course') || '')],
  [/^#\/course\/([^/?]+)/, ([id]) => showLibrary(id)],
  [/^/, () => showLibrary('')],
];

function draw() {
  leave(); hidePop();
  document.body.classList.remove('shell', 'side-open');
  const h = location.hash, q = new URLSearchParams(h.split('?')[1] || '');
  const [re, open] = ROUTES.find(([x]) => x.test(h));
  open(h.match(re).slice(1).map(x => decodeURIComponent(x || '')), q);
  syncDictBall(); paintNet();
}
/* 换到新地址：新页面从头看起，按“返回”回到离开时的位置 */
function route() { const y = turnPage(); markNav(); draw(); settle(y); }
setDraw(() => { const y = scrollY; draw(); settle(y); });
addEventListener('hashchange', route);
setFlip(draw);

export { ROUTES, route };
