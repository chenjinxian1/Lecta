/* 设置页与 AI 设置 */
import { api, ask, toast } from '../core/api.js';
import { L, LANG, setLangLocal, switchLang } from '../core/i18n.js';
import { ACCENTS, APP, applyPrefs } from '../core/prefs.js';
import { autoSpeak, setAutoSpeak } from '../core/speech.js';
import { setDictBall } from '../features/dictball.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { vbGoal, vbNewPerDay } from '../features/vocab-data.js';
import { phoneDialog } from '../features/phone-connect.js';
import { pageBar, refreshNav, route, sideRefresh, wireBar } from '../router.js';
import { aiDialog, importPackage } from './home.js';
import { R, renderNotes } from './reader.js';
import { RV_MODES } from './review.js';
import { VB_GROUPS } from './vocab.js';

/* ================================================================ AI 设置 */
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
  const applied = r => { if (R) { R.settings = r; if (!R.editing) renderNotes(); } };
  actions.querySelector('#sSave').onclick = async e => {
    e.preventDefault();
    let r;
    try { r = await api('settings', { method: 'PUT', json: collect() }); } catch (err) { return toast(err.message); }
    applied(r);
    q('#sKey').value = '';
    toast(L('设置已保存', 'Settings saved'));
    onSaved?.(r);
    if (r.language !== LANG) { setLangLocal(r.language); route(); }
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

/* ================================================================ 设置页 */
const SET_SECTIONS = () => [['look', 'image', L('外观', 'Appearance')], ['read', 'book', L('阅读', 'Reading')], ['words', 'cards', L('单词本', 'Word book')],
  ['ai', 'spark', L('语言与 AI', 'Language & AI')], ['data', 'folder', L('数据', 'Data')], ['keys', 'note', L('快捷键', 'Shortcuts')]];
async function showSettings() {
  document.body.classList.remove('reading');
  document.title = L('设置', 'Settings') + ' · ' + APP();
  const seg = (key, opts, cur) => `<div class="seg" data-pref="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const tog = (key, on) => `<button class="tog ${on ? 'on' : ''}" data-tog="${key}" role="switch" aria-checked="${!!on}"><i></i></button>`;
  const sel = (key, opts, cur) => `<select data-sel="${key}">${opts.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const row = (t, d, ctl) => `<div class="set-row"><div><b>${t}</b>${d ? `<small>${d}</small>` : ''}</div><div class="set-ctl">${ctl}</div></div>`;
  const sizes = [[0.92, L('小', 'Small')], [1, L('标准', 'Default')], [1.08, L('大', 'Large')], [1.16, L('特大', 'Larger')]];
  const kbd = k => k.split(' ').map(x => `<kbd>${x}</kbd>`).join(' ');
  const keys = [
    [L('读课件', 'Reading slides'), [['← →', L('上一页 / 下一页（空格也能翻页）', 'Previous / next page (Space also turns)')], ['Home End', L('第一页 / 最后一页', 'First / last page')], ['S', L('给这一页加星', 'Star this page')], ['Esc', L('关掉查词弹窗', 'Close the dictionary popup')]]],
    [L('悬浮词典', 'Floating dictionary'), [['/', L('打开词典（不在输入框里时）', 'Open the dictionary (outside text boxes)')], ['Enter', L('查询', 'Look up')], ['Esc', L('关掉词典', 'Close the dictionary')]]],
    [L('读论文', 'Reading papers'), [['N', L('在页面上贴便签', 'Pin a sticky note on the page')]]],
    [L('做题', 'Quizzes'), [['1–4 A–D', L('选答案', 'Pick an answer')], ['Enter →', L('下一题', 'Next question')], ['←', L('上一题', 'Previous question')]]],
    [L('背单词', 'Word review'), [['Space', L('翻面 / 显示答案', 'Flip / show the answer')], ['1 2 3 4', L('忘了 / 模糊 / 认识 / 太简单', 'Forgot / Hard / Good / Easy')], ['Enter', L('用建议的评分', 'Use the suggested grade')], ['P', L('发音', 'Pronounce')], ['Esc', L('结束复习', 'End the session')]]],
    [L('单词本', 'Word book'), [['← →', L('详情里看上一个 / 下一个词', 'Previous / next word in the detail panel')], ['R', L('复习正在看的词', 'Review the word you are looking at')], ['Esc', L('关掉详情', 'Close the detail panel')]]],
  ];
  $('#app').innerHTML = pageBar('settings') + `
    <main class="lib setpage">
      <div class="lib-head"><div><h1>${L('设置', 'Settings')}</h1><p>${L('外观、阅读、单词本和 AI 的偏好。外观和阅读设置只保存在这台设备的浏览器里。', 'Preferences for appearance, reading, the word book and AI. Appearance and reading settings are saved in this browser only.')}</p></div></div>
      <div class="set-wrap">
        <nav class="set-nav">${SET_SECTIONS().map(([k, ic, l]) => `<button data-go="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}</nav>
        <div class="set-body">
          <section class="set-card" id="set-look"><h2>${icon('image')}${L('外观', 'Appearance')}</h2>
            ${row(L('主题', 'Theme'), L('跟随系统会随电脑的深浅色自动切换', '“System” follows your computer’s light or dark mode'), seg('theme', [['auto', L('跟随系统', 'System')], ['light', L('浅色', 'Light')], ['dark', L('深色', 'Dark')]], store.get('theme', null) || 'auto'))}
            ${row(L('主题色', 'Accent colour'), L('按钮、链接和高亮用的颜色', 'Used for buttons, links and highlights'), `<div class="accents" data-pref="accent">${ACCENTS().map(([k, c, l]) => `<button data-v="${k}" class="${store.get('accent', 'teal') === k ? 'on' : ''}" style="--sw:${c}" title="${l}"><i></i></button>`).join('')}</div>`)}
            ${row(L('界面大小', 'Interface size'), L('课程、单词本、设置等页面的文字和间距', 'Text and spacing on the course, word book and settings pages'), seg('uiSize', sizes, store.get('uiSize', 1)))}
            ${row(L('侧边栏', 'Sidebar'), L('收起后只显示图标；也可以点侧边栏顶部的按钮切换', 'Collapsed shows icons only; the button at the top of the sidebar also toggles it'), seg('side', [['full', L('展开', 'Expanded')], ['mini', L('收起', 'Collapsed')]], store.get('side.mini', false) ? 'mini' : 'full'))}
            ${row(L('减少动画', 'Reduce motion'), L('关掉翻页、答题、卡片的动画效果', 'Turn off page, answer and card animations'), tog('calm', store.get('calm', false)))}
          </section>
          <section class="set-card" id="set-read"><h2>${icon('book')}${L('阅读', 'Reading')}</h2>
            ${row(L('讲解文字大小', 'Note text size'), L('课件右侧的讲解卡片和论文解读', 'The notes beside each slide and the paper guide'), seg('noteSize', [[0.92, L('小', 'Small')], [1, L('标准', 'Default')], [1.1, L('大', 'Large')], [1.22, L('特大', 'Larger')]], store.get('noteSize', 1)))}
            ${row(L('在课件上标出生词', 'Underline saved words on slides'), L('单词本里的词在课件上加下划线', 'Words in your word book are underlined on the slides'), tog('markWords', store.get('markWords', true) !== false))}
            ${row(L('悬浮词典', 'Floating dictionary'), L('右下角的小球，点开输入单词或句子查释义、读音和例句；可以拖到别处，按 / 也能打开', 'A small button in the corner: type a word or sentence for its meaning, pronunciation and examples. Drag it anywhere, or press / to open it'), tog('dictBall', store.get('dictBall', true) !== false))}
            ${row(L('划词后自动发音', 'Speak words after selecting'), L('查词时自动播放英式发音', 'Play the British pronunciation when you look a word up'), tog('autoSpeak', store.get('autoSpeak', true)))}
            ${LANG === 'zh' ? row('题目显示中文对照', '做题时在英文题目下面显示中文翻译', tog('quizZh', store.get('quiz.zh', false))) : ''}
          </section>
          <section class="set-card" id="set-words"><h2>${icon('cards')}${L('单词本', 'Word book')}</h2>
            ${row(L('每天新词', 'New words per day'), L('每天最多放进复习的新词数', 'How many new words join your reviews each day'), sel('vb.newPerDay', [5, 10, 15, 20, 30, 50].map(n => [n, n]), vbNewPerDay()))}
            ${row(L('每日复习目标', 'Daily review goal'), L('首页和单词本上的进度条按这个算', 'The progress bars on the home page and word book use this'), sel('vb.goal', [10, 20, 30, 50, 100].map(n => [n, n]), vbGoal()))}
            ${row(L('默认练法', 'Default practice mode'), L('复习时也可以随时切换', 'You can also switch during a review'), seg('rvmode', RV_MODES().map(([k, l]) => [k, l]), store.get('rv.mode', 'flash')))}
            ${row(L('单词本分组方式', 'Group words by'), L('单词本列表默认怎么整理', 'How the word list is organised by default'), sel('vb.group', VB_GROUPS(), store.get('vb.group', 'deck')))}
          </section>
          <section class="set-card" id="set-ai"><h2>${icon('spark')}${L('语言与 AI', 'Language & AI')}</h2>
            ${row(L('学习语言', 'Study language'), L('界面、查词释义、单词本和 AI 讲解都用这个语言', 'Interface, definitions, word book and AI notes use this language'), seg('lang', [['zh', '中文'], ['en', 'English']], LANG))}
            <div class="set-sub"><b>${L('AI 讲解方式', 'How notes are written')}</b><small id="aiNow">${L('读取中…', 'Loading…')}</small></div>
            <div id="setAiForm" class="settings set-aiform"></div>
            <div class="set-ai-actions" id="setAiActions">${aiActionsHTML()}<button class="btn primary sm" id="sSave">${L('保存 AI 设置', 'Save AI settings')}</button></div>
            ${row(L('给 AI 助手用', 'For AI assistants'), L('让 Claude Code、Codex 等助手读懂和管理你的课件库', 'Let Claude Code, Codex and other assistants read and manage your library'), `<button class="btn sm" id="setAgent">${icon('copy')}${L('查看说明', 'How it works')}</button>`)}
          </section>
          <section class="set-card" id="set-data"><h2>${icon('folder')}${L('数据', 'Data')}</h2>
            ${row(L('导入资源包', 'Import a package'), L('同学发来的 .lecta.zip：课件、讲解和题库一起装好', 'A .lecta.zip from a classmate: slides, notes and quizzes in one go'), `<button class="btn sm" id="setPkg">${icon('upload')}${L('选择文件', 'Choose file')}</button><input type="file" id="setPkgFile" accept=".zip" hidden>`)}
            ${row(L('打包分享', 'Pack to share'), L('在课程页右上角的“⋯”里打包整门课，或在“批量管理”里打包选中的', 'Use ⋯ on a course page to pack the whole course, or “Select” to pack some items'), `<a class="btn sm" href="#/">${L('去课程', 'Go to courses')}</a>`)}
            ${row(L('你的数据在哪', 'Where your data lives'), L('课件、讲解、标注、做题记录和单词本都保存在本机的 library 文件夹里，不会上传。复制这个文件夹就能搬到另一台电脑。', 'Slides, notes, marks, quiz answers and words are all in the library folder on this computer and are never uploaded. Copy the folder to move them to another computer.'), '')}
            <div class="set-row set-col" id="set-backup"><div><b>${L('自动备份', 'Automatic backups')}</b><small id="bkInfo">${L('读取中…', 'Loading…')}</small></div>
              <div class="set-ctl"><button class="btn sm" id="bkNow">${icon('download')}${L('立即备份', 'Back up now')}</button></div></div>
            <div class="set-row set-col" id="set-trash"><div><b>${L('回收站', 'Trash')}</b><small>${L('删除的课件、论文和题库先放在这里，30 天后自动清除。', 'Deleted decks, papers and quizzes stay here for 30 days.')}</small></div>
              <div class="set-ctl"><button class="btn sm danger ghost" id="trEmpty" hidden>${icon('trash')}${L('清空回收站', 'Empty trash')}</button></div>
              <ul class="trash-list" id="trList"><li class="muted">${L('读取中…', 'Loading…')}</li></ul></div>
            ${row(L('手机访问', 'Phone access'), L('扫码把 Lecta 连到手机；在同一个窗口里管理或移除手机', 'Scan a code to use Lecta on your phone; manage or remove phones in the same window'), `<button class="btn sm" id="setPhone">${icon('phone')}${L('连接手机', 'Connect a phone')}</button>`)}
            <div class="set-row set-col" id="set-remote"><div><b>${L('远程访问口令', 'Remote access code')}</b><small id="pinInfo">${L('用 --host tailscale 在另一台电脑打开 Lecta 时，需要先输入这个口令。本机访问不需要。', 'When you open Lecta from another computer (started with --host tailscale), it asks for this code first. This computer never needs it.')}</small></div>
              <div class="set-ctl" id="pinCtl"></div></div>
            ${row(L('恢复默认外观', 'Reset preferences'), L('把这台设备上的外观、阅读和单词本偏好恢复默认（不影响任何数据）', 'Reset appearance, reading and word book preferences on this device (your data is not touched)'), `<button class="btn sm danger ghost" id="setReset">${icon('redo')}${L('恢复默认', 'Reset')}</button>`)}
          </section>
          <section class="set-card" id="set-keys"><h2>${icon('note')}${L('快捷键', 'Keyboard shortcuts')}</h2>
            <div class="keys">${keys.map(([t, ks]) => `<div><h3>${t}</h3>${ks.map(([k, d]) => `<div class="krow"><span>${kbd(k)}</span><small>${d}</small></div>`).join('')}</div>`).join('')}</div>
          </section>
          <p class="muted center small">Lecta · <a href="https://github.com/chenjinxian1/Lecta" target="_blank" rel="noopener">GitHub</a></p>
        </div>
      </div>
    </main>`;
  wireBar();
  const SET = {
    theme: v => { store.set('theme', v === 'auto' ? null : v); applyPrefs(); },
    accent: v => { store.set('accent', v); applyPrefs(); },
    uiSize: v => { store.set('uiSize', +v); applyPrefs(); },
    noteSize: v => { store.set('noteSize', +v); applyPrefs(); },
    side: v => { store.set('side.mini', v === 'mini'); document.body.classList.toggle('side-mini', v === 'mini'); },
    rvmode: v => store.set('rv.mode', v),
    lang: v => { if (v !== LANG) switchLang(v); },
  };
  const TOG = {
    calm: on => { store.set('calm', on); applyPrefs(); },
    markWords: on => store.set('markWords', on),
    autoSpeak: on => { setAutoSpeak(on); store.set('autoSpeak', on); },
    dictBall: on => setDictBall(on),
    quizZh: on => store.set('quiz.zh', on),
  };
  const main = $('.setpage');
  main.addEventListener('click', e => {
    const go = e.target.closest('[data-go]');
    if (go) return $('#set-' + go.dataset.go)?.scrollIntoView({ behavior: store.get('calm', false) ? 'auto' : 'smooth', block: 'start' });
    const b = e.target.closest('[data-pref] [data-v]');
    if (b) {
      const box = b.closest('[data-pref]');
      $$('[data-v]', box).forEach(x => x.classList.toggle('on', x === b));
      SET[box.dataset.pref]?.(b.dataset.v);
      return;
    }
    const t = e.target.closest('[data-tog]');
    if (t) { const on = !t.classList.contains('on'); t.classList.toggle('on', on); t.setAttribute('aria-checked', on); TOG[t.dataset.tog]?.(on); }
  });
  main.addEventListener('change', e => { const k = e.target.dataset.sel; if (k) store.set(k, /^\d+$/.test(e.target.value) ? +e.target.value : e.target.value); });
  const paintAi = st => {
    const md = MODES().find(x => x.id === modeOf(st.provider));
    const extra = md.id === 'api' ? ` · ${esc(st.presets[st.provider]?.label || st.provider)}${st.model ? ' · ' + esc(st.model) : ''}` : md.id === 'claude-cli' && st.cli_model ? ` · ${esc(st.cli_model)}` : '';
    $('#aiNow') && ($('#aiNow').innerHTML = `${L('现在：', 'Now: ')}<span class="badge">${esc(md.name)}</span> ${esc(md.tag)}${extra}`);
  };
  // #/settings/ai、#/settings/trash …：直接滚到那一栏（AI 表单加载完会把下面的内容往下推，所以加载完再对一次）
  const jump = () => { const k = (location.hash.match(/^#\/settings\/(\w+)/) || [])[1]; k && ($('#set-' + k) || $('#set-data'))?.scrollIntoView({ block: 'start' }); };
  requestAnimationFrame(jump);
  api('settings').then(st => {
    if (!$('#setAiForm')) return;
    paintAi(st);
    $('#setAiForm').innerHTML = aiFormHTML(st);
    wireAiForm($('#setAiForm'), st, { actions: $('#setAiActions'), onSaved: paintAi });
    paintPin(st);
    jump();
  }).catch(err => { $('#aiNow') && ($('#aiNow').textContent = err.message); });

  // ---- 数据：备份、回收站、远程访问口令
  const when = t => new Date(t * 1000).toLocaleString(LANG === 'en' ? 'en-GB' : 'zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const paintBackups = async () => {
    try {
      const r = await api('backups'), b = r.backups[0];
      $('#bkInfo').textContent = b
        ? L(`上次备份：${when(b.time)} · 共 ${r.backups.length} 份（保留最近 ${r.keep} 份）。只含讲解、标注、题库、进度和单词本，不含课件图片。位置：${r.dir}`,
          `Last backup: ${when(b.time)} · ${r.backups.length} kept (up to ${r.keep}). Notes, marks, quizzes, answers and words only, no slide images. Folder: ${r.dir}`)
        : L(`还没有备份。服务器运行时每天自动备份一次。位置：${r.dir}`, `No backup yet. One is made every day while Lecta is running. Folder: ${r.dir}`);
    } catch (err) { $('#bkInfo').textContent = err.message; }
  };
  $('#bkNow').onclick = async () => {
    try { const b = await api('backups', { method: 'POST', json: {} }); toast(L(`已备份 ${b.files} 个文件`, `Backed up ${b.files} files`)); paintBackups(); }
    catch (err) { toast(err.message); }
  };
  const KIND = { deck: L('课件', 'Deck'), paper: L('论文', 'Paper'), quiz: L('题库', 'Quiz') };
  const paintTrash = async () => {
    let r;
    try { r = await api('trash'); } catch (err) { $('#trList').innerHTML = `<li class="muted">${esc(err.message)}</li>`; return; }
    $('#trEmpty').hidden = !r.items.length;
    $('#trList').innerHTML = r.items.length ? r.items.map(m => `<li>
        <span class="tag">${KIND[m.kind] || m.kind}</span><b title="${esc(m.title)}">${esc(m.title)}</b>
        <small class="muted">${L(`${when(m.deleted)} 删除`, `deleted ${when(m.deleted)}`)}</small>
        <button class="btn sm" data-restore="${esc(m.key)}">${icon('redo')}${L('恢复', 'Restore')}</button>
        <button class="ibtn" data-purge="${esc(m.key)}" aria-label="${L('彻底删除', 'Delete for good')}" title="${L('彻底删除', 'Delete for good')}">${icon('x')}</button></li>`).join('')
      : `<li class="muted">${L('回收站是空的', 'The trash is empty')}</li>`;
  };
  $('#trList').addEventListener('click', async e => {
    const rs = e.target.closest('[data-restore]'), pg = e.target.closest('[data-purge]');
    try {
      if (rs) { const r = await api(`trash/${encodeURIComponent(rs.dataset.restore)}/restore`, { method: 'POST', json: {} }); toast(L(`已恢复《${r.title}》`, `Restored “${r.title}”`)); sideRefresh(); }
      else if (pg) {
        if (!await ask(L('彻底删除这一项？删除后不能恢复。', 'Delete this item for good? It cannot be restored.'), { ok: L('彻底删除', 'Delete'), danger: true })) return;
        await api(`trash/${encodeURIComponent(pg.dataset.purge)}`, { method: 'DELETE' });
      } else return;
    } catch (err) { toast(err.message); }
    paintTrash();
  });
  $('#trEmpty').onclick = async () => {
    if (!await ask(L('清空回收站？里面的东西会被彻底删除，不能恢复。', 'Empty the trash? Everything in it is deleted for good.'), { ok: L('清空', 'Empty'), danger: true })) return;
    try { await api('trash', { method: 'DELETE' }); } catch (err) { toast(err.message); }
    paintTrash();
  };
  function paintPin(st) {
    const ctl = $('#pinCtl'); if (!ctl) return;
    if (!st.local) {
      ctl.innerHTML = `<small class="muted">${L('只能在运行 Lecta 的那台电脑上修改。', 'Can only be changed on the computer running Lecta.')}</small>`;
      return;
    }
    ctl.innerHTML = `<form class="pin-form" id="pinForm"><label class="sr-only" for="pinIn">${L('远程访问口令', 'Remote access code')}</label>
      <input id="pinIn" type="password" autocomplete="new-password" placeholder="${st.remote_pin_set ? L('已设置（输入新口令可修改）', 'Set (type a new one to change)') : L('至少 4 位', 'At least 4 characters')}">
      <button class="btn sm primary">${L('保存', 'Save')}</button>
      ${st.remote_pin_set ? `<button class="btn sm ghost" type="button" id="pinOff">${L('关闭口令', 'Turn off')}</button>` : ''}</form>`;
    const save = async pin => {
      try { const r = await api('settings', { method: 'PUT', json: { remote_pin: pin } }); paintPin(r); toast(pin ? L('远程访问口令已保存', 'Access code saved') : L('已关闭远程访问口令', 'Access code turned off')); }
      catch (err) { toast(err.message); }
    };
    $('#pinForm').onsubmit = e => {
      e.preventDefault();
      const v = $('#pinIn').value.trim();
      if (v.length < 4) return toast(L('口令至少 4 位', 'Use at least 4 characters'));
      save(v);
    };
    $('#pinOff') && ($('#pinOff').onclick = () => save(''));
  }
  paintBackups();
  paintTrash();
  $('#setPhone').onclick = phoneDialog;
  $('#setAgent').onclick = aiDialog;
  $('#setPkg').onclick = () => $('#setPkgFile').click();
  $('#setPkgFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) importPackage(f, null); };
  $('#setReset').onclick = async () => {
    if (!await ask(L('把外观、阅读和单词本偏好恢复默认？课件、讲解、单词和做题记录都不受影响。', 'Reset appearance, reading and word book preferences? Your slides, notes, words and answers are not affected.'))) return;
    ['theme', 'accent', 'uiSize', 'noteSize', 'calm', 'side.mini', 'markWords', 'autoSpeak', 'dictBall', 'dball.pos', 'quiz.zh', 'vb.newPerDay', 'vb.goal', 'rv.mode', 'vb.group', 'vb.view']
      .forEach(k => { try { localStorage.removeItem('kj.' + k); } catch {} });
    setAutoSpeak(true); setDictBall(true); applyPrefs(); showSettings(); toast(L('已恢复默认', 'Preferences reset'));
  };
  refreshNav('settings');
}

export { MODES, modeOf, openSettings, SET_SECTIONS, showSettings };
