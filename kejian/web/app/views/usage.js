/* 用量与费用（#/usage）。总览是一整块面板：上面的数字是图的开关，“按什么分”同时管图和表，点一行就只看它，点柱子看那天的请求。
   数字都来自自己的账本（kejian/usage.py），价格来自各家官网（kejian/prices.py） */
import { plot } from '../components/plot.js';
import { OTHER, axisMoney, byPart, columns, delta, full, group, hit, input, keep, money, moneyColumn, pile, rateText, sameTokens, series, short, sum, total } from '../components/usage-math.js';
import { api, toast } from '../core/api.js';
import { L, LANG } from '../core/i18n.js';
import { arrive, replaceHash, setCleanup } from '../core/nav.js';
import { APP } from '../core/prefs.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { isPhone } from '../features/phone-ui.js';
import { pageBar, wireBar } from '../shell.js';

const RANGES = () => [['today', L('今天', 'Today'), L('昨天同一时间', 'this time yesterday')], ['7d', L('最近 7 天', 'Last 7 days'), L('前 7 天', 'the 7 days before')], ['30d', L('最近 30 天', 'Last 30 days'), L('前 30 天', 'the 30 days before')], ['month', L('本月', 'This month'), L('上月同期', 'the same days last month')], ['last', L('上月', 'Last month'), L('再前一个月', 'the month before')], ['all', L('全部', 'All time'), '']];
const TABS = () => [['', L('总览', 'Overview')], ['log', L('请求记录', 'Requests')], ['prices', L('模型价格', 'Model prices')]];
const BY = () => [['model', L('模型', 'Model')], ['what', L('用途', 'Purpose')], ['item', L('内容', 'Material')], ['part', L('计费项', 'Billed item')]];
const WHAT = () => ({ ask: L('问答', 'Questions'), notes: L('写讲解', 'Slide notes'), quiz: L('出题', 'Quizzes'), section: L('论文讲解', 'Paper sections'), guide: L('导读和总结', 'Overviews'), words: L('提取单词', 'Word lists'), paper: L('论文解读', 'Paper overviews'), planner: L('课程计划', 'Course planner'), test: L('测试连接', 'Connection tests'), other: L('其他', 'Other') });
const PARTS = () => ({ in: L('输入', 'Input'), cached: L('读缓存', 'Cache read'), written: L('写缓存', 'Cache write'), out: L('输出', 'Output'), rest: L('没有细分', 'Not split') });
const CUR = () => [['USD', L('美元', 'US dollar')], ['CNY', L('人民币', 'Chinese yuan')], ['MYR', L('林吉特', 'Malaysian ringgit')], ['EUR', L('欧元', 'Euro')], ['GBP', L('英镑', 'British pound')], ['JPY', L('日元', 'Japanese yen')], ['HKD', L('港币', 'Hong Kong dollar')], ['SGD', L('新加坡元', 'Singapore dollar')],
  ['KRW', L('韩元', 'Korean won')], ['INR', L('印度卢比', 'Indian rupee')], ['IDR', L('印尼盾', 'Indonesian rupiah')], ['THB', L('泰铢', 'Thai baht')], ['AUD', L('澳元', 'Australian dollar')], ['CAD', L('加元', 'Canadian dollar')]];
