/* 手机上的“我的”：连接状态、离线下载、阅读设置 */
import { api, ask, toast } from '../core/api.js';
import { L, LANG } from '../core/i18n.js';
import { switchLang } from '../core/lang.js';
import { canOffline, downloading, download, forget, isIOS, isOffline, isUnpaired, linked, onOffline, saved, skipped, standalone, stopDownload, sync, syncedAt, unsentEdits, versions, waiting, wants } from '../core/offline.js';
import { setCleanup } from '../core/nav.js';
import { APP, applyPrefs } from '../core/prefs.js';
import { $, $$, esc, store } from '../core/util.js';
import { downloadFailed, installGuide, mb, runAll, total } from '../features/phone-install.js';
import { pageBar, wireBar } from '../shell.js';

function when(t) {
  if (!t) return L('还没有同步过', 'Not synced yet');
  const d = new Date(t), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5), hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return L('上次同步：', 'Last synced: ') + (days === 0 ? L('今天 ', 'today ') + hm : days === 1 ? L('昨天 ', 'yesterday ') + hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`);
}

async function showMe() {
  document.body.classList.remove('reading');
  document.title = L('我的', 'Me') + ' · ' + APP();
  $('#app').innerHTML = pageBar('me') + `<main class="lib me" id="me"><h1>${L('我的', 'Me')}</h1><div class="skel h"></div></main>`;
  wireBar();
  let m = { courses: [], unassigned: { decks: [], quizzes: [] } }, papers = [], ver = '';
  try { [m, papers, ver] = await Promise.all([api('manifest'), api('papers').then(r => r.papers || []).catch(() => []), api('settings').then(r => r.version || '').catch(() => '')]); } catch {}
  const item = (kind, course) => d => ({ kind, id: d.id, title: d.title, course });
  const groups = m.courses.map(c => ({ key: c.id, name: c.name, color: c.color, n: c.decks.length, items: [...c.decks.filter(d => !d.example).map(item('deck', c.id)), ...c.quizzes.map(item('quiz', c.id))] })).filter(g => g.items.length);
  const un = m.unassigned; const loose = [...un.decks.filter(d => !d.example).map(item('deck', '-')), ...un.quizzes.map(item('quiz', '-'))];
  if (loose.length) groups.push({ key: '-', name: L('未分类', 'Unsorted'), color: 'var(--muted)', n: un.decks.length, items: loose });
  if (papers.length) groups.push({ key: 'papers', name: L('论文', 'Papers'), color: '#7a3b69', paper: true, n: papers.length, items: papers.map(item('paper', 'papers')) });
  const everything = groups.flatMap(g => g.items);
  const paint = () => {
    const el = $('#me'); if (!el) return;
    const s = saved(), DL = downloading(), off = isOffline(), n = unsentEdits().length, can = canOffline(), v = versions(), more = waiting();
    const bytes = Object.values(s).reduce((a, x) => a + (x.bytes || 0), 0), left = everything.filter(x => !s[x.id]);
    const seg = (k, v, opts) => `<div class="seg" data-set="${k}">${opts.map(([x, t]) => `<button data-v="${x}" class="${String(v) === String(x) ? 'on' : ''}" aria-pressed="${String(v) === String(x)}">${t}</button>`).join('')}</div>`;
    const pct = DL ? Math.min(99, Math.round((DL.done + DL.part) / DL.total * 100)) : 0;
    const guide = isIOS() && !standalone();
    el.innerHTML = `<h1>${L('我的', 'Me')}</h1>
      ${!can ? `<p class="me-net ${off ? 'off' : ''}"><i></i>${off ? L('连不上电脑', 'Cannot reach your computer') : L('已连上电脑', 'Connected to your computer')}</p>
        <p class="me-tip">${linked() ? L('现在这个地址只能连着电脑看。想装到手机上、离线也能用：在电脑上点“连接手机 → 装到手机上”，按步骤做完后重新扫码。', 'This address only works while connected. To install Lecta and use it offline, open “Connect phone → Install on phone” on the computer, follow the steps and scan again.') : L('用手机扫电脑上的二维码后，可以把课程放到手机里。', 'Scan the QR code on your computer with your phone to keep courses on it.')}</p>`
      : `${isUnpaired() ? `<p class="me-tip warn">${L('这台手机的登录失效了。手机里的内容照样能用；想继续同步，在电脑上点“连接手机”拿一个新码。', 'This phone is signed out. Everything on it still works; to sync again, get a new code from “Connect phone” on the computer.')} <a href="/pair">${L('输入新码', 'Enter code')}</a></p>` : ''}
      <section class="me-all">
        <b>${DL ? L(`正在放到手机 ${pct}%`, `Downloading ${pct}%`) : guide ? L('还没装到主屏幕', 'Not on your Home Screen yet') : !left.length && everything.length ? L('都在手机里了', 'Everything is on this phone') : bytes ? L(`手机里有 ${mb(bytes)}`, `${mb(bytes)} on this phone`) : L('还没有下载课件', 'Nothing downloaded yet')}</b>
        <small>${DL ? `${L(`${DL.done + 1} / ${DL.total}`, `${DL.done + 1} of ${DL.total}`)} · ${esc(DL.title)}` : guide ? L('从图标打开后再下载，内容才会一直留着。', 'Download after opening it from the icon, so it stays.') : `${when(syncedAt())}${n ? L(` · ${n} 处修改等着同步`, ` · ${n} changes to sync`) : ''}`}</small>
        ${DL ? `<span class="meter"><i style="width:${pct}%"></i></span><button class="btn sm" data-stop>${L('停止', 'Stop')}</button>`
        : guide ? `<button class="btn primary" data-guide>${L('怎么装', 'Show me how')}</button>`
        : more ? `<button class="btn primary" data-more>${L(`下载新内容 ${mb(more.bytes)}`, `Download new items, ${mb(more.bytes)}`)}</button>`
        : left.length ? `<button class="btn primary" data-all ${off ? 'disabled' : ''}>${bytes ? L(`下载剩下的 ${mb(total(left))}`, `Download the rest, ${mb(total(left))}`) : L(`全部放到手机 ${mb(total(left))}`, `Keep everything, ${mb(total(left))}`)}</button>${off ? `<small>${L('下载要先连上电脑。', 'Downloading needs the computer.')}</small>` : ''}`
        : `<button class="btn sm" data-sync>${L('立即同步', 'Sync now')}</button>`}
        ${n ? `<p>${L('还没同步的修改只在这台手机上。同步之前别从主屏幕删掉 Lecta。', 'Unsynced changes exist only on this phone. Don’t remove Lecta from the Home Screen before they sync.')}</p>` : ''}
      </section>
      ${guide ? '' : `<h2>${L('手机里的课程', 'On this phone')}</h2>
      <ul class="me-list">${groups.map(g => {
    const have = g.items.filter(x => s[x.id]), all = have.length === g.items.length, run = DL?.items.some(x => g.items.some(y => y.id === x.id) && !s[x.id]);
    return `<li style="--cc:${esc(g.color)}"><i></i><div><b>${esc(g.name)}</b><small>${have.length ? `${all ? L('已下载', 'Downloaded') : L(`已下载 ${have.length} / ${g.items.length}`, `${have.length} of ${g.items.length} downloaded`)} · ${mb(have.reduce((a, x) => a + (s[x.id].bytes || 0), 0))}` : `${g.paper ? L(`${g.n} 篇`, `${g.n} papers`) : L(`${g.n} 份课件`, `${g.n} decks`)}${v[g.items[0].id] ? ' · ' + mb(total(g.items)) : ''}`}</small></div>
      ${run ? `<span class="muted small">${L('下载中', 'Downloading')}</span>` : all ? `<button class="btn sm ghost" data-rm="${esc(g.key)}">${L('移除', 'Remove')}</button>` : `<button class="btn sm" data-dl="${esc(g.key)}" ${DL || off ? 'disabled' : ''}>${have.length ? L('补全', 'Get the rest') : L('下载', 'Download')}</button>`}</li>`;
  }).join('')}</ul>${groups.length ? '' : `<p class="muted">${L('电脑上还没有课件。', 'No decks on the computer yet.')}</p>`}`}`}
      <h2>${L('阅读', 'Reading')}</h2>
      <ul class="me-set"><li><span>${L('讲解字号', 'Text size')}</span>${seg('noteSize', store.get('noteSize', 1), [[.9, L('小', 'S')], [1, L('中', 'M')], [1.12, L('大', 'L')], [1.25, L('特大', 'XL')]])}</li>
        <li><span>${L('外观', 'Theme')}</span>${seg('theme', store.get('theme', 'auto'), [['auto', L('跟随系统', 'Auto')], ['light', L('浅色', 'Light')], ['dark', L('深色', 'Dark')]])}</li>
        <li><span>${L('语言', 'Language')}</span><button class="btn sm" id="meLang">${LANG === 'zh' ? 'English' : '中文'}</button></li>
        <li><span>${L('AI 用量与费用', 'AI usage and cost')}</span><a class="btn sm" href="#/usage">${L('查看', 'View')}</a></li></ul>
      <p class="me-foot">${L('导入课件、AI 设置和备份在电脑上操作。', 'Import slides, AI settings and backups are on the computer.')}${ver ? `<br>Lecta ${esc(ver)}` : ''}</p>`;
    $$('[data-set] button', el).forEach(b => b.onclick = () => { const k = b.parentElement.dataset.set, v = b.dataset.v; store.set(k, k === 'noteSize' ? +v : v); applyPrefs(); paint(); });
    $('#meLang').onclick = () => switchLang();
    const on = (q, f) => { const b = $(q, el); if (b) b.onclick = f; };
    on('[data-all]', () => runAll()); on('[data-more]', () => runAll(waiting().items)); on('[data-stop]', stopDownload); on('[data-guide]', installGuide);
    on('[data-sync]', async e => { e.target.disabled = true; await sync(); toast(isOffline() ? L('现在连不上电脑。连上后会自动同步', 'Can’t reach the computer now. It syncs on its own later') : L('已同步', 'Synced'), { ms: 4000 }); });
    $$('[data-dl]', el).forEach(b => b.onclick = async () => {
      const g = groups.find(g => g.key === b.dataset.dl), want = new Set(g.items.map(x => x.id)); store.set('skip', skipped().filter(id => !want.has(id)));
      try { const r = await download(g.items.filter(x => !saved()[x.id])); if (!r.busy && !r.stopped) toast(L(`“${g.name}”可以离线看了`, `“${g.name}” now works offline`)); } catch (e) { downloadFailed(e); }
    });
    $$('[data-rm]', el).forEach(b => b.onclick = async () => {
      const g = groups.find(x => x.key === b.dataset.rm); if (!await ask(L(`从手机上移除“${g.name}”？电脑上的不受影响。`, `Remove “${g.name}” from this phone? The computer keeps it.`), { ok: L('移除', 'Remove') })) return;
      if (wants()) store.set('skip', [...new Set([...skipped(), ...g.items.map(x => x.id)])]);
      await forget(g.items.map(x => x.id));
    });
  };
  setCleanup(onOffline(paint));
  paint();
}
export { showMe };
