/* 大题：没有选项，照着采分点练。格式见 kejian/essay.py 开头。不碰 DOM，可以直接在 node 里测试。 */
import { L } from '../core/i18n.js';
import { esc } from '../core/util.js';
import { runs, tokens } from './slide-find.js';

const isEssay = q => Array.isArray(q?.points) && q.points.length > 0;
const kindName = q => ({
  explain: L('解释题', 'Explain'), compare: L('比较题', 'Compare'), apply: L('情景分析题', 'Apply to a case'), discuss: L('论述题', 'Discuss'),
  process: L('流程题', 'Process'), design: L('设计题', 'Design'), calculate: L('计算题', 'Calculate'), list: L('列举题', 'List'),
})[q.kind] || L('大题', 'Essay question');
const minutes = q => Math.max(3, Math.round(q.marks ? q.marks * 1.5 : q.points.length * 2.5));      // 考试一般 1 分给 1.5 分钟

const CJK = /[㐀-鿿]/;
// 答案里有没有提到这个采分点 → { key: 哪个词, from, to }，没有就是 null
function mention(p, text) {
  if (!String(text ?? '').trim()) return null;
  const hay = tokens(text);
  for (const key of [...(p.keys || []), p.t, p.zh].filter(Boolean)) {
    if (CJK.test(key)) { const at = text.indexOf(key); if (at >= 0) return { key, from: at, to: at + key.length }; continue; }
    const r = runs(hay, tokens(key))[0];
    if (r) return { key: text.slice(hay[r[0]].from, hay[r[1] - 1].to), from: hay[r[0]].from, to: hay[r[1] - 1].to };
  }
  return null;
}
const mentions = (q, text) => q.points.map(p => mention(p, text));

// 学生写的答案 → HTML，把提到采分点的词划出来
function markAnswer(text, found) {
  const src = String(text ?? ''), spots = found.map((m, i) => m && { ...m, i }).filter(Boolean).sort((a, b) => a.from - b.from);
  let html = '', at = 0;
  for (const m of spots) {
    if (m.from < at) continue;
    html += esc(src.slice(at, m.from)) + `<mark data-pt="${m.i}">${esc(src.slice(m.from, m.to))}</mark>`; at = m.to;
  }
  return (html + esc(src.slice(at))).replace(/\r?\n/g, '<br>');
}
// 参考答案：[1] 换成能点的采分点编号
const markModel = (text, n) => String(text ?? '').split(/\n+/).filter(x => x.trim()).map(x => `<p>${esc(x).replace(/\s*\[(\d{1,2}(?:\s*[,，]\s*\d{1,2})*)\]/g, (m, a) =>
  a.split(/\s*[,，]\s*/).map(k => +k >= 1 && +k <= n ? ` <button type="button" class="ref" data-pt="${k - 1}" aria-label="${L(`第 ${k} 个采分点`, `Point ${k}`)}">${k}</button>` : '').join(''))}</p>`).join('');

const words = text => { const s = String(text ?? ''); return (s.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length + (s.match(/[㐀-鿿]/g) || []).length; };
// 按勾选算大概几分；有的采分点没写分数就不算
const score = (q, hit) => q.points.every(p => p.marks) ? { got: +q.points.reduce((a, p, i) => a + (hit?.has(i) ? p.marks : 0), 0).toFixed(1), all: +q.points.reduce((a, p) => a + p.marks, 0).toFixed(1) } : null;
// 上一次（或这一次）漏掉的采分点
const missed = (q, hit) => Array.isArray(hit) ? q.points.map((_, i) => i).filter(i => !hit.includes(i)) : [];
// 没思路时一条一条给：先是怎么组织，再是每个采分点的名字
const hints = q => [...(q.frame?.length ? [{ frame: q.frame }] : []), ...q.points.map((p, i) => ({ i, point: p }))];

export { hints, isEssay, kindName, markAnswer, markModel, mention, mentions, minutes, missed, score, words };
