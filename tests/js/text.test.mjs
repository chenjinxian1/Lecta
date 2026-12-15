// 前端纯函数的单元测试：node --test tests/js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import { esc, pad3 } from '../../kejian/web/app/core/util.js';
import { md, tex } from '../../kejian/web/app/components/text.js';
import { CHATS, chatLinks } from '../../kejian/web/app/components/webchat.js';

globalThis.katex = createRequire(import.meta.url)('../../kejian/web/vendor/katex/katex.min.js');

test('esc 转义 HTML 特殊字符', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(0), '0');
});

test('pad3 补零', () => {
  assert.equal(pad3(7), '007');
  assert.equal(pad3(123), '123');
});

test('md：段落、加粗、行内代码、换行', () => {
  assert.equal(md('a **b** `c`\nd\n\ne'), '<p>a <b>b</b> <code>c</code><br>d</p><p>e</p>');
  assert.equal(md(''), '<p></p>');
});

test('md：先转义再加格式，脚本标签不会被执行', () => {
  const out = md('<script>alert(1)</script> **x**');
  assert.ok(!out.includes('<script>'));
  assert.ok(out.includes('&lt;script&gt;'));
  assert.ok(out.includes('<b>x</b>'));
});

test('md：图表引用变成可点链接', () => {
  assert.match(md('见 Figure 3 和表 2'), /data-fig="3" data-kind="figure">Figure 3<\/a>.*data-fig="2" data-kind="table">表 2<\/a>/);
});

const shown = html => html.replace(/<annotation[\s\S]*?<\/annotation>/g, '');      // KaTeX 会附上 LaTeX 原文，检查排版结果时去掉

test('tex：交给 KaTeX 排版，独立公式另起一行', () => {
  assert.match(tex('\\frac{a}{b}'), /class="mfrac"/);
  assert.match(tex('\\mathcal{L}_{\\text{rgb}}'), /<mi mathvariant="script">/);
  assert.ok(!tex('x').includes('katex-display') && tex('x', true).includes('katex-display'));
});

test('tex：写错的 LaTeX 显示原文，不报错', () => {
  for (const bad of ['\\frac{a', '{{{', '\\nosuchcommand{x}']) assert.match(tex(bad), /^<code class="tex-raw"/);
  assert.ok(tex('\\frac{<b>').includes('&lt;b&gt;'));
});

test('md：行内公式、独立公式、代码和金额', () => {
  assert.match(md('其中 $\\alpha_i$ 是权重'), /其中 <span class="katex">.*<\/span> 是权重/s);
  assert.match(md('$$a=b$$'), /katex-display/);
  assert.match(md('\\(a\\) 和 \\[b\\]'), /class="katex".*katex-display/s);
  assert.equal(md('花了 $5 到 $10'), '<p>花了 $5 到 $10</p>');
  assert.equal(md('`$x$`'), '<p><code>$x$</code></p>');
  assert.equal(md('共 $125$ 个，占 $84.0\\%$'), '<p>共 125 个，占 84.0%</p>');       // 单独的数字和正文同一个字体
  assert.match(md('越界时 $x=1$，'), /<span class="nb"><span class="katex">.*<\/span>，<\/span>/s);   // 逗号不掉到下一行
});

test('md：列表', () => {
  assert.equal(md('- a\n- b'), '<ul><li>a</li><li>b</li></ul>');
  assert.equal(md('1. a\n2. b'), '<ol><li>a</li><li>b</li></ol>');
  assert.equal(md('1. 只有一条'), '<p>1. 只有一条</p>');
});

test('论文讲解：三层结构，公式跟在文字后面', async () => {
  const { explainKit } = await import('../../kejian/web/app/components/explain-html.js');
  const kit = explainKit({ L: a => a, ask: id => `[ask ${id}]`, notes: id => `[note ${id}]`, fig: id => `[fig ${id}]` });
  const b = { id: 'b1', h: '核心', p: [1], key: '一句结论', body: [{ t: '先看 $x$' }, { id: 'f1', eq: 'a=b,\\quad c=d', say: '意思', where: [{ s: 'a', d: '甲' }] }, { steps: ['一', '二'] }, { eg: '例子' },
    { cmp: { cols: ['', 'A'], rows: [['快', '是']] } }, { id: 'g2', fig: '2', t: '看左边' }], deep: [{ k: 'doubt', q: '真的吗', a: '不一定' }] };
  const h = kit.block(b, 0);
  const at = ['一句结论', '先看', 'data-b="f1"', '意思', '甲', 'sx-steps', '举个例子', 'sx-cmp', '[fig 2]', '站得住吗'].map(x => h.indexOf(x));
  assert.ok(at.every((x, i) => x > (at[i - 1] ?? -1)), String(at));
  assert.equal((h.match(/katex-display/g) || []).length, 2);                       // \quad 隔开的两个式子分成两段，窄屏各占一行
  assert.equal((kit.eq({ id: 'f', eq: '\\left( a \\quad b \\right)' }).match(/katex-display/g) || []).length, 1);
  assert.match(h, /\[ask f1\].*\[note f1\].*\[note g2\].*\[note b1\]/s);
  assert.ok(!h.includes('<details open'));
  assert.ok(kit.layered({ blocks: [b] }) && !kit.layered({ blocks: [{ id: 'b1', h: '', p: [], t: '旧讲解' }] }));
  assert.match(kit.block({ id: 'b1', h: '', p: [], t: '旧讲解' }, 0), /旧讲解/);
  assert.deepEqual(kit.spots({ blocks: [b], formulas: [{ id: 'f2', tex: 'z' }] }).map(x => [x.id, x.name]), [['b1', '1. 核心'], ['f1', '公式 1'], ['g2', '图 2'], ['f2', '公式 2']]);
  assert.ok(!shown(kit.block({ ...b, key: '<img onerror=1>' }, 0)).includes('<img'));
});

test('chatLinks：每个网页版 AI 一个链接，当前选中的高亮', () => {
  const html = chatLinks('Claude');
  assert.equal((html.match(/<a /g) || []).length, CHATS.length);
  assert.match(html, /data-chat="Claude" class="on"/);
  assert.match(html, /rel="noopener"/);
});

test('总结渲染：颜色标记、代码里的符号不变、打印版没有按钮', async () => {
  const { guideKit, rich } = await import('../../kejian/web/app/components/guide-html.js');
  assert.equal(rich('[[term]] `a == b` ==x=='), '<b class="m-term">term</b> <code class="m-code">a == b</code> <mark class="m-key">x</mark>');
  assert.equal(rich('<i>'), '&lt;i&gt;');
  const g = { summary: { tldr: 't', sections: [{ en: 'S', zh: '节', pages: [1, 3], groups: [{ h: 'h', points: [{ term: 'T', zh: '', text: 'x', mark: 'exam' }] }] }], compare: [], exam: [{ en: 'E', zh: '', page: 2, level: 'must' }] } };
  const L = a => a;
  assert.match(guideKit({ L }).summary(g), /<button class="pg" data-go="1"/);
  const p = guideKit({ L, print: true }).summary(g);
  assert.ok(!p.includes('<button') && p.includes('第 1–3 页') && p.includes('flow-cols'));
});
