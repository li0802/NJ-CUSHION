"""Serve only playable game files over loopback and the selected LAN interface."""
from http.server import BaseHTTPRequestHandler
from socketserver import ThreadingTCPServer
class GameServer(ThreadingTCPServer):
    daemon_threads=True
    allow_reuse_address=True
from urllib.parse import unquote,urlsplit
from pathlib import Path
from ipaddress import ip_address,ip_network
from threading import Thread,Event
from webfiles import files,ROOT
from time import sleep
import json, secrets, subprocess, sys, webbrowser, mimetypes, socket, shutil
import urllib.request

PORT=48721
loop='127.0.0.1'
local=f'http://{loop}:{PORT}'
ready=ROOT/'dev'/'connection.json'
qrpath=ROOT/'手机扫码.png'
halt=Event()
route=ROOT/'dev'/'local-route.txt'
token=route.read_text(encoding='ascii').strip() if route.exists() else secrets.token_urlsafe(12)
if not route.exists():route.write_text(token,encoding='ascii')
stop_id=secrets.token_urlsafe(24)
manifest=files()
def lan():
    # Prefer a physical WLAN or Ethernet interface with a default gateway.
    cmd="""Get-NetAdapter -Physical | Where-Object Status -eq 'Up' | ForEach-Object {
      $n = Get-NetIPConfiguration -InterfaceIndex $_.ifIndex
      if($n.IPv4DefaultGateway){$n.IPv4Address | ForEach-Object {Write-Output ($_.IPAddress + '/' + $_.PrefixLength)}}
    }"""
    try:
        addrs=subprocess.check_output(['powershell.exe','-NoProfile','-Command',cmd],creationflags=0x08000000,timeout=15).decode('ascii',errors='ignore').splitlines()
        for addr in addrs:
            ip,mask=addr.strip().split('/')
            if ip_address(ip).is_private and not ip_address(ip).is_loopback and not ip_address(ip).is_link_local:
                return ip,ip_network(ip+'/'+mask,strict=False)
    except Exception:pass
    return None,None
def console_page():
    code=f'<img src="/qr.png" alt="手机扫码"><p>手机连接同一 Wi-Fi，用浏览器扫码。</p><a class="url" href="{url}">{url}</a>' if addr else '<p>没有检测到可用的局域网，仍可在此电脑游玩。</p>'
    return f"""<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>NJ CUSHION · 手机扫码</title>
    <style>body{{background:#6adeff url('/art/bay.png') center/cover;display:grid;place-items:center;margin:0;min-height:100dvh;color:#29174b;font:16px/1.45 system-ui,sans-serif}}main{{background:white;text-align:center;border:4px solid #29174b;border-radius:24px;padding:22px;box-shadow:0 6px #29174b;width:min(400px,80vw)}}img{{display:block;width:min(255px,70vw);margin:0 auto}}img.logo{{width:88%}}a,button{{font:inherit;color:inherit}}a.url{{font-size:13px;overflow-wrap:anywhere;display:block}}p{{margin:3px}}a.play,button{{display:block;margin:18px auto 6px;text-decoration:none;background:#ffdf57;border:3px solid #29174b;border-radius:12px;padding:9px 22px;font-weight:bold;cursor:pointer}}button{{font-size:13px;background:#eee8ff}}small{{display:block;margin:12px 6px;color:#6a5586}}</style>
    <main><img class="logo" alt="NJ CUSHION" src="/art/title.png">{code}
    <a class="play" href="/" target="_blank">在电脑上玩</a><small>关闭网页不会停止共享。结束后点击下方按钮。</small><form method="post" action="/stop/{stop_id}"><button type="submit">停止局域网共享</button></form></main></html>""".encode()
class GameHandler(BaseHTTPRequestHandler):
    server_version='NJ-CUSHION'
    sys_version=''
    def log_message(self,*args):pass
    def handle(self):
        try:super().handle()
        except (ConnectionResetError,BrokenPipeError,ConnectionAbortedError,TimeoutError):pass
    def islocal(self):
        return self.client_address[0]==loop and self.headers.get('Host') in [f'127.0.0.1:{PORT}',f'localhost:{PORT}']
    def send_bytes(self,data,kind):
        self.send_response(200);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store');self.end_headers()
        if self.command!='HEAD':self.wfile.write(data)
    def do_HEAD(self):self.do_GET()
    def do_GET(self):
        path=unquote(urlsplit(self.path).path)
        if self.islocal():
            if path=='/connect':return self.send_bytes(console_page(),'text/html;charset=utf-8')
            if path=='/qr.png' and addr:return self.send_bytes(qrpath.read_bytes(),'image/png')
            if path=='/health':return self.send_bytes(b'nj-cushion','text/plain')
        else:
            if not subnet or ip_address(self.client_address[0]) not in subnet or not path.startswith('/'+token+'/'):
                return self.send_error(404)
            path=path[len(token)+1:]
        key=path[1:] or 'index.html'
        if key not in manifest:return self.send_error(404)
        f=manifest[key];meta=f.stat()
        tag='"%d-%d"'%(meta.st_size,meta.st_mtime_ns)
        if self.headers.get('If-None-Match')==tag:
            self.send_response(304);self.send_header('ETag',tag);self.end_headers();return
        kind={'.json':'application/manifest+json;charset=utf-8','.js':'text/javascript;charset=utf-8','.woff2':'font/woff2','.mp3':'audio/mpeg','.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8'}.get(f.suffix) or mimetypes.guess_type(key)[0] or 'application/octet-stream'
        self.send_response(200)
        self.send_header('Content-Type',kind);self.send_header('Content-Length',str(meta.st_size))
        self.send_header('X-Content-Type-Options','nosniff');self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Cache-Control','private, no-cache');self.send_header('ETag',tag);self.end_headers()
        if self.command!='HEAD':
            try:
                with f.open('rb') as src:shutil.copyfileobj(src,self.wfile)
            except (ConnectionResetError,BrokenPipeError,ConnectionAbortedError):pass
    def do_POST(self):
        if self.islocal() and self.path=='/stop/'+stop_id:
            self.send_bytes('共享已停止。重新双击启动文件即可再次打开。'.encode(),'text/plain;charset=utf-8');halt.set()
        else:self.send_error(404)
def existing():
    try:
        client=urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return client.open(local+'/health',timeout=.6).read()==b'nj-cushion'
    except Exception:return False
if __name__=='__main__':
    if existing():
        if '--silent' not in sys.argv:webbrowser.open(local+'/connect')
        sys.exit(0)
    servers=[GameServer((loop,PORT),GameHandler)]
    addr,subnet=lan()
    if addr:
        import qrcode
        try:servers.append(GameServer((addr,PORT),GameHandler))
        except OSError:addr,subnet=None,None
    url=f'http://{addr}:{PORT}/{token}/' if addr else local+'/'
    if addr:qrcode.make(url).save(qrpath)
    for server in servers:Thread(target=server.serve_forever,daemon=True).start()
    ready.write_text(json.dumps({'local':local+'/','url':url,'panel':local+'/connect'}),encoding='utf-8')
    if sys.stdout:print(url,flush=True)
    if '--silent' not in sys.argv:webbrowser.open(local+'/connect')
    try:halt.wait()
    except KeyboardInterrupt:pass
    for server in servers:server.shutdown();server.server_close()
    ready.unlink(missing_ok=True)
