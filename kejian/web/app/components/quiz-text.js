/* 题干 / 选项 / 解析的纯文本 → HTML：```代码块```、`行内代码`、【小标题】、“- A：”选项列表、分段。不碰 DOM，可以直接在 node 里测试。 */
import { esc } from '../core/util.js';

const FENCE = /```([\w+#-]*)[ \t]*\n([\s\S]*?)(?:\n[ \t]*```|$)/g;
const HASH = /^(sh|bash|shell|python|py|yaml|yml|docker|dockerfile)$/i;      // # 开头是注释的语言
const KEYWORDS = /^(if|else|for|while|do|return|break|continue|switch|case|int|long|double|float|char|void|const|static|struct|unsigned|sizeof|NULL|def|from|import|class|in|not|and|or|None|True|False|function|let|var|new|async|await|select|where|FROM|RUN|COPY|ADD|CMD|ENV|EXPOSE|WORKDIR|ENTRYPOINT|SELECT|WHERE|INSERT|INTO|VALUES|UPDATE|SET|DELETE|__global__|__shared__)$/;

// 很轻的着色：注释、字符串、预处理 / pragma、数字、关键字
function paint(code, lang = '') {
  if (/^(text|txt|trace|output)$/i.test(lang)) return esc(code);
  const re = HASH.test(lang)
    ? /(#[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(?!)()|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)\b/g
    : /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(^[ \t]*#[^\n]*)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_]\w*)\b/gm;
  let out = '', at = 0;
  for (const m of code.matchAll(re)) {
    const k = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'p' : m[4] ? 'n' : KEYWORDS.test(m[5] || '') ? 'k' : '';
    if (!k) continue;
    out += esc(code.slice(at, m.index)) + `<i class="${k}">${esc(m[0])}</i>`;
    at = m.index + m[0].length;
  }
  return out + esc(code.slice(at));
}
const inline = s => String(s ?? '').split(/(`[^`\n]+`)/).map((t, i) => i % 2 ? `<code${t.length <= 26 ? ' class="nb"' : ''}>${esc(t.slice(1, -1))}</code>` : esc(t)).join('');

function lines(text) {
  const out = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) { out.push(null); continue; }
    const head = /^【([^】\n]{1,12})】\s*(.*)$/.exec(line), item = /^[-•]\s+(?:([A-H])[：:]\s*)?(.+)$/.exec(line);
    if (head) { out.push({ h: head[1] }); if (head[2]) out.push({ p: head[2] }); }
    else out.push(item ? { li: item[2], key: item[1] || '' } : { p: line });
  }
  let html = '', list = false;
  for (const x of out) {
    if (list && !x?.li) { html += '</ul>'; list = false; }
    if (!x) continue;
    if (x.li) { if (!list) { html += '<ul>'; list = true; } html += `<li${x.key ? ' class="by-opt"' : ''}>${x.key ? `<b class="k">${x.key}</b>` : ''}<span>${inline(x.li)}</span></li>`; }
    else html += x.h ? `<h3>${esc(x.h)}</h3>` : `<p>${inline(x.p)}</p>`;
  }
  return html + (list ? '</ul>' : '');
}
function quizText(s) {
  const src = String(s ?? '').replace(/\r\n?/g, '\n');
  let html = '', at = 0;
  for (const m of src.matchAll(FENCE)) {
    html += lines(src.slice(at, m.index)) + `<pre class="qcode${/^(text|txt|trace|output)$/i.test(m[1]) ? ' plain' : ''}"><code>${paint(m[2], m[1])}</code></pre>`;
    at = m.index + m[0].length;
  }
  return html + lines(src.slice(at));
}
// 列表里只放得下一行的地方：去掉代码块和标记
const quizLine = s => String(s ?? '').replace(/\r\n?/g, '\n').replace(FENCE, ' … ').replace(/`([^`\n]+)`/g, '$1').replace(/\s+/g, ' ').trim();

// 中英题干末尾是同一段代码时只显示一次：英文、中文、代码
function quizStem(en, zh) {
  const tail = s => /\n*(```[\w+#-]*[ \t]*\n[\s\S]*?\n```)\s*$/.exec(String(s ?? '').replace(/\r\n?/g, '\n'));
  const a = tail(en), b = zh && tail(zh);
  if (!a || !b || a[1] !== b[1]) return { en: quizText(en), zh: zh ? quizText(zh) : '', code: '' };
  return { en: quizText(a.input.slice(0, a.index)), zh: quizText(b.input.slice(0, b.index)), code: quizText(a[1]) };
}

// 解析里逐项写的“- A：为什么错”拆出来，放到对应的选项下面；剩下的还是解析。拆空了的小标题一起去掉
function optionReasons(s, n = 8) {
  const by = {}, rest = []; let fence = false;
  for (const line of String(s ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*```/.test(line)) fence = !fence;
    const m = !fence && /^\s*[-•]\s+([A-H])[：:]\s*(.+)$/.exec(line), i = m ? 'ABCDEFGH'.indexOf(m[1]) : -1;
    if (m && i < n && !(i in by)) by[i] = m[2].trim(); else rest.push(line);
  }
  const keep = rest.filter((line, k) => {
    if (!/^【[^】\n]{1,12}】\s*$/.test(line.trim())) return true;
    const next = rest.slice(k + 1).find(x => x.trim());
    return next != null && !/^【/.test(next.trim());
  });
  return { by, rest: keep.join('\n').trim() };
}

export { inline as quizInline, optionReasons, quizLine, quizStem, quizText };
