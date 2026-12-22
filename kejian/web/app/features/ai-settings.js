/* AI 设置表单：设置页里直接内嵌，阅读器等处用对话框打开，两处是同一份代码 */
import { api, toast } from '../core/api.js';
import { L, LANG, setLangLocal } from '../core/i18n.js';
import { rerender } from '../core/nav.js';
import { R, emit } from '../core/state.js';
import { $, esc, icon } from '../core/util.js';

const MODES = () => [
  { id: 'web', name: L('网页版 AI', 'AI in browser'), tag: L('推荐 · 免 Key', 'Recommended · no key'), desc: L('用你已有的 ChatGPT / Claude / Kimi / DeepSeek 网页账号：复制提示词、粘贴回复，几分钟搞定一整章。', 'Use your ChatGPT / Claude / Kimi / DeepSeek account: copy a prompt, paste the reply back. A whole chapter takes minutes.') },
  { id: 'claude-cli', name: 'Claude Code', tag: L('订阅账号 · 自动', 'Subscription · automatic'), desc: L('电脑上装了 Claude Code 并登录了 Claude 订阅？一键自动批量生成，用的是订阅额度。', 'Claude Code installed and signed in to a Claude plan? Generate in one click using your plan’s usage.') },
  { id: 'api', name: 'API Key', tag: L('自动 · 按量付费', 'Automatic · pay per use'), desc: L('Claude、OpenAI、DeepSeek、通义、Kimi、Ollama… 填入 Key，全自动、可并发。', 'Claude, OpenAI, DeepSeek, Qwen, Kimi, Ollama… Enter a key; fully automatic and parallel.') },
  { id: 'outline', name: L('离线提纲', 'Offline outline'), tag: L('不用 AI', 'No AI'), desc: L('直接把页面文字整理成提纲，之后随时可以换成 AI 重写。', 'Turn the slide text into an outline. You can rewrite it with AI later.') },
];
const modeOf = prov => (prov === 'web' || prov === 'claude-cli' || prov === 'outline') ? prov : 'api';
/* AI 设置表单：设置页里直接内嵌，阅读器等处用对话框打开，两处是同一份代码。 */
function aiFormHTML(s) {
  const mode = modeOf(s.provider);
  const apiProv = mode === 'api' ? s.provider : 'anthropic';
  const opts = Object.entries(s.presets).filter(([k]) => modeOf(k) === 'api')
    .map(([k, p]) => `<option value="${k}" ${k === apiProv ? 'selected' : ''}>${esc(p.label)}</option>`).join('');
  return `<div class="aiform">
      <div class="modes" role="radiogroup">${MODES().map(m => `
        <button type="button" class="mode" role="radio" data-mode="${m.id}">
          <b>${m.name}</b><em>${m.tag}</em><span>${m.desc}</span></button>`).join('')}</div>

      <div class="msec" data-for="web">
        <label class="field"><span>${L('每组几页', 'Pages per batch')}</span><select id="sBatch">
          ${[5, 8, 12, 20].map(v => `<option ${+s.batch === v ? 'selected' : ''}>${v}</option>`).join('')}</select>
          <small>${L('一组复制粘贴一次。页数越多次数越少，但太多时网页版可能写不完，8 页左右最稳。', 'One copy-paste per batch. Bigger batches mean fewer rounds, but web chats may stop early; about 8 pages is safest.')}</small></label>
      </div>

      <div class="msec" data-for="claude-cli">
        <div class="status ${s.claude_cli ? 'ok' : 'bad'}">${s.claude_cli ? L('✓ 已检测到本机的 Claude Code。第一次用请点“测试连接”确认已登录。', '✓ Claude Code found on this computer. Click “Test connection” the first time to check you are signed in.') :
          L('没有检测到 Claude Code。安装后在终端运行一次 <code>claude</code> 用你的账号登录，再回来点“测试连接”。', 'Claude Code was not found. Install it, run <code>claude</code> once in a terminal to sign in, then click “Test connection”.')}</div>
        <div class="two">
          <label class="field"><span>${L('模型', 'Model')}</span><select id="sCliModel">
            ${[['', L('账号默认', 'Account default')], ['sonnet', L('Sonnet（快、省额度）', 'Sonnet (fast, light on usage)')], ['opus', L('Opus（更细致）', 'Opus (more thorough)')]].map(([v, l]) => `<option value="${v}" ${s.cli_model === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" class="sImg" ${s.send_images ? 'checked' : ''}><span>${L('让它看幻灯片图片', 'Let it see slide images')}<br><small class="muted">${L('图表页更准，稍慢一些', 'Better on charts, a bit slower')}</small></span></label>
        </div>
        <small class="muted">${L('每页调用一次 Claude Code，最多同时 2 页，消耗的是你的订阅用量。', 'One Claude Code call per page, at most 2 at a time, using your plan’s usage.')}</small>
      </div>

      <div class="msec" data-for="api">
        <label class="field"><span>${L('服务商', 'Provider')}</span><select id="sProv">${opts}</select><small id="sProvHint"></small></label>
        <div class="two">
          <label class="field"><span>${L('模型', 'Model')}</span><input type="text" id="sModel" value="${esc(mode === 'api' ? s.model : '')}"></label>
          <label class="field" id="sBaseF"><span>${L('接口地址 Base URL', 'Base URL')}</span><input type="text" id="sBase" value="${esc(mode === 'api' ? s.base_url : '')}" placeholder="${L('留空使用官方地址', 'Leave empty for the official endpoint')}"></label>
        </div>
        <label class="field"><span>API Key</span>
          <input type="password" id="sKey" placeholder="${s.api_key_set ? L('已保存：', 'Saved: ') + esc(s.api_key_hint) + L('（留空保持不变）', ' (leave empty to keep)') : (s.env_key_set ? L('已从环境变量读取，可留空', 'Read from an environment variable; can stay empty') : L('粘贴你的 API Key', 'Paste your API key'))}" autocomplete="off">
          <small>${L('Key 只保存在本机的 config.local.json 里，不会上传到任何地方。', 'The key is stored only in config.local.json on this computer and is never uploaded.')}</small></label>
        <div class="two">
          <label class="field" id="sEffF"><span>${L('推理强度（Claude）', 'Effort (Claude)')}</span><select id="sEff">
            ${['low', 'medium', 'high'].map(v => `<option ${s.effort === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
          <label class="field"><span>${L('并发数', 'Parallel requests')}</span><input type="number" id="sConc" min="1" max="8" value="${s.concurrency}"></label>
        </div>
        <label class="check"><input type="checkbox" class="sImg" ${s.send_images ? 'checked' : ''}><span>${L('把幻灯片图片一起发给模型', 'Send slide images to the model')}<br><small class="muted">${L('图表页更准；模型不支持看图时自动退回纯文字', 'Better on charts; falls back to text if the model cannot read images')}</small></span></label>
      </div>

      <label class="field"><span>${L('学习语言（界面、查词释义、单词本和 AI 讲解）', 'Study language (interface, definitions, word book and AI notes)')}</span><select id="sLang">
        <option value="zh" ${s.language === 'zh' ? 'selected' : ''}>中文（保留英文术语）</option>
        <option value="en" ${s.language === 'en' ? 'selected' : ''}>English</option></select></label>
      <div class="test-msg" id="sMsg"></div>
</div>`;
}
function wireAiForm(root, s, { onSaved, actions } = {}) {
  const q = sel => root.querySelector(sel);
  let mode = modeOf(s.provider);
  const prov = q('#sProv');
  const syncProv = fill => {
    const p = s.presets[prov.value];
    q('#sEffF').style.visibility = prov.value === 'anthropic' ? 'visible' : 'hidden';
    q('#sBaseF').style.display = prov.value === 'anthropic' ? 'none' : '';
    if (fill) { q('#sModel').value = p.model; q('#sBase').value = p.base_url; }
    q('#sProvHint').textContent = prov.value === 'anthropic' ? L('官方 anthropic SDK，结构化输出 + 提示缓存。', 'Official anthropic SDK with structured output and prompt caching.') : L('OpenAI 及兼容接口（DeepSeek、通义、Kimi、Ollama 等）。', 'OpenAI and compatible APIs (DeepSeek, Qwen, Kimi, Ollama…).');
  };
  const setMode = m => {
    mode = m;
    root.querySelectorAll('.mode').forEach(b => b.setAttribute('aria-checked', b.dataset.mode === m));
    root.querySelectorAll('.msec').forEach(x => { x.hidden = x.dataset.for !== m; });
    actions.querySelector('#sTest').style.visibility = (m === 'claude-cli' || m === 'api') ? 'visible' : 'hidden';
    q('#sMsg').textContent = '';
  };
  root.querySelectorAll('.mode').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  root.querySelectorAll('.sImg').forEach(c => c.onchange = () => root.querySelectorAll('.sImg').forEach(o => { o.checked = c.checked; }));
  prov.onchange = () => syncProv(true);
  syncProv(mode !== 'api');
  setMode(mode);

  const collect = () => {
    const base = { language: q('#sLang').value, lang_chosen: true, send_images: q('.sImg').checked, batch: +q('#sBatch').value, cli_model: q('#sCliModel').value };
    if (mode !== 'api') return { ...base, provider: mode };
    return { ...base, provider: prov.value, model: q('#sModel').value.trim(), base_url: q('#sBase').value.trim(), effort: q('#sEff').value,
      concurrency: Math.max(1, Math.min(8, +q('#sConc').value || 3)), ...(q('#sKey').value.trim() ? { api_key: q('#sKey').value.trim() } : {}) };
  };
  const applied = r => { if (R) { R.settings = r; emit('notes'); } };
  actions.querySelector('#sSave').onclick = async e => {
    e.preventDefault();
    let r;
    try { r = await api('settings', { method: 'PUT', json: collect() }); } catch (err) { return toast(err.message); }
    applied(r);
    q('#sKey').value = '';
    toast(L('设置已保存', 'Settings saved'));
    onSaved?.(r);
    if (r.language !== LANG) { setLangLocal(r.language); rerender(); }
  };
  actions.querySelector('#sTest').onclick = async () => {
    const msg = q('#sMsg'); msg.className = 'test-msg'; msg.textContent = L('正在测试…（Claude Code 第一次启动可能要十几秒）', 'Testing… (Claude Code can take a few seconds to start the first time)');
    try {
      applied(await api('settings', { method: 'PUT', json: collect() }));
      const r = await api('settings/test', { method: 'POST', json: {} });
      msg.className = 'test-msg ' + (r.ok ? 'ok' : 'bad'); msg.textContent = r.message;
    } catch (err) { msg.className = 'test-msg bad'; msg.textContent = err.message; }
  };
}
const aiActionsHTML = () => `<button class="btn" type="button" id="sTest">${L('测试连接', 'Test connection')}</button><span class="spacer"></span>`;
/* 在对话框里改 AI 设置（阅读器、生成向导里用）；“全部设置”跳到设置页 */
async function openSettings() {
  const s = await api('settings');
  const dlg = $('#dlg');
  dlg.innerHTML = `<form method="dialog" class="settings">
    <div class="dlg-head"><h2>${L('讲解怎么生成？', 'How should notes be written?')}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body">${aiFormHTML(s)}</div>
    <div class="dlg-foot">${aiActionsHTML()}<a class="btn ghost" href="#/settings/ai" id="sAll">${L('全部设置', 'All settings')}</a>
      <button class="btn" value="cancel">${L('取消', 'Cancel')}</button><button class="btn primary" id="sSave">${L('保存', 'Save')}</button></div></form>`;
  wireAiForm(dlg, s, { actions: dlg, onSaved: () => dlg.close() });
  $('#sAll').onclick = () => dlg.close();
  dlg.showModal();
}

export { MODES, modeOf, aiActionsHTML, aiFormHTML, openSettings, wireAiForm };
