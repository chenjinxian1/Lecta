// 填空题：判分、显示
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fillAnswers, fillBlanks, gradeFill, isFill } from '../../kejian/web/app/components/quiz-fill.js';

test('大小写、空格、连字符、单复数、冠词不影响；空白和错的不算', () => {
  const q = { blanks: ['Fork-Join', 'pthread_create', 'cache line', 'N-1|N minus 1'] };
  assert.deepEqual(gradeFill(q, ['fork join', 'pthread_create()', 'a cache lines', 'n − 1']), [true, true, true, true]);
  assert.deepEqual(gradeFill(q, ['', 'pthread_join', ' ', 'N']), [false, false, false, false]);
  assert.ok(isFill(q)); assert.ok(!isFill({ opts: [] }));
});

test('任选的空：顺序不限，不能重复（同义词也算重复）', () => {
  const q = { blanks: ['*', '*', 'atomic'], pool: ['lock|locks', 'critical', 'mutex|mutual exclusion'] };
  assert.deepEqual(gradeFill(q, ['critical', 'Lock', 'atomic']), [true, true, true]);
  assert.deepEqual(gradeFill(q, ['mutex', 'mutual exclusion', 'x']), [true, false, false]);
  assert.deepEqual(fillAnswers(q, ['x', 'lock']), ['critical', 'lock', 'atomic']);
});

test('输入框和结果都转义，多余的下划线不动', () => {
  const q = { blanks: ['A'] };
  assert.match(fillBlanks('<p>x ____ y</p>', q, { typed: ['"><b>'] }), /<input class="fblank" data-blank="0" value="&quot;&gt;&lt;b&gt;"/);
  assert.equal(fillBlanks('___ ___', q, { typed: ['a'], done: true }), '<span class="fblank ok">a</span> ___');
  assert.equal(fillBlanks('___', q, { typed: ['<i>'], done: true }), '<span class="fblank bad"><s>&lt;i&gt;</s> <b>A</b></span>');
  assert.equal(fillBlanks('__global__', q, {}), '__global__');
});
