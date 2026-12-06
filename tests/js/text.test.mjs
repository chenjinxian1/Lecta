// 前端纯函数的单元测试：node --test tests/js
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { esc, pad3 } from '../../kejian/web/app/core/util.js';
import { md, tex } from '../../kejian/web/app/components/text.js';
import { CHATS, chatLinks } from '../../kejian/web/app/components/webchat.js';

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

test('tex：希腊字母、上下标、分式、粗体', () => {
  assert.equal(tex('\\alpha_i^2'), 'α<sub>i</sub><sup>2</sup>');   // 单个字符的上下标不加斜体
  assert.equal(tex('\\frac{a}{b}'), '<span class="tfrac"><span><i>a</i></span><span><i>b</i></span></span>');
  assert.equal(tex('\\mathbf{x}'), '<b><i>x</i></b>');
  assert.equal(tex('\\mathbb{R}'), 'ℝ');
});

test('tex：不认识的命令原样保留，特殊字符转义', () => {
  assert.equal(tex('\\foo'), '\\foo');
  assert.equal(tex('1<2'), '1&lt;2');
  assert.equal(tex('\\left( x \\right)'), '( <i>x</i> )');
});

test('tex：括号不配对时不抛错', () => {
  assert.doesNotThrow(() => tex('\\frac{a'));
  assert.equal(typeof tex('{{{'), 'string');
});

test('chatLinks：每个网页版 AI 一个链接，当前选中的高亮', () => {
  const html = chatLinks('Claude');
  assert.equal((html.match(/<a /g) || []).length, CHATS.length);
  assert.match(html, /data-chat="Claude" class="on"/);
  assert.match(html, /rel="noopener"/);
});
