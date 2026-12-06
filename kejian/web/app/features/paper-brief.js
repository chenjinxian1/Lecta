/* 论文 AI 导读面板 */
import { api, ask, pollJob, srvMsg, toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { replay } from '../core/motion.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { TEX_SYM, md, tex } from '../components/text.js';
import { copyText } from './ai-tasks.js';
import { chatLinks, lastChat as savedChat, wireChats } from '../components/webchat.js';
import { renderPMarks } from './paper-marks.js';
import { qaGoSection, qaPaperMarks, qaSection } from './qa.js';
import { P, pGo, pReveal } from '../views/paper.js';

/* ---------- AI 解读面板 ---------- */
function pShowTab(t) {
  if (!$(`.tabs [data-tab="${t}"]`)) t = 'brief';
  P.tab = t; store.set('paper.tab', t);
  $$('.tabs [data-tab]').forEach(x => x.classList.toggle('on', x.dataset.tab === t));
  ['brief', 'pmarks', 'figs'].forEach(k => { $('#' + k).hidden = k !== t; });
  replay($('#' + t), 'tab-in');
  if (t === 'brief') renderBrief();
  if (t === 'pmarks') renderPMarks();
  if (t === 'figs') renderFigs();
}
const figById = (id, kind) => {
  id = String(id ?? ''); if (/^T\d+$/i.test(id)) { kind = 'table'; id = id.slice(1); }
  kind = kind || 'figure';
  return P.figs.find(f => f.id === id && f.kind === kind) || P.figs.find(f => f.id === id);
};
function figHTML(f, big) {
  if (!f) return '';
  return `<figure class="pfig ${big ? 'big' : ''}"><button class="fimg" data-figgo="${f.page}" data-y="${f.rect[1]}" title="${L(`在论文第 ${f.page} 页查看`, `Show on page ${f.page}`)}"><img loading="lazy" src="${P.paper.base}${f.img}?v=${P.paper.figs_at || 0}" alt="" style="aspect-ratio:auto ${Math.max(1, f.rect[2] - f.rect[0]).toFixed(1)} / ${Math.max(1, f.rect[3] - f.rect[1]).toFixed(1)}"></button>
    <figcaption><b>${f.kind === 'table' ? L('表', 'Table') : L('图', 'Figure')} ${esc(f.id)}</b> · ${L(`第 ${f.page} 页`, `p.${f.page}`)} · ${esc(f.caption.replace(/^(Figure|Fig\.|Table|Tab\.)\s*\d+\s*[.:|]\s*/i, '').slice(0, 220))}</figcaption></figure>`;
}
const pageLink = n => n ? `<a class="pglink" data-goto="${n}">${L(`第 ${n} 页`, `p.${n}`)}</a>` : '';
const ul = xs => xs?.length ? `<ul class="blist">${xs.map(x => `<li>${md(x).replace(/^<p>|<\/p>$/g, '')}</li>`).join('')}</ul>` : '';
const BRIEF_SECS = () => [
  ['problem', L('研究问题', 'The problem')], ['solution', L('解决思路', 'The approach')], ['framework', L('整体框架', 'The framework')],
  ['abstract', L('摘要翻译', 'Abstract, plainly')], ['introduction', L('引言翻译', 'Introduction, plainly')], ['method', L('方法详解', 'The method in detail')],
  ['figure', L('框架图精读', 'The framework figure')], ['figures', L('其他图表', 'Other figures')], ['results', L('实验结论', 'Results')],
  ['limitations', L('局限', 'Limitations')], ['questions', L('思考题', 'Questions')]];
function renderBrief() {
  const el = $('#brief'); if (!el || !P) return;
  const b = P.brief || {}, running = P.job?.status === 'running';
  const has = BRIEF_SECS().filter(([k]) => b[k] && (!Array.isArray(b[k]) || b[k].length));
  if (!has.length) {
    el.innerHTML = `<div class="empty">
      <div class="art">${icon('spark')}</div>
      <h3>${running ? L('AI 正在读这篇论文…', 'The AI is reading this paper…') : L('还没有 AI 解读', 'No AI guide yet')}</h3>
      <p>${L('AI 会通读全文，按这个顺序讲给你听：', 'The AI reads the whole paper and explains, in this order:')}</p>
      <ol class="bwill"><li>${L('论文要解决什么问题，现有方法差在哪', 'what problem it solves and where existing methods fall short')}</li>
        <li>${L('它是怎么解决的，核心思路和贡献', 'how it solves it: the core idea and contributions')}</li>
        <li>${L('整体框架：每个模块的输入、做法和输出', 'the framework: each module’s input, method and output')}</li>
        <li>${L('摘要和引言的完整翻译', 'the abstract and introduction, translated in full')}</li>
        <li>${L('方法部分逐节详解，配上对应的图', 'the method, section by section, with its figures')}</li>
        <li>${L('框架图逐块精读：数据怎么流、为什么这样设计', 'the framework figure, part by part: the data flow and why it is built this way')}</li></ol>
      ${running ? `<div class="skel" style="width:80%;margin:0 auto"></div>` : `<div class="row"><button class="btn primary" data-act="brief">${icon('spark')}${L('用 AI 解读这篇论文', 'Explain this paper with AI')}</button></div>
      <div class="hint">${L('不需要 API Key：可以用网页版 ChatGPT / Claude 复制粘贴，也可以让 Claude Code 自动完成。', 'No API key needed: copy and paste with ChatGPT or Claude, or let Claude Code do it automatically.')}</div>`}</div>` + qaSection();
    return;
  }
  const missing = BRIEF_SECS().slice(0, 7).filter(([k]) => !b[k]).map(([, t]) => t);
  const fw = b.framework, fg = b.figure;
  const sec = (k, t, body) => body ? `<section class="bsec" id="b-${k}"><h2>${t}</h2>${body}</section>` : '';
  el.innerHTML = `
    <nav class="btoc">${has.map(([k, t]) => `<a data-sec="${k}">${t}</a>`).join('')}<a data-sec="qa" class="toc-qa">${L('追问', 'Q&A')}</a></nav>
    <h1 class="zh">${esc(b.title || P.paper.title)}</h1>
    ${b.title && b.title !== P.paper.title ? `<p class="en-title">${esc(P.paper.title)}</p>` : '<div style="height:12px"></div>'}
    ${b.one_line ? `<p class="gist">${esc(b.one_line)}</p>` : ''}
    ${missing.length ? `<div class="lang-note">${L(`还缺：${missing.join('、')}。`, `Missing: ${missing.join(', ')}.`)}<button class="btn sm ghost" data-act="brief">${L('补全', 'Fill in')}</button></div>` : ''}
    ${sec('problem', L('研究问题', 'The problem'), b.problem && `<div class="md">${md(b.problem.summary)}</div>${ul(b.problem.points)}`)}
    ${sec('solution', L('解决思路', 'The approach'), b.solution && `<div class="md">${md(b.solution.summary)}</div>${ul(b.solution.points)}`)}
    ${sec('framework', L('整体框架', 'The framework'), fw && `<div class="md">${md(fw.summary)}</div>
      <ol class="flow">${(fw.steps || []).map(s => `<li><b>${esc(s.name || '')}</b>
        ${s.input ? `<div class="io"><span>${L('输入', 'In')}</span>${esc(s.input)}</div>` : ''}<div class="md">${md(s.does)}</div>
        ${s.output ? `<div class="io"><span>${L('输出', 'Out')}</span>${esc(s.output)}</div>` : ''}</li>`).join('')}</ol>`)}
    ${sec('abstract', L('摘要翻译', 'Abstract, plainly'), b.abstract?.length && `<div class="md trans-text">${b.abstract.map(md).join('')}</div>`)}
    ${sec('introduction', L('引言翻译', 'Introduction, plainly'), b.introduction?.length && `<div class="md trans-text">${b.introduction.map(p => md(p.text).replace(/<\/p>$/, (p.page ? ' ' + pageLink(p.page) : '') + '</p>')).join('')}</div>`)}
    ${sec('method', L('方法详解', 'The method in detail'), b.method?.length && b.method.map(m => `<div class="msec">
      <h3>${esc(m.section || '')} ${pageLink(m.page)} <span data-mi="${b.method.indexOf(m)}"></span></h3>
      ${(m.figures || []).map(id => figHTML(figById(id))).join('')}
      <div class="md">${md(m.text)}</div>
      ${(m.formulas || []).map(f => `<div class="formula"><div class="tex" title="${esc(f.tex)}">${tex(f.tex)}</div><div class="md">${md(f.meaning)}</div></div>`).join('')}</div>`).join(''))}
    ${sec('figure', L('框架图精读', 'The framework figure'), fg && `${figHTML(figById(fg.id), true)}
      <div class="md">${md(fg.summary)}</div>
      ${fg.parts?.length ? `<h3>${L('逐块看', 'Part by part')}</h3><dl class="parts">${fg.parts.map(p => `<dt>${esc(p.name)}</dt><dd>${md(p.explain)}</dd>`).join('')}</dl>` : ''}
      ${fg.flow?.length ? `<h3>${L('跟着箭头走', 'Follow the arrows')}</h3><ol class="steps-n">${fg.flow.map(x => `<li>${md(x).replace(/^<p>|<\/p>$/g, '')}</li>`).join('')}</ol>` : ''}
      ${fg.design?.length ? `<h3>${L('为什么这样设计', 'Why it is built this way')}</h3>${ul(fg.design)}` : ''}
      ${fg.details?.length ? `<h3>${L('容易忽略的细节', 'Easy-to-miss details')}</h3>${ul(fg.details)}` : ''}`)}
    ${sec('figures', L('其他图表', 'Other figures'), b.figures?.length && b.figures.map(f => `${figHTML(figById(f.id)) || `<h3>${/^T/.test(f.id) ? L('表', 'Table') + ' ' + esc(f.id.slice(1)) : L('图', 'Figure') + ' ' + esc(f.id)}</h3>`}<div class="md">${md(f.explain)}</div>`).join(''))}
    ${sec('results', L('实验结论', 'Results'), ul(b.results))}
    ${sec('limitations', L('局限', 'Limitations'), ul(b.limitations))}
    ${sec('questions', L('思考题', 'Questions'), ul(b.questions))}
    <div class="byline">${esc(b.by || '')}${b.at ? ' · ' + new Date(b.at * 1000).toLocaleDateString() : ''}
      · <a data-act="brief">${L('重新生成', 'Regenerate')}</a> · <a data-act="delbrief">${L('删除解读', 'Delete')}</a></div>` + qaSection();
  qaPaperMarks();
}
function renderFigs() {
  const el = $('#figs'); if (!el || !P) return;
  el.innerHTML = P.figs.length ? `<p class="muted small">${L('从 PDF 里自动裁出来的图和表。点图片跳到论文里对应的位置。', 'Figures and tables cut out of the PDF. Click one to jump to it in the paper.')}</p>` + P.figs.map(f => figHTML(f)).join('')
    : `<div class="vocab-empty"><b>${L('没有识别到图表', 'No figures found')}</b>${L('这篇 PDF 里没有找到 “Figure N.” 开头的图注。', 'No captions starting with “Figure N.” were found in this PDF.')}</div>`;
}
async function onBriefClick(e) {
  const s = e.target.closest('[data-sec]');
  if (s) {
    const t = $('#b-' + s.dataset.sec) || $('#' + s.dataset.sec), toc = s.closest('.btoc');
    if (t) { t.style.scrollMarginTop = (toc ? toc.offsetHeight + 12 : 12) + 'px'; t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    return;
  }
  const qg = e.target.closest('[data-qago]'); if (qg) return qaGoSection(+qg.dataset.qago);
  const g = e.target.closest('[data-goto]'); if (g) return pGo(+g.dataset.goto);
  const fg = e.target.closest('[data-figgo]'); if (fg) return pReveal(+fg.dataset.figgo, +fg.dataset.y);
  const fr = e.target.closest('[data-fig]');
  if (fr) { const f = figById(fr.dataset.fig, fr.dataset.kind); return f ? pReveal(f.page, f.rect[1]) : toast(L('没找到这张图', 'Figure not found')); }
  const a = e.target.closest('[data-act]'); if (!a) return;
  if (a.dataset.act === 'brief') return briefDialog();
  if (a.dataset.act === 'delbrief' && await ask(L('删除这篇论文的 AI 解读？', 'Delete the AI guide for this paper?'))) {
    try { await api(`papers/${encodeURIComponent(P.id)}/brief`, { method: 'DELETE' }); P.brief = {}; renderBrief(); } catch (er) { toast(er.message); }
  }
}
function watchBrief(job, engine) {
  P.job = job; renderBrief();
  const bar = () => {
    const el = $('#jobbar'); if (!el || !P) return;
    el.innerHTML = P.job?.status === 'running' ? `<div class="jobbar">${icon('spark')}<span>${L(`${engine} 正在读论文、写解读，一般要 3–8 分钟…`, `${engine} is reading the paper. This usually takes 3–8 minutes…`)}</span></div>` : '';
  };
  bar();
  P.stopPoll?.();
  P.stopPoll = pollJob(job.id, async j => {
    if (!P) return;
    P.job = j; bar();
    if (j.status === 'running') return;
    if (j.status === 'done') { P.brief = j.result.brief; toast(L('AI 解读写好了', 'The AI guide is ready')); pShowTab('brief'); }
    else { toast(srvMsg(j.message)); renderBrief(); }
  }, 3000);
}
async function briefDialog() {
  const dlg = $('#dlg');
  let settings = {};
  try { settings = await api('settings'); } catch {}
  P.settings = settings;
  const auto = !!settings.provider && !['web', 'outline'].includes(settings.provider);
  const engine = settings.provider === 'claude-cli' ? 'Claude Code' : 'API';
  let lastChat = savedChat();
  dlg.innerHTML = `<form method="dialog" class="wiz studio">
    <div class="dlg-head"><div><h2>${L('AI 解读论文', 'Explain this paper with AI')}</h2>
      <p class="sub">${L('研究问题 → 解决思路 → 整体框架 → 摘要和引言翻译 → 方法逐节详解（配图）→ 框架图精读。', 'Problem → approach → framework → abstract and introduction → the method section by section, with figures → the framework figure in depth.')}</p></div>
      <button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">
      ${auto ? `<div class="auto-box"><button class="btn primary" type="button" id="bRun">${icon('spark')}${L(`用 ${engine} 自动解读`, `Explain with ${engine}`)}</button><span class="muted">${L('会把框架图等几张图一起发给它看', 'The framework figure and a few others are sent along')}</span></div>` : ''}
      <ol class="steps">
        <li><div class="st-h"><b>${L('复制提示词', 'Copy the prompt')}</b></div>
          <div class="row"><button class="btn ${auto ? '' : 'primary'}" type="button" id="bCopy">${icon('copy')}${L('复制提示词', 'Copy prompt')}</button>
            <span class="chats">${L('打开', 'Open')} ${chatLinks(lastChat)}</span></div></li>
        <li><div class="st-h"><b>${L('新开一个对话，把论文 PDF 拖进去，再粘贴提示词发送', 'Start a new chat, drop in the PDF, then paste the prompt and send')}</b></div>
          <p class="muted">${L('带上 PDF，AI 才看得到图，框架图会讲得好很多。', 'With the PDF attached the AI can see the figures, so the framework figure is explained much better.')}
            <a href="${P.paper.base}source.pdf" download="${esc((P.paper.meta?.arxiv || P.paper.title).replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80))}.pdf">${L('下载这篇 PDF', 'Download this PDF')}</a></p></li>
        <li><div class="st-h"><b>${L('把 AI 的完整回复粘贴到这里', 'Paste the full AI reply here')}</b></div>
          <p class="muted">${L('回复里有两个 ```json 代码块。中途断了就说“继续”，两段可以分两次粘贴保存。', 'The reply has two ```json blocks. If it stops, say “continue”; you can paste and save the two parts separately.')}</p>
          <textarea id="bText" spellcheck="false" placeholder="${L('点 AI 回复下方的“复制”按钮，然后在这里 Ctrl+V', 'Click “Copy” under the AI reply, then press Ctrl+V here')}"></textarea></li>
      </ol>
      <div class="test-msg" id="bMsg"></div>
    </div>
    <div class="dlg-foot"><span class="spacer"></span><button class="btn" value="cancel">${L('关闭', 'Close')}</button>
      <button class="btn primary" type="button" id="bSave" disabled>${L('保存解读', 'Save')}</button></div></form>`;
  const msg = (cls, html) => { const m = $('#bMsg'); m.className = 'test-msg ' + cls; m.innerHTML = html; };
  wireChats(dlg, n => { lastChat = n; });
  $('#bCopy').onclick = async () => {
    try {
      const r = await api(`papers/${encodeURIComponent(P.id)}/brief/prompt`, { method: 'POST', json: {} });
      await copyText(r.prompt);
      msg('ok', L(`已复制提示词（${r.prompt.length.toLocaleString()} 字）。去 ${lastChat} 粘贴发送。`, `Prompt copied (${r.prompt.length.toLocaleString()} characters). Paste it into ${lastChat} and send.`));
    } catch (e) { msg('bad', esc(e.message)); }
  };
  $('#bText').oninput = () => { $('#bSave').disabled = !$('#bText').value.trim(); };
  $('#bSave').onclick = async () => {
    try {
      const r = await api(`papers/${encodeURIComponent(P.id)}/brief/save`, { method: 'POST', json: { text: $('#bText').value, by: lastChat } });
      P.brief = r.brief; $('#bText').value = ''; $('#bSave').disabled = true;
      const names = Object.fromEntries(BRIEF_SECS());
      msg(r.missing.length ? 'ok' : 'ok', L(`已保存：${r.saved.map(k => names[k] || k).join('、')}。`, `Saved: ${r.saved.map(k => names[k] || k).join(', ')}.`) +
        (r.missing.length ? L(` 还缺 ${r.missing.map(k => names[k] || k).join('、')}，把第二个代码块也粘贴进来。`, ` Still missing: ${r.missing.map(k => names[k] || k).join(', ')}. Paste the other code block too.`) : ''));
      pShowTab('brief');
    } catch (e) { msg('bad', esc(e.message)); }
  };
  if ($('#bRun')) $('#bRun').onclick = async () => {
    try {
      const job = await api(`papers/${encodeURIComponent(P.id)}/brief/run`, { method: 'POST', json: {} });
      dlg.close(); pShowTab('brief'); watchBrief(job, engine);
    } catch (e) { msg('bad', esc(e.message)); }
  };
  dlg.showModal();
}

export { pShowTab, md, figById, figHTML, TEX_SYM, tex, pageLink, ul, BRIEF_SECS, renderBrief, renderFigs, onBriefClick, watchBrief, briefDialog };
