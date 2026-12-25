from playwright.sync_api import sync_playwright
import time
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1440,"height":810})
    pg.on("response", lambda r: print("RESP", r.status, r.url) if r.status >= 400 else None)
    pg.on("requestfailed", lambda r: print("REQFAIL", r.url, r.failure))
    pg.on("console", lambda m: print("CONSOLE", m.type, m.text[:300]) if m.type in ("error","warning") else None)
    pg.on("pageerror", lambda e: print("PAGEERROR", str(e)[:1000]))
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    time.sleep(8)
    print("READY", pg.evaluate("window.__GAME_READY__"))
    print("STATUS", pg.evaluate("document.getElementById('loading-status').textContent"))
    b.close()
