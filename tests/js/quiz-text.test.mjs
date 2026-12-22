// 题目里的代码块、行内代码、解析分段
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { optionReasons, quizInline, quizLine, quizStem, quizText } from '../../kejian/web/app/components/quiz-text.js';

test('代码块保留缩进和换行，内容转义', () => {
  const h = quizText('What?\n```c\nif (a < b)\n    x++;\n```\nEnd');
  assert.match(h, /^<p>What\?<\/p><pre class="qcode"><code>/);
  assert.match(h, /\(a &lt; b\)\n {4}x\+\+;<\/code><\/pre><p>End<\/p>$/);
  assert.ok(!quizText('```html\n<img onerror=1>\n```').includes('<img'));
});

test('着色不破坏文字；text 不着色', () => {
  const strip = h => h.replace(/<[^>]+>/g, '');
  const src = '#pragma omp parallel if(n > 1)\nprintf("a // b"); /* for */ // x';
  assert.equal(strip(quizText('```c\n' + src + '\n```')), src.replace('>', '&gt;').replaceAll('"', '&quot;'));
  assert.ok(!quizText('```text\nfor 1\n```').includes('<i'));
  assert.match(quizText('```bash\nls / # list\n```'), /<i class="c"># list<\/i>/);
});

test('没写结尾的代码块也不吞掉后面的内容', () => {
  assert.match(quizText('a\n```c\nx = 1;'), /<pre class="qcode"><code>x = <i class="n">1<\/i>;<\/code><\/pre>$/);
});

test('解析：小标题、选项列表、分段；旧写法（标题后直接跟文字）也行', () => {
  const h = quizText('【考点】锁\n【其他选项】\n- A：用 `x` 错\n- C：错\n【记忆】记住');
  assert.equal(h, '<h3>考点</h3><p>锁</p><h3>其他选项</h3><ul><li class="by-opt"><b class="k">A</b><span>用 <code class="nb">x</code> 错</span></li><li class="by-opt"><b class="k">C</b><span>错</span></li></ul><h3>记忆</h3><p>记住</p>');
  assert.equal(quizText('plain <b>'), '<p>plain &lt;b&gt;</p>');
});

test('中英题干末尾代码相同时只显示一次', () => {
  const c = '\n```c\nx;\n```';
  const s = quizStem('Q' + c, '问' + c);
  assert.deepEqual([s.en, s.zh], ['<p>Q</p>', '<p>问</p>']);
  assert.match(s.code, /<pre/);
  assert.equal(quizStem('Q' + c, '').code, '');
  assert.match(quizStem('Q' + c, '').en, /<pre/);
  assert.match(quizStem('Q' + c, '问\n```c\ny;\n```').zh, /y;/);
});

test('单行文字去掉代码块和反引号', () => {
  assert.equal(quizLine('Use `a`?\n```c\nx;\n```'), 'Use a? …');
  assert.equal(quizInline('`a<b` & c'), '<code class="nb">a&lt;b</code> &amp; c');
});

test('每个选项的理由单独拿出来，剩下的解析不留空标题', () => {
  const s = '【考点】\nsend 模式\n【其他选项】\n- A：要握手\n- C: 不缓冲\n【记忆】\nB = buffer';
  assert.deepEqual(optionReasons(s, 4), { by: { 0: '要握手', 2: '不缓冲' }, rest: '【考点】\nsend 模式\n【记忆】\nB = buffer' });
  assert.deepEqual(optionReasons('Above P* there is a surplus.\n- A: That is below P*.', 4), { by: { 0: 'That is below P*.' }, rest: 'Above P* there is a surplus.' });
  const code = '```text\n- A：图里的一行\n```';
  assert.deepEqual(optionReasons(code, 4), { by: {}, rest: code });
  assert.deepEqual(optionReasons(undefined), { by: {}, rest: '' });
});
