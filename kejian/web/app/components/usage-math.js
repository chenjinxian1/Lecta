/* 用量页的计算：金额和 token 怎么写、坐标轴刻度、分组、累计、谁是什么颜色、换个模型要多少钱。不碰页面，node 里能测。
   后台给的 cells 是最细的一层（时间 × 模型 × 用途 × 内容），页面上的每个数字、每根柱子、每行表都从同一份 cells 加出来，所以不会互相对不上 */
import { LANG } from '../core/i18n.js';

const WHOLE = ['JPY', 'KRW', 'IDR'];
const write = (v, cur, lo, hi = lo) => new Intl.NumberFormat(LANG === 'en' ? 'en-US' : 'zh-CN', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: lo, maximumFractionDigits: hi }).format(v);
/* 账本是美元；rate 是 1 美元等于多少。越小的数留越多位，免得几分钱以下的都显示成 0 */
function money(usd, cur = 'USD', rate = 1) {
  const v = usd * rate, a = Math.abs(v), whole = WHOLE.includes(cur);
  return write(v, cur, a === 0 ? (whole ? 0 : 2) : a >= 1000 ? 0 : a >= 1 ? (whole ? 0 : 2) : a >= .1 ? 2 : a >= .01 ? 3 : a >= .0001 ? 4 : 6);
}
/* 同一列的钱用一样多的小数位，竖着才比得出大小。位数按这一列最大的数定；小到显示不出来的写 <0.01 */
function moneyColumn(all, cur = 'USD', rate = 1) {
  const top = Math.max(0, ...all.map(v => Math.abs(v * rate))), d = WHOLE.includes(cur) ? (top >= 10 ? 0 : 1) : top >= 1 ? 2 : top >= .1 ? 3 : 4, least = 10 ** -d;
  return usd => { const v = usd * rate; return v && Math.abs(v) < least / 2 ? '<' + write(least, cur, d) : write(v, cur, d); };
}
/* 坐标轴上的钱：位数按一格是多少定，每个刻度一样多。值已经换算过 */
function axisMoney(v, step, cur = 'USD') {
  let d = 0; while (d < 6 && Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) > 1e-6) d++;
  return write(v, cur, d === 1 && !WHOLE.includes(cur) ? 2 : d);
}
/* 单价：去掉多余的 0，$0.10 写成 $0.1 会看着像少了一位，所以至少两位 */
function rateText(usd, cur = 'USD', rate = 1) {
  const v = usd * rate, d = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= .1 || !v ? 2 : 4;
  return write(v, cur, Math.min(d, 2), Math.max(d, 3));
}
function short(n) {
  for (const [k, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (n >= k * .9995) { const v = n / k; return (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.0+$|(\.\d*?)0+$/, '$1') + u; }
  return String(Math.round(n));
}
const full = n => Math.round(n).toLocaleString('en-US');
const total = x => x.in + x.cached + x.written + x.out;
const input = x => x.in + x.cached + x.written;
const hit = x => (input(x) ? x.cached / input(x) : null);

/* 纵轴：最高的柱子上面留一点，刻度是整齐的数 */
function scale(max, whole = false) {
  if (!(max > 0)) return { top: 1, ticks: [0, 1] };
  let step = 10 ** Math.floor(Math.log10(max / 4));
  for (const m of [1, 2, 2.5, 5, 10]) if (max / (step * m) <= 4.0001) { step *= m; break; }
  if (whole) step = Math.max(1, Math.ceil(step));
  const n = Math.ceil(max / step - 1e-9);
  return { top: step * n, ticks: Array.from({ length: n + 1 }, (_, i) => step * i) };
}

/* 按“计费项”看：把一格拆成输入、读缓存、写缓存、输出四份（分不开的单独一份）。次数拆不开，不算 */
const PART = ['in', 'cached', 'written', 'out'];
const byPart = cells => cells.flatMap(c => c.c.map((usd, j) => ({ t: c.t, part: PART[j] || 'rest', in: 0, cached: 0, written: 0, out: 0, req: 0, none: 0, est: 0, saved: 0, ...(PART[j] ? { [PART[j]]: c[PART[j]] } : {}), usd })).filter(x => x.usd || total(x)));

const SUM = ['req', 'in', 'cached', 'written', 'out', 'usd', 'none', 'est', 'saved'];
function sum(cells) {
  const out = Object.fromEntries(SUM.map(k => [k, 0]));
  for (const c of cells) for (const k of SUM) out[k] += c[k];
  return out;
}
/* → Map(id → 加起来的一份) */
function group(cells, by) {
  const box = new Map();
  for (const c of cells) { if (!box.has(c[by])) box.set(c[by], []); box.get(c[by]).push(c); }
  return new Map([...box].map(([id, list]) => [id, sum(list)]));
}
const keep = (cells, only) => cells.filter(c => Object.entries(only).every(([k, v]) => c[k] === v));

/* 颜色跟着模型（或用途、内容）走：按 order 发颜色，和这段时间谁多谁少无关。超过 most 种的并成“其他” */
const OTHER = '~other';
function series(cells, by, order, most = 7) {
  const has = new Set(cells.map(c => c[by])), slot = new Map();
  order.forEach((id, i) => { if (i < most) slot.set(id, i + 1); });
  const list = order.filter(id => has.has(id) && slot.has(id)).map(id => ({ id, slot: slot.get(id) }));
  if ([...has].some(id => !slot.has(id))) list.push({ id: OTHER, slot: 0 });
  return { list, of: id => (slot.has(id) ? id : OTHER), slot: id => slot.get(id) || 0 };
}
/* 每个系列在每一格的量：[[…], …]，没有用量的日子是 0 */
function columns(cells, ticks, s, by, value) {
  const at = new Map(ticks.map((t, i) => [t, i])), row = new Map(s.list.map((x, i) => [x.id, i])), out = s.list.map(() => ticks.map(() => 0));
  for (const c of cells) { const i = at.get(c.t); if (i != null) out[row.get(s.of(c[by]))][i] += value(c); }
  return out;
}
/* 一格格往上加；upto 之后的还没发生，留空 */
function pile(cells, ticks, value, upto = ticks.length - 1) {
  const at = new Map(ticks.map((t, i) => [t, i])), out = ticks.map(() => 0);
  for (const c of cells) if (at.has(c.t)) out[at.get(c.t)] += value(c);
  let a = 0;
  return out.map((v, i) => { a += v; return i <= upto ? a : null; });
}

/* 同样的 token 按另一个模型的标准单价要多少美元。没写缓存价的按普通输入算 */
function sameTokens(use, row) {
  return (use.in * row.in + use.cached * (row.cached ?? row.in) + use.written * (row.written ?? row.in) + use.out * row.out) / 1e6;
}
/* 比原来多或少了多少：{ up, text }。原来是 0 就没法比 */
function delta(now, before) {
  if (!before) return null;
  const p = (now - before) / before * 100;
  return { up: Math.abs(p) < .5 ? 0 : Math.sign(p), text: Math.abs(p) < .5 ? '0%' : p >= 900 ? `${Math.round(now / before)}×` : `${Math.abs(p).toFixed(0)}%` };
}

export { OTHER, axisMoney, byPart, columns, delta, full, group, hit, input, keep, money, moneyColumn, pile, rateText, sameTokens, scale, series, short, sum, total };