const loc = () => (LANG === 'en' ? 'en-GB' : 'zh-CN');
const day = (t, o) => new Date(t).toLocaleDateString(loc(), o);
const when = t => new Date(t * 1000).toLocaleString(loc(), { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
/* 横轴上的一格：{ name 完整的名字, short 刻度上的字 } */
function tick(t, step) {
  if (step === 'hour') return { name: `${t}–${t.slice(0, 2)}:59`, short: t };
  const [y, m, d] = t.split('-').map(Number), x = new Date(y, m - 1, d || 1);
  return step === 'month' ? { name: day(x, { year: 'numeric', month: 'long' }), short: day(x, { month: 'short' }) } : { name: day(x, { month: 'long', day: 'numeric', weekday: 'short' }), short: LANG === 'en' ? day(x, { month: 'short', day: 'numeric' }) : `${m}/${d}` };
}
const options = (list, cur) => list.map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${l}</option>`).join('');
const tabs = (key, list, cur, label, off = () => false) => `<div class="us-tabs" role="group" aria-label="${esc(label)}">${list.map(([k, l]) => `<button type="button" data-${key}="${k}" aria-pressed="${k === cur}" ${off(k) ? 'disabled' : ''}>${esc(l)}</button>`).join('')}</div>`;
const moved = d => (d ? `<span class="us-d">${d.up ? `<svg viewBox="0 0 8 8" aria-hidden="true"><path d="${d.up > 0 ? 'M4 1 8 7H0Z' : 'M4 7 0 1H8Z'}"/></svg><span class="sr-only">${d.up > 0 ? L('多', 'up') : L('少', 'down')}</span>` : ''}${d.text}</span>` : '');

let LAST = null;                                          // 上次看到的数字：再打开、切语言时先画它，不闪一下空白
async function showUsage(q) {
  document.body.classList.remove('reading');
  document.title = L('用量与费用', 'Usage and cost') + ' · ' + APP();
  const here = arrive(), known = (list, v, or) => (list.some(([k]) => k === v) ? v : or);
  const S = { tab: known(TABS(), q.get('v') || '', ''), range: known(RANGES(), q.get('r'), store.get('usage.range', '')), pay: '', val: store.get('usage.val', 'usd'), by: known(BY(), store.get('usage.by', 'model'), 'model'), pile: store.get('usage.pile', false), only: {}, at: '', all: false, src: '', find: '', every: false };
  let D = null, P = null, timer = 0, asked = 0;
  $('#app').innerHTML = pageBar(isPhone() ? 'me' : 'usage') + `<main class="lib usage"><header class="us-head"><h1>${L('用量与费用', 'Usage and cost')}</h1><div class="us-set" id="usSet"></div></header><nav class="us-tabs" id="usTabs" aria-label="${L('用量与费用', 'Usage and cost')}"></nav><div id="usBody"></div></main>`;
  wireBar();
  setCleanup(() => clearTimeout(timer));

  const rate = () => P.fx?.rates?.[D.prefs.cur] || 1, cur = () => (P.fx?.rates?.[D.prefs.cur] ? D.prefs.cur : 'USD');
  const $$$ = usd => money(usd, cur(), rate()), per = usd => rateText(usd, cur(), rate());
  const provider = id => P.sources.find(s => s.id === id)?.name || { local: L('本机', 'On this computer'), other: L('其他接口', 'Other endpoint') }[id] || id || '';
  const name = (by, id) => (id === OTHER ? L('其他', 'Other') : by === 'what' ? WHAT()[id] || id : by === 'part' ? PARTS()[id] : by === 'item' ? (id ? D.items[id]?.title || L('已删除的内容', 'Deleted item') : L('不属于某份内容', 'Not tied to any material')) : id);
  const tok = x => total(x), VAL = { usd: x => x.usd, req: x => x.req, tok };
  const none = L('这段时间没有用量', 'Nothing used in this period');

  async function load() {
    const n = ++asked, body = $('#usBody'); if (D && (S.range !== D.range || S.pay !== D.pay)) body.classList.add('wait');
    try {
      const [d, p] = await Promise.all([api(`usage?range=${S.range}&pay=${S.pay}`), api('usage/prices')]);
      if (!here() || n !== asked) return;
      D = d; P = p; S.pay = d.pay; S.range = d.range; LAST = { D, P }; paint(); if (p.busy) watch();
    } catch (e) {
      if (!here() || n !== asked) return;
      body.classList.remove('wait');
      if (!D) body.innerHTML = `<section class="us-panel"><p class="us-none">${esc(e.status === 404 ? L('重启 Lecta 后才能看用量。', 'Restart Lecta to see your usage.') : e.message)}</p></section>`; else toast(e.message);
    }
  }
  /* 价格在后台更新：隔一会儿看一次，好了就把数字换成新的 */
  function watch() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try { const p = await api('usage/prices'); if (!here()) return; if (p.busy) return watch(); await load(); } catch {}
    }, 1500);
  }
  async function pref(json) {
    try { await api('usage/prefs', { method: 'PUT', json }); } catch (e) { toast(e.message); return false; }
    if (here()) await load();
    return true;
  }
  const address = () => replaceHash('#/usage?' + new URLSearchParams({ ...(S.tab && { v: S.tab }), r: S.range }));

  // ---------------------------------------------------------------- 外框
  const any = () => D.pays.api + D.pays.sub > 0;
  function paint() {
    const same = new Date(D.from * 1000).toDateString() === new Date((D.to - 1) * 1000).toDateString(), o = { month: 'short', day: 'numeric' };
    $('#usSet').innerHTML = (any() ? `<span>${day(D.from * 1000, o)}${same ? '' : ` – ${day((D.to - 1) * 1000, o)}`}</span>${D.pays.api && D.pays.sub ? `<select id="usPay" aria-label="${L('计费方式', 'Billing')}">${options([['api', L('按量付费', 'Pay as you go')], ['sub', L('Claude 订阅', 'Claude subscription')]], D.pay)}</select>` : ''}
      <select id="usRange" aria-label="${L('时间范围', 'Time range')}">${options(RANGES(), S.range)}</select>` : '') + `<select id="usCur" aria-label="${L('币种', 'Currency')}">${options(CUR(), cur())}</select>`;
    $('#usTabs').innerHTML = TABS().map(([k, l]) => `<button type="button" data-tab="${k}" ${k === S.tab ? 'aria-current="page"' : ''}>${l}</button>`).join('');
    $$('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; if (!S.tab) S.at = ''; address(); paint(); $(`[data-tab="${S.tab}"]`).focus(); });
    if ($('#usRange')) $('#usRange').onchange = async e => { S.range = e.target.value; S.at = ''; store.set('usage.range', S.range); address(); await load(); if (here()) $('#usRange')?.focus(); };
    if ($('#usPay')) $('#usPay').onchange = e => { S.pay = e.target.value; S.only = {}; S.at = ''; load(); };
    $('#usCur').onchange = e => pref({ cur: e.target.value });
    body();
  }
  function body() {
    $('#usBody').classList.remove('wait');
    if (S.tab === 'prices') pricesTab(); else if (!any()) empty(); else if (S.tab === 'log') logTab(); else overview();
  }
  function empty() {
    const copy = ['web', 'outline'].includes(D.using.eng);
    $('#usBody').innerHTML = `<section class="us-panel"><div class="empty"><h3>${L('还没有用量', 'No usage yet')}</h3><p>${copy
      ? L('现在的 AI 设置是自己复制到网页里生成，不经过接口，所以没有用量可记。换成 API Key 或 Claude Code 后，每次请求都会记在这里。', 'AI is set to copy and paste, which uses no API. With an API key or Claude Code, every request shows up here.')
      : L('在课件里问一个问题，或者生成一次讲解，这里就会有数字。', 'Ask about a slide or write some notes, and the numbers appear here.')}</p>${isPhone() ? '' : `<a class="btn" href="#/settings/ai">${L('AI 设置', 'AI settings')}</a>`}</div></section>`;
  }
  /* 正在只看什么：点 × 去掉 */
  const chips = () => [...Object.entries(S.only).map(([k, v]) => [k, name(k, v)]), ...(S.at ? [['at', tick(S.at, D.step).name]] : [])].map(([k, l]) => `<button type="button" class="us-chip" data-drop="${k}" aria-label="${esc(L(`不再只看 ${l}`, `Stop showing only ${l}`))}"><span>${esc(l)}</span>${icon('x')}</button>`).join('');
  const wireChips = redraw => $$('[data-drop]').forEach(b => b.onclick = () => { if (b.dataset.drop === 'at') S.at = ''; else delete S.only[b.dataset.drop]; redraw(); });

  // ---------------------------------------------------------------- 总览
  function overview() {
    const sub = D.pay === 'sub', cells = keep(D.cells, S.only), before = D.prev && keep(D.prev, S.only), n = sum(cells), b = before && sum(before), h = hit(n), hb = b && hit(b), than = RANGES().find(([k]) => k === S.range)[2];
    if (S.by === 'part' && !['usd', 'tok'].includes(S.val)) S.by = 'model';
    const vs = (now, was) => { const d = b && delta(now, was); return d ? moved(d) + L(`比${than}`, `vs ${than}`) : ''; }, avg = n.req > n.none ? n.usd / (n.req - n.none) : 0;
    const cell = (k, label, value, note) => `<button type="button" data-val="${k}" aria-pressed="${S.val === k}"><span>${label}</span><b>${value}</b><small>${note}</small></button>`;
    $('#usBody').innerHTML = `<section class="us-panel" id="usMain"><div class="us-strip ${sub ? 'four' : ''}">
        ${cell('usd', sub ? L('折合费用', 'API value') : L('花费', 'Cost'), esc($$$(n.usd)), (b?.none ? '' : vs(n.usd, b?.usd)) || (sub ? L('订阅已包含，不另扣钱', 'Covered by your subscription') : avg ? L(`平均每次 ${esc($$$(avg))}`, `${esc($$$(avg))} per request`) : ''))}
        ${cell('req', L('请求', 'Requests'), full(n.req), vs(n.req, b?.req) || (n.req ? L(`平均每次 ${short(tok(n) / n.req)} token`, `${short(tok(n) / n.req)} tokens each`) : ''))}
        ${cell('tok', L('Token', 'Tokens'), short(tok(n)), vs(tok(n), b && tok(b)) || L(`读入 ${short(input(n))}，写出 ${short(n.out)}`, `${short(input(n))} in, ${short(n.out)} out`))}
        ${cell('hit', L('缓存命中', 'Cache hits'), h == null ? '–' : `${Math.round(h * 100)}%`, n.saved > 0 ? L(`省下 ${esc($$$(n.saved))}`, `Saved ${esc($$$(n.saved))}`) : hb != null ? L(`${than} ${Math.round(hb * 100)}%`, `${Math.round(hb * 100)}% ${than}`) : '')}
        ${sub ? '' : monthCell()}</div>
      <div class="us-ctl">${tabs('by', BY(), S.by, L('按什么分', 'Group by'), k => k === 'part' && !['usd', 'tok'].includes(S.val))}${chips()}
        ${S.val === 'hit' ? '' : `<div class="right">${tabs('pile', [['', L('每天', 'Daily')], ['1', L('累计', 'Cumulative')]].map(([k, l]) => [k, k || D.step === 'day' ? l : D.step === 'hour' ? L('每小时', 'Hourly') : L('每月', 'Monthly')]), S.pile ? '1' : '', L('图的样子', 'Chart'))}</div>`}</div>
      <div class="us-plot" id="usPlot"></div>
      ${n.none ? `<p class="us-say">${L(`有 ${full(n.none)} 次请求找不到价格，没有算进花费。`, n.none === 1 ? '1 request has no price and is not in the cost.' : `${full(n.none)} requests have no price and are not in the cost.`)} <button class="us-link" data-fill>${L('填单价', 'Add a price')}</button></p>` : ''}
      ${table(cells, before, n)}</section>${foot(n)}`;
    const art = chart(cells, before, n);
    const main = $('#usMain');
    $$('[data-val]', main).forEach(x => x.onclick = () => { S.val = x.dataset.val; store.set('usage.val', S.val); overview(); $(`[data-val="${S.val}"]`).focus(); });
    $$('[data-by]', main).forEach(x => x.onclick = () => { S.by = x.dataset.by; S.all = false; store.set('usage.by', S.by); overview(); $(`[data-by="${S.by}"]`).focus(); });
    $$('[data-pile]', main).forEach(x => x.onclick = () => { S.pile = !!x.dataset.pile; store.set('usage.pile', S.pile); overview(); $(`[data-pile="${S.pile ? '1' : ''}"]`).focus(); });
    $$('tr[data-k]', main).forEach(tr => {
      tr.onpointerenter = () => art?.dim(tr.dataset.s); tr.onpointerleave = () => art?.dim('');
      const name = $('.us-name button', tr); if (!name) return;
      tr.onclick = e => { if (e.target.closest('[data-price]')) return; S.only[S.by] = tr.dataset.k; S.by = BY().map(([k]) => k).find(k => !(k in S.only) && (k !== 'part' || ['usd', 'tok'].includes(S.val))) || 'model'; S.all = false; overview(); $('[data-drop]')?.focus(); };
      name.onfocus = () => art?.dim(tr.dataset.s); name.onblur = () => art?.dim('');
    });
    wireChips(overview);
    if ($('#usAll')) $('#usAll').onclick = () => { S.all = true; overview(); };
    $$('[data-price]', main).forEach(x => x.onclick = () => priceDialog(x.dataset.price));
    if ($('[data-fill]')) $('[data-fill]').onclick = () => priceDialog(cells.find(c => c.none).model);
    if ($('#usBudget')) $('#usBudget').onclick = budgetDialog;
  }
  const limit = () => { const b = D.prefs.budget, r = P.fx?.rates || {}; return b && r[b.cur] ? b.amount / r[b.cur] : 0; };
  function monthCell() {
    const m = D.month, top = limit(), pc = v => Math.min(100, v / top * 100), guess = m.guess != null ? L(`月底约 ${esc($$$(m.guess))}`, `About ${esc($$$(m.guess))} by month end`) : '', over = top && m.usd > top, close = top && m.guess > top;
    return `<button type="button" id="usBudget"><span>${L('本月花费', 'This month')}</span><b>${esc($$$(m.usd))}${top ? ` <span class="us-of">${L('预算', 'of')} ${esc($$$(top))}</span>` : ''}</b>
      ${top ? `<i class="us-meter ${over ? 'over' : ''}">${m.guess ? `<i class="guess" style="width:${pc(m.guess)}%"></i>` : ''}<i style="width:${pc(m.usd)}%"></i></i>` : ''}
      <small class="${over || close ? 'bad' : ''}">${over ? L('已经超过预算，AI 不会自动停', 'Over budget. AI is not stopped') : close ? guess + L('，会超预算', ', over budget') : [guess, top ? '' : L('点这里设预算', 'Set a budget')].filter(Boolean).join(L('，', '. '))}</small></button>`;
  }
  /* 图：每天一根堆叠柱，或者一条往上累计的线（带上一段、预算和到月底的估计） */
  function chart(cells, before, n) {
    const el = $('#usPlot'), usd = S.val === 'usd', v = VAL[S.val], conv = usd ? rate() : 1, show = x => (usd ? money(x, cur()) : S.val === 'hit' ? `${Math.round(x * 100)}%` : S.val === 'tok' ? short(x) : full(x)), axis = usd ? (x, step) => axisMoney(x, step, cur()) : show, cols = D.ticks.map(t => tick(t, D.step));
    if (!n.req || (S.val !== 'hit' && !v(n))) { el.innerHTML = `<p class="us-none">${n.req ? L('这些请求都没有价格', 'No prices for these requests') : none}</p>`; return null; }
    const unit = $(`[data-val="${S.val}"] > span`).textContent, now = D.step === 'hour' ? new Date(D.to * 1000).getHours() : D.ticks.length - 1;
    const open = i => { S.tab = 'log'; S.at = D.ticks[i]; address(); paint(); }, help = L('用左右方向键看每一格。', 'Use the left and right arrow keys to read each point.');
    if (S.val === 'hit') {
      const by = group(cells, 't'), y = D.ticks.map(t => (by.has(t) ? hit(by.get(t)) : null));
      return plot(el, { kind: 'lines', cols, max: 1, axis: show, label: `${unit}。${help}`, series: [{ id: 'hit', name: unit, color: 'var(--accent)', values: y }], pick: i => y[i] != null && open(i),
        tip: i => (y[i] == null ? [{ name: L('没有请求', 'No requests'), value: '' }] : [{ name: unit, color: 'var(--accent)', value: show(y[i]) }, { name: L('读入', 'Tokens in'), value: short(input(by.get(D.ticks[i]))) }]) });
    }
    if (S.pile) {
      const whole = S.range === 'month' && usd && !Object.keys(S.only).length, m = D.month, more = whole ? Array.from({ length: m.days - D.ticks.length }, (_, i) => `${D.ticks[0].slice(0, 8)}${String(D.ticks.length + i + 1).padStart(2, '0')}`) : [], ts = [...D.ticks, ...more], c = ts.map(t => tick(t, D.step));
      const a = pile(cells, ts, x => v(x) * conv, now), was = before && pile(before, ts.map((_, i) => i), x => v(x) * conv, now), lines = [];
      if (was) lines.push({ id: 'was', name: RANGES().find(([k]) => k === S.range)[2], color: 'var(--s0)', thin: true, end: L('上期', 'Previous'), values: was });
      if (whole && m.guess != null && more.length) lines.push({ id: 'guess', name: L('估计', 'Estimate'), color: 'var(--accent)', dash: true, end: L('约 ', '~') + show(m.guess * conv), values: ts.map((_, i) => (i < now ? null : a[now] + (m.guess * conv - a[now]) * (i - now) / (ts.length - 1 - now))) });
      lines.push({ id: 'now', name: RANGES().find(([k]) => k === S.range)[1], color: 'var(--accent)', area: true, end: lines.some(l => l.id === 'guess') ? '' : show(a[now]), values: a });
      const top = limit() * conv, high = Math.max(a[now], (m.guess || 0) * conv);
      return plot(el, { kind: 'lines', cols: c, axis, whole: S.val === 'req', label: `${unit}，${L('累计', 'cumulative')} ${show(a[now])}。${help}`, series: lines, marks: whole && top && top < high * 2.5 ? [{ y: top, text: `${L('预算', 'Budget')} ${show(top)}` }] : [],
        tip: i => [...lines].reverse().filter(l => l.values[i] != null && (l.id !== 'guess' || i > now)).map(l => ({ name: l.name, color: l.color, value: show(l.values[i]) })) });
    }
    const facts = S.by === 'part' ? byPart(cells) : cells, s = series(facts, S.by, S.by === 'part' ? Object.keys(PARTS()) : D.order[S.by]), data = columns(facts, D.ticks, s, S.by, x => v(x) * conv);
    const list = s.list.map((x, i) => ({ id: x.id, name: name(S.by, x.id), color: `var(--s${x.slot})`, values: data[i] }));
    return plot(el, { kind: 'bars', cols, axis, whole: S.val === 'req', label: `${unit}，${L('合计', 'total')} ${show(v(n) * conv)}。${help}`, series: list, pick: i => list.some(l => l.values[i]) && open(i),
      tip: i => { const on = [...list].reverse().filter(l => l.values[i] > 0), all = on.reduce((a, l) => a + l.values[i], 0), f = usd ? moneyColumn([all], cur()) : show; return on.length ? [...on.map(l => ({ name: l.name, color: l.color, value: f(l.values[i]) })), ...(on.length > 1 ? [{ name: L('合计', 'Total'), value: f(all), strong: true }] : [])] : [{ name: L('没有请求', 'No requests'), value: '' }]; } });
  }
  /* 表：也是图例。按上面选中的数字从大到小 */
  function table(cells, before, n) {
    if (!n.req) return '';
    const part = S.by === 'part', facts = part ? byPart(cells) : cells, s = series(facts, S.by, part ? Object.keys(PARTS()) : D.order[S.by]), was = before && group(part ? byPart(before) : before, S.by), cost = moneyColumn([n.usd], cur(), rate());
    const v = S.val === 'hit' ? x => hit(x) || 0 : VAL[S.val], all = S.val === 'hit' ? 1 : v(n) || 1, rows = [...group(facts, S.by)].sort((a, b) => v(b[1]) - v(a[1]) || b[1].usd - a[1].usd), most = 8, shown = S.all || rows.length <= most + 1 ? rows : rows.slice(0, most);
    const each = moneyColumn(rows.map(([, x]) => (x.req > x.none ? x.usd / (x.req - x.none) : 0)), cur(), rate()), chg = (x, id) => { const w = was?.get(id), d = w && !w.none && delta(v(x), v(w)); return d ? moved(d) : was && !w ? L('新增', 'new') : '–'; };
    const th = (l, c = '') => `<th scope="col" class="${c}">${l}</th>`, pct = p => (p > 0 && p < .005 ? '<1%' : `${Math.round(p * 100)}%`);
    const cols = (x, id, sumRow) => (part ? `<td class="${S.val === 'usd' ? 'main' : ''}">${esc(cost(x.usd))}</td><td>${short(tok(x))}</td><td class="o1">${tok(x) ? esc(per(x.usd / tok(x) * 1e6)) : '–'}</td>`
      : `<td class="${S.val === 'usd' ? 'main' : ''}">${x.none && x.none === x.req && S.by === 'model' && !sumRow ? `<button class="us-link" data-price="${esc(id)}">${L('填单价', 'Add price')}</button>` : esc(cost(x.usd))}</td><td class="o0 ${S.val === 'req' ? 'main' : ''}">${full(x.req)}</td><td class="o1">${x.req > x.none ? esc(each(x.usd / (x.req - x.none))) : '–'}</td><td class="o0 ${S.val === 'tok' ? 'main' : ''}">${short(tok(x))}</td>${S.val === 'hit' ? '' : `<td class="o2">${hit(x) == null ? '–' : pct(hit(x))}</td>`}`);
    const side = id => (S.by === 'item' ? D.items[id]?.course : S.by === 'model' ? [provider(D.models[id]?.prov), { ref: L('参考价', 'reference price'), mine: L('自己填的单价', 'your price') }[D.models[id]?.kind]].filter(Boolean).join(L('，', ', ')) : '') || '';
    return `<table class="us-tbl"><thead><tr>${th(BY().find(([k]) => k === S.by)[1], 'l')}${th(S.val === 'hit' ? L('命中率', 'Hit rate') : L('占比', 'Share'))}${th(L('花费', 'Cost'))}${part ? th(L('Token', 'Tokens')) + th(L('每百万 token', 'Per 1M tokens'), 'o1') : th(L('请求', 'Requests'), 'o0') + th(L('平均每次', 'Per request'), 'o1') + th(L('Token', 'Tokens'), 'o0') + (S.val === 'hit' ? '' : th(L('缓存命中', 'Cache hits'), 'o2'))}${was ? th(L('变化', 'Change'), 'o1') : ''}</tr></thead><tbody>
      ${shown.map(([id, x]) => `<tr ${part ? "" : `data-k="${esc(id)}"`} data-s="${esc(s.of(id))}" style="--c:var(--s${s.slot(id)})"><td class="us-name">${part ? `<span><i class="us-dot" style="background:var(--c)"></i>${esc(name(S.by, id))}</span>` : `<button type="button" title="${esc(L(`只看 ${name(S.by, id)}`, `Show only ${name(S.by, id)}`))}"><i class="us-dot" style="background:var(--c)"></i><span>${esc(name(S.by, id))}</span>${side(id) ? `<small class="o1">${esc(side(id))}</small>` : ''}</button>`}</td>
        <td><span class="us-share"><i style="width:${v(x) / all * 100}%"></i><span>${S.val === 'hit' && hit(x) == null ? '–' : pct(v(x) / all)}</span></span></td>${cols(x, id)}${was ? `<td class="o1 q">${chg(x, id)}</td>` : ''}</tr>`).join('')}
      ${rows.length > 1 ? `<tr class="us-sum"><td class="l">${L('合计', 'Total')}</td><td>${S.val === 'hit' ? pct(hit(n) || 0) : ''}</td>${cols(n, '', true)}${was ? `<td class="o1 q">${S.val === 'usd' && sum(before).none ? '–' : moved(delta(v(n), v(sum(before)))) || '–'}</td>` : ''}</tr>` : ''}</tbody></table>
      ${shown.length < rows.length ? `<div class="us-more"><button class="us-link" id="usAll">${L(`显示全部 ${rows.length} 项`, `Show all ${rows.length}`)}</button></div>` : ''}`;
  }
  function foot(n) {
    const bills = [...new Set(Object.values(D.models).map(m => m.prov))].map(id => P.sources.find(s => s.id === id)).filter(s => s?.bill), since = D.first && day(D.first * 1000, { year: 'numeric', month: 'long', day: 'numeric' }), sub = D.pay === 'sub';
    return `<p class="us-foot">${L(`从 ${since} 开始记录，只含从 Lecta 发出的请求${sub ? '' : '，按官网价计算'}，日期按这台电脑的时间。`, `Recorded since ${since}, for requests sent from Lecta only${sub ? '' : ', at the official prices'}. Days follow this computer’s clock.`)}${n.est ? L(`有 ${full(n.est)} 次是估算的，在请求记录里标出来了。`, ` ${full(n.est)} of them are estimates, marked in Requests.`) : ''}${bills.length && !sub ? L('实际扣款看平台账单：', ' What you are charged is on the provider’s bill: ') + bills.map(s => `<a href="${esc(s.bill)}" target="_blank" rel="noopener">${esc(s.name)}</a>`).join(L('、', ', ')) + L('（平台可能按 UTC 分日期）。', ' (days there may be in UTC).') : ''}</p>`;
  }

  // ---------------------------------------------------------------- 请求记录：点一条，看这笔钱怎么算出来的
  let G = null;
  async function logTab() {
    const key = JSON.stringify([S.range, S.pay, S.only, S.at, D.now.req]), el = $('#usBody');
    if (G?.key !== key) G = { key, rows: [], n: null };
    const fetchMore = async () => {
      const g = G, u = new URLSearchParams({ range: S.range, pay: S.pay, skip: g.rows.length, at: S.at });
      Object.entries(S.only).forEach(([k, v]) => u.set(k, v || '~'));
      try { const r = await api('usage/log?' + u); if (!here() || g !== G) return; g.rows.push(...r.rows); g.n = r.n; if (S.tab === 'log') draw(); } catch (e) { if (here()) toast(e.message); }
    };
    function draw() {
      const cost = moneyColumn(G.rows.map(r => r.usd || 0), cur(), rate());
      el.innerHTML = `<section class="us-panel" id="usLog"><div class="us-ctl line"><h2>${G.n == null ? L('请求', 'Requests') : L(`${full(G.n)} 次请求`, `${full(G.n)} request${G.n === 1 ? '' : 's'}`)}</h2>${chips()}<a class="btn sm right" href="/api/usage/csv" download>${icon('download')}${L('导出全部 CSV', 'Export all as CSV')}</a></div>
        ${G.n === 0 ? `<p class="us-none">${none}</p>` : `<table class="us-tbl"><thead><tr><th class="l">${L('时间', 'Time')}</th><th class="l">${L('用途', 'Purpose')}</th><th class="l o0">${L('模型', 'Model')}</th><th class="o1">${L('读入', 'In')}</th><th class="o1">${L('缓存命中', 'Cached')}</th><th class="o1">${L('写出', 'Out')}</th><th class="o2">${L('用时', 'Time taken')}</th><th>${L('花费', 'Cost')}</th></tr></thead><tbody>
        ${G.rows.map((r, i) => `<tr data-n="${i}" class="${i === G.open ? 'open' : ''}"><td class="l q">${when(r.at)}</td><td class="us-name"><button type="button" aria-expanded="${i === G.open}"><span>${esc(WHAT()[r.what] || r.what)}</span>${r.title ? `<small class="o1">${esc(r.title)}</small>` : ''}</button></td><td class="l o0">${esc(r.model)}</td><td class="o1">${short(input(r))}</td><td class="o1">${hit(r) == null ? '–' : `${Math.round(hit(r) * 100)}%`}</td><td class="o1">${short(r.out)}</td><td class="o2">${r.secs ? L(`${Math.round(r.secs)} 秒`, `${Math.round(r.secs)}s`) : '–'}</td><td class="main">${r.est ? `<small>${L('估算', 'est.')}</small> ` : ''}${r.usd == null ? '–' : esc(cost(r.usd))}</td></tr>${i === G.open ? `<tr class="us-calc"><td colspan="8"><div>${calc(r)}</div></td></tr>` : ''}`).join('')}</tbody></table>
        ${G.rows.length < G.n ? `<div class="us-more"><button class="us-link" id="usMore">${L('再看 50 条', 'Show 50 more')}</button></div>` : ''}`}</section>
        <p class="us-foot">${L('一次回答查了两次资料，就是三次请求。这里不记问题和回答的内容。', 'An answer that looks things up twice makes three requests. Questions and answers are not recorded here.')}</p>`;
      $$('tr[data-n]', el).forEach(tr => tr.onclick = () => { const i = +tr.dataset.n; G.open = G.open === i ? null : i; draw(); $(`tr[data-n="${i}"] button`).focus({ preventScroll: true }); });
      if ($('#usMore')) $('#usMore').onclick = fetchMore;
      wireChips(() => logTab());
    }
    if (G.n == null) await fetchMore(); else draw();
  }
  function calc(r) {
    const d = x => rateText(x), exact = x => `$${x.toFixed(x >= 1 ? 4 : 6)}`, src = provider(r.prov), p = r.p;
    const lines = Object.entries(PARTS()).slice(0, 4).map(([k, l], i) => (r[k] ? `<tr><td>${l}</td><td>${full(r[k])}</td>${p ? `<td>× ${esc(d(p[i]))} / 1M</td><td>${r.real ? '' : exact(r[k] * p[i] / 1e6)}</td>` : '<td></td><td></td>'}</tr>` : '')).join('');
    const from = r.real ? L('OpenRouter 返回的实际扣费。', 'The amount OpenRouter reported charging.') : { official: L(`单价来自 ${src} 官网，按请求发出时的价格。`, `Unit prices are from ${src}’s official page at the time of the request.`), ref: L('官网没有列出这个模型，用的是参考价。', 'The official page does not list this model, so a reference price is used.'), mine: L('用的是你自己填的单价。', 'Uses the price you entered.'), free: L('在本机运行，不花钱。', 'Runs on this computer for free.') }[r.kind] || L('没有找到这个模型的价格。', 'No price was found for this model.');
    return `<table>${lines}<tr><td>${L('合计', 'Total')}</td><td></td><td></td><td>${r.usd == null ? '–' : exact(r.usd)}${r.usd != null && cur() !== 'USD' ? ` = ${esc($$$(r.usd))}` : ''}</td></tr></table>
      <p>${from}${r.geo ? L('限定在美国运行，所有单价 × 1.1。', ' US-only inference: every price × 1.1.') : ''}${r.est ? L('这一条是估算：回答中途停止了、接口没有返回用量，或者不知道缓存打几折。', ' This is an estimate: the answer was stopped, the endpoint returned no usage, or the cache discount is unknown.') : ''}</p>`;
  }

  // ---------------------------------------------------------------- 模型价格：同样的 token × 各家官网的标准单价
  function pricesTab() {
    const use = D.now, busy = total(use) > 0, u = D.using, have = P.sources.filter(s => P.models.some(m => m.src === s.id)), paid = D.now.usd, solid = busy && paid && !D.now.none, range = RANGES().find(([k]) => k === S.range)[1];
    const src = S.src || (have.some(s => s.id === u.src) ? u.src : have[0]?.id), find = S.find.trim().toLowerCase(), used = new Set(Object.keys(D.models)), isNow = m => m.id === u.model && m.src === u.src;
    const rows = P.models.filter(m => (find ? `${m.id} ${provider(m.src)}`.toLowerCase().includes(find) : m.src === src)).map(m => ({ ...m, usd: sameTokens(use, m) })).sort((a, b) => (busy ? a.usd - b.usd : a.in + a.out - b.in - b.out) || a.id.localeCompare(b.id));
    const most = 14, shown = S.every || rows.length <= most ? rows : rows.filter((m, i) => i < most || isNow(m)), cost = moneyColumn(rows.map(m => m.usd), cur(), rate()), focus = document.activeElement?.id === 'usFind';
    const extra = m => [isNow(m) ? L('现在用的', 'in use') : used.has(m.id) ? L('用过', 'used') : '', find && provider(m.src), m.peak && L('高峰时段更贵', 'more at peak hours'), m.plain != null && L('不思考时输出更便宜', 'cheaper output without thinking'), m.over?.length && L(`超过 ${short(m.over[0][0])} token 更贵`, `more above ${short(m.over[0][0])} tokens`)].filter(Boolean).join(L('，', ', '));
    const mine = Object.entries(P.mine), pair = x => `${per(x[0])} / ${per(x[1])}`, ago = t => day(t * 1000, { month: 'short', day: 'numeric' });
    $('#usBody').innerHTML = `<section class="us-panel" id="usWhat"><div class="us-ctl line">${find ? `<h2>${L('所有平台', 'All providers')}</h2>` : tabs('src', have.map(s => [s.id, s.name]), src, L('平台', 'Provider'))}<input type="search" id="usFind" class="us-find right" placeholder="${L('找模型', 'Find a model')}" aria-label="${L('找模型', 'Find a model')}" value="${esc(S.find)}"></div>
      ${rows.length ? `<table class="us-tbl"><thead><tr><th class="l">${L('模型', 'Model')}</th>${busy ? `<th>${L(`${range}的用量要花`, `Your usage, ${range.toLowerCase()}`)}</th>${solid ? `<th class="o0">${L('比实际花的', 'vs what you paid')}</th>` : ''}` : ''}<th class="${busy ? 'o1' : ''}">${L('输入 / 百万', 'Input / 1M')}</th><th class="o1">${L('读缓存 / 百万', 'Cache read / 1M')}</th><th class="${busy ? 'o1' : ''}">${L('输出 / 百万', 'Output / 1M')}</th></tr></thead><tbody>
        ${shown.map(m => `<tr class="${isNow(m) ? 'us-now' : ''}"><td class="us-name"><span title="${esc(m.id)}">${esc(m.id)}</span><small class="o0">${esc(extra(m))}</small></td>${busy ? `<td class="main">${esc(cost(m.usd))}</td>${solid ? `<td class="o0 q">${moved(delta(m.usd, paid))}</td>` : ''}` : ''}<td class="${busy ? 'o1' : ''}">${esc(per(m.in))}</td><td class="o1">${m.cached == null ? '–' : esc(per(m.cached))}</td><td class="${busy ? 'o1' : ''}">${esc(per(m.out))}</td></tr>`).join('')}</tbody></table>
        ${shown.length < rows.length ? `<div class="us-more"><button class="us-link" id="usEvery">${L(`显示全部 ${rows.length} 个`, `Show all ${rows.length}`)}</button></div>` : ''}` : `<p class="us-none">${L('没有找到这个模型', 'No such model')}</p>`}</section>
      ${busy ? `<p class="us-foot">${L('换算只是大概：各家切 token 的方法不同，同一段话的数量可能差两三成。便宜的模型，回答也可能差一些。', 'A rough guide: providers split text into tokens differently, so counts can differ by 20–30%. A cheaper model may also answer less well.')}</p>` : ''}
      <section class="us-panel" id="usSrc" style="margin-top:28px"><div class="us-ctl line"><h2>${L('价格来源', 'Price sources')}</h2><span class="us-auto right"><span id="usAutoL">${L('每天自动更新', 'Update daily')}</span><button class="tog ${D.prefs.auto ? 'on' : ''}" id="usAuto" role="switch" aria-checked="${D.prefs.auto}" aria-labelledby="usAutoL"><i></i></button></span><button class="btn sm" id="usRefresh" ${P.busy ? 'disabled' : ''}>${P.busy ? L('正在更新…', 'Updating…') : L('现在更新', 'Update now')}</button></div>
      <table class="us-tbl"><thead><tr><th class="l">${L('平台', 'Provider')}</th><th class="o0">${L('模型', 'Models')}</th><th>${L('更新于', 'Updated')}</th><th class="l">${L('官网', 'Official pages')}</th></tr></thead><tbody>
        ${P.sources.map(s => `<tr data-src-row="${s.id}"><td class="us-name"><span>${esc(s.name)}</span>${s.id === 'ref' ? `<small class="o1">${L('官网没列出的模型用它', 'for models the official pages leave out')}</small>` : ''}</td><td class="o0">${s.n}</td><td title="${esc(s.err || '')}">${ago(s.at)}${s.err ? ` <small>${L('上次更新失败，沿用旧价', 'last update failed, earlier prices kept')}</small>` : ''}</td><td class="l"><a href="${esc(s.url)}" target="_blank" rel="noopener">${L('价格', 'Prices')}</a>${s.bill ? `　<a href="${esc(s.bill)}" target="_blank" rel="noopener">${L('账单', 'Bill')}</a>` : ''}</td></tr>`).join('')}</tbody></table>
      ${mine.length ? `<ul class="us-list"><li>${L('自己填的单价（输入 / 输出）', 'Your own prices (input / output)')}</li>${mine.map(([m, r]) => `<li>${esc(m)}　${esc(pair([r.in, r.out]))}　<button class="us-link" data-price="${esc(m)}">${L('修改', 'Edit')}</button></li>`).join('')}</ul>` : ''}
      ${P.log.length ? `<ul class="us-list"><li>${L('最近改价（输入 / 输出）', 'Recent price changes (input / output)')}</li>${P.log.slice(0, 8).map(x => `<li>${ago(x.at)}　${esc(x.model)}　${esc(L(`从 ${pair(x.was)} 变成 ${pair(x.now)}`, `${pair(x.was)} to ${pair(x.now)}`))}</li>`).join('')}</ul>` : ''}</section>
      <p class="us-foot">${L('只读各家公开的价格页，不带你的 Key。', 'Only public price pages are read, without your key.')}${cur() !== 'USD' ? L(`汇率：1 美元 = ${rate()} ${cur()}，欧洲央行 ${P.fx.date}。`, ` Exchange rate: 1 US dollar = ${rate()} ${cur()}, European Central Bank, ${P.fx.date}.`) : ''}</p>`;
    const f = $('#usFind'); f.oninput = () => { S.find = f.value; S.every = false; pricesTab(); }; if (focus) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); }
    $$('[data-src]').forEach(b => b.onclick = () => { S.src = b.dataset.src; S.every = false; pricesTab(); $(`[data-src="${S.src}"]`).focus(); });
    if ($('#usEvery')) $('#usEvery').onclick = () => { S.every = true; pricesTab(); };
    $$('#usSrc [data-price]').forEach(b => b.onclick = () => priceDialog(b.dataset.price));
    $('#usAuto').onclick = () => pref({ auto: !D.prefs.auto });
    $('#usRefresh').onclick = async e => {
      const b = e.currentTarget; b.disabled = true; b.textContent = L('正在更新…', 'Updating…');
      try { const r = await api('usage/prices', { method: 'POST', json: {} }); if (here()) { if (r.busy) watch(); else load(); } } catch (x) { toast(x.message); if (here()) load(); }
    };
  }

  // ---------------------------------------------------------------- 小表单
  /* fields 是 [[名字, 说明, 现在的值, 必填]]，save 拿到 { 名字: 数字 | null } */
  function form(title, note, fields, save, remove) {
    const dlg = $('#dlg');
    dlg.innerHTML = `<form method="dialog" class="settings us-price"><div class="dlg-head"><h2>${title}</h2><button class="ibtn" value="cancel" formnovalidate aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
      <div class="dlg-body"><p class="muted" style="margin:0">${note}</p>${fields.map(([k, l, v, must]) => `<label class="field"><span>${l}</span><input type="number" name="${k}" min="0" step="any" inputmode="decimal" value="${v ?? ''}" ${must ? 'required' : ''}></label>`).join('')}</div>
      <div class="dlg-foot">${remove ? `<button class="btn danger ghost" type="button" id="usDel">${remove[0]}</button>` : ''}<span class="spacer"></span><button class="btn" value="cancel" formnovalidate>${L('取消', 'Cancel')}</button><button class="btn primary" value="ok">${L('保存', 'Save')}</button></div></form>`;
    const f = $('form', dlg);
    f.onsubmit = async e => {
      if (e.submitter?.value !== 'ok') return;
      e.preventDefault();
      if (await save(Object.fromEntries(fields.map(([k]) => [k, f.elements[k].value === '' ? null : +f.elements[k].value])))) dlg.close();
    };
    f.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); f.requestSubmit($('[value="ok"]', f)); } };      // 回车是保存；不写的话浏览器会去按第一个按钮（关闭）
    if (remove) $('#usDel').onclick = async () => { if (await remove[1]()) dlg.close(); };
    dlg.showModal(); $('input', f).focus();
  }
  function priceDialog(model) {
    const m = P.mine[model] || {};
    form(esc(model), L('官网和参考价里都没有这个模型。填上单价（美元，每百万 token），以前没算钱的记录会一起补上。', 'No published price was found for this model. Enter it in US dollars per million tokens; earlier requests are filled in too.'),
      [['in', L('输入', 'Input'), m.in, true], ['out', L('输出', 'Output'), m.out, true], ['cached', L('读缓存（没有就空着）', 'Cache read (optional)'), m.cached]], r => pref({ mine: { [model]: r } }), P.mine[model] && [L('删掉这个单价', 'Remove this price'), () => pref({ mine: { [model]: null } })]);
  }
  function budgetDialog() {
    const b = D.prefs.budget, c = b?.cur || cur();
    form(L('每月预算', 'Monthly budget'), L('只用来提醒：快超或超出时，这一页会用红字说明，不会拦住 AI。', 'A reminder only: this page turns red when you are about to go over. It never stops the AI.'),
      [['amount', L(`一个月最多花（${c}）`, `Most to spend in a month (${c})`), b?.amount, true]], r => pref({ budget: { amount: r.amount, cur: c } }), b && [L('不要预算', 'Remove budget'), () => pref({ budget: null })]);
  }
  if (LAST && (!S.range || LAST.D.range === S.range)) { ({ D, P } = LAST); S.pay = D.pay; S.range = D.range; paint(); }
  await load();
}

export { showUsage };
