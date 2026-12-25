# Aevum - yerel statik sunucu (Python 3, ek kurulum gerektirmez).
# Kullanim: python server_local.py [port]   (varsayilan 5173)
import http.server, socketserver, os, re, sys, urllib.parse, threading, webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
ARGS = [a for a in sys.argv[1:]]
OPEN_BROWSER = '--open' in ARGS
ARGS = [a for a in ARGS if a != '--open']
PORT = int(ARGS[0]) if ARGS else 5173
HOST = '127.0.0.1'

MIME = {
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon',
    '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
    '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
    '.mp4': 'video/mp4', '.webm': 'video/webm',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
    '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
}

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def log_message(self, fmt, *args):
        # yalnizca hatalari yaz (404 vb.)
        try:
            code = args[1]
        except Exception:
            code = ''
        if str(code).startswith(('4', '5')):
            sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), fmt % args))

    def guess_type(self, path):
        ext = os.path.splitext(path)[1].lower()
        if ext in MIME:
            return MIME[ext]
        return super().guess_type(path)

    def end_headers(self):
        # gelistirme icin onbellek kapali; tarayici her zaman taze dosya alir
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('Accept-Ranges', 'bytes')
        super().end_headers()

    def do_GET(self):
        self._serve(True)

    def do_HEAD(self):
        self._serve(False)

    def _serve(self, body):
        path = self.translate_path(self.path)
        if os.path.isdir(path):
            if not self.path.split('?')[0].endswith('/'):
                self.send_response(301)
                self.send_header('Location', self.path.split('?')[0] + '/')
                self.end_headers()
                return
            for idx in ('index.html', 'index.htm'):
                cand = os.path.join(path, idx)
                if os.path.isfile(cand):
                    path = cand
                    break
            else:
                return super().do_GET() if body else super().do_HEAD()
        if not os.path.isfile(path):
            self.send_error(404, 'Bulunamadi')
            return
        try:
            size = os.path.getsize(path)
            ctype = self.guess_type(path)
            rng = self.headers.get('Range')
            start, end = 0, size - 1
            partial = False
            if rng:
                m = re.match(r'bytes=(\d*)-(\d*)$', rng.strip())
                if m and (m.group(1) or m.group(2)):
                    if m.group(1):
                        start = int(m.group(1))
                        if m.group(2):
                            end = min(int(m.group(2)), size - 1)
                    else:
                        start = max(0, size - int(m.group(2)))
                    if start > end or start >= size:
                        self.send_response(416)
                        self.send_header('Content-Range', 'bytes */%d' % size)
                        self.end_headers()
                        return
                    partial = True
            length = end - start + 1
            self.send_response(206 if partial else 200)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(length))
            if partial:
                self.send_header('Content-Range', 'bytes %d-%d/%d' % (start, end, size))
            self.end_headers()
            if not body:
                return
            with open(path, 'rb') as f:
                f.seek(start)
                remain = length
                while remain > 0:
                    chunk = f.read(min(65536, remain))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    remain -= len(chunk)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

if __name__ == '__main__':
    os.chdir(ROOT)
    url = 'http://localhost:%d/' % PORT
    with Server((HOST, PORT), Handler) as srv:
        print('Aevum calisiyor: %s  (kapatmak icin Ctrl+C)' % url)
        if OPEN_BROWSER:
            threading.Timer(0.8, lambda: webbrowser.open(url)).start()
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
