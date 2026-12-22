/* 划词：在课件、讲解、题目、论文上拖选 / 双击 / 单击一个词，弹出词典（论文另有翻译和批注，见 paper-marks.js） */
import { P, QZ, R } from '../core/state.js';
import { $ } from '../core/util.js';
import { hidePop, lookup, pop, snapToWords } from './lookup.js';
import { paperSelection } from './paper-marks.js';
import { addHighlight, hlDots, selHighlight, showHlPop, tlText } from './qa.js';

let downAt = null;
document.addEventListener('mousedown', e => { downAt = { x: e.clientX, y: e.clientY }; if (!pop.hidden && !e.target.closest('.pop')) hidePop(); });
document.addEventListener('mouseup', e => {
  if ((!R && !QZ && !P) || R?.editing || P?.pinMode || e.target.closest('.pop, .dball, .tools, .strip, .tabs, .nav, .topnav, [data-say], [data-act], button, input, textarea, select, dialog, a, aside.panel')) return;
  const moved = downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4;
  const wordSpan = e.target.closest('.tl span, .flow .fw');
  const detail = e.detail;
  setTimeout(() => {
    const sel = getSelection();
    if (P) return paperSelection(sel, wordSpan, moved, detail);
    if (wordSpan && !moved && detail === 1 && (!sel || sel.isCollapsed)) {
      const tn = wordSpan.firstChild;
      const m = tn.data.match(/[A-Za-z][A-Za-z'’-]*[A-Za-z]|[A-Za-z]/);
      if (!m) return;
      const r = document.createRange(); r.setStart(tn, m.index); r.setEnd(tn, m.index + m[0].length);
      sel.removeAllRanges(); sel.addRange(r);
    }
    if (!sel || sel.isCollapsed) return;
    snapToWords(sel);
    const range = sel.getRangeAt(0);
    const hl = selHighlight(range);
    const rect = range.getBoundingClientRect();
    const at = { x: rect.left, y: rect.bottom, top: rect.top };
    const inTl = $('#tl')?.contains(range.commonAncestorContainer);
    let q = (inTl ? tlText(range) : sel.toString()).replace(/[‘’]/g, "'").replace(/\s+/g, ' ').replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '').trim();
    if (!q || /[一-鿿]/.test(q) || q.length > 60 || q.split(' ').length > 6) { if (hl) showHlPop(hl, at); return; }
    q = q.replace(/'s$/i, '');
    lookup(q, at, { dots: hl && hlDots(), pick: c => addHighlight(hl, c) });
  }, 10);
});
