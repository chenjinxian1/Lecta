/* 论文一节的讲解 → HTML。不碰 DOM、不发请求，可以在 node 里测试。格式见 kejian/paper_sections.py 开头。
   三层：标题和结论（速读）→ 细讲，公式就在用到它的那句话后面（精读）→ 往深处想的问题（深读）。 */
import { esc, icon } from '../core/util.js';
import { md, mdLine, tex } from './text.js';

// ctx：{ L, ask(id) 提问按钮, notes(id) 这里的补充, fig(id) 图表 }
function explainKit({ L, ask = () => '', notes = () => '', fig = () => '' }) {
  const DEEP = { why: L('为什么这样', 'Why this way'), whatif: L('换掉会怎样', 'What if not'), doubt: L('站得住吗', 'Does it hold'), link: L('和别的比', 'Compared') };
  const CRIT = { assume: L('默认了什么', 'It assumes'), evidence: L('证据够不够', 'The evidence'), missing: L('没说清的', 'Left out') };
  const figName = id => id[0] === 'T' ? L(`表 ${id.slice(1)}`, `Table ${id.slice(1)}`) : L(`图 ${id}`, `Figure ${id}`);

  // 两个式子用 \quad 隔开的：分成两段，栏宽放不下时各占一行
  const count = (t, re) => (t.match(re) || []).length;
  const whole = t => count(t, /(?<!\\)\{/g) === count(t, /(?<!\\)\}/g) && count(t, /\\left(?![a-zA-Z])/g) === count(t, /\\right(?![a-zA-Z])/g);
  const parts = s => {
    const a = /\\(begin|tag)\b/.test(s) ? [s] : s.split(/\\q?quad(?![a-zA-Z])/).map(t => t.trim()).filter(Boolean);
    return a.every(whole) ? a : [s];
  };
  const eq = x => `<figure class="sx-eq" data-b="${esc(x.id)}">
      <div class="sx-f" tabindex="0" role="group" aria-label="${L('公式', 'Equation')}">${parts(x.eq ?? x.tex).map(p => tex(p, true)).join('')}</div>
      ${x.say ? `<p class="sx-say">${mdLine(x.say)}</p>` : ''}
      ${x.where?.length ? `<dl class="sx-where">${x.where.map(w => `<div><dt>${tex(w.s)}</dt><dd>${mdLine(w.d)}</dd></div>`).join('')}</dl>` : ''}
      <div class="sx-tools">${ask(x.id)}<button class="st-ask" data-st="tex" data-tex="${esc(x.eq ?? x.tex)}" title="${L('复制这个公式的 LaTeX', 'Copy the LaTeX of this equation')}">${icon('copy')}LaTeX</button></div></figure>${notes(x.id)}`;
  const item = x => x.eq ? eq(x)
    : x.steps ? `<ol class="sx-steps">${x.steps.map(s => `<li><div>${mdLine(s)}</div></li>`).join('')}</ol>`
      : x.eg ? `<div class="sx-eg"><b>${L('举个例子', 'Example')}</b><div class="md">${md(x.eg)}</div></div>`
        : x.cmp ? `<div class="sx-cmp" tabindex="0" role="group"><table><thead><tr>${x.cmp.cols.map(c => `<th>${mdLine(c)}</th>`).join('')}</tr></thead><tbody>${x.cmp.rows.map(r => `<tr>${r.map((c, i) => i ? `<td>${mdLine(c)}</td>` : `<th scope="row">${mdLine(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`
          : x.fig ? `<section class="sx-fig" data-b="${esc(x.id)}">${fig(x.fig) || `<b>${esc(figName(x.fig))}</b>`}${x.t ? `<div class="md">${md(x.t)}</div>` : ''}${ask(x.id)}</section>${notes(x.id)}`
            : `<div class="md">${md(x.t)}</div>`;

  const deep = (d, key, tag) => `<details class="sx-deep k-${tag || d.k}" data-k="${key}"><summary><i>${tag ? `${+key.split('.')[1] + 1}.` : DEEP[d.k] || DEEP.why}</i><span>${mdLine(d.q)}</span>${icon('right')}</summary><div class="md">${md(d.a)}</div></details>`;
  const block = (b, i) => {
    const n = b.p?.length ? `<button class="st-n" data-para="${b.id}" title="${L('在原文里标出这几段', 'Show these paragraphs in the paper')}">${i + 1}</button>` : `<span class="st-n off">${i + 1}</span>`;
    if (!b.body) return `<section class="st-b ${b.h ? '' : 'nh'}" data-b="${b.id}"><header>${n}<h3>${esc(b.h || '')}</h3>${ask(b.id)}</header><div class="md">${md(b.t)}</div>${notes(b.id)}</section>`;
    return `<section class="st-b sx" data-b="${b.id}"><header>${n}<h3>${mdLine(b.h)}</h3>${ask(b.id)}<button class="sx-more" data-st="more" aria-label="${L('展开细讲', 'Show the details')}">${icon('right')}</button></header>
      ${b.key ? `<p class="sx-key">${mdLine(b.key)}</p>` : ''}
      <div class="sx-body">${b.body.map(item).join('')}${b.deep?.length ? `<div class="sx-deeps">${b.deep.map((d, j) => deep(d, `${b.id}.${j}`)).join('')}</div>` : ''}</div>${notes(b.id)}</section>`;
  };
  const way = e => e.from || e.to ? `<dl class="sx-way">${e.from ? `<div><dt>${L('接着前面', 'Coming in')}</dt><dd>${mdLine(e.from)}</dd></div>` : ''}${e.to ? `<div><dt>${L('留给后面', 'Going out')}</dt><dd>${mdLine(e.to)}</dd></div>` : ''}</dl>` : '';
  const critique = e => e.critique?.length ? `<section class="sx-crit"><h2>${L('批判地读', 'Read it critically')}</h2><dl>${e.critique.map(c => `<div class="k-${c.k}"><dt>${CRIT[c.k] || CRIT.evidence}</dt><dd class="md">${md(c.t)}</dd></div>`).join('')}</dl></section>` : '';
  const check = e => e.check?.length ? `<section class="sx-check"><h2>${L('合上论文，答得出来吗', 'Close the paper: can you answer?')}</h2>${e.check.map((d, i) => deep(d, `check.${i}`, 'check')).join('')}</section>` : '';
  const layered = e => !!e?.blocks?.some(b => b.body);

  // 能挂补充的地方：[{ id, name, head }]，和服务器 paper_sections.spots 一致
  const spots = e => {
    if (!e) return [];
    const out = []; let n = 0;
    (e.blocks || []).forEach((b, i) => {
      const head = b.h || b.key || b.t || '';
      out.push({ id: b.id, name: `${i + 1}. ${head.length > 20 ? head.slice(0, 18) + '…' : head}`, head: head.slice(0, 40) });
      for (const x of b.body || []) if (x.id) out.push(x.eq ? { id: x.id, name: L(`公式 ${++n}`, `Equation ${n}`), head: x.eq.slice(0, 40) } : { id: x.id, name: figName(x.fig), head: '' });
    });
    (e.formulas || []).forEach(f => out.push({ id: f.id, name: L(`公式 ${++n}`, `Equation ${n}`), head: f.tex.slice(0, 40) }));
    (e.figs || []).forEach(f => out.push({ id: f.id, name: figName(f.fig), head: '' }));
    return out;
  };
  return { block, check, critique, eq, layered, spots, way };
}

export { explainKit };
