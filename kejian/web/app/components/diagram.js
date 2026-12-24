/* AI 画的示意图：把模型写的 SVG 文字变成能安全放进页面的 SVG。不碰 DOM，可以直接在 node 里测试。
   模型的输出一律当作不可信：不是“删掉危险的”，而是只重新写出认识的标签和属性，别的都不要。
   没写完的 SVG 也能画：缺的收尾标签自动补上，所以回答还在写的时候图就一笔一笔出来。 */
import { esc } from '../core/util.js';

const TAGS = ['svg', 'g', 'defs', 'marker', 'title', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan', 'linearGradient', 'radialGradient', 'stop'];
const TAG = new Map(TAGS.map(t => [t.toLowerCase(), t]));
const VOID = /^(script|style|foreignobject|iframe|object|embed|image|audio|video|animate|animatemotion|animatetransform|set|metadata|desc)$/;      // 连同里面的内容一起丢掉
const SHAPE = /^(rect|circle|ellipse|polygon)$/, LINE = /^(line|polyline|path)$/, TEXT = /^(text|tspan)$/;
const NUM = /^[-+\d.,\s%eE]*$/;
const ATTRS = new Map(Object.entries({
  x: NUM, y: NUM, x1: NUM, y1: NUM, x2: NUM, y2: NUM, cx: NUM, cy: NUM, r: NUM, rx: NUM, ry: NUM, dx: NUM, dy: NUM, width: NUM, height: NUM, points: NUM,
  d: /^[-+\d.,\sa-zA-Z]*$/, transform: /^[-+\d.,\sa-zA-Z()]*$/, 'text-anchor': /^(start|middle|end)$/, 'dominant-baseline': /^[a-z-]+$/, 'font-size': /^[\d.]+(px|em)?$/,
  'font-weight': /^(bold|normal|\d{3})$/, 'font-style': /^(italic|normal)$/, 'stroke-width': NUM, 'stroke-dasharray': NUM, 'stroke-linecap': /^[a-z]+$/, 'stroke-linejoin': /^[a-z]+$/,
  opacity: NUM, 'fill-opacity': NUM, 'stroke-opacity': NUM, offset: NUM, 'stop-opacity': NUM, refx: NUM, refy: NUM, markerwidth: NUM, markerheight: NUM, orient: /^(auto|auto-start-reverse|[-\d.]+)$/,
  viewbox: NUM, markerunits: /^\w+$/, gradientunits: /^\w+$/, 'marker-end': 'url', 'marker-start': 'url', 'marker-mid': 'url', fill: 'paint', stroke: 'paint', 'stop-color': 'paint', id: 'id', class: 'class', style: 'style',
}));
const CASE = { viewbox: 'viewBox', refx: 'refX', refy: 'refY', markerwidth: 'markerWidth', markerheight: 'markerHeight', markerunits: 'markerUnits', gradientunits: 'gradientUnits' };
const COLOR = /^(#[\da-f]{3,8}|[a-z]{3,20}|(rgb|hsl)a?\([\d\s.,%]+\))$/i;
const CLS = { shape: ['box', 'hl', 'warn', 'good', 'bad', 'zone', 'f1', 'f2', 'f3', 'f4', 'line', 'dash', 'axis', 'c1', 'c2', 'c3', 'c4'], text: ['t2', 'b', 'mid', 'c1', 'c2', 'c3', 'c4'] };
const unesc = s => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[\da-f]+);/gi, (m, k) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[k.toLowerCase()] ?? String.fromCodePoint(Math.min(0x10ffff, k[1] === 'x' ? parseInt(k.slice(2), 16) : +k.slice(1)) || 32)));

