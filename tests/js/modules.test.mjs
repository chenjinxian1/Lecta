// 模块之间的规矩：import 写全、不多写；没有循环依赖；下层不引用上层。
// 漏写一行 import 语法检查看不出来，要到用户点到那个功能才报错，所以在这里查。
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../kejian/web/app');
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.js') ? [join(d, e.name)] : []);

// 去掉注释、字符串和正则，只留代码；模板字符串里 ${…} 的部分也是代码，要留下
function codeOnly(src) {
  let out = '', i = 0;
  const stack = [];                                    // 模板字符串嵌套：记住每层 ${ 里还有几个没关的 {
  const template = () => {
    while (i < src.length) {
      if (src[i] === '\\') { i += 2; continue; }
      if (src[i] === '`') { i++; out += ' "" '; return; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; stack.push(0); out += ' ('; return; }
      i++;
    }
  };
  while (i < src.length) {
    const c = src[i], two = src.slice(i, i + 2);
    if (two === '//') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (two === '/*') { i = src.indexOf('*/', i) + 2; continue; }
    if (c === "'" || c === '"') { const q = c; i++; while (src[i] !== q) i += src[i] === '\\' ? 2 : 1; i++; out += ' "" '; continue; }
    if (c === '`') { i++; template(); continue; }
    if (c === '/' && /(^|[=(,:;!&|?{}[+\n>]|\breturn|\btypeof)\s*$/.test(out.slice(-12))) {
      let set = false; i++;
      while (src[i] !== '/' || set) { if (src[i] === '\\') i++; else if (src[i] === '[') set = true; else if (src[i] === ']') set = false; i++; }
      i++; while (/[a-z]/.test(src[i] || '')) i++;
      out += ' "" '; continue;
    }
    if (stack.length && c === '{') stack[stack.length - 1]++;
    if (stack.length && c === '}') { if (!stack[stack.length - 1]) { stack.pop(); i++; out += ') '; template(); continue; } stack[stack.length - 1]--; }
    out += c; i++;
  }
  return out;
}

const names = s => s.split(',').map(x => x.trim()).filter(Boolean).map(x => { const [a, b] = x.split(/\s+as\s+/); return { from: a, to: b || a }; });
const mods = new Map(walk(ROOT).map(p => {
  const id = relative(ROOT, p).replaceAll('\\', '/'), src = readFileSync(p, 'utf8');
  const imports = [...src.matchAll(/^import\s+(?:\{([^}]*)\}\s+from\s+)?'(\.[^']+)';/gm)].map(m => ({ names: names(m[1] || ''), path: posix.join(posix.dirname(id), m[2]) }));
  const exports = [...src.matchAll(/^export\s*\{([^}]*)\}/gm)].flatMap(m => names(m[1]).map(x => x.to)).concat([...src.matchAll(/^export\s+(?:async\s+)?(?:const|let|function|class)\s+([\w$]+)/gm)].map(m => m[1]));
  const code = codeOnly(src.replace(/^import[^;]*;/gm, '').replace(/^export\s*\{[^}]*\}[^;]*;/gm, ''));
  const own = [...src.matchAll(/^(?:async\s+)?function\s*\*?\s*([\w$]+)/gm)].map(m => m[1]);      // 写在最外层的函数，不管有没有导出
  return [id, { imports, exports, own, code }];
}));
const used = (code, n) => new RegExp(`(?<![\\w$]|(?<!\\.\\.)\\.)${n.replaceAll('$', '\\$')}(?![\\w$])(?!\\s*:(?!:))`).test(code) || new RegExp(`\\?[^:;\\n]*(?<![\\w$.])${n.replaceAll('$', '\\$')}\\s*:`).test(code);
const declared = (code, n) => { const e = n.replaceAll('$', '\\$'); return new RegExp(`(?:function\\s*\\*?|class)\\s+${e}(?![\\w$])|(?:const|let|var)\\s[^;=]*(?<![\\w$.])${e}(?![\\w$])|[,;]\\s*${e}\\s*=(?!=)|(?<![\\w$.])${e}\\s*=>|\\([^()]*(?<![\\w$.])${e}(?![\\w$])[^()]*\\)\\s*(?:=>|\\{)|[{,]\\s*${e}\\s*\\([^()]*\\)\\s*\\{`).test(code); };
const BROWSER = new Set(['scrollTo']);                 // 浏览器自带的同名函数

test('引用的文件和名字都存在', () => {
  const bad = [];
  for (const [id, m] of mods) for (const i of m.imports) {
    if (!mods.has(i.path)) { bad.push(`${id}: 没有 ${i.path}`); continue; }
    for (const n of i.names) if (!mods.get(i.path).exports.includes(n.from)) bad.push(`${id}: ${i.path} 没有导出 ${n.from}`);
  }
  assert.deepEqual(bad, []);
});

test('用到别的模块的函数，都写了 import', () => {
  const owner = new Map(); for (const [id, m] of mods) for (const n of new Set([...m.exports, ...m.own])) owner.set(n, [...(owner.get(n) || []), id]);
  const bad = [];
  for (const [id, m] of mods) {
    const have = new Set(m.imports.flatMap(i => i.names.map(n => n.to)));
    for (const [n, from] of owner) if (!BROWSER.has(n) && !have.has(n) && !from.includes(id) && used(m.code, n) && !declared(m.code, n)) bad.push(`${id}: 用了 ${n}（在 ${from.join('、')}），没有 import`);
  }
  assert.deepEqual(bad, []);
});

test('没有多余的 import', () => {
  const bad = [];
  for (const [id, m] of mods) for (const i of m.imports) for (const n of i.names) if (!used(m.code, n.to)) bad.push(`${id}: ${n.to}`);
  assert.deepEqual(bad, []);
});

test('没有循环依赖，下层不引用上层', () => {
  const layer = id => id.includes('/') ? ['core', 'components', 'features', 'views'].indexOf(id.split('/')[0]) : id === 'shell.js' ? 2.5 : 4;
  const up = [], state = new Map(), loops = [];
  const visit = (id, path) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { loops.push([...path.slice(path.indexOf(id)), id].join(' → ')); return; }
    state.set(id, 1); for (const i of mods.get(id)?.imports || []) visit(i.path, [...path, id]); state.set(id, 2);
  };
  for (const [id, m] of mods) { visit(id, []); for (const i of m.imports) if (layer(id) >= 0 && layer(i.path) > layer(id)) up.push(`${id} → ${i.path}`); }
  assert.deepEqual({ loops, up }, { loops: [], up: [] });
});
