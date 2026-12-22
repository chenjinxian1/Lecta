/* 从课件跳回题目 / 单词本 / 冲刺的小按钮：跳走之前 setBack(说明)，课件和题目的顶栏里显示 backChip() */
import { L } from './i18n.js';
import { esc, icon } from './util.js';

function setBack(label) { sessionStorage.setItem('kj.back', JSON.stringify({ hash: location.hash, label, at: Date.now() })); }
function backChip() {
  let b = null; try { b = JSON.parse(sessionStorage.getItem('kj.back') || 'null'); } catch {}
  if (!b || Date.now() - b.at > 3 * 3600e3) return '';
  return `<a class="chip-btn back" href="${esc(b.hash)}" title="${L('回到刚才的位置', 'Back to where you were')}">${icon('left')}<span class="lbl">${esc(b.label)}</span></a>`;
}

export { setBack, backChip };
