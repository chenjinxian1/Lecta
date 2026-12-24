/* 设置页与 AI 设置 */
import { api, ask, toast } from '../core/api.js';
import { L, LANG } from '../core/i18n.js';
import { switchLang } from '../core/lang.js';
import { emit } from '../core/state.js';
import { ACCENTS, APP, applyPrefs } from '../core/prefs.js';
import { setAutoSpeak } from '../core/speech.js';
import { setDictBall } from '../features/dictball.js';
import { $, $$, esc, icon, store } from '../core/util.js';
import { vbGoal, vbNewPerDay } from '../features/vocab-data.js';
import { phoneDialog } from '../features/phone-connect.js';
import { pageBar, refreshNav, wireBar } from '../shell.js';
import { aiDialog } from '../features/library-dialogs.js';
import { importPackage } from '../features/imports.js';
import { MODES, aiActionsHTML, aiFormHTML, modeOf, wireAiForm } from '../features/ai-settings.js';
import { RV_MODES, VB_GROUPS } from '../features/word-dialog.js';



/* ================================================================ 设置页 */
const SET_SECTIONS = () => [['look', 'image', L('外观', 'Appearance')], ['read', 'book', L('阅读', 'Reading')], ['words', 'cards', L('单词本', 'Word book')],
  ['ai', 'spark', L('语言与 AI', 'Language & AI')], ['data', 'folder', L('数据', 'Data')], ['keys', 'note', L('快捷键', 'Shortcuts')],
  ['about', 'book', L('关于 Lecta', 'About Lecta')]];
const REPO = 'https://github.com/chenjinxian1/Lecta', RELEASES = REPO + '/releases';
async function showSettings() {
  document.body.classList.remove('reading');
  document.title = L('设置', 'Settings') + ' · ' + APP();
  const seg = (key, opts, cur) => `<div class="seg" role="group" data-pref="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}" aria-pressed="${String(v) === String(cur)}">${l}</button>`).join('')}</div>`;
  const tog = (key, on) => `<button class="tog ${on ? 'on' : ''}" data-tog="${key}" role="switch" aria-checked="${!!on}"><i></i></button>`;
  const sel = (key, opts, cur) => `<select data-sel="${key}">${opts.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const row = (t, d, ctl) => `<div class="set-row"><div><b>${t}</b>${d ? `<small>${d}</small>` : ''}</div><div class="set-ctl">${ctl.replace(/^<(?=button class="tog|select|div class="seg)(\w+)/, (_, n) => `<${n} aria-label="${esc(t.replace(/<[^>]+>/g, ''))}"`)}</div></div>`;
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
            ${row(L('用量与费用', 'Usage and cost'), L('每次请求用了多少 token、花了多少钱，和各家模型的价格', 'Tokens and cost of every request, and what each model charges'), `<a class="btn sm" href="#/usage">${L('查看', 'View')}</a>`)}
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
          <section class="set-card" id="set-about"><h2>${icon('book')}${L('关于 Lecta', 'About Lecta')}</h2>
            ${row(`${L('当前版本', 'Version')} <span id="setVer">…</span>`, L('更新方法：在 Lecta 文件夹里运行 <code>git pull</code>，再重启 Lecta', 'To update, run <code>git pull</code> in the Lecta folder, then restart Lecta'), `<a class="btn sm" id="setNews" href="${RELEASES}" target="_blank" rel="noopener">${L('更新说明', 'Release notes')}</a><a class="btn sm ghost" href="${REPO}" target="_blank" rel="noopener">GitHub</a>`)}
          </section>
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
      $$('[data-v]', box).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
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
    $('#setVer').textContent = st.version || L('（重启 Lecta 后显示）', '(restart Lecta to see it)');
    if (st.version) $('#setNews').href = `${RELEASES}/tag/v${st.version}`;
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
      if (rs) { const r = await api(`trash/${encodeURIComponent(rs.dataset.restore)}/restore`, { method: 'POST', json: {} }); toast(L(`已恢复《${r.title}》`, `Restored “${r.title}”`)); emit('courses'); }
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


export { showSettings };
