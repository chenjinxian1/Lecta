// 大题：认出写到的采分点、参考答案编号、算分、提示；离线时的作答规则
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { applyAnswer, mergeDraft } from '../../kejian/web/app/core/answers.js';

globalThis.document = { documentElement: {} };                      // i18n.js 一加载就写页面语言
const { hints, isEssay, markAnswer, markModel, mention, mentions, minutes, missed, score, words } = await import('../../kejian/web/app/components/essay.js');

const q = { ans: 0, frame: ['先下定义', '再比较'], points: [
  { t: 'Social loafing', zh: '社会惰化', keys: ['less effort'], marks: 2 },
  { t: 'Group cohesiveness', zh: '群体凝聚力', keys: [], marks: 3 },
  { t: 'Performance norms', zh: '绩效规范', keys: ['norm'], marks: 1.5 }] };

test('写到了哪几个采分点：不看大小写、连字符、单复数，中文也认', () => {
  assert.equal(mention(q.points[0], 'People put in LESS  effort in groups').key, 'LESS  effort');
  assert.ok(mention(q.points[1], 'high group-cohesiveness helps'));
  assert.ok(mention(q.points[2], 'The norms are high'));
  assert.equal(mention(q.points[2], '要看绩效规范').key, '绩效规范');
  assert.equal(mention(q.points[2], 'It is a normal day'), null);
  assert.deepEqual(mentions(q, '').map(Boolean), [false, false, false]);
});

test('划出来的答案：内容转义，换行保留', () => {
  const text = '<b>x</b>\nless effort';
  const h = markAnswer(text, mentions(q, text));
  assert.equal(h, '&lt;b&gt;x&lt;/b&gt;<br><mark data-pt="0">less effort</mark>');
});

test('参考答案里的 [1] 变成编号按钮，超出范围的不显示', () => {
  const h = markModel('First. [1] Then <i>. [2, 9]\n\nEnd.', 3);
  assert.equal((h.match(/class="ref"/g) || []).length, 2);
  assert.match(h, /data-pt="1"/);
  assert.ok(h.includes('&lt;i&gt;') && !h.includes('[2'));
  assert.equal((h.match(/<p>/g) || []).length, 2);
});

test('算分、漏点、字数、提示、时间', () => {
  assert.ok(isEssay(q) && !isEssay({ opts: ['a'] }) && !isEssay({ points: [] }));
  assert.deepEqual(score(q, new Set([0, 2])), { got: 3.5, all: 6.5 });
  assert.equal(score({ points: [{ t: 'x' }] }, new Set()), null);
  assert.deepEqual(missed(q, [1]), [0, 2]);
  assert.deepEqual(missed(q, null), []);
  assert.equal(words("The group's norm 很高"), 5);
  assert.equal(hints(q).length, 4);
  assert.equal(minutes({ marks: 10, points: [] }), 15);
});

test('没交上去的作答：重做保留上一次，改自评不算又做一次', () => {
  const r = { tries: 0, wrong: 0 };
  applyAnswer(r, { text: 'draft', hit: [0] }, true, q);
  assert.deepEqual(r, { tries: 0, wrong: 0, text: 'draft', hit: [0] });
  applyAnswer(r, { a: 1, text: 'mine', hit: [0, 1] }, false, q);
  assert.deepEqual([r.a, r.tries, r.wrong, r.text], [1, 1, 1, 'mine']);
  applyAnswer(r, { a: 0, amend: true }, false, q);
  assert.deepEqual([r.a, r.tries, r.wrong], [0, 1, 0]);
  applyAnswer(r, { a: null }, false, q);
  assert.deepEqual(r, { tries: 1, wrong: 0, prev: { text: 'mine', hit: [0, 1] } });
  const c = applyAnswer({ tries: 0, wrong: 0 }, { a: 2 }, false, { ans: 1 });      // 选择题和以前一样
  assert.deepEqual(c, { tries: 1, wrong: 1, a: 2 });
});

test('草稿只留最新的一份，重做之后的另算', () => {
  const D = 'quizzes/z/draft', A = 'quizzes/z/answer', d = (at, json) => ({ path: D, at, json });
  const one = mergeDraft([d(1, { n: 1, text: 'a', hit: [0] }), d(2, { n: 2, text: 'b' })], d(3, { n: 1, text: 'aa' }));
  assert.deepEqual([one.list.map(x => x.json.n), one.item.json], [[2], { n: 1, text: 'aa', hit: [0] }]);
  const two = mergeDraft([d(1, { n: 1, text: 'a' }), { path: A, at: 2, json: { n: 1, a: null } }], d(3, { n: 1, text: 'new' }));
  assert.deepEqual([two.list.length, two.item.json], [2, { n: 1, text: 'new' }]);
});
