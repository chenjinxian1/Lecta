/* 填空题：判分和显示。不碰 DOM，可以直接在 node 里测试。
   题目里 blanks 是每个空的答案（"a|b" 表示两种写法都对，第一种用来显示）；
   "*" 表示这个空从 pool 里任取一个，顺序不限但不能重复。 */
import { esc } from '../core/util.js';

const isFill = q => Array.isArray(q?.blanks) && q.blanks.length > 0;
const norm = s => String(s ?? '').toLowerCase().replace(/^\s*(the|an|a)\s+(?=\S)/, '').replace(/[\s\-–—−_()[\]`'"“”‘’.,;:，。；：、（）#]+/g, '').replace(/(.{2,})s$/, '$1');
const same = (typed, ans) => { const t = norm(typed); return !!t && String(ans).split('|').some(a => norm(a) === t); };
const first = a => String(a).split('|')[0];

// 每个空对不对
function gradeFill(q, typed) {
  const used = new Set();
  return q.blanks.map((b, i) => {
    if (b !== '*') return same(typed?.[i], b);
    const k = (q.pool || []).findIndex((p, j) => !used.has(j) && same(typed?.[i], p));
    if (k < 0) return false;
    used.add(k); return true;
  });
}
// 每个空显示的答案；“任选”的空先认下已经答对的，其余用还没写到的补上
function fillAnswers(q, typed) {
  const pool = q.pool || [], used = new Set(), out = q.blanks.map(b => b === '*' ? null : first(b));
  q.blanks.forEach((b, i) => {
    if (b !== '*') return;
    const k = pool.findIndex((p, j) => !used.has(j) && same(typed?.[i], p));
    if (k >= 0) { used.add(k); out[i] = first(pool[k]); }
  });
  return out.map(x => { if (x != null) return x; const k = pool.findIndex((_, j) => !used.has(j)); used.add(k); return first(pool[k] ?? ''); });
}
// 把题干 HTML 里的 ___ 换成输入框（没做）或结果（做完）
function fillBlanks(html, q, { typed = [], done = false, label = i => `Blank ${i}` } = {}) {
  const ok = done ? gradeFill(q, typed) : [], ans = done ? fillAnswers(q, typed) : [];
  let i = 0;
  return html.replace(/_{3,}/g, m => {
    const k = i++; if (k >= q.blanks.length) return m;
    const t = String(typed[k] ?? '').trim();
    if (!done) return `<input class="fblank" data-blank="${k}" value="${esc(t)}" aria-label="${esc(label(k + 1))}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">`;
    if (ok[k]) return `<span class="fblank ok">${esc(t)}</span>`;
    return `<span class="fblank bad">${t ? `<s>${esc(t)}</s> ` : ''}<b>${esc(ans[k])}</b></span>`;
  });
}

export { fillAnswers, fillBlanks, gradeFill, isFill };
