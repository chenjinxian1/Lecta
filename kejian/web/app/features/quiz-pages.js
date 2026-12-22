/* 做题的开始页和成绩单。只把 QZ 里的数据拼成 HTML，按钮由 views/quiz.js 处理 */
import { L, LANG, pl } from '../core/i18n.js';
import { QZ } from '../core/state.js';
import { esc, icon, pad2 } from '../core/util.js';
import { isEssay, minutes, missed } from '../components/essay.js';
import { fillAnswers, isFill } from '../components/quiz-fill.js';
import { quizInline, quizLine, quizText } from '../components/quiz-text.js';
import { chTitle, quizStats, stackBar } from './quiz-data.js';

const LET = 'ABCDEFGH';
const chName = c => esc(chTitle(c || {}).replace(/^.*?·\s*/, ''));
const chTag = k => /^\d+$/.test(k) ? L(`第 ${esc(k)} 章`, `Ch. ${esc(k)}`) : esc(k);
const nq = n => L(`${n} 题`, pl(n, 'question'));
const everWrong = q => (QZ.prog[q.n]?.wrong || 0) > 0;
const mins = qs => Math.max(1, Math.round(qs.reduce((a, q) => a + (isEssay(q) ? minutes(q) : 0.6), 0)));
// “24 道选择题，6 道大题”
function mix(qs) {
  const e = qs.filter(isEssay).length, f = qs.filter(isFill).length, c = qs.length - e - f;
  return [c && L(`${c} 道选择题`, `${c} multiple choice`), f && L(`${f} 道填空题`, `${f} fill-in`), e && L(`${e} 道大题`, `${e} essay`)].filter(Boolean).join(L('，', ', '));
}

// 开始页：题量、章节（点一章就从那一章开始）
function introHTML() {
  const { quiz } = QZ, qs = quiz.questions, weak = qs.filter(everWrong).length, essays = qs.some(isEssay), only = qs.every(isEssay), chs = Object.entries(quiz.chapters);
  const list = chs.length > 1 ? `<h2>${L('也可以只做一章', 'Or do one chapter')}</h2><ul class="qi-chs">${chs.map(([k, c]) => {
    const own = qs.filter(q => q.chapter === k); if (!own.length) return '';
    return `<li><button type="button" data-act="chapter" data-ch="${esc(k)}"><small>${chTag(k)}</small><span>${chName(c)}</span><em>${nq(own.length)}</em>${icon('right')}</button></li>`; }).join('')}</ul>` : '';
  return `<article class="qcard qintro enter">
    <h1>${esc(quiz.title)}</h1>
    <p class="qi-meta">${mix(qs)}${L('，大约 ', ', about ')}${mins(qs)}${L(' 分钟', ' min')}${!weak ? '' : only ? L(`，有 ${weak} 道标过再练`, `, ${weak} marked to practise`) : L(`，之前错过 ${weak} 题`, `, ${weak} wrong before`)}</p>
    ${essays ? `<ol class="qi-way"><li><b>${L('先自己答', 'Answer first')}</b><span>${L('写一段，或者只列关键词', 'Write a paragraph or just key words')}</span></li><li><b>${L('对照采分点', 'Check the points')}</b><span>${L('每条都有英文写法、讲解和课件原页', 'Each has an exam sentence, a note and its slide')}</span></li><li><b>${L('说会不会', 'Rate yourself')}</b><span>${L('还不熟的会进错题本', 'Shaky ones go to Mistakes')}</span></li></ol>` : ''}
    <div class="row"><button class="btn primary lg" data-act="start">${L('开始答题', 'Start')}${icon('right')}</button></div>
    ${list}
    <p class="qi-keys keys">${only ? '' : `<span><kbd>A</kbd>–<kbd>D</kbd> ${L('作答', 'answer')}</span>`}${essays ? `<span><kbd>Ctrl</kbd> + <kbd>Enter</kbd> ${L('对照采分点', 'check the points')}</span><span><kbd>1</kbd>–<kbd>9</kbd> ${L('勾采分点', 'tick a point')}</span><span><kbd>↑</kbd><kbd>↓</kbd> ${L('换采分点', 'next point')}</span>` : ''}<span><kbd>S</kbd> ${L('先看课件', 'see the slide')}</span><span><kbd>←</kbd><kbd>→</kbd> ${L('换题', 'move')}</span><span><kbd>Enter</kbd> ${L('下一步', 'next step')}</span></p>
  </article>`;
}