function attrs(src) {
  const out = {};
  for (const m of src.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = unesc(m[2] ?? m[3]).trim();
  if (out.style) {                                                       // style="fill:#eee" → 当成同名属性，照样过一遍检查
    for (const p of out.style.split(';')) { const i = p.indexOf(':'); if (i > 0) { const k = p.slice(0, i).trim().toLowerCase(); if (k !== 'style' && !(k in out)) out[k] = p.slice(i + 1).trim(); } }
    delete out.style;
  }
  return out;
}
/* → { html, title, done }。uid：页面上同时有好几张图，id 要各用各的 */
function drawSVG(src, uid) {
  const own = `dg${uid}-`, ref = v => { const m = /^url\(\s*['"]?#([\w-]+)['"]?\s*\)$/.exec(v); return m && `url(#${own}${m[1]})`; };
  const s = String(src || '').replace(/<!--[\s\S]*?(-->|$)/g, '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (m, t) => esc(t)).replace(/<[!?][^>]*>?/g, '');
  const stack = [], out = [];
  let title = '', raw = false, skip = '', box = null, done = false;
  for (const m of s.matchAll(/<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g)) {
    if (m[4] !== undefined) {
      if (skip) continue;
      const top = stack[stack.length - 1]?.tag;
      if (top === 'title') title ||= unesc(m[4]).trim();
      else if (TEXT.test(top)) out.push(esc(unesc(m[4]).replace(/\s+/g, ' ')));
      continue;
    }
    const low = m[2].toLowerCase(), tag = TAG.get(low), close = !!m[1], self = /\/\s*$/.test(m[3]);
    if (skip) { if (close && low === skip) skip = ''; continue; }
    if (!tag) { if (!close && !self && VOID.test(low)) skip = low; continue; }
    if (close) {
      const at = stack.findLastIndex(x => x.tag === tag);
      if (at < 0) continue;
      while (stack.length > at) { const t = stack.pop().tag; if (t !== 'title') out.push(`</${t}>`); }
      if (!stack.length) { done = true; break; }
      continue;
    }
    if (!stack.length !== (tag === 'svg')) continue;                      // 最外面必须是 svg，里面不再套 svg
    const a = attrs(m[3]), up = stack[stack.length - 1] || {}, keep = [];
    if (tag === 'svg') {
      const n = (a.viewbox || '').split(/[\s,]+/).map(Number), w = parseFloat(a.width), h = parseFloat(a.height);
      box = n.length === 4 && n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? n : w > 0 && h > 0 ? [0, 0, w, h] : [0, 0, 640, 360];
      stack.push({ tag }); continue;
    }
    if (tag === 'title') { if (!self) stack.push({ tag }); continue; }
    const kind = TEXT.test(tag) ? 'text' : 'shape';
    const cls = (a.class || '').split(/\s+/).filter(c => CLS.shape.includes(c) || CLS.text.includes(c));
    const paint = !!(a.fill || a.stroke) || !!up.paint;
    for (const [k, v] of Object.entries(a)) {
      const rule = ATTRS.get(k);
      if (!rule || k === 'class' || !v || v.length > (k === 'd' || k === 'points' ? 6000 : 200)) continue;
      const val = rule === 'url' ? ref(v) : rule === 'id' ? (/^[\w-]+$/.test(v) ? own + v : '') : rule === 'paint' ? (ref(v) || (COLOR.test(v) ? v : '')) : rule instanceof RegExp && rule.test(v) ? v : '';
      if (!val) continue;
      if (rule === 'paint' && !/^(none|currentcolor|transparent|inherit)$/i.test(val)) raw = true;
      keep.push(`${CASE[k] || k}="${esc(val)}"`);
    }
    // 没写颜色的图形给个默认的样子；写在 <g> 上的类名传给里面的图形和文字
    let mine = cls.filter(c => CLS[kind].includes(c));
    if (tag !== 'g' && tag !== 'defs' && tag !== 'marker' && tag !== 'stop' && !/Gradient$/.test(tag)) {
      if (!mine.length) mine = (up.cls || []).filter(c => CLS[kind].includes(c));
      if (tag !== 'tspan' && !paint && !mine.some(c => kind === 'text' ? /^c\d$/.test(c) : true)) mine.push(kind === 'text' ? 't' : LINE.test(tag) ? 'line' : SHAPE.test(tag) ? 'box' : '');
    } else mine = [];
    if (mine.length) keep.push(`class="${mine.join(' ')}"`);
    out.push(`<${tag}${keep.length ? ' ' + keep.join(' ') : ''}${self ? '/' : ''}>`);
    if (!self) stack.push({ tag, cls: cls.length ? cls : up.cls, paint });
  }
  while (stack.length) { const t = stack.pop().tag; if (t !== 'title') out.push(`</${t}>`); }
  if (!box) return { html: '', title: '', done: false };
  const body = out.join('').replace(/<\/svg>$/, '');
  const arrow = `<defs><marker id="${own}arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse" class="dg-arrow"><path d="M0 0.8 L10 5 L0 9.2 z"/></marker></defs>`;
  return { done, title, raw, html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" style="--w:${Math.round(box[2])}px" role="img" aria-label="${esc(title)}">${body.includes(`id="${own}arrow"`) ? '' : arrow}${body}</svg>` };
}

export { drawSVG };
