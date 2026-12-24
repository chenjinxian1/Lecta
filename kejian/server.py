"""本地 Web 服务：静态页面 + JSON API（接口定义在 api.py）。

默认只监听 127.0.0.1；`--host tailscale` 只对自己的 Tailscale 私有网络开放（给另一台电脑用），
设置了远程访问口令（remote_pin）时，其它设备要先输入口令。

这里只管 HTTP：
- 安全：Host 检查（防 DNS 重绑定）、写请求的来源检查（防跨站）、来源 IP 白名单、远程口令
- 静态文件：ETag / 304、文本 gzip、Range 分段、分块发送
- 错误：ApiError / KeyError / ValueError / PermissionError 转成对应状态码，其它异常返回 500
"""
import gzip
import hashlib
import hmac
import http.server
import ipaddress
import json
import mimetypes
import os
import re
import socket
import socketserver
import subprocess
import threading
import time
import traceback
import urllib.parse
import webbrowser
from pathlib import Path

from . import api, backup, config, library, phone, printer, trash
from .api import MAX_UPLOAD, ApiError  # noqa: F401  (旧代码和测试从这里导入)

_parse_pages = api.parse_pages           # __main__.py 用
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")

SPA_PREFIXES = ("/deck/", "/quiz/", "/vocab", "/quizzes", "/course/", "/paper", "/settings")
GZIP_TYPES = ("text/", "application/javascript", "application/json", "image/svg+xml")
CHUNK = 256 * 1024
IDLE = 60                    # 空闲连接留多少秒
_gz_cache: dict[tuple, bytes] = {}
_gz_lock = threading.Lock()

AUTH_COOKIE = "lecta_auth"
_fails: dict[str, list[float]] = {}       # 远程口令输错的记录（按 IP），防止暴力尝试


def _is_loopback(ip: str) -> bool:
    try:
        a = ipaddress.ip_address(ip.split("%")[0])
    except ValueError:
        return False
    if getattr(a, "ipv4_mapped", None):
        a = a.ipv4_mapped
    return a.is_loopback


def _auth_token(pin: str) -> str:
    return hmac.new(config.secret().encode(), ("lecta:" + pin).encode(), hashlib.sha256).hexdigest()[:40]


