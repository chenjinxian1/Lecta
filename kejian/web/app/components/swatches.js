/* 选颜色：课程和论文文件夹共用。颜色名读屏能念出来，鼠标停一下也能看到 */
import { L } from '../core/i18n.js';
import { $$ } from '../core/util.js';

const NAMES = () => ({ '#0e5d6f': L('青', 'Teal'), '#a63d2f': L('红', 'Red'), '#6b4fa0': L('紫', 'Purple'), '#2e7d4f': L('绿', 'Green'), '#b8791f': L('赭', 'Ochre'), '#3d5a99': L('蓝', 'Blue'), '#8a5a44': L('棕', 'Brown'), '#4a463e': L('灰', 'Grey') });
const SWATCHES = ['#0e5d6f', '#a63d2f', '#6b4fa0', '#2e7d4f', '#b8791f', '#3d5a99', '#8a5a44', '#4a463e'];

function swatchesHTML(cur) {
  const names = NAMES();
  return `<div class="swatches" role="group" aria-label="${L('颜色', 'Colour')}">${SWATCHES.map(c => `<button type="button" data-c="${c}" style="background:${c}" class="sw ${c === cur ? 'on' : ''}" aria-pressed="${c === cur}" title="${names[c]}" aria-label="${names[c]}"></button>`).join('')}</div>`;
}
function wireSwatches(box, onPick) {
  $$('.swatches [data-c]', box).forEach((b, _, all) => b.onclick = () => { all.forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); onPick(b.dataset.c); });
}

export { SWATCHES, swatchesHTML, wireSwatches };
