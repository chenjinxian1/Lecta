/* 用量页的计算 */
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.document = { documentElement: {} };                      // i18n.js 一加载就写页面语言
const { OTHER, axisMoney, byPart, columns, delta, group, hit, keep, money, moneyColumn, pile, rateText, sameTokens, scale, series, short, sum } = await import('../../kejian/web/app/components/usage-math.js');

test('金额：越小留越多位，不会把花了的钱显示成 0', () => {
  assert.deepEqual([0, .0000042, .00042, .0211, .21, 3.5, 1234.5].map(v => money(v).replace(/^US/, '')), ['$0.00', '$0.000004', '$0.0004', '$0.021', '$0.21', '$3.50', '$1,235']);
  assert.match(money(1, 'MYR', 4.2), /RM\s?4\.20/);
  assert.match(money(2, 'JPY', 150), /300$/);
  assert.deepEqual([2, .1, .075, .003, 1.147, 0].map(v => rateText(v).replace(/^US/, '')), ['$2.00', '$0.10', '$0.075', '$0.003', '$1.147', '$0.00']);
});
test('token 简写', () => assert.deepEqual([0, 950, 1000, 12340, 999600, 1.5e6, 2e9].map(short), ['0', '950', '1K', '12.3K', '1M', '1.5M', '2B']));
test('纵轴：刻度整齐，盖得住最高的柱子', () => {
  for (const m of [.0003, .013, .7, 1, 3, 97, 4096, 1.2e7]) { const { top, ticks } = scale(m); assert.ok(top >= m && top < m * 2 && ticks.length >= 3 && ticks.length <= 6, `${m}: ${ticks}`); }
  assert.deepEqual(scale(3, true).ticks, [0, 1, 2, 3]);
  assert.deepEqual(scale(0).ticks, [0, 1]);
});
test('颜色跟着模型走；太多的并成“其他”，加起来不变', () => {
  const order = Array.from({ length: 9 }, (_, i) => 'm' + i), cells = order.map((m, i) => ({ t: i % 2 ? 'a' : 'b', model: m, usd: i + 1 }));
  const s = series(cells, 'model', order);
  assert.equal(s.list.length, 8); assert.deepEqual(s.list.at(-1), { id: OTHER, slot: 0 });
  assert.deepEqual(series(cells.slice(3, 5), 'model', order).list, [{ id: 'm3', slot: 4 }, { id: 'm4', slot: 5 }]);
  const cols = columns(cells, ['a', 'b', 'c'], s, 'model', c => c.usd);
  assert.deepEqual(['a', 'b', 'c'].map((_, i) => cols.reduce((n, c) => n + c[i], 0)), [20, 25, 0]); assert.deepEqual(cols.at(-1), [8, 9, 0]);
});
test('同样的 token 换个模型', () => {
  const use = { in: 1e6, cached: 2e6, written: 1e6, out: 1e5 };
  assert.equal(sameTokens(use, { in: 2, out: 10, cached: .1, written: 2.5 }), 2 + .2 + 2.5 + 1);
  assert.equal(sameTokens(use, { in: 1, out: 1 }), 4.1);
});
test('和上一段比', () => {
  assert.equal(delta(5, 0), null); assert.deepEqual(delta(15, 10), { up: 1, text: '50%' }); assert.deepEqual(delta(5, 10), { up: -1, text: '50%' });
  assert.deepEqual(delta(1001, 1000), { up: 0, text: '0%' }); assert.deepEqual(delta(200, 10), { up: 1, text: '20×' });
});
test('同一列、同一根轴的钱小数位一样多', () => {
  const us = t => t.replace(/US/, ''), f = moneyColumn([3.5, .02]), g = moneyColumn([.02, .00001]);
  assert.deepEqual([3.5, .02, .001, 0].map(f).map(us), ['$3.50', '$0.02', '<$0.01', '$0.00']);
  assert.deepEqual([.02, .00001].map(g).map(us), ['$0.0200', '<$0.0001']);
  assert.deepEqual([0, .05, .1].map(v => us(axisMoney(v, .05))), ['$0.00', '$0.05', '$0.10']);
  assert.deepEqual([0, 10].map(v => us(axisMoney(v, 10))), ['$0', '$10']); assert.equal(us(axisMoney(.0025, .0025)), '$0.0025');
});
const cell = (t, model, usd, c, more) => ({ t, model, what: 'ask', item: 'd', req: 1, in: 10, cached: 30, written: 0, out: 5, usd, none: 0, est: 0, saved: 0, c, ...more });
test('按模型、按计费项、累计：怎么分，加起来都一样', () => {
  const cells = [cell('a', 'x', 6, [1, 2, 0, 3, 0]), cell('b', 'y', 4, [0, 0, 0, 0, 4]), cell('b', 'x', 1, [1, 0, 0, 0, 0])], n = sum(cells), parts = byPart(cells);
  assert.equal(n.usd, 11); assert.equal(n.req, 3); assert.equal(hit(n), .75); assert.equal(hit(sum([])), null);
  assert.deepEqual([...group(cells, 'model')].map(([k, v]) => [k, v.usd]), [['x', 7], ['y', 4]]);
  assert.equal(sum(parts).usd, 11); assert.equal(sum(parts).cached, 90); assert.equal(group(parts, 'part').get('rest').usd, 4);
  assert.deepEqual(pile(cells, ['a', 'b', 'c', 'd'], c => c.usd, 2), [6, 11, 11, null]);
  assert.equal(sum(keep(cells, { model: 'x' })).usd, 7); assert.equal(keep(cells, {}).length, 3);
});
