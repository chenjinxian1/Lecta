/* AI 的回答 → HTML：在 text.js 的 md() 之上，多认识示意图、代码块、表格、小标题、引用和可以点的页码。
   回答还没写完时也能画（live）：没写完的尾巴先藏起来，不让一半的标记闪来闪去。不碰 DOM，可以直接在 node 里测试。 */
import { L } from '../core/i18n.js';
import { esc, icon } from '../core/util.js';
import { drawSVG } from './diagram.js';
import { KIND, sketch } from './sketch.js';
import { md, mdLine } from './text.js';

const NOTE = /\n?[ \t]*(?:\*\*)?-{2,}[ \t]*NOTE[ \t]*-{2,}[\s\S]*$/i;         // 论文讲解的补充：服务器会另外存，不在回答里显示
const REF = /\[\[\s*(?:([^\s[\]]+)\s+)?p\.?\s*(\d{1,4})\s*\]\]/gi;
const REFS = new RegExp(REF.source + '([，。；：、！？）,.;:!?)]?)', 'gi');
const refs = html => html.replace(REFS, (m, did, n, end) => `${end ? '<span class="nb">' : ''}<a class="pgref" data-pg="${+n}"${did ? ` data-deck="${did}"` : ''} role="button" tabindex="0">${did ? icon('link') : ''}${L(`第 ${+n} 页`, `p. ${+n}`)}</a>${end ? end + '</span>' : ''}`);              // 标点不掉到下一行开头