// 错题本的开始页：选课程，看这一轮的题来自哪些课件
function roundIntroHTML(hash) {
  const { round, quiz } = QZ, qs = quiz.questions, once = quiz.total - quiz.open;
  const tab = (id, name, k, color) => `<a href="${hash(id)}" ${round.course === id ? 'aria-current="true"' : ''}>${color ? `<i style="background:${esc(color)}"></i>` : ''}${esc(name)}<span>${k}</span></a>`;
  return `<article class="qcard qround enter">
    <h1>${L('错题本', 'Mistakes')}</h1>
    <p>${L(`还有 ${quiz.open} 道没做对${once ? `，${once} 道做对过一次` : ''}。同一题做对两次，就从这里拿掉。`, `${pl(quiz.open, 'question')} still wrong${once ? `, ${once} right once` : ''}. A question leaves after you get it right twice.`)}</p>
    ${round.by.length > 1 ? `<nav class="picks" aria-label="${L('按课程选', 'By course')}">${tab('', L('全部课程', 'All courses'), round.all)}${round.by.map(c => tab(c.id, c.name, c.n, c.color)).join('')}</nav>` : ''}
    <button class="btn primary lg" data-act="start">${L(`开始这一轮，${qs.length} 题`, `Start this round, ${pl(qs.length, 'question')}`)}${icon('right')}</button>
    <h2>${L('这一轮的题来自', 'This round comes from')}</h2>
    <ul class="qi-chs">${Object.entries(quiz.chapters).map(([k, c]) => `<li><div><span>${esc(chTitle(c))}</span><em>${nq(qs.filter(q => q.chapter === k).length)}</em></div></li>`).join('')}</ul>
  </article>`;
}

// 成绩单里的一道错题（选择、填空）
function wrongHTML(q, i) {
  const zh = LANG === 'zh', a = QZ.ans[q.n], typed = QZ.typed[q.n] || [];
  const exp = zh ? (q.exp_zh || q.exp_en || q.why) : (q.exp_en || q.why || q.exp_zh);
  const opt = k => `${LET[k]}. ${quizInline((zh && q.opts_zh?.[k]) || q.opts[k])}`;
  const mine = isFill(q) ? (typed.some(Boolean) ? esc(q.blanks.map((_, k) => typed[k] || '—').join('；')) : '') : opt(a);
  return `<li><button class="qs-q" data-act="goto" data-qi="${i}"><span class="num">${pad2(q.n)}</span>${esc(quizLine(zh && q.q_zh ? q.q_zh : q.q))}</button>
    <div class="qs-ans">${mine ? `<span class="bad">${icon('x')}${mine}</span>` : ''}<span class="ok">${icon('check')}${isFill(q) ? esc(fillAnswers(q, typed).join('；')) : opt(q.ans)}</span></div>
    ${exp ? `<details><summary>${L('解析', 'Explanation')}${icon('right')}</summary><div class="muted qrich">${quizText(exp)}</div></details>` : ''}</li>`;
}
// 一道大题漏掉的采分点。题目只写最后那句要答什么，情景不重复
const asks = s => quizLine(String(s).trim().split(/\n\s*\n/).pop());
function gapsHTML(q, i, gone) {
  const zh = LANG === 'zh', ch = QZ.quiz.chapters[q.chapter] || {};
  return `<li><button class="qs-q" data-act="goto" data-qi="${i}"><span class="num">${pad2(q.n)}</span>${esc(asks(zh && q.q_zh ? q.q_zh : q.q))}</button>
    <ul class="qs-gaps">${gone.map(k => { const p = q.points[k]; return `<li><b>${esc(p.t)}</b>${zh && p.zh ? `<span>${esc(p.zh)}</span>` : ''}${p.page && ch.deck && ch.deck_ok ? `<a href="#/deck/${encodeURIComponent(ch.deck)}/${p.page}" data-back="${q.n}">${L(`第 ${p.page} 页`, `Slide ${p.page}`)}</a>` : ''}${p.en ? `<p>${esc(p.en)}</p>` : ''}</li>`; }).join('')}</ul></li>`;
}

