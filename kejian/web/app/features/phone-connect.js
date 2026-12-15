/* 电脑上的“连接手机”：装到手机上（Tailscale、电脑名、安全地址，一步步自动打勾）、同一 Wi-Fi 临时看、已连接的设备 */
import { api, ask, toast } from '../core/api.js';
import { L } from '../core/i18n.js';
import { $, $$, esc, icon } from '../core/util.js';
import { qrSVG } from '../components/qr.js';

const ago = t => { const m = Math.max(0, Date.now() / 1000 - t) / 60; return m < 15 ? L('刚刚用过', 'just now') : m < 1440 ? L(`${Math.max(1, Math.round(m / 60))} 小时前用过`, `${Math.max(1, Math.round(m / 60))} h ago`) : L(`${Math.round(m / 1440)} 天前用过`, `${Math.round(m / 1440)} d ago`); };

async function phoneDialog() {
  const dlg = $('#dlg'), S = { st: null, code: null, until: 0, way: 'away', ip: 0, keep: false, allow: '', busy: false, done: '' };
  const to = /^#\/(deck|paper|quiz|course)\//.test(location.hash) ? '/' + location.hash : '/';
  const known = new Set();
  dlg.innerHTML = `<form method="dialog" class="wiz studio"><div class="dlg-head"><h2>${L('连接手机', 'Connect a phone')}</h2><button class="ibtn" value="cancel" aria-label="${L('关闭', 'Close')}">${icon('x')}</button></div>
    <div class="dlg-body" id="phBody"><div class="skel h"></div></div></form>`;
  dlg.showModal();
  const alive = () => dlg.open && $('#phBody');
  const newCode = async () => { const r = await api('phone/code', { method: 'POST', json: {} }); S.code = r.code; S.until = Date.now() + r.seconds * 1000; };
  const url = () => S.way === 'wifi' ? S.st.lan[S.ip] : S.st.tailscale.https;       // 装到手机上一定要用安全地址，别的地址装上了也不能离线
  const step = (ok, t, sub) => `<li class="${ok ? 'ok' : ''}"><i>${ok ? icon('check') : ''}</i><div><b>${t}</b>${sub ? `<p>${sub}</p>` : ''}</div></li>`;
  function paint() {
    const el = alive(); if (!el) return;
    const st = S.st, ts = st.tailscale, u = url(), link = u && S.code ? `${u}/pair?c=${S.code}&to=${encodeURIComponent(to).replace(/%2F/g, '/')}` : '';
    const wifi = `<ol class="ph-steps">${step(false, L('手机和电脑连同一个 Wi-Fi', 'Put the phone on the same Wi-Fi'))}${step(false, L('用相机扫一扫，点“连接”', 'Scan with the camera, then tap Connect'))}</ol>
      <p class="ph-hint">${L('电脑要开着。第一次可能弹出 Windows 防火墙，点“允许”。', 'Keep the computer on. Windows Firewall may ask the first time; choose Allow.')}</p>
      ${st.lan.length > 1 ? `<label class="field"><span>${L('打不开？换一个电脑地址', 'Not opening? Try another address')}</span><select id="phIp">${st.lan.map((x, i) => `<option value="${i}" ${i === S.ip ? 'selected' : ''}>${esc(x.replace('http://', ''))}</option>`).join('')}</select></label>` : ''}`;
    const host = ts.name.split('.')[0], named = !!ts.https || host === 'lecta' || S.keep, ready = !!ts.https;
    const away = `<ol class="ph-steps">
      ${step(ts.running, L('这台电脑登录 Tailscale', 'Sign in to Tailscale on this computer'), ts.running ? '' : ts.installed ? L('已经装了，打开 Tailscale 登录就行。', 'Installed. Open Tailscale and sign in.') : `<a href="https://tailscale.com/download" target="_blank" rel="noopener">${L('下载 Tailscale', 'Download Tailscale')}</a>${L('，免费，只连你自己的设备。', '. It is free and only links your own devices.')}`)}
      ${step(!!ts.phone, L('手机装 Tailscale，登录同一个账号', 'Install Tailscale on the phone, same account'), ts.phone ? L('已经看到你的手机了。', 'Your phone is there.') : L('App Store 里搜 Tailscale。登录后这里会自动打勾。', 'Find it in the App Store. This ticks itself once you sign in.'))}
      ${step(ts.running && named, L('给这台电脑取个名字', 'Name this computer'), !ts.running ? '' : named ? esc(host)
        : `${L(`现在叫“${esc(host)}”。打开安全地址后，这个名字会永久留在公开的证书记录里，谁都查得到，课件内容不会。装好以后再改名，手机要重装一次。`, `It is “${esc(host)}” now. Once the secure address is on, this name stays in public certificate records for good. Your slides do not. Renaming later means installing on the phone again.`)}
          <span class="ph-name"><input id="phName" value="lecta" maxlength="32" spellcheck="false" autocapitalize="off" aria-label="${L('电脑的新名字', 'New computer name')}"><button class="btn sm" type="button" id="phRename" ${S.busy ? 'disabled' : ''}>${L('改名', 'Rename')}</button><button class="btn sm ghost" type="button" id="phKeep">${L('不改', 'Keep it')}</button></span>`)}
      ${step(ready, L('打开安全地址', 'Turn on the secure address'), ready ? esc(ts.https.replace('https://', ''))
        : S.allow ? `<a href="${esc(S.allow)}" target="_blank" rel="noopener">${L('去 Tailscale 网页点“允许”', 'Allow it on the Tailscale page')}</a>${L('，然后回来再点一次。', ', then come back and press again.')}<button class="btn sm" type="button" id="phHttps">${L('已允许，继续', 'Allowed, continue')}</button>`
          : `${L('iPhone 只让 HTTPS 网页存在手机里。这会在 Tailscale 里加一条只有你自己设备能用的转发。', 'iPhone only stores HTTPS pages. This adds a forward in Tailscale that only your own devices can use.')}<button class="btn sm" type="button" id="phHttps" ${ts.running && named && !S.busy ? '' : 'disabled'}>${S.busy ? L('正在打开…', 'Turning on…') : L('打开', 'Turn on')}</button>`)}
      ${step(false, L('扫码连接，再“添加到主屏幕”', 'Scan, then Add to Home Screen'), L('从图标打开 Lecta，选“全部放到手机”。以后电脑关着也能用。旧的 Lecta 图标要先删掉。', 'Open Lecta from its icon and choose Keep everything. Then it works with the computer off. Remove any older Lecta icon first.'))}</ol>`;
    el.innerHTML = `<div class="seg ph-way"><button type="button" data-way="away" class="${S.way === 'away' ? 'on' : ''}">${L('装到手机上', 'Install on phone')}</button><button type="button" data-way="wifi" class="${S.way === 'wifi' ? 'on' : ''}">${L('同一 Wi-Fi 临时看', 'Quick look on Wi-Fi')}</button></div>
      <div class="ph-main"><div class="ph-qr">${S.done ? `<div class="ph-ok">${icon('check')}<b>${esc(S.done)}</b><span>${L('已连接', 'Connected')}</span><button class="btn sm" type="button" id="phMore">${L('再连一台', 'Connect another')}</button></div>`
        : link ? `${qrSVG(link, L('连接二维码', 'Pairing QR code'))}<p class="ph-code"><span>${L('或手动输入', 'or type')}</span><b>${S.code.slice(0, 3)} ${S.code.slice(3)}</b></p><p class="ph-url">${esc(u.replace(/^https?:\/\//, ''))}</p><p class="ph-left" id="phLeft"></p>`
          : `<div class="ph-ok none">${icon('phone')}<span>${S.way === 'wifi' ? L('没找到局域网地址，先连上 Wi-Fi', 'No local address. Connect to Wi-Fi first') : L('做完右边前四步，这里会出现二维码', 'The QR code appears after the first four steps')}</span></div>`}</div>
        <div class="ph-how">${S.way === 'wifi' ? wifi : away}</div></div>
      <div class="ph-dev"><div class="ph-dev-h"><b>${L('能访问的手机', 'Phones with access')}</b><span class="spacer"></span><button class="btn sm ghost" type="button" id="phOff">${L('关闭手机访问', 'Turn phone access off')}</button></div>
        ${st.devices.length ? `<ul>${st.devices.map(d => `<li>${icon('phone')}<span><b>${esc(d.name)}</b><small>${ago(d.seen)}</small></span><button class="btn sm ghost danger" type="button" data-rm="${esc(d.id)}">${L('移除', 'Remove')}</button></li>`).join('')}</ul>` : `<p class="muted small">${L('还没有。没配对的设备什么都看不到。', 'None yet. Unpaired devices see nothing.')}</p>`}</div>`;
    $$('[data-way]', el).forEach(b => b.onclick = () => { S.way = b.dataset.way; paint(); });
    $('#phIp') && ($('#phIp').onchange = e => { S.ip = +e.target.value; paint(); });
    $('#phMore') && ($('#phMore').onclick = async () => { S.done = ''; await newCode(); paint(); });
    $('#phOff').onclick = async () => { try { await api('phone', { method: 'POST', json: { on: false } }); dlg.close(); toast(L('手机访问已关闭。再点“连接手机”会重新打开', 'Phone access is off. Connect a phone turns it back on')); } catch (e) { toast(e.message); } };
    $('#phKeep') && ($('#phKeep').onclick = () => { S.keep = true; paint(); });
    $('#phName') && ($('#phName').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#phRename').click(); } });
    $('#phRename') && ($('#phRename').onclick = async () => {
      const name = $('#phName').value; S.busy = true; $('#phRename').disabled = true;
      try { S.st = await api('phone/name', { method: 'POST', json: { name } }); S.keep = true; toast(L('名字改好了', 'Renamed')); } catch (e) { toast(e.message, { ms: 7000 }); }
      S.busy = false; paint();
    });
    $('#phHttps') && ($('#phHttps').onclick = async () => {
      S.busy = true; paint();
      try { const r = await api('phone/https', { method: 'POST', json: {} }); S.allow = r.allow || ''; S.st = await api('phone'); if (r.https) toast(L('安全地址打开了', 'The secure address is on')); }
      catch (e) { toast(e.message, { ms: 7000 }); }
      S.busy = false; paint();
    });
    $$('[data-rm]', el).forEach(b => b.onclick = async () => { if (!await ask(L('移除这台手机？它会立刻打不开 Lecta。', 'Remove this phone? It loses access right away.'), { ok: L('移除', 'Remove'), danger: true })) return; try { S.st = await api('phone/devices/' + b.dataset.rm, { method: 'DELETE' }); paint(); } catch (e) { toast(e.message); } });
    tick();
  }
  function tick() { const el = $('#phLeft'); if (el) { const s = Math.max(0, Math.round((S.until - Date.now()) / 1000)); el.textContent = L(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} 后换新码，只能用一次`, `New code in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}; works once`); } }
  try { await newCode(); S.st = await api('phone'); } catch (e) { if (alive()) $('#phBody').innerHTML = `<p class="test-msg bad">${esc(e.message)}</p>`; return; }
  S.st.devices.forEach(d => known.add(d.id));
  paint();
  let n = 0;
  const timer = setInterval(async () => {
    if (!alive()) return clearInterval(timer);
    tick();
    if (!S.done && Date.now() > S.until) { try { await newCode(); paint(); } catch {} }
    if (++n % 2 || S.busy) return;
    try {
      const st = await api('phone'); if (!alive()) return;
      const fresh = st.devices.find(d => !known.has(d.id)); st.devices.forEach(d => known.add(d.id));
      const changed = JSON.stringify([st.lan, st.tailscale, st.devices.map(d => d.id)]) !== JSON.stringify([S.st.lan, S.st.tailscale, S.st.devices.map(d => d.id)]);
      S.st = st; if (fresh) S.done = fresh.name; if (changed && !['phIp', 'phName'].includes(document.activeElement?.id)) paint();
    } catch {}
  }, 1000);
}
export { phoneDialog };
