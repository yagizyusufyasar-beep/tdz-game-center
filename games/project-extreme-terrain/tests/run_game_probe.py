from playwright.sync_api import sync_playwright
import time, sys, os, json
OUT = r"C:\Users\Windows\Documents\Varsayılan Proje\project-extreme-terrain\tests\shots"
os.makedirs(OUT, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width":1440,"height":810})
    pg = ctx.new_page()
    logs = []
    def on_console(m):
        if m.type in ("error","warning"):
            logs.append(f"[{m.type}] {m.text}")
            print("CONSOLE", m.type, m.text[:500])
    pg.on("console", on_console)
    pg.on("pageerror", lambda e: (logs.append("PAGEERROR " + str(e)), print("PAGEERROR", str(e)[:900])))
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    try:
        pg.wait_for_function("window.__GAME_READY__ === true", timeout=45000)
    except Exception as e:
        print("READY TIMEOUT", e)
        try:
            print("status:", pg.inner_text("#loading-status"))
            print("loading box:", pg.inner_text(".loading-box")[:1500])
        except Exception as e2:
            print("no status", e2)
        pg.screenshot(path=os.path.join(OUT, "fail_loading.png"))
        b.close(); sys.exit(1)
    time.sleep(0.8)
    pg.screenshot(path=os.path.join(OUT, "start.png"))
    info = pg.evaluate("""() => ({state: __GAME__.state, credits: __GAME__.garage.credits, pos: __GAME__.physics.pos.toArray().map(v=>+v.toFixed(1)), wheels: __GAME__.physics.wheels.length, trees: __GAME__.vegetation.anchors.length, lights: __GAME__.world.lights.length, chunks: __GAME__.streamer.chunks.size, calls: __GAME__.renderer.info.render.calls, tris: __GAME__.renderer.info.render.triangles})""")
    print("INFO", json.dumps(info))
    pg.click("#btn-new")
    time.sleep(3.0)
    pg.screenshot(path=os.path.join(OUT, "play1.png"))
    info2 = pg.evaluate("""() => ({state: __GAME__.state, inVehicle: __GAME__.inVehicle, speed: +__GAME__.physics.speedKmh.toFixed(1), pos: __GAME__.physics.pos.toArray().map(v=>+v.toFixed(2)), ground: __GAME__.physics.groundedWheels, cam: __GAME__.camera.position.toArray().map(v=>+v.toFixed(1)), calls: __GAME__.renderer.info.render.calls, tris: __GAME__.renderer.info.render.triangles, fuel: +__GAME__.physics.fuel.toFixed(1)})""")
    print("PLAY", json.dumps(info2))
    b.close()
