# -*- coding: utf-8 -*-
"""Grand Drive: Auto Vice Miami (reVC web) yerel sunucu.

Kullanim:  python sunucu.py [--port 8080] [--no-browser] [--verbose]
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
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".wasm": "application/wasm",
    ".data": "application/octet-stream",
    ".bin": "application/octet-stream",
    ".br": "application/octet-stream",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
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
    # 8080 oncelikli; doluysa 8081..8199 arasi ilk bos port
    wanted = arg_value("--port")
    if wanted:
        return int(wanted)
    for p in [8080] + list(range(8081, 8200)):
        if port_free(p):
            return p
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def main():
    port = pick_port()
    try:
        httpd = Server(("127.0.0.1", port), Handler)
    except OSError as e:
        print("[HATA] %d portu kullanilamiyor: %s" % (port, e))
        return 1
    url = "http://127.0.0.1:%d/" % port
    print("=" * 52)
    print("  Grand Drive: Auto Vice Miami - Yerel Sunucu")
    print("=" * 52)
    print()
    print("  Adres     : %s" % url)
    print("  Klasor    : %s" % ROOT)
    print("  Durdurmak : Bu pencerede Ctrl+C")
    print()
    print("  Oyun acilirken veriler (yaklasik 100 MB) tarayiciya")
    print("  yuklenir; ilk acilis birkac saniye surebilir.")
    print()
    if "--no-browser" not in sys.argv:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nSunucu durduruldu.")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
