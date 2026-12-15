"""手机访问：单独开一个端口，只有配对过的手机能用。

- 在电脑上点“连接手机”→ 生成 10 分钟有效、只能用一次的 6 位配对码，放进二维码（也可以手动输入）。
- 手机打开二维码里的地址，点“连接”，换到一个长期 Cookie。之后每个请求都要带它；移除设备后立刻失效。
- 手机端口上的请求一律不算“本机”，也不能改 AI 设置。来源只接受本机（tailscale serve 转发）、局域网和 Tailscale。

三种用法：
  1. 同一个 Wi-Fi：扫码就能用。
  2. 出门在外：电脑和手机都登录 Tailscale，电脑开着就能用。
  3. 离线：iPhone 只允许 HTTPS 网页离线保存，所以要用 `tailscale serve` 给一个 https 地址，再在手机上下载课程。
状态存在设置文件旁边的 phone.local.json，不进课件库，也不会被打包或备份带走。
"""
import hashlib
import hmac
import html
import ipaddress
import json
import re
import secrets
import shutil
import subprocess
import threading
import time
from pathlib import Path

from . import config

PORT = 8771
COOKIE = "lecta_phone"
CODE_SECONDS = 600
MAX_FAILS = 8                      # 一个配对码最多猜错这么多次，之后作废
NETS = tuple(ipaddress.ip_network(n) for n in
             ("127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16", "100.64.0.0/10"))
_lock = threading.RLock()
_code: dict | None = None          # {code, until, fails}，只在内存里
_srv = None
_main = None                       # (Server 类, Handler 类, 主服务器端口)
_ts: dict = {"at": 0, "info": None}


# ---------------------------------------------------------------- 状态文件
def _file() -> Path:
    return config.CONFIG_FILE.with_name("phone.local.json")


