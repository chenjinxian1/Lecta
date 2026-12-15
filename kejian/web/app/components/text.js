/* 纯文本 → HTML：AI 回复里的一点点 Markdown，公式交给 KaTeX（web/vendor/katex，不联网）。不碰 DOM，可以直接在 node 里测试。 */
import { esc } from '../core/util.js';

/* ---------- 公式 ---------- */
// KaTeX 不认识、但论文和 AI 常写的命令
const MACROS = { '\\mathds': '\\mathbb', '\\mathbbm': '\\mathbb', '\\bbone': '\\mathbb{1}', '\\sg': '\\operatorname{sg}', '\\argmin': '\\operatorname*{arg\\,min}', '\\argmax': '\\operatorname*{arg\\,max}', '\\norm': '\\left\\lVert #1\\right\\rVert', '\\abs': '\\left\\lvert #1\\right\\rvert' };
const cleanTex = s => String(s || '').trim()
  .replace(/^(\$\$?|\\\[|\\\()\s*|\s*(\$\$?|\\\]|\\\))$/g, '')                       // 外面多写的 $ 或 \[ \]
  .replace(/\\(label|eqref|ref)\{[^}]*\}|\\(nonumber|notag)\b/g, '')
  .replace(/\\begin\{(equation|displaymath|math)\*?\}|\\end\{(equation|displaymath|math)\*?\}/g, '').trim();
function tex(src, display = false) {
  const s = cleanTex(src);
  if (!s) return '';
  try { return globalThis.katex.renderToString(s, { displayMode: display, throwOnError: true, strict: 'ignore', trust: false, macros: { ...MACROS } }); }
  catch { return `<code class="tex-raw" title="LaTeX">${esc(s)}</code>`; }            // 写错的公式：原样给出来，不吞掉
}

/* ---------- Markdown ---------- */
const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/g;
// 段落、加粗、行内代码、列表、$公式$、“图 3 / Figure 3” 链接
function md(s) {
  const kept = [], keep = h => `\u0001${kept.push(h) - 1}\u0001`;
  const inline = t => esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(Figure|Fig\.|Table|Tab\.|图|表)\s?(\d+)/g, (m0, k, n) => `<a class="figref" data-fig="${n}" data-kind="${/^(Table|Tab|表)/.test(k) ? 'table' : 'figure'}">${m0}</a>`);
  const src = String(s || '')
    .replace(/`([^`\n]+)`/g, (m, c) => keep(`<code>${esc(c)}</code>`))
    .replace(/(?<![\\$\d])\$([\d.,]+)(\\?%)?\$(?![\d$])/g, (m, n, p) => n + (p ? '%' : ''))      // 单独一个数字不用公式字体
    .replace(MATH, (m, a, b, c, d) => a || b ? keep(tex(a || b, true)) : keep(tex(c || d)) + (String(c || d).replace(/\\[a-zA-Z]+|[\\{}^_\s]/g, '').length < 26 ? '\u0002' : ''));
  const par = p => {
    const out = [];
    for (const line of p.split('\n')) {
      const m = /^\s*(?:([-*•])|(\d{1,2})[.)）、])\s+(.+)$/.exec(line) || /^\s*()(\d{1,2})[）、](.+)$/.exec(line);
      const kind = m ? (m[2] ? 'ol' : 'ul') : 'p', last = out[out.length - 1];
      if (last?.kind === kind) last.rows.push(m ? m[3] : line); else out.push({ kind, rows: [m ? m[3] : line], raw: line, at: m?.[2] });
    }
    return out.map(g => g.kind === 'p' ? `<p>${g.rows.map(inline).join('<br>')}</p>`
      : g.rows.length === 1 && g.kind === 'ol' ? `<p>${inline(g.raw)}</p>`             // 只有一条的“1.”多半不是列表
        : `<${g.kind}${g.at > 1 ? ` start="${+g.at}"` : ''}>${g.rows.map(r => `<li>${inline(r)}</li>`).join('')}</${g.kind}>`).join('');
  };
  return src.split(/\n\s*\n/).map(par).join('')
    .replace(/\u0001(\d+)\u0001\u0002([，。；：、！？）”,.;:!?)]+)/g, (m, i, p) => `<span class="nb">${kept[+i]}${p}</span>`)      // 标点不掉到下一行开头
    .replace(/\u0001(\d+)\u0001\u0002?/g, (m, i) => kept[+i]);
}
const mdLine = s => md(s).replace(/^<p>|<\/p>$/g, '');      // 只有一句话时不要外面的 <p>

export { md, mdLine, tex };