LOGIN_PAGE = """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Lecta · 课读</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#f0f3f1;color:#161b1b;display:grid;place-items:center;min-height:100vh;margin:0}
form{background:#fff;padding:28px 32px;border-radius:16px;box-shadow:0 8px 30px #0001;width:min(340px,90vw)}
h1{font-size:20px;margin:0 0 6px}p{margin:0 0 16px;color:#5c6866;font-size:14px}
input{width:100%;box-sizing:border-box;font-size:18px;padding:10px 12px;border:1.5px solid #c4ccc9;border-radius:8px;letter-spacing:.2em}
input:focus-visible{outline:2px solid #0e5d6f;outline-offset:1px}
button{margin-top:14px;width:100%;padding:10px;border:0;border-radius:8px;background:#0e5d6f;color:#fff;font-size:16px;cursor:pointer}
#err{color:#a63d2f;min-height:1.5em;margin:8px 0 0;font-size:14px}
@media (prefers-color-scheme:dark){body{background:#111516;color:#e8ecea}form{background:#1f2526}input{background:#111516;color:#e8ecea;border-color:#46514f}p{color:#bdc7c4}}</style>
</head><body><form id="f"><h1>Lecta · 课读</h1><p>这台电脑设置了远程访问口令。<br>Enter the access code set on the host computer.</p>
<label for="pin" style="position:absolute;left:-9999px">口令 / Access code</label>
<input id="pin" type="password" autocomplete="current-password" autofocus required>
<button>进入 / Enter</button><p id="err" role="alert"></p></form>
<script>document.getElementById('f').onsubmit=async e=>{e.preventDefault();
const r=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:document.getElementById('pin').value})});
if(r.ok)location.reload();else document.getElementById('err').textContent=(await r.json().catch(()=>({}))).error||'口令不对 / Wrong code';};</script>
</body></html>"""


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "Lecta"
    protocol_version = "HTTP/1.1"          # 读请求复用同一条连接：打开一页要几十个小请求，手机走 Tailscale 时每次重连都要多等一个来回
    disable_nagle_algorithm = True         # 复用连接时，头和正文分两次发会被 Nagle 拖慢几十毫秒

    def handle_one_request(self):
        self.connection.settimeout(IDLE)   # 等下一个请求时最多等这么久
        super().handle_one_request()

    def parse_request(self):
        ok = super().parse_request()
        self.connection.settimeout(None)   # 收到请求以后不限时：上传和 AI 生成都可能很久
        return ok

    def log_message(self, fmt, *args):
        if os.environ.get("KEJIAN_DEBUG"):
            super().log_message(fmt, *args)

    # ------------------------------------------------------------ 输出
    def _send(self, status: int, body: bytes, ctype: str, headers: dict | None = None):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, data, status=200, headers=None):
        """大一点的结果用 gzip 压缩；读接口带 ETag，内容没变就只回 304（单词表有 500 多 KB，换页时常常没变）。"""
        body = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        head = {"Cache-Control": "no-store", **(headers or {})}
        if status == 200 and self.command == "GET" and len(body) > 2048:
            etag = f'"{hashlib.sha1(body).hexdigest()[:20]}"'
            head.update({"ETag": etag, "Cache-Control": "private, no-cache", "Vary": "Accept-Encoding"})
            if etag in [t.strip() for t in (self.headers.get("If-None-Match") or "").split(",")]:
                self.send_response(304)
                for k, v in head.items():
                    self.send_header(k, v)
                self.send_header("Content-Length", "0")
                return self.end_headers()
            if "gzip" in (self.headers.get("Accept-Encoding") or ""):
                body = gzip.compress(body, compresslevel=4)
                head["Content-Encoding"] = "gzip"
        self._send(status, body, "application/json; charset=utf-8", head)

    def _result(self, r):
        """把 api 处理函数的返回值发出去。"""
        if isinstance(r, api.Text):
            return self._send(200, r.text.encode("utf-8"), r.ctype + "; charset=utf-8", {"Cache-Control": "no-store"})
        if isinstance(r, api.Download):
            try:
                size = os.path.getsize(r.path)
                self.send_response(200)
                self.send_header("Content-Type", r.ctype)
                self.send_header("Content-Length", str(size))
                self.send_header("Content-Disposition",
                                 f"{'inline' if r.inline else 'attachment'}; filename=\"lecta{Path(r.name).suffix}\"; filename*=UTF-8''{urllib.parse.quote(r.name)}")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                with open(r.path, "rb") as f:
                    while chunk := f.read(CHUNK):
                        self.wfile.write(chunk)
            finally:
                if not r.keep:
                    try:
                        os.unlink(r.path)
                    except OSError:
                        pass
            return
        if isinstance(r, api.Stream):
            # 长度事先不知道：发完就关连接，浏览器靠这个知道结束了
            self.send_response(200)
            self.send_header("Content-Type", r.ctype)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
            if self.command != "HEAD":
                for part in r.parts:
                    self.wfile.write(part.encode("utf-8"))
            return
        if isinstance(r, tuple):
            return self._json(r[0], r[1])
        return self._json(r)

    # ------------------------------------------------------------ 安全
    def _client_local(self) -> bool:
        # 手机端口上的请求一律不算本机：tailscale serve 转发来的也是 127.0.0.1
        return not self.server.phone and _is_loopback(self.client_address[0])

    def _cookie(self, name: str) -> str:
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == name:
                return v
        return ""

    def _phone_gate(self, method, path, qs) -> bool:
        """手机端口：没配对的只能看到配对页和图标。返回 True 表示已经回复完了。"""
        https = self.headers.get("X-Forwarded-Proto") == "https"
        token = self._cookie(phone.COOKIE)
        get = method in ("GET", "HEAD")
        if path == "/manifest.webmanifest" and get:
            body = json.dumps(phone.manifest(token), ensure_ascii=False).encode("utf-8")
            self._send(200, body, "application/manifest+json; charset=utf-8", {"Cache-Control": "no-store"})
            return True
        if path.startswith("/icons/") and get:
            self._static(config.WEB_DIR, path.lstrip("/"))
            return True
        if path == "/api/phone/pair" and method == "POST":
            n = api.Req(self, "POST", {}).length(10_000, allow_empty=True)
            try:
                body = json.loads(self.rfile.read(n) or b"{}")
            except ValueError:
                body = {}
            time.sleep(0.3)
            new = phone.pair(body.get("code"), str(body.get("name") or ""))
            self._json({"ok": True}, headers={"Set-Cookie": phone.cookie(new, https)})
            return True
        app = (qs.get("app") or [""])[0]
        if app and get and path == "/":                # 从主屏幕第一次打开：把地址里的令牌换成 Cookie
            head = {"Location": "/", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
            if phone.device_of(app):
                head["Set-Cookie"] = phone.cookie(app, https)
            self._send(302, b"", "text/plain", head)
            return True
        if not phone.device_of(token):
            if path.startswith("/api/") or not get:
                raise ApiError(401, "这台手机还没有配对，或者已经在电脑上移除")
            code, to = (qs.get("c") or [""])[0], (qs.get("to") or ["/"])[0]
            self._send(200 if path == "/pair" else 401, phone.pair_page(code, to).encode("utf-8"), "text/html; charset=utf-8",
                       {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})
            return True
        if path == "/pair":                             # 已经配对过，又扫了一次码：直接去要看的地方
            to = (qs.get("to") or ["/"])[0]
            self._send(302, b"", "text/plain", {"Location": urllib.parse.quote(to, safe="/#?=&%:") if re.match(r"^/(?![/\\\\])", to) else "/", "Cache-Control": "no-store"})
            return True
        return False

    def _check_write_origin(self):
        """拒绝其它网站（包括本机其它端口上的网页）发来的写请求（防 CSRF）。
        浏览器发的请求带 Sec-Fetch-Site / Origin，必须是同源；命令行工具（curl、脚本）不带这两个头，放行。"""
        site = self.headers.get("Sec-Fetch-Site")
        if site and site not in ("same-origin", "none"):
            raise ApiError(403, "forbidden: cross-site request")
        origin = self.headers.get("Origin")
        if origin is None:
            return
        o = urllib.parse.urlparse(origin)
        if not o.netloc or o.netloc.lower() != (self.headers.get("Host") or "").lower():
            raise ApiError(403, "forbidden: cross-origin request")

    def _authorized(self) -> bool:
        if self._client_local():
            return True
        pin = config.load_settings().get("remote_pin") or ""
        if not pin:
            return True
        return hmac.compare_digest(self._cookie(AUTH_COOKIE), _auth_token(pin))

    def _login(self):
        """POST /api/auth {"pin": "…"}：口令对了发 Cookie。同一 IP 10 分钟内错 5 次就暂时锁住。"""
        ip = self.client_address[0]
        now = time.time()
        recent = [t for t in _fails.get(ip, []) if now - t < 600]
        if len(recent) >= 5:
            raise ApiError(429, "输错太多次了，请 10 分钟后再试")
        n = api.Req(self, "POST", {}).length(10_000, allow_empty=True)
        try:
            body = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            body = {}
        pin = config.load_settings().get("remote_pin") or ""
        if pin and hmac.compare_digest(str(body.get("pin") or ""), pin):
            _fails.pop(ip, None)
            cookie = f"{AUTH_COOKIE}={_auth_token(pin)}; Path=/; HttpOnly; SameSite=Strict; Max-Age={30 * 86400}"
            return self._json({"ok": True}, headers={"Set-Cookie": cookie})
        _fails[ip] = recent + [now]
        time.sleep(0.5)
        raise ApiError(401, "口令不对")

    # ------------------------------------------------------------ 分发
    def end_headers(self):
        # 带正文的请求可能没读完正文就回复了（比如被拒绝），剩下的字节会被当成下一个请求，所以这类连接用完就关
        if self.command not in ("GET", "HEAD") or self.headers.get("Content-Length") or self.headers.get("Transfer-Encoding"):
            self.send_header("Connection", "close")
        super().end_headers()

    def _dispatch(self, method):
        url = urllib.parse.urlparse(self.path)
        path, qs = url.path, urllib.parse.parse_qs(url.query)
        try:
            if not host_allowed(self.headers.get("Host")):
                raise ApiError(403, "forbidden host")
            if method not in ("GET", "HEAD"):
                self._check_write_origin()
            if self.server.phone:
                if self._phone_gate(method, path, qs):
                    return
            elif path == "/api/auth" and method == "POST":
                return self._login()
            elif not self._authorized():
                if path.startswith("/api/"):
                    raise ApiError(401, "需要先输入远程访问口令")
                return self._send(401, LOGIN_PAGE.encode("utf-8"), "text/html; charset=utf-8", {"Cache-Control": "no-store"})
            if path.startswith("/api/"):
                req = api.Req(self, "GET" if method == "HEAD" else method, qs, local=self._client_local(), phone=self.server.phone)
                return self._result(api.dispatch(req, path[5:]))
            if method not in ("GET", "HEAD"):
                raise ApiError(405, "method not allowed")
            if path.startswith("/library/"):
                return self._static(config.LIBRARY, path[len("/library/"):])
            if path.startswith("/examples/"):
                return self._static(config.EXAMPLES, path[len("/examples/"):])
            if path.startswith("/print/"):
                return self._send(200, printer.page_html(path[7:]).encode("utf-8"), "text/html; charset=utf-8", {"Cache-Control": "no-store"})
            if path == "/manifest.webmanifest":
                return self._send(200, json.dumps(phone.manifest(None), ensure_ascii=False).encode("utf-8"),
                                  "application/manifest+json; charset=utf-8", {"Cache-Control": "no-cache"})
            if path == "/sw.js":
                return self._send(200, _service_worker(), "application/javascript; charset=utf-8", {"Cache-Control": "no-cache"})
            if path in ("/", "/index.html") or path.startswith(SPA_PREFIXES):
                return self._static(config.WEB_DIR, "index.html")
            return self._static(config.WEB_DIR, path.lstrip("/"))
        except ApiError as e:
            self._json({"error": str(e)}, e.status)
        except KeyError as e:
            self._json({"error": f"找不到：{e.args[0] if e.args else ''}"}, 404)
        except FileNotFoundError as e:
            self._json({"error": f"找不到文件：{Path(str(e.filename or '')).name}"}, 404)
        except PermissionError as e:
            self._json({"error": str(e) or "没有权限"}, 403)
        except ValueError as e:
            self._json({"error": str(e)}, 400)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self.close_connection = True
        except Exception as e:  # noqa: BLE001 —— 兜底：一定给前端一个能看懂的回答，而不是直接断开
            traceback.print_exc()
            self.close_connection = True               # 可能已经发出去一半了
            try:
                self._json({"error": f"服务器内部错误（{type(e).__name__}）：{e}"}, 500)
            except OSError:
                self.close_connection = True

    def do_GET(self):
        self._dispatch("GET")

    def do_HEAD(self):
        self._dispatch("HEAD")

    def do_POST(self):
        self._dispatch("POST")

    def do_PUT(self):
        self._dispatch("PUT")

    def do_DELETE(self):
        self._dispatch("DELETE")

    # ------------------------------------------------------------ 静态文件
    def _static(self, root: Path, rel: str):
        rel = urllib.parse.unquote(rel)
        base = root.resolve()
        target = (root / rel).resolve()
        if (base not in target.parents and target != base) or not target.is_file():
            return self._json({"error": "not found"}, 404)
        st = target.stat()
        etag = f'"{st.st_mtime_ns:x}-{st.st_size:x}"'
        ctype = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        text = ctype.startswith(GZIP_TYPES)
        # 课件图片内容不变，允许浏览器缓存一天；页面和脚本每次用 ETag 问一下有没有变
        cache = "max-age=86400" if target.suffix in (".jpg", ".png", ".woff2", ".webp") else "no-cache"
        head = {"ETag": etag, "Cache-Control": cache, "Accept-Ranges": "bytes"}
        if text:
            head["Vary"] = "Accept-Encoding"
        full_type = ctype + ("; charset=utf-8" if text and ctype != "image/svg+xml" else "")
        if etag in [t.strip() for t in (self.headers.get("If-None-Match") or "").split(",")]:
            self.send_response(304)
            for k, v in head.items():
                self.send_header(k, v)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        rng = self.headers.get("Range")
        if text and not rng and st.st_size > 1024 and "gzip" in (self.headers.get("Accept-Encoding") or ""):
            body = _gzipped(target, etag)
            return self._send(200, body, full_type, {**head, "Content-Encoding": "gzip"})
        start, end, status = 0, st.st_size - 1, 200
        if rng:
            r = _parse_range(rng, st.st_size)
            if r is None:
                return self._send(416, b"", "text/plain", {"Content-Range": f"bytes */{st.st_size}"})
            start, end = r
            status = 206
            head["Content-Range"] = f"bytes {start}-{end}/{st.st_size}"
        self.send_response(status)
        self.send_header("Content-Type", full_type)
        self.send_header("Content-Length", str(end - start + 1 if st.st_size else 0))
        for k, v in head.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command == "HEAD" or not st.st_size:
            return
        with open(target, "rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(CHUNK, left))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)


def _service_worker() -> bytes:
    """sw.js 里填上界面文件清单和它们的版本：任何一个文件改了，手机就会整套更新，不会新旧混用。"""
    files = sorted(p for p in config.WEB_DIR.rglob("*") if p.is_file() and p.suffix in (".js", ".css", ".html", ".png", ".woff2")
                   and p.name not in ("sw.js", "print.html", "print.css", "print.js"))
    ver = hashlib.sha256("".join(f"{p.name}{p.stat().st_mtime_ns}{p.stat().st_size}" for p in files + [config.WEB_DIR / "sw.js"]).encode()).hexdigest()[:12]
    names = ["/" + p.relative_to(config.WEB_DIR).as_posix() for p in files]
    src = (config.WEB_DIR / "sw.js").read_text(encoding="utf-8")
    return src.replace("'__VERSION__'", json.dumps(ver)).replace("['__FILES__']", json.dumps(names)).encode("utf-8")


def _gzipped(path: Path, etag: str) -> bytes:
    key = (str(path), etag)
    with _gz_lock:
        hit = _gz_cache.get(key)
    if hit is None:
        hit = gzip.compress(path.read_bytes(), compresslevel=6)
        with _gz_lock:
            for k in [k for k in _gz_cache if k[0] == key[0]]:   # 同一个文件的旧版本
                _gz_cache.pop(k, None)
            _gz_cache[key] = hit
    return hit


def _parse_range(value: str, size: int):
    """只支持单段：bytes=a-b / bytes=a- / bytes=-n。不合法或超出范围返回 None。"""
    if not value.startswith("bytes=") or "," in value or size == 0:
        return None
    a, _, b = value[6:].strip().partition("-")
    try:
        if a == "":
            n = int(b)
            if n <= 0:
                return None
            return max(0, size - n), size - 1
        start = int(a)
        end = int(b) if b else size - 1
    except ValueError:
        return None
    if start >= size or end < start:
        return None
    return start, min(end, size - 1)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = False
    # 前端是 20 多个 ES 模块，浏览器会同时发很多请求；默认排队上限 5，Windows 上超出就直接拒绝连接
    request_queue_size = 128
    phone = False        # 手机端口：只认配对过的手机（见 phone.py）
    main_port = None
    allowed_nets = None  # None = 不限来源 IP；否则只接受这些网段

    def verify_request(self, request, client_address):
        return client_allowed(client_address[0], self.allowed_nets)


TAILSCALE_NET = ipaddress.ip_network("100.64.0.0/10")
LOOPBACK_NET = ipaddress.ip_network("127.0.0.0/8")


def host_allowed(host_header: str | None) -> bool:
    """防 DNS 重绑定：只接受 IP、localhost、本机名和 Tailscale 的 *.ts.net 名字。"""
    if not host_header:
        return False
    host = (urllib.parse.urlsplit("//" + host_header).hostname or "").lower().rstrip(".")
    if not host:
        return False
    if host == "localhost":
        return True
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        pass
    me = socket.gethostname().lower()
    return host.endswith(".ts.net") or host in (me, me + ".local")


def local_ipv4s() -> list[str]:
    ips = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except OSError:
        pass
    return sorted(ips)


def tailscale_ip() -> str | None:
    """本机的 Tailscale IPv4（100.64.0.0/10）；没装或没登录时返回 None。"""
    for ip in local_ipv4s():
        if ipaddress.ip_address(ip) in TAILSCALE_NET:
            return ip
    try:
        out = subprocess.run(["tailscale", "ip", "-4"], capture_output=True, text=True, timeout=5,
                             creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
        for line in out.split():
            if ipaddress.ip_address(line.strip()) in TAILSCALE_NET:
                return line.strip()
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return None


def client_allowed(ip: str, nets) -> bool:
    if nets is None:
        return True
    try:
        addr = ipaddress.ip_address(ip.split("%")[0])
    except ValueError:
        return False
    if getattr(addr, "ipv4_mapped", None):
        addr = addr.ipv4_mapped
    return any(addr in n for n in nets)


def _housekeeping():
    """启动时：清理 30 天前的回收站条目，并开始自动备份。"""
    try:
        n = trash.purge()
        if n:
            print(f"回收站：清理了 {n} 项超过 {trash.KEEP_DAYS} 天的内容")
    except OSError as e:
        print(f"清理回收站失败：{e}")
    backup.auto()


def serve(port: int = 8770, open_browser: bool = True, host: str = "127.0.0.1"):
    """host：127.0.0.1（默认，只本机）；tailscale（本机 + 自己的 Tailscale 设备）；其它值按原样监听。"""
    config.LIBRARY.mkdir(parents=True, exist_ok=True)
    nets = None
    bind = host
    if host == "tailscale":
        bind, nets = "0.0.0.0", (LOOPBACK_NET, TAILSCALE_NET)
    srv = None
    for p in range(port, port + 20):
        try:
            srv = Server((bind, p), Handler)
            break
        except OSError:
            continue
    if srv is None:
        raise SystemExit(f"端口 {port}-{port + 19} 都被占用了，请用 --port 指定其它端口")
    srv.allowed_nets = nets
    p = srv.server_address[1]
    url = f"http://127.0.0.1:{p}/"
    print(f"Lecta 课读已启动：{url}\n课件库位置：{config.LIBRARY}")
    pin = bool(config.load_settings().get("remote_pin"))
    if host == "tailscale":
        ts = tailscale_ip()
        if ts:
            print(f"另一台电脑（登录同一个 Tailscale 账号）打开：http://{ts}:{p}/")
        else:
            print("还没检测到 Tailscale：装好并登录后，另一台电脑打开 http://<这台电脑的 Tailscale IP>:%d/" % p)
        print("只接受本机和 Tailscale 网络（100.64.0.0/10）的连接，局域网和公网连不进来。")
        print("其它设备需要输入远程访问口令。" if pin else
              "提示：可以在“设置”里设一个远程访问口令，或运行 python -m kejian config remote_pin <口令>")
    elif bind not in ("127.0.0.1", "localhost"):
        addrs = [ip for ip in local_ipv4s() if not ip.startswith("127.")] if bind in ("0.0.0.0", "::") else [bind]
        print("其它设备可以打开：" + "  ".join(f"http://{ip}:{p}/" for ip in addrs))
        print("其它设备需要输入远程访问口令。" if pin else
              "注意：没有设置远程访问口令，能连上这个地址的人都能查看和修改课件库。")
    phone.attach(Server, Handler, p)
    if phone.running():
        print(f"手机访问已打开（端口 {phone.running()}），只有配对过的手机能用")
    _housekeeping()
    print("按 Ctrl+C 退出")
    if open_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已退出")
    finally:
        library._flush_index()
