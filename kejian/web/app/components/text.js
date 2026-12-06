/* 纯文本 → HTML：AI 回复里的一点点 Markdown、不联网的简易 LaTeX。不碰 DOM，可以直接在 node 里测试。 */
import { esc } from '../core/util.js';

// AI 回复里的一点点 Markdown：段落、加粗、行内代码、“图 3 / Figure 3” 链接
function md(s) {
  return String(s || '').split(/\n{2,}/).map(par => `<p>${esc(par)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/(Figure|Fig\.|Table|Tab\.|图|表)\s?(\d+)/g, (m0, k, n) => `<a class="figref" data-fig="${n}" data-kind="${/^(Table|Tab|表)/.test(k) ? 'table' : 'figure'}">${m0}</a>`)
    .replace(/\n/g, '<br>')}</p>`).join('');
}
/* 不联网的简易 LaTeX 显示：常见符号、上下标、分式、粗体；看不懂的命令原样留着 */
const TEX_SYM = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω', sum: '∑', prod: '∏', int: '∫', partial: '∂', nabla: '∇', infty: '∞',
  cdot: '·', times: '×', pm: '±', leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', approx: '≈', sim: '∼', propto: '∝', in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cup: '∪', cap: '∩',
  forall: '∀', exists: '∃', rightarrow: '→', to: '→', leftarrow: '←', Rightarrow: '⇒', mapsto: '↦', lVert: '‖', rVert: '‖', Vert: '‖', lvert: '|', rvert: '|', langle: '⟨', rangle: '⟩',
  ldots: '…', cdots: '⋯', dots: '…', quad: '\u2003', qquad: '\u2003\u2003', top: '⊤', circ: '∘', odot: '⊙', oplus: '⊕', otimes: '⊗', log: 'log', exp: 'exp', min: 'min', max: 'max', arg: 'arg', sin: 'sin', cos: 'cos' };
function tex(src) {
  let i = 0;
  const s = String(src || '');
  const group = () => {            // 读一个 {…} 或一个字符 / 命令
    while (s[i] === ' ') i++;
    if (s[i] === '{') { i++; const out = run('}'); i++; return out; }
    if (s[i] === '\\') return cmd();
    return esc(s[i++] || '');
  };
  const cmd = () => {
    i++;
    const m = /^[A-Za-z]+/.exec(s.slice(i));
    if (!m) { const c = s[i++] || ''; return c === ',' || c === ';' || c === ' ' ? ' ' : c === '!' ? '' : esc(c); }
    const name = m[0]; i += name.length;
    if (name === 'frac' || name === 'dfrac' || name === 'tfrac') { const a = group(), b = group(); return `<span class="tfrac"><span>${a}</span><span>${b}</span></span>`; }
    if (name === 'sqrt') { return `√<span class="tov">${group()}</span>`; }
    if (/^(mathbf|boldsymbol|bm)$/.test(name)) return `<b>${group()}</b>`;
    if (/^(mathrm|text|textrm|operatorname|mathsf)$/.test(name)) return `<span class="trm">${group()}</span>`;
    if (/^(mathcal|mathscr)$/.test(name)) return `<span class="tcal">${group()}</span>`;
    if (name === 'mathbb') {        // 先看原文字母（group() 会给字母加 <i>，查不到表）
      while (s[i] === ' ') i++;
      const m2 = /^\{\s*([A-Za-z])\s*\}|^([A-Za-z])/.exec(s.slice(i)), ch = m2 && (m2[1] || m2[2]);
      const BB = { R: 'ℝ', N: 'ℕ', Z: 'ℤ', E: '𝔼', C: 'ℂ', Q: 'ℚ' };
      if (ch && BB[ch]) { i += m2[0].length; return BB[ch]; }
      return group();
    }
    if (name === 'hat' || name === 'widehat') return `${group()}\u0302`;
    if (name === 'bar' || name === 'overline') return `<span class="tov">${group()}</span>`;
    if (name === 'tilde' || name === 'widetilde') return `${group()}\u0303`;
    if (name === 'dot') return `${group()}\u0307`;
    if (name === 'vec') return `${group()}\u20d7`;
    if (/^(left|right|big|Big|bigg|Bigg|bigl|bigr|Bigl|Bigr|displaystyle|limits|nolimits)$/.test(name)) return '';
    return TEX_SYM[name] ?? `\\${esc(name)}`;
  };
  const run = end => {
    let out = '';
    while (i < s.length && s[i] !== end) {
      const c = s[i];
      if (c === '\\') out += cmd();
      else if (c === '{') { i++; out += run('}'); i++; }
      else if (c === '_' || c === '^') { i++; const g = group(); out += c === '_' ? `<sub>${g}</sub>` : `<sup>${g}</sup>`; }
      else if (c === '&') { i++; out += ' '; }
      else { i++; out += /[A-Za-z]/.test(c) ? `<i>${c}</i>` : esc(c); }
    }
    return out;
  };
  try { return run(null); } catch { return esc(s); }
}

export { md, TEX_SYM, tex };