def _load() -> dict:
    try:
        d = json.loads(_file().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        d = {}
    d.setdefault("on", False)
    d.setdefault("port", PORT)
    d.setdefault("devices", [])
    return d


def _save(d: dict):
    tmp = _file().with_suffix(".tmp")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(_file())


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# ---------------------------------------------------------------- 监听端口
def attach(server_cls, handler_cls, main_port: int):
    """主服务器启动后调用：记下怎么开端口；上次开着就接着开。"""
    global _main
    _main = (server_cls, handler_cls, main_port)
    if _load()["on"]:
        try:
            start()
        except ValueError as e:
            print(f"手机访问没能打开：{e}")


def running() -> int | None:
    return _srv.server_address[1] if _srv else None


def start() -> int:
    global _srv
    with _lock:
        if _srv:
            return running()
        if not _main:
            raise ValueError("请先启动 Lecta")
        server_cls, handler_cls, main_port = _main
        d = _load()
        # 端口尽量不变：手机上存的课程和登录都跟着地址走
        for p in [d["port"], *(x for x in range(PORT, PORT + 10) if x != d["port"])]:
            try:
                srv = server_cls(("0.0.0.0", p), handler_cls)
                break
            except OSError:
                continue
        else:
            raise ValueError("8771–8780 端口都被占用了")
        srv.allowed_nets = NETS
        srv.phone = True
        srv.main_port = main_port
        _srv = srv
        d["on"] = True          # 端口只是临时被占用时，不改记住的端口，下次还用原来的
        _save(d)
        threading.Thread(target=srv.serve_forever, daemon=True, name="lecta-phone").start()
        return srv.server_address[1]


def stop():
    global _srv, _code
    with _lock:
        srv, _srv, _code = _srv, None, None
        d = _load()
        d["on"] = False
        _save(d)
    if srv:
        srv.shutdown()
        srv.server_close()


# ---------------------------------------------------------------- 配对
def new_code() -> dict:
    global _code
    with _lock:
        _code = {"code": f"{secrets.randbelow(10 ** 6):06d}", "until": time.time() + CODE_SECONDS, "fails": 0}
        return {"code": _code["code"], "seconds": CODE_SECONDS}


def pair(code: str, name: str = "") -> str:
    """配对码对了：登记这台手机，返回它的长期令牌。码只能用一次。"""
    global _code
    code = re.sub(r"\D", "", str(code or ""))
    with _lock:
        c = _code
        if not c or time.time() > c["until"]:
            raise PermissionError("配对码过期了。请在电脑上重新生成一个")
        if not hmac.compare_digest(code, c["code"]):
            c["fails"] += 1
            if c["fails"] >= MAX_FAILS:
                _code = None
            raise PermissionError("配对码不对")
        _code = None
        token = secrets.token_urlsafe(32)
        d = _load()
        d["devices"].append({"id": secrets.token_hex(4), "name": (name or "手机").strip()[:40], "hash": _hash(token),
                             "at": int(time.time()), "seen": int(time.time())})
        _save(d)
        return token


def device_of(token: str) -> dict | None:
    if not token:
        return None
    h = _hash(token)
    with _lock:
        d = _load()
        for x in d["devices"]:
            if hmac.compare_digest(x["hash"], h):
                if time.time() - x.get("seen", 0) > 600:      # 最近使用时间，十分钟记一次就够
                    x["seen"] = int(time.time())
                    _save(d)
                return x
    return None


def remove(dev_id: str):
    with _lock:
        d = _load()
        left = [x for x in d["devices"] if x["id"] != dev_id]
        if len(left) == len(d["devices"]):
            raise KeyError(dev_id)
        d["devices"] = left
        _save(d)


def cookie(token: str, https: bool) -> str:
    return f"{COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={400 * 86400}" + ("; Secure" if https else "")


# 添加到主屏幕后，iPhone 把它当成另一个应用，Safari 里的登录带不过去。
# 所以给已配对手机的 manifest 里，起始地址带上它自己的令牌，第一次打开时换成 Cookie。
def manifest(token: str | None) -> dict:
    icons = [{"src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any"},
             {"src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"}]
    return {"id": "/", "name": "Lecta 课读", "short_name": "Lecta", "scope": "/", "display": "standalone", "orientation": "any",
            "start_url": f"/?app={token}" if token and device_of(token) else "/", "background_color": "#f6f3ec", "theme_color": "#f6f3ec",
            "icons": icons}


# ---------------------------------------------------------------- 地址和 Tailscale
def _run(*args, timeout=6) -> tuple[int, str]:
    exe = shutil.which("tailscale") or r"C:\Program Files\Tailscale\tailscale.exe"
    try:
        r = subprocess.run([exe, *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout,
                           stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return r.returncode, (r.stdout or "") + (r.stderr or "")
    except subprocess.TimeoutExpired as e:
        out = b"".join(x if isinstance(x, bytes) else str(x).encode() for x in (e.stdout, e.stderr) if x)
        return -1, out.decode("utf-8", "replace")
    except OSError:
        return -2, ""


def tailscale(fresh: bool = False) -> dict:
    """{installed, running, ip, name, https: 已经可用的 https 地址或空, phone: 同一个账号里的手机}。查询结果留 20 秒。"""
    if not fresh and _ts["info"] and time.time() - _ts["at"] < 20:
        return _ts["info"]
    info = {"installed": False, "running": False, "ip": "", "name": "", "https": "", "phone": ""}
    rc, out = _run("status", "--json")
    try:
        s = json.loads(out)
        me = s.get("Self") or {}
        info.update(installed=True, running=s.get("BackendState") == "Running", name=(me.get("DNSName") or "").rstrip("."),
                    ip=next((ip for ip in me.get("TailscaleIPs") or [] if ":" not in ip), ""),
                    phone=next((p.get("HostName") or p["OS"] for p in (s.get("Peer") or {}).values()
                                if str(p.get("OS") or "").lower() in ("ios", "android")), ""))
    except ValueError:
        info["installed"] = rc != -2
    if info["running"] and info["name"]:
        info["https"] = _served(info["name"])
    _ts.update(at=time.time(), info=info)
    return info


def _serve_web() -> dict:
    rc, out = _run("serve", "status", "--json")
    try:
        return json.loads(out).get("Web") or {}
    except ValueError:
        return {}


def _served(name: str) -> str:
    """tailscale serve 里有没有一条指到手机端口的 https 地址。"""
    target = f":{_load()['port']}"
    for host, conf in _serve_web().items():
        for h in (conf.get("Handlers") or {}).values():
            if re.fullmatch(r"https?://(127\.0\.0\.1|localhost)" + re.escape(target) + "/?", h.get("Proxy") or ""):
                h443, _, port = host.rpartition(":")
                return f"https://{h443}" + ("" if port == "443" else f":{port}")
    return ""


def rename(name: str):
    """改这台电脑在 Tailscale 里的名字。已经打开安全地址后不许改：手机上装的应用认的就是那个地址。"""
    name = name.strip().lower()
    if not re.fullmatch(r"[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?", name):
        raise ValueError("名字只能用小写字母、数字和短横线")
    info = tailscale(fresh=True)
    if not info["running"]:
        raise ValueError("Tailscale 还没有登录")
    if info["https"]:
        raise ValueError("安全地址已经打开，改名会让手机上装好的 Lecta 连不上电脑")
    rc, out = _run("set", f"--hostname={name}", timeout=15)
    if rc:
        raise ValueError("没改成：" + (out.strip()[:200] or "Tailscale 没有回应"))
    for _ in range(10):                        # 新名字要过一会儿才会出现在状态里
        if tailscale(fresh=True)["name"] != info["name"]:
            return
        time.sleep(.5)


def enable_https() -> dict:
    """运行 tailscale serve。Tailscale 账号还没开 HTTPS 时，返回要去点“允许”的网址。不动别的 serve 配置。"""
    if not running():
        raise ValueError("请先打开手机访问")
    info = tailscale(fresh=True)
    if not info["running"]:
        raise ValueError("Tailscale 还没有登录")
    if info["https"]:
        return {"https": info["https"]}
    used = {h.rpartition(":")[2] for h in _serve_web()}
    port = next(p for p in ("443", "8443", "10000") if p not in used) if len(used & {"443", "8443", "10000"}) < 3 else "10443"
    rc, out = _run("serve", "--bg", f"--https={port}", f"http://127.0.0.1:{running()}", timeout=15)
    info = tailscale(fresh=True)
    if info["https"]:
        return {"https": info["https"]}
    m = re.search(r"https://login\.tailscale\.com/\S+", out)
    if m:
        return {"https": "", "allow": m[0]}
    raise ValueError("Tailscale 没有打开 HTTPS：" + (out.strip()[:200] or "没有回应"))


def disable_https():
    """只关掉指到手机端口的那一条。"""
    info = tailscale(fresh=True)
    if info["https"]:
        port = info["https"].rpartition(":")[2] if info["https"].count(":") > 1 else "443"
        _run("serve", f"--https={port}", "off", timeout=15)
        tailscale(fresh=True)


def lan_ips() -> list[str]:
    """能给手机用的局域网地址；默认路由那个网卡排第一（虚拟机、WSL 的网卡排后面）。"""
    import socket
    from .server import local_ipv4s
    first = ""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("192.0.2.1", 9))          # 不会真的发包，只是问系统走哪个网卡
            first = s.getsockname()[0]
    except OSError:
        pass
    ok = [ip for ip in local_ipv4s() if any(ipaddress.ip_address(ip) in n for n in NETS[1:4])]
    return sorted(set(ok), key=lambda ip: (ip != first, not ip.startswith("192.168."), ip))


def status() -> dict:
    d = _load()
    port = running()
    ts = tailscale()
    return {"on": bool(port), "port": port or d["port"], "lan": [f"http://{ip}:{port}" for ip in lan_ips()] if port else [],
            "tailscale": {**ts, "url": f"http://{ts['ip']}:{port}" if port and ts["running"] and ts["ip"] else ""},
            "devices": [{k: x[k] for k in ("id", "name", "at", "seen")} for x in sorted(d["devices"], key=lambda x: -x["seen"])]}


# ---------------------------------------------------------------- 配对页（还没配对的手机打开任何地址都看到它）
def pair_page(code: str = "", to: str = "/") -> str:
    code = re.sub(r"\D", "", code or "")[:6]
    to = to if re.match(r"^/(?![/\\])", to or "") else "/"
    return PAIR_HTML.replace("{{code}}", html.escape(code)).replace("{{to}}", json.dumps(to).replace("<", "\\u003c"))


PAIR_HTML = """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>连接 Lecta</title>
<link rel="icon" href="/icons/icon-192.png"><link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest" crossorigin="use-credentials">
<meta name="apple-mobile-web-app-title" content="Lecta"><meta name="robots" content="noindex">
<style>:root{color-scheme:light dark}body{font:17px/1.6 -apple-system,system-ui,sans-serif;background:#f0ece4;color:#2b2a27;margin:0;min-height:100dvh;display:flex;flex-direction:column;justify-content:center;padding:24px 28px calc(24px + env(safe-area-inset-bottom));box-sizing:border-box}
main{width:100%;max-width:380px;margin:auto}img{width:64px;height:64px;border-radius:15px}h1{font-size:28px;line-height:1.25;margin:20px 0 8px}p{margin:0 0 24px;color:#6b665c}
input{width:100%;box-sizing:border-box;font:600 30px/1 ui-monospace,Menlo,monospace;letter-spacing:.32em;text-align:center;padding:16px 0 16px .32em;border:1.5px solid #d2cbbb;border-radius:14px;background:#fff;color:inherit}
input:focus-visible{outline:3px solid #0e5d6f55;border-color:#0e5d6f}button{margin-top:14px;width:100%;height:54px;border:0;border-radius:14px;background:#0e5d6f;color:#fff;font:600 18px/1 inherit;font-family:inherit}
button:disabled{opacity:.5}#err{color:#a63d2f;min-height:1.6em;margin:12px 0 0;font-size:15px}
@media (prefers-color-scheme:dark){body{background:#161819;color:#ece7dc}p{color:#a39d90}input{background:#222526;border-color:#3c4143}button{background:#6bc1d4;color:#10262b}#err{color:#ff9b8c}}</style>
</head><body><main><img src="/icons/apple-touch-icon.png" alt=""><h1>连接这台手机</h1>
<p id="tip">在电脑上的 Lecta 里点“连接手机”，把那里的 6 位数字填进来。<br>Enter the 6-digit code shown by Lecta on your computer.</p>
<form id="f"><input id="c" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="配对码 / Pairing code" value="{{code}}" required><button>连接 / Connect</button><p id="err" role="alert"></p></form></main>
<script>const c=document.getElementById('c'),f=document.getElementById('f'),b=f.querySelector('button'),err=document.getElementById('err'),ua=navigator.userAgent;
if(c.value.length===6)document.getElementById('tip').innerHTML='扫码成功，点一下就连上。<br>Scanned. Tap once to connect.';
const name=/iPhone/.test(ua)?'iPhone':/iPad|Macintosh/.test(ua)&&navigator.maxTouchPoints>1?'iPad':/Android/.test(ua)?'Android':'浏览器';
f.onsubmit=async e=>{e.preventDefault();b.disabled=true;err.textContent='';
try{const r=await fetch('/api/phone/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:c.value,name:name+(navigator.standalone?'（主屏幕）':'')})});
if(r.ok){location.replace({{to}});return}err.textContent=(await r.json().catch(()=>({}))).error||'没连上 / Failed'}catch(x){err.textContent='连不上电脑 / Cannot reach the computer'}b.disabled=false};</script></body></html>"""
