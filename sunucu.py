#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
TDZ Game Center - yerel tanitim sunucusu
=========================================
Oyunlarin tarayicida dogru sekilde (ES modulleri, WASM, GLTF, fontlar vb.)
calismasi icin portal klasorunu HTTP uzerinden yayinlar ve tarayiciyi acar.

Kullanim:
    python sunucu.py                 # 8090 portu, tarayici otomatik acilir
    python sunucu.py --port 9000     # farkli port
    python sunucu.py --no-open       # tarayici acmaz
"""
from __future__ import annotations

import argparse
import functools
import http.server
import os
import socketserver
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PORT = 8090

EXTRA_TYPES = {
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".cjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".wasm": "application/wasm",
    ".gltf": "model/gltf+json",
    ".glb": "model/gltf-binary",
    ".bin": "application/octet-stream",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".webm": "video/webm",
    ".mp4": "video/mp4",
    ".ogg": "audio/ogg",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ico": "image/x-icon",
}


class TDZHandler(http.server.SimpleHTTPRequestHandler):
    """Statik dosya sunucusu: dogru MIME turleri, cache kapali, sessiz log."""

    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        **EXTRA_TYPES,
    }

    def end_headers(self):
        # Gelistirme sirasinda guncel dosyalar gorunsun
        self.send_header("Cache-Control", "no-store, max-age=0")
        # Izin ilkesi: oyunlarin ihtiyac duyabilecegi ozellikler serbest
        self.send_header("Permissions-Policy", "fullscreen=*, gamepad=*, autoplay=*, microphone=(), camera=()")
        super().end_headers()

    def copyfile(self, source, outputfile):
        # Tarayici buyuk bir dosyayi yuklerken sekmeyi kapatirsa olusan baglanti
        # hatalarini sessizce yut (konsolda gereksiz traceback cikmasin).
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def log_message(self, fmt, *args):  # konsolu kirletme
        if "--verbose" in sys.argv:
            super().log_message(fmt, *args)


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def handle_error(self, request, client_address):
        exc = sys.exc_info()[1]
        if isinstance(exc, (BrokenPipeError, ConnectionResetError, ConnectionAbortedError)):
            return
        super().handle_error(request, client_address)


def find_free_port(start: int) -> int:
    import socket

    for port in range(start, start + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    return start


def main() -> None:
    parser = argparse.ArgumentParser(description="TDZ Game Center yerel sunucusu")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Baslangic portu (varsayilan: 8090)")
    parser.add_argument("--host", default="127.0.0.1", help="Dinlenecek adres (varsayilan: 127.0.0.1)")
    parser.add_argument("--no-open", action="store_true", help="Tarayiciyi otomatik acma")
    parser.add_argument("--verbose", action="store_true", help="Istek gunluklerini goster")
    args = parser.parse_args()

    port = find_free_port(args.port)
    handler = functools.partial(TDZHandler, directory=ROOT)

    try:
        httpd = ThreadingHTTPServer((args.host, port), handler)
    except OSError as exc:
        print(f"[HATA] Sunucu baslatilamadi: {exc}")
        sys.exit(1)

    url = f"http://{args.host}:{port}/"
    print("=" * 56)
    print("  TDZ GAME CENTER")
    print("=" * 56)
    print(f"  Portal adresi : {url}")
    print(f"  Klasor        : {ROOT}")
    print("  Kapatmak icin : Ctrl + C")
    print("=" * 56)

    if not args.no_open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nSunucu kapatildi. Iyi oyunlar!")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
