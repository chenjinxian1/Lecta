/* 单词本数据：加载、加词、出处 */
import { api, toast } from '../core/api.js';
import { L, LANG, forLang } from '../core/i18n.js';
import { emit } from '../core/state.js';
import { esc, icon, store } from '../core/util.js';
import { ensureEnglish, fetchDict } from './dict.js';

let VSTAT = null;      // 统计：total / due / new / …，导航上的数字和首页用

/* ================================================================ 单词本：数据 */
let VOCAB = null, vocabLoading = null, VLOG = {};
const vkey = w => String(w || '').trim().toLowerCase().replace(/\s+/g, ' ');
const findWord = w => (VOCAB || []).find(v => vkey(v.w) === vkey(w));
const inVocab = w => !!findWord(w);
const SRS_DAYS = [0, 1, 2, 4, 7, 15, 30, 60];
const DAY = 86400;

async function migrateVocab() {
  const old = store.get('vocab', null);
  if (!old || !old.length) return;
  let decks = [];
  try { decks = (await api('decks')).decks; } catch {}
  const words = old.map(v => {
    const d = decks.find(x => x.title === v.d);
    return { w: v.w, m: v.m, uk: v.uk, src: d && v.p ? [{ kind: 'deck', id: d.id, page: v.p }] : [] };
  });
  try { await api('vocab/migrate', { method: 'POST', json: { words } }); localStorage.removeItem('kj.vocab'); toast(L(`已把浏览器里的 ${words.length} 个生词搬进单词本`, `${words.length} words from this browser were moved into the word book`)); } catch {}
}
async function loadVocab(force) {
  if (VOCAB && !force) return VOCAB;
  if (!vocabLoading) vocabLoading = (async () => {
    await migrateVocab();
    const r = await api('vocab');
    VOCAB = r.words; VSTAT = r.stats; VLOG = r.log || {};
    return VOCAB;
  })().finally(() => { vocabLoading = null; });
  return vocabLoading;
}
// 只要统计数字，不下载整个单词表；旧版服务器没有这个接口，就退回去读单词表
let oldServer = false;
async function loadStats() {
  if (!oldServer) try { return (VSTAT = await api('vocab/stats')); } catch { oldServer = true; }
  await loadVocab(true); return VSTAT;
}
// 单词的总数，以及每门课有几个、几个到期。课程清单里已经带着；旧版服务器没有，就读单词表自己数
async function wordCounts(m) {
  if (m.vocab?.courses) return m.vocab;
  const words = await loadVocab().catch(() => []), courses = {};
  for (const v of words) if (v.course) { const c = (courses[v.course] = courses[v.course] || { n: 0, due: 0, new: 0 }); c.n++; if (isNew(v)) c.new++; else if (isDue(v)) c.due++; }
  return { ...VSTAT, today_new: todayLog().new, courses };
}
function localStats() {
  const st = { ...(VSTAT || {}), total: VOCAB.length, due: 0, new: 0, learning: 0, mastered: 0 };
  for (const v of VOCAB) {
    const k = statusOf(v);
    st[k]++;
    if (k !== 'new' && isDue(v)) st.due++;
  }
  return (VSTAT = st);
}
function putLocal(v) {
  if (!VOCAB) return;
  const i = VOCAB.findIndex(x => vkey(x.w) === vkey(v.w));
  if (i >= 0) VOCAB[i] = v; else VOCAB.unshift(v);
  localStats();
}
async function addWord(entry) {
  const v = await api('vocab', { method: 'POST', json: entry });
  await loadVocab(); putLocal(v); emit('words');
  if (!v.m || !v.d || !v.uk) fillWord(v).catch(() => {});
  return v;
}
// 中文释义 m 和英文释义 d 两个都存：以后切换语言，单词本不用重查
const enDef = d => (d.en || []).slice(0, 2).join('; ');
async function fillWord(v) {
  const d = await fetchDict(v.w);
  await ensureEnglish(d, v.w);
  const patch = {};
  if (!v.m && (d.zh?.[0] || d.web?.[0])) patch.m = d.zh?.[0] || d.web[0];
  if (!v.d && enDef(d)) patch.d = enDef(d);
  if (!v.uk && d.uk) patch.uk = d.uk;
  if (!Object.keys(patch).length) return v;
  return patchWord(v.w, patch);
}
// 当前语言下显示的释义
const meaningOf = v => LANG === 'en' ? (v.d || forLang(v.m)) : (v.m || v.d || '');
async function removeWord(w) {
  await api('vocab/' + encodeURIComponent(w), { method: 'DELETE' });
  if (VOCAB) { VOCAB = VOCAB.filter(v => vkey(v.w) !== vkey(w)); localStats(); }
  emit('words');
}
async function patchWord(w, patch) {
  const v = await api('vocab/' + encodeURIComponent(w), { method: 'PUT', json: patch });
  putLocal(v); return v;
}

