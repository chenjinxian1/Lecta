/* 小工具：$ / $$ 选择器、esc 转义、icon、本地偏好 store */

/* ================================================================ 工具 */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad3 = n => String(n).padStart(3, '0');
const pad2 = n => String(n).padStart(2, '0');
const icon = id => `<svg class="icon"><use href="#i-${id}"/></svg>`;
const store = {
  get(k, d) { try { const v = localStorage.getItem('kj.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('kj.' + k, JSON.stringify(v)); return true; } catch { return false; } },
};

async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return; } catch {}
  const ta = Object.assign(document.createElement('textarea'), { value: t });
  ta.style.cssText = 'position:fixed;opacity:0'; $('#dlg').appendChild(ta); ta.select();
  document.execCommand('copy'); ta.remove();
}

export { $, $$, esc, pad3, pad2, icon, store, copyText };
