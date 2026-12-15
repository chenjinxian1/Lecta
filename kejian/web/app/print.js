/* 打印页 /print/<任务>：把选中的课件总结排成 A4 / A3。数据由服务器直接写进页面，加载完就是排好的样子，
   服务器的无界面浏览器和“系统打印”用的是同一页。 */
import { esc } from './core/util.js';
import { guideKit } from './components/guide-html.js';

const D = JSON.parse(document.getElementById('data').textContent), O = D.opts;
const L = (a, b) => D.lang === 'en' ? b : a, kit = guideKit({ L, print: true });
document.documentElement.lang = L('zh-CN', 'en');
document.title = D.name;

const COLS = { 'A4-portrait': 2, 'A4-landscape': 3, 'A3-portrait': 3, 'A3-landscape': 4 };
const cols = COLS[`${O.paper}-${O.orient}`] || 2;
const cssStr = s => '"' + String(s).replace(/\s+/g, ' ').slice(0, 90).replace(/["\\<]/g, '\\$&') + '"';
// 每份课件用自己的命名页：页脚左边是课件名，右边是页码；换命名页时自动另起一页
const foot = (name, text) => `@page ${name} { @bottom-left { content: ${cssStr(text)}; } }`;
const style = document.createElement('style');
style.textContent = `@page { size: ${O.paper} ${O.orient}; } :root { --cols: ${cols}; --cols-1: ${Math.max(1, cols - 1)}; }
  ${foot('cover', D.title)} ${D.items.map((x, i) => foot('d' + i, [x.course, x.title].filter(Boolean).join(' · '))).join('\n')}`;
document.head.append(style);
document.body.className = [`p-${O.paper}`, O.orient, O.density, O.color ? '' : 'mono'].join(' ');

const many = D.items.length > 1, multiCourse = new Set(D.items.map(x => x.course)).size > 1;
const cover = () => {
  let course = null;
  const rows = D.items.map((x, i) => {
    const h = multiCourse && x.course !== course ? `<h2>${esc(x.course || L('未分类', 'Unsorted'))}</h2>` : '';
    course = x.course;
    const parts = (x.guide.intro?.modules || []).map(m => m.zh || m.en).filter(Boolean);
    return `${h}<a class="toc-i" href="#d${i}"><span class="toc-n">${String(i + 1).padStart(2, '0')}</span><span class="toc-t"><b>${esc(x.title)}</b>${parts.length ? `<small>${esc(parts.join(' · '))}</small>` : ''}</span><span class="toc-p"></span></a>`;
  }).join('');
  return `<section class="cover"><p class="eyebrow">${L('知识点总结合集', 'Summary sheets')}</p><h1>${esc(D.title)}</h1>
    <p class="cover-m">${L(`${D.items.length} 份课件`, `${D.items.length} decks`)} · ${esc(D.date)}</p>${kit.legend()}<nav class="toc">${rows}</nav></section>`;
};
const deck = (x, i) => `<article class="sheet-doc" id="d${i}" style="page: d${i}">
  <header class="pd-head"><div><p class="eyebrow">${esc(x.course || L('总结', 'Summary'))}</p><h1>${esc(x.title)}</h1></div>
    <em>${L(`${x.pages} 页课件`, `${x.pages} slides`)}</em></header>
  ${many ? '' : kit.legend()}
  ${O.intro && x.guide.intro ? `<div class="pd-intro">${kit.intro(x.guide)}</div>` : ''}
  ${kit.summary(x.guide)}</article>`;
document.getElementById('doc').innerHTML = (many ? cover() : '') + D.items.map(deck).join('');

// 没有可用的无界面浏览器时，前端会在新标签页打开这一页，直接调出系统打印窗口（可“另存为 PDF”）
if (new URLSearchParams(location.search).has('auto')) addEventListener('load', () => setTimeout(() => print(), 300));
