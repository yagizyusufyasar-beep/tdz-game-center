# -*- coding: utf-8 -*-
"""Snow Racers Extreme - yerel sunucu.

Kullanim:  python sunucu.py [--port 8138] [--no-browser] [--verbose]

Oyunu http://localhost:<port>/index.html adresinden sunar ve tarayicida acar.
Tercih edilen port 8138'dir; o port doluysa bos bir port otomatik secilir.
"""
import http.server
import os
import socket
import socketserver
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)

DEFAULT_PORT = 8138

MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".bin": "application/octet-stream",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".wasm": "application/wasm",
}

VERBOSE = "--verbose" in sys.argv


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **MIME}

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, fmt, *args):
        if VERBOSE:
            super().log_message(fmt, *args)


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def port_free(port):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind(("127.0.0.1", port))
        return True
    except OSError:
        return False
    finally:
        s.close()


def arg_value(name):
    if name in sys.argv:
        i = sys.argv.index(name)
        if i + 1 < len(sys.argv):
            return sys.argv[i + 1]
    return None


def pick_port():
    wanted = arg_value("--port")
    if wanted:
        return int(wanted)
    # Sabit port tercih edilir: oyun kayitlari (localStorage) origin'e bagli oldugu
    # icin her seferinde ayni adres kullanilir. Port doluysa bos port secilir.
    if port_free(DEFAULT_PORT):
        return DEFAULT_PORT
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def main():
    if not os.path.exists(os.path.join(ROOT, "index.html")):
        print("[HATA] index.html bulunamadi.")
        return 1
    port = pick_port()
    try:
        httpd = Server(("127.0.0.1", port), Handler)
    except OSError as e:
        print("[HATA] %d portu kullanilamiyor: %s" % (port, e))
        return 1
    url = "http://localhost:%d/index.html" % port
    print("=" * 46)
    print("  Snow Racers Extreme - Yerel Sunucu")
    print("=" * 46)
    print()
    print("  Adres     : %s" % url)
    print("  Klasor    : %s" % ROOT)
    print("  Durdurmak : Bu pencerede Ctrl+C veya pencereyi kapat")
    print()
    if "--no-browser" not in sys.argv:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nSunucu durduruldu.")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