/* 切成一块一块：{ k: 'md' | 'code' | 'svg' | 'table' | 'h' | 'quote', … }。live 时最后一块可能没写完 */
function blocks(text, live = false) {
  let s = String(text || '').replace(/\r\n?/g, '\n').replace(NOTE, '');
  if (live) s = s.replace(/\n[ \t]*(?:`{1,2}|```\w*|(?:\*\*)?-{2,}[ \t]*[NOTE]*-*)$/i, '\n').replace(/\[\[[^\]\n]*\]?$/, '').replace(/\*\*([^*\n]*)$/, '$1');
  const out = [], lines = s.split('\n');
  let buf = [], math = false;
  const flush = () => { const t = buf.join('\n').trim(); if (t) out.push({ k: 'md', t }); buf = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], f = /^\s*```\s*([\w+#-]*)\s*(.*?)\s*$/.exec(line);
    if (f && !math) {
      flush();
      const body = [], from = i;
      let closed = false;
      for (i++; i < lines.length; i++) { if (/^\s*```\s*$/.test(lines[i])) { closed = true; break; } body.push(lines[i]); }
      const lang = f[1].toLowerCase(), t = body.join('\n');
      if (lang === 'next') continue;
      const src = lines.slice(from, i + 1).join('\n') + (closed ? '' : '\n```');
      out.push(KIND.test(lang) ? { k: 'svg', kind: lang, t, title: f[2], closed, src } : lang === 'svg' || /^(xml|html)?$/.test(lang) && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(t) ? { k: 'svg', t, title: f[2], closed, src } : { k: 'code', lang, t, closed, src });
      continue;
    }
    if ((line.match(/\$\$/g) || []).length % 2) math = !math;                 // 多行公式里的 | 和 # 不是表格和标题
    const h = !math && /^\s{0,3}#{1,6}\s+(.+?)\s*#*$/.exec(line);
    if (h) { flush(); out.push({ k: 'h', t: h[1], src: line.trim() }); continue; }
    if (!math && line.includes('|') && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1] || '') && (lines[i + 1].includes('|') || !line.trim().startsWith('-'))) {
      flush();
      const rows = [line], from = i; for (i += 2; i < lines.length && lines[i].includes('|'); i++) rows.push(lines[i]);
      i--; out.push({ k: 'table', rows, src: lines.slice(from, i + 1).join('\n') }); continue;
    }
    if (!math && /^\s*>\s?/.test(line)) {
      flush();
      const q = []; for (; i < lines.length && /^\s*>\s?/.test(lines[i]); i++) q.push(lines[i].replace(/^\s*>\s?/, ''));
      i--; out.push({ k: 'quote', t: q.join('\n'), src: q.map(x => '> ' + x).join('\n') }); continue;
    }
    if (!math && /^\s*(-{3,}|\*{3,})\s*$/.test(line)) { flush(); continue; }
    buf.push(line);
  }
  flush();
  return out;
}
// 表格里 $a|b$ 和 `a|b` 的竖线不是分隔
const cells = row => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|(?=(?:[^$`]*[$`][^$`]*[$`])*[^$`]*$)/).map(c => c.trim().replace(/\\\|/g, '|'));
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };

function blockHTML(b, uid) {
  if (b.k === 'h') return `<h4>${refs(mdLine(b.t))}</h4>`;
  if (b.k === 'quote') return `<blockquote>${refs(md(b.t))}</blockquote>`;
  if (b.k === 'table') {
    const [head, ...rows] = b.rows.map(cells);
    return `<div class="atable"><table><thead><tr>${head.map(c => `<th>${refs(mdLine(c))}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${head.map((_, i) => `<td>${refs(mdLine(r[i] || ''))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  if (b.k === 'code') return `<div class="acode"><div><span>${esc(b.lang || L('代码', 'code'))}</span><button type="button" class="ibtn" data-an="code" title="${L('复制代码', 'Copy code')}" aria-label="${L('复制代码', 'Copy code')}">${icon('copy')}</button></div><pre><code>${esc(b.t)}</code></pre></div>`;
  if (b.k === 'svg') {
    const d = b.kind ? sketch(b.kind, b.t, b.title, !b.closed) || { html: '' } : drawSVG(b.t, uid), title = b.title || d.title;
    if (!d.html && b.kind && b.closed) return blockHTML({ k: 'code', lang: b.kind, t: b.t }, uid);          // 还不会画的图：照原样给出写法，内容不丢
    if (!d.html) return b.closed ? `<p class="muted">${L('（这张图没画成，可以让 AI 重画）', '(This diagram could not be drawn. Ask the AI to draw it again.)')}</p>` : `<div class="dg wait"><span>${icon('image')}${L('正在画示意图…', 'Drawing…')}</span></div>`;
    return `<figure class="dg${d.raw ? ' paper' : ''}${b.closed ? '' : ' wait'}"><div class="dg-v" data-an="zoom" title="${L('点开放大', 'Click to enlarge')}">${d.html}</div><figcaption><span>${esc(title)}</span>${b.closed
      ? `<button type="button" class="ibtn" data-an="zoom" title="${L('放大', 'Enlarge')}" aria-label="${L('放大', 'Enlarge')}">${icon('expand')}</button><button type="button" class="ibtn" data-an="png" title="${L('存成图片', 'Save as an image')}" aria-label="${L('存成图片', 'Save as an image')}">${icon('download')}</button>` : `<i>${L('正在画…', 'Drawing…')}</i>`}</figcaption></figure>`;
  }
  return refs(md(b.t));
}
/* 每一块各自的 HTML。同一块内容不重复算（公式和图都不便宜，边写边画时每秒要画十几次） */
const memo = new Map();
function answerParts(text, { live = false, id = '' } = {}) {
  return blocks(text, live).map((b, i) => {
    const key = `${L('zh', 'en')}${id}/${i}/${b.k}${b.kind || ''}/${b.closed}/${b.title || ''}/${b.t ?? b.rows.join('\n')}`;
    let h = memo.get(key);
    if (h === undefined) {
      h = blockHTML(b, hash(id + i) + i);
      if (memo.size > 400) for (const k of [...memo.keys()].slice(0, 200)) memo.delete(k);
      memo.set(key, h);
    }
    return h;
  });
}
const answerHTML = (text, id) => answerParts(text, { id }).map(h => `<div class="ap">${h}</div>`).join('');
// 只要文字：复制、并入讲解时用
function answerPlain(text, { diagrams = true } = {}) {
  return blocks(text).map(b => b.k === 'svg' ? (diagrams ? L(`（示意图：${b.title || '无标题'}）`, `(diagram: ${b.title || 'untitled'})`) : '')
    : b.k === 'code' ? '```' + b.lang + '\n' + b.t + '\n```' : b.k === 'table' ? cells(b.rows[0]).join(' | ') + '\n' + b.rows.slice(1).map(r => cells(r).join(' | ')).join('\n') : b.k === 'h' ? `**${b.t}**` : b.t)
    .filter(Boolean).join('\n\n').replace(new RegExp('[ \\t]*' + REF.source, 'gi'), (m, d, n) => ` (p. ${n})`).trim();
}
/* 并入讲解时一块一块挑：段落、整个列表、表格、图、代码……src 是那一块原来的写法，用空行接起来还是原样 */
const LI = /^\s*(?:[-*•]|\d{1,2}[.)）、])\s+\S/;
function pieces(text) {
  const out = [];
  for (const b of blocks(text)) {
    if (b.k !== 'md') { out.push({ k: b.k, src: b.src, t: b.k === 'svg' ? b.title : b.t }); continue; }
    let buf = [], math = false, list = false;
    const flush = () => { const src = buf.join('\n').trim(); if (src) out.push({ k: 'md', src }); buf = []; };
    for (const line of b.t.split('\n')) {
      if (!math && !line.trim()) { flush(); continue; }
      if (!math && buf.length && LI.test(line) !== list && !(!list && buf.length === 1 && /[:：]\**\s*$/.test(buf[0]))) flush();       // “怎么选：”和它下面的列表是一块
      list = LI.test(line);
      if ((line.match(/\$\$/g) || []).length % 2) math = !math;
      if (/\\\[(?!.*\\\])/.test(line)) math = true; else if (/\\\]/.test(line)) math = false;
      buf.push(line);
    }
    flush();
  }
  return out;
}
// 表格 ↔ 一格一格的文字（改表格时用）
const tableCells = src => { const [head, , ...rows] = src.split('\n'), h = cells(head); return [h, ...rows.map(r => { const c = cells(r); return h.map((_, i) => c[i] || ''); })]; };
const tableText = rows => { const line = r => '| ' + r.map(c => c.replace(/(?<!\\)\|(?![^$`]*[$`])/g, '\\|')).join(' | ') + ' |'; return [line(rows[0]), '|' + rows[0].map(() => '---|').join(''), ...rows.slice(1).map(line)].join('\n'); };
const hasDiagram = text => blocks(text).some(b => b.k === 'svg');
// 正在写的是什么：给状态行用
function writingWhat(text) {
  const open = [...String(text).matchAll(/^\s*```\s*(\w*)/gm)];
  return open.length % 2 ? (open[open.length - 1][1] === 'svg' || KIND.test(open[open.length - 1][1]) ? 'svg' : open[open.length - 1][1] === 'next' ? 'next' : 'code') : NOTE.test(text) ? 'next' : 'text';
}

export { answerHTML, answerParts, answerPlain, blocks, hasDiagram, pieces, tableCells, tableText, writingWhat };