// 成绩单：总分、每章、漏掉的采分点、错题
function summaryHTML(hitOf) {
  const { quiz, ans } = QZ, qs = quiz.questions, s = quizStats(qs, ans), done = s.right + s.wrong, only = qs.every(isEssay);
  const pct = done ? Math.round(s.right / done * 100) : 0, R0 = 52, C = 2 * Math.PI * R0;
  const wrong = qs.map((q, i) => [q, i]).filter(([q]) => ans[q.n] != null && ans[q.n] !== q.ans), red = wrong.filter(([q]) => !isEssay(q));
  const gaps = qs.map((q, i) => [q, i, isEssay(q) && ans[q.n] != null ? missed(q, hitOf(q)) : []]).filter(x => x[2].length);
  const say = !done ? L('还没开始做题', 'No answers yet')
    : only ? (gaps.length ? L('把漏掉的采分点再看一遍', 'Go over the points you missed') : wrong.length ? L('要点都写到了，再练练熟', 'You covered every point. Practise a little more') : L('采分点都写到了', 'You covered every point'))
      : pct >= 90 ? L('非常扎实！', 'Excellent!') : pct >= 75 ? L('掌握得不错', 'Good work') : pct >= 60 ? L('及格了，再看看错题', 'A pass. Review the ones you missed') : L('先回课件把错题对应的页再读一遍', 'Go back to the slides for the ones you missed');
  const chRows = Object.entries(quiz.chapters).map(([k, c]) => { const cs = quizStats(qs.filter(q => q.chapter === k), ans); return cs.total ? `<div class="qch"><span>${chName(c)}</span>${stackBar(cs)}<em>${cs.right}/${cs.total}</em></div>` : ''; });
  const nGaps = gaps.reduce((a, x) => a + x[2].length, 0);
  return `<article class="qcard qsum enter">
    <div class="qs-top">
      <svg class="ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${R0}" class="bg"/><circle cx="60" cy="60" r="${R0}" class="fg ${pct >= 60 ? 'ok' : 'bad'}" style="--c:${C}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct / 100)}"/>
        <text x="60" y="58" text-anchor="middle" class="pct">${done ? pct + '%' : '—'}</text><text x="60" y="78" text-anchor="middle" class="lbl">${only ? L('会了', 'can answer') : L('正确率', 'accuracy')}</text></svg>
      <div><h1>${say}</h1>
        <p class="qs-nums"><b class="ok">${s.right}</b> ${only ? L('会了', 'can answer') : L('对', 'right')}<b class="bad">${s.wrong}</b> ${only ? L('再练', 'to practise') : L('错', 'wrong')}${s.todo ? `<b>${s.todo}</b> ${L('未做', 'to do')}` : ''}</p>
        <div class="row wrap">
          ${s.todo ? `<button class="btn primary" data-act="todo">${L('继续做没做的题', 'Finish the rest')}${icon('right')}</button>` : ''}
          ${wrong.length ? `<button class="btn ${s.todo ? '' : 'primary'}" data-act="redowrong">${icon('redo')}${only ? L(`再练 ${wrong.length} 道`, `Practise ${wrong.length} again`) : L(`重做 ${wrong.length} 道错题`, `Redo ${wrong.length} wrong`)}</button>` : ''}
          ${QZ.round ? `<button class="btn ${wrong.length || s.todo ? '' : 'primary'}" data-act="again">${icon('redo')}${L('换一轮新的', 'New round')}</button>` : `<button class="btn ghost" data-act="again">${icon('redo')}${L('全部重来', 'Start over')}</button>`}
          <a class="btn ghost" href="#/quizzes">${L('返回题库', 'All quizzes')}</a>
        </div></div>
    </div>
    ${gaps.length ? `<h2>${L(`漏掉的 ${nGaps} 条采分点`, `${pl(nGaps, 'point')} you missed`)}<small>${L('考前看这一张就行', 'Read this before the exam')}</small></h2><ol class="qs-wrong">${gaps.map(x => gapsHTML(...x)).join('')}</ol>` : ''}
    ${red.length ? `<h2>${L('错题回顾', 'Review what you missed')}</h2><ol class="qs-wrong">${red.map(x => wrongHTML(...x)).join('')}</ol>` : ''}
    ${chRows.filter(Boolean).length > 1 ? `<h2>${QZ.round ? L('按课件', 'By deck') : L('各章节', 'By chapter')}</h2><div class="qs-chs">${chRows.join('')}</div>` : ''}
  </article>`;
}

export { chName, chTag, everWrong, introHTML, roundIntroHTML, summaryHTML };
