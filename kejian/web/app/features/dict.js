/* 词典：查词、释义 */
import { api } from '../core/api.js';
import { LANG, forLang } from '../core/i18n.js';
import { canOffline, isOffline } from '../core/offline.js';
import { P } from '../views/paper.js';
import { QZ, quizSrc } from '../views/quiz.js';
import { R } from '../views/reader.js';

/* ================================================================ 词典 */
const dictCache = new Map();
async function fetchDict(q) {
  const key = q.toLowerCase();
  if (dictCache.has(key)) { const c = dictCache.get(key); if (LANG === 'en') await ensureEnglish(c, q); return c; }
  let res = null;
  if (canOffline() && (isOffline() || !navigator.onLine)) { res = await miniDict(q); if (res) return res; }       // 手机没连电脑：先查手机里的小词典
  try { res = await api('dict?q=' + encodeURIComponent(q)); } catch {}
  if (canOffline() && (!res || res.error)) { const m = await miniDict(q); if (m) return m; }
  if (!res || res.error || (!res.zh?.length && !res.web?.length)) res = await fallbackDict(q);
  if (LANG === 'en') await ensureEnglish(res, q);
  dictCache.set(key, res);
  return res;
}
// 手机里的小词典（{词: [音标, [释义]]}）；查不到时试试词的原形
let mini = null;
async function miniDict(q) {
  if (!mini) { try { mini = await api('dict/mini'); } catch { return null; } }
  const k = q.toLowerCase().replace(/’/g, "'");
  const hit = [k, k.replace(/'s$/, ''), k.replace(/ies$/, 'y'), k.replace(/(es|s)$/, ''), k.replace(/s$/, ''), k.replace(/(ed|ing)$/, ''), k.replace(/(ed|ing)$/, 'e'), k.replace(/(.)\1(ed|ing)$/, '$1'), k.replace(/ly$/, '')].find(x => Object.hasOwn(mini, x));
  return hit ? { word: hit, uk: mini[hit][0], zh: mini[hit][1], web: [], en: [], offline: true } : null;
}
// 英文模式要英英释义：有道没给就再查一次 Free Dictionary
async function ensureEnglish(res, q) {
  if (res.en?.length >= 2 || res.enTried || /\s/.test(q)) return res;
  res.enTried = true;
  try {
    const r = await fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(q));
    const d = r.ok ? await r.json() : null;
    const seen = new Set((res.en = res.en || []).map(x => x.toLowerCase()));
    for (const m of (d?.[0]?.meanings || []).slice(0, 3)) {
      const def = m.definitions?.[0]?.definition; if (!def) continue;
      const line = `${m.partOfSpeech}. ${def}`;
      if (!seen.has(line.toLowerCase())) { res.en.push(line); seen.add(line.toLowerCase()); }
      if (!res.example && m.definitions[0].example) res.example = m.definitions[0].example;
    }
    if (!res.uk && d?.[0]) res.uk = ((d[0].phonetics || []).find(p => p.text) || {}).text?.replace(/^\/|\/$/g, '') || '';
  } catch {}
  return res;
}
async function fallbackDict(q) {
  const res = { word: q, uk: '', zh: [], web: [], en: [], fallback: true };
  const jobs = [];
  if (!/\s/.test(q)) jobs.push(fetch('https://api.dictionaryapi.dev/api/v2/entries/en/' + encodeURIComponent(q)).then(r => r.ok ? r.json() : null).then(d => {
    if (!d?.[0]) return;
    const ph = d[0].phonetics || [];
    res.uk = ((ph.find(p => /-uk\.mp3/.test(p.audio || '')) || ph.find(p => p.text) || {}).text || d[0].phonetic || '').replace(/^\/|\/$/g, '');
    (d[0].meanings || []).slice(0, 2).forEach(m => m.definitions?.[0] && res.en.push(`${m.partOfSpeech}. ${m.definitions[0].definition}`));
  }).catch(() => {}));
  jobs.push(fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=en|zh-CN`).then(r => r.json()).then(d => {
    const t = d?.responseData?.translatedText; if (t && t.toLowerCase() !== q.toLowerCase()) res.zh.push(t);
  }).catch(() => {}));
  await Promise.all(jobs);
  return res;
}
function courseMeaning(w) {
  const k = w.toLowerCase();
  const keys = [k, k.replace(/s$/, ''), k.replace(/ies$/, 'y')];
  const norm = en => en.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').trim();
  if (QZ) {
    for (const q of QZ.quiz.questions) for (const [en, zh] of (q.terms || [])) if (keys.includes(norm(en)) && forLang(zh)) return zh;
    return null;
  }
  if (!R) return null;
  for (const n of Object.keys(R.notes)) for (const [en, zh] of (R.notes[n]?.k || [])) if (keys.includes(norm(en)) && forLang(zh)) return zh;
  return null;
}
function pageCtx(w) {
  // 课件文字按行存，表格单元格各占一行：命中的那行太短就接上后面几行
  const lines = (R.deck.pages[R.cur - 1]?.text || '').split(/\n+/).map(l => l.trim()).filter(Boolean);
  const k = w.toLowerCase(), i = lines.findIndex(l => l.toLowerCase().includes(k));
  if (i < 0) return '';
  let out = lines[i];
  for (let j = i + 1; out.length < 60 && j < lines.length && j < i + 4; j++) out += ' ' + lines[j];
  return out.slice(0, 300);
}
function srcEntry(w) {
  if (QZ) return quizSrc(w);
  if (P) return { course: null, src: [{ kind: 'deck', id: P.id, page: P.lastCtx?.page || P.cur, ctx: P.lastCtx?.ctx || '' }] };
  if (R) return { course: R.deck.course || null, src: [{ kind: 'deck', id: R.id, page: R.cur, ctx: pageCtx(w) }] };
  return {};
}

export { dictCache, fetchDict, ensureEnglish, fallbackDict, courseMeaning, pageCtx, srcEntry };
