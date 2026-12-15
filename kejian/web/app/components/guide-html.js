/* 导读 / 总结 → HTML。阅读器（deck-guide.js）和打印页（print.js）共用这一份，所以屏幕上和 PDF 里的内容一致。
   不碰 DOM、不依赖界面语言模块：语言由调用方给，可以直接在 node 里测试。 */
import { esc, icon } from '../core/util.js';

/* 行内标记 → 颜色：[[术语]] ==重点== !!考点!! ??易错?? `代码`
   先把 `代码` 取出来，代码里的 == ?? !! 不当作颜色标记 */
function rich(t) {
  const codes = [];
  return esc(t || '').replace(/`([^`]+?)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`)
    .replace(/\[\[(.+?)\]\]/g, '<b class="m-term">$1</b>')
    .replace(/==(.+?)==/g, '<mark class="m-key">$1</mark>')
    .replace(/!!(.+?)!!/g, '<span class="m-exam">$1</span>')
    .replace(/\?\?(.+?)\?\?/g, '<span class="m-trap">$1</span>')
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code class="m-code">${codes[i]}</code>`);
}
const n2 = i => String(i + 1).padStart(2, '0');

/* 一套渲染函数。L：选语言的函数；print：打印版（页码不是按钮，不带“去做题”之类的内容） */
function guideKit({ L, print = false }) {
  const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  // 页码小标签：屏幕上点一下跳到那一页
  const pg = p => {
    if (!p) return '';
    const [a, b] = Array.isArray(p) ? p : [p, p];
    if (!a) return '';
    const t = a === b || !b ? L(`第 ${a} 页`, `p. ${a}`) : L(`第 ${a}–${b} 页`, `pp. ${a}–${b}`);
    return print ? `<span class="pg">${t}</span>` : `<button class="pg" data-go="${a}" title="${L('跳到这一页', 'Go to this slide')}">${t}</button>`;
  };
  const zh = s => s ? `<span class="zh-t">${esc(s)}</span>` : '';
  const sec = (cn, en, body, cls = '') => body ? `<section class="doc-sec ${cls}"><h2 class="doc-h"><span>${cn}</span><small>${en}</small></h2>${body}</section>` : '';
  const lbl = t => `<span class="doc-lbl">${t}</span>`;
  const TAGS = { key: L('重点', 'Key'), exam: L('考点', 'Exam'), trap: L('易错', 'Trap') };
  const tag = m => TAGS[m] ? `<i class="tg tg-${m}">${TAGS[m]}</i>` : '';

  const head = (kind, { title, deck, pages, parts }) => `<header class="doc-head">
    <p class="eyebrow">${kind === 'intro' ? L('导读', 'Overview') : L('总结', 'Summary')}${L(`<span>${kind === 'intro' ? 'Overview' : 'Summary'}</span>`, '')}
      <em>${L(`${pages} 页`, pl(pages, 'slide'))}${parts ? ' · ' + L(`${parts} 个板块`, pl(parts, 'part')) : ''}</em></p>
    <h1>${esc(title)}</h1>
    <p class="doc-deck">${esc(deck)}</p></header>`;

  /* ---------- 导读：讲什么 → 板块一览 → 每个板块（讲什么 / 包含的概念 / 做什么用） ---------- */
  function intro(g) {
    const it = g.intro || {}, mods = it.modules || [];
    const map = mods.map((m, i) => `<button class="mp" data-jump="mod-${i}"><span>${n2(i)}</span>${esc(m.zh || m.en)}</button>`).join(`<i class="mp-arr">${icon('right')}</i>`);
    const blocks = mods.map((m, i) => `<article class="mod" ${print ? '' : `id="mod-${i}"`}>
      <header class="mod-h"><span class="mod-n">${n2(i)}</span><div class="mod-t"><b>${esc(m.en || m.zh)}</b>${m.en ? zh(m.zh) : ''}</div>${pg(m.pages)}</header>
      ${m.what ? `<p class="mod-what">${lbl(L('讲什么', 'Covers'))}${esc(m.what)}</p>` : ''}
      ${m.items?.length ? `<dl class="mod-items">${m.items.map(x => `<div><dt><b class="m-term" data-say="${esc(x.en)}">${esc(x.en || x.zh)}</b>${x.en ? zh(x.zh) : ''}</dt><dd>${esc(x.does)}</dd></div>`).join('')}</dl>` : ''}
      ${m.why ? `<p class="mod-why">${lbl(L('做什么用', 'What it is for'))}${esc(m.why)}</p>` : ''}</article>`).join('');
    return (it.about ? `<p class="doc-lead">${esc(it.about)}</p>` : '')
      + (print ? '' : sec(L('板块一览', 'The parts'), 'Map', map && `<div class="map">${map}</div>`))
      + sec(L('各板块讲什么', 'Part by part'), 'Modules', blocks && `<div class="mods">${blocks}</div>`);
  }

  /* ---------- 总结：图例 → 一句话 → 各板块知识点 → 对比表 → 考点清单 ---------- */
  const legend = () => `<div class="legend"><span class="lg-h">${L('颜色图例', 'Colour key')}</span>
    <b class="m-term">${L('专业术语', 'Term')}</b><mark class="m-key">${L('重点结论', 'Key point')}</mark>
    <span class="m-exam">${L('考试常考', 'Likely on the exam')}</span><span class="m-trap">${L('易混 / 易错', 'Easy to get wrong')}</span>
    <code class="m-code">${L('公式 / 代码', 'Formula / code')}</code></div>`;
  // 每条要点：左边固定一格放标签（考点 / 易错 / 重点）或圆点，右边是内容，换行后对齐
  const point = p => `<li class="${p.mark ? 'mk-' + p.mark : ''}"><span class="pt-k">${tag(p.mark) || '<i class="dot"></i>'}</span><div class="pt-b">${p.term
    ? `<b class="m-term pt-term" data-say="${esc(p.term)}">${esc(p.term)}</b>${zh(p.zh)}<span class="dash">–</span>` : ''}<span class="pt-text">${rich(p.text)}</span>${p.tr ? `<span class="pt-tr">${rich(p.tr)}</span>` : ''}</div></li>`;

  function summary(g) {
    const s = g.summary || {};
    const secs = (s.sections || []).map((x, i) => `<section class="cs">
      <h2 class="cs-h"><span class="cs-n">${n2(i)}.</span><b>${esc(x.en || x.zh)}</b>${x.en ? zh(x.zh) : ''}${pg(x.pages)}</h2>
      ${x.why ? `<p class="cs-why">${lbl(L('用途', 'Why'))}${rich(x.why)}</p>` : ''}
      <div class="cs-groups">${(x.groups || []).map(gr => `<div class="cg">${gr.h ? `<h3>${rich(gr.h)}</h3>` : ''}<ul>${gr.points.map(point).join('')}</ul></div>`).join('')}</div></section>`).join('');
    const cmp = (s.compare || []).map(c => `<div class="cmp-t"><h3>${esc(c.title || `${c.a} vs ${c.b}`)}</h3><table>
      <thead><tr><th></th><th>${esc(c.a)}</th><th>${esc(c.b)}</th></tr></thead>
      <tbody>${c.rows.map(r => `<tr><th>${esc(r[0])}</th><td>${rich(r[1])}</td><td>${rich(r[2])}</td></tr>`).join('')}</tbody></table></div>`).join('');
    const exam = (s.exam || []).map(e => `<li><i class="lv lv-${e.level === 'must' ? 'must' : 'often'}">${e.level === 'must' ? L('必考', 'Must') : L('常考', 'Often')}</i>
      <div class="ex-b"><p class="ex-en">${rich(e.en || e.zh)}</p>${e.en && e.zh ? `<p class="ex-zh">${esc(e.zh)}</p>` : ''}</div>${pg(e.page)}</li>`).join('');
    return (print ? '' : legend())
      + (s.tldr ? `<div class="tldr"><span class="tldr-k">TL;DR</span><p>${rich(s.tldr)}</p></div>` : '')
      + (print ? '<div class="flow-cols">' : '')
      + (secs ? `<div class="sheet">${secs}</div>` : '')
      + sec(L('易混对比', 'Easily confused'), 'Compare', cmp && `<div class="cmps2">${cmp}</div>`, 'sec-cmp')
      + sec(L('考点清单', 'Exam checklist'), 'Exam focus', exam && `<ol class="exam2">${exam}</ol>`, 'sec-exam')
      + (print ? '</div>' : '');
  }
  return { head, intro, summary, legend };
}

export { rich, n2, guideKit };