const srsOf = v => v.srs || { state: 'new', level: 0, due: 0, reps: 0, lapses: 0 };
const isNew = v => (srsOf(v).state || (srsOf(v).reps ? 'review' : 'new')) === 'new';
const isDue = v => !isNew(v) && (srsOf(v).due || 0) <= Date.now() / 1000;
function statusOf(v) {
  const s = srsOf(v);
  if (isNew(v)) return 'new';
  return s.state === 'review' && (s.level || 0) >= 5 ? 'mastered' : 'learning';
}
function fmtDays(d) {
  if (d < 1 / 24) return Math.max(1, Math.round(d * 1440)) + L(' 分钟', ' min');
  if (d < 1) return Math.round(d * 24) + L(' 小时', ' h');
  if (d < 30) { const n = Math.round(d); return n + L(' 天', n === 1 ? ' day' : ' days'); }
  if (d < 365) { const n = Math.round(d / 30); return n + L(' 个月', n === 1 ? ' month' : ' months'); }
  const n = +(d / 365).toFixed(1); return n + L(' 年', n === 1 ? ' year' : ' years');
}
function dueText(v) {
  const s = srsOf(v), d = ((s.due || 0) - Date.now() / 1000) / DAY;
  if (isNew(v)) return L('新词', 'New');
  if (d <= 0) return L('今天复习', 'Due today');
  return L(fmtDays(d) + '后', 'in ' + fmtDays(d));
}
// 四个评分的下次间隔（天）：服务器用 FSRS 算好放在 v.next 里（秒）
function nextInterval(v, grade) {
  if (v.next?.[grade] != null) return v.next[grade] / DAY;
  return { again: 1 / 1440, hard: 6 / 1440, good: 10 / 1440, easy: 7 }[grade];
}
// 每天的新词上限和复习目标（存在浏览器里）
const vbNewPerDay = () => +store.get('vb.newPerDay', 15);
const vbGoal = () => +store.get('vb.goal', 30);
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const todayLog = () => VLOG[dayKey()] || { n: 0, new: 0, again: 0 };
function vbStreak() {
  let n = 0, t = Date.now();
  if (!VLOG[dayKey(t)]?.n) t -= DAY * 1000;
  while (VLOG[dayKey(t)]?.n) { n++; t -= DAY * 1000; }
  return n;
}
// 今天的学习队列：到期的复习 + 今天还能学的新词（老的先学），新词穿插在复习里
function studyQueue(pool) {
  const due = pool.filter(isDue).sort((a, b) => (srsOf(a).due || 0) - (srsOf(b).due || 0));
  const room = Math.max(0, vbNewPerDay() - todayLog().new);
  const fresh = pool.filter(isNew).sort((a, b) => (a.added || 0) - (b.added || 0)).slice(0, room);
  const out = [];
  let i = 0, j = 0;
  while (i < due.length || j < fresh.length) {
    for (let k = 0; k < 3 && i < due.length; k++) out.push(due[i++]);
    if (j < fresh.length) out.push(fresh[j++]);
  }
  return out;
}
function levelDots(v) {
  const l = srsOf(v).level || 0;
  return `<span class="lvl" title="${L('熟练度', 'Level')} ${l}/7">${Array.from({ length: 7 }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</span>`;
}
const markWord = (ctx, w) => {
  const s = esc(ctx), k = esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return s.replace(new RegExp(`(${k})`, 'ig'), '<mark>$1</mark>');
};

// 出处名称：课件 / 题库 ID → 标题
let NAMES = { decks: {}, quizzes: {}, courses: [] };
async function loadNames() {
  try {
    const m = await api('manifest');
    const decks = {}, quizzes = {};
    for (const g of [...m.courses, m.unassigned]) {
      g.decks.forEach(d => { decks[d.id] = d.title; });
      g.quizzes.forEach(z => { quizzes[z.id] = z.title; });
    }
    (m.papers || []).forEach(p => { decks[p.id] = p.title; });
    NAMES = { decks, quizzes, papers: new Set((m.papers || []).map(p => p.id)), courses: m.courses.map(({ decks: _d, quizzes: _q, ...c }) => c) };
  } catch {}
  return NAMES;
}
function srcChip(s) {
  if (s.kind === 'deck') {
    const t = NAMES.decks[s.id];
    return `<a class="src" href="#/${NAMES.papers?.has(s.id) ? 'paper' : 'deck'}/${encodeURIComponent(s.id)}/${s.page || 1}" data-back title="${esc(t || s.id)}">${icon(NAMES.papers?.has(s.id) ? 'paper' : 'book')}${esc(shortTitle(t || s.id))}${s.page ? L(` · 第 ${s.page} 页`, ` · p.${s.page}`) : ''}</a>`;
  }
  const t = NAMES.quizzes[s.id];
  return `<a class="src" href="#/quiz/${encodeURIComponent(s.id)}/${s.n || ''}" data-back title="${esc(t || s.id)}">${icon('check')}${esc(shortTitle(t || s.id))}${s.n ? L(` · 第 ${s.n} 题`, ` · Q${s.n}`) : ''}</a>`;
}
const shortTitle = t => t.length > 18 ? t.slice(0, 17) + '…' : t;

export function setVOCAB(v) { return (VOCAB = v); }
export { VSTAT, VOCAB, vocabLoading, VLOG, vkey, findWord, inVocab, SRS_DAYS, DAY, migrateVocab, loadStats, wordCounts, loadVocab, localStats, putLocal, addWord, enDef, fillWord, meaningOf, removeWord, patchWord, srsOf, isNew, isDue, statusOf, fmtDays, dueText, nextInterval, vbNewPerDay, vbGoal, dayKey, todayLog, vbStreak, studyQueue, levelDots, markWord, NAMES, loadNames, srcChip, shortTitle };
