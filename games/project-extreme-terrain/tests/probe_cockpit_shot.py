from playwright.sync_api import sync_playwright
import time, os
OUT = r"C:\Users\Windows\Documents\Varsayılan Proje\project-extreme-terrain\tests\shots"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--autoplay-policy=no-user-gesture-required"])
    pg = b.new_context(viewport={"width":1280,"height":720}).new_page(); pg.set_default_timeout(90000)
    pg.on("pageerror", lambda e: print("PAGEERROR", str(e)[:500]))
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    pg.evaluate("""() => { const g=__GAME__; g.startGame(false); g.physics.placeAt(-700,560,0.6); g.physics.engineOn=true; g.physics.rpm=1900; g.cameraSystem.setMode('COCKPIT'); for(let i=0;i<40;i++){ g.visuals.sync(1/60,g.weather.env,g.time); g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); } g.ui.update(1/60); g.renderer.render(g.scene,g.camera); }""")
    time.sleep(0.5); pg.screenshot(path=os.path.join(OUT,"cockpit2.png"), timeout=90000); print("done")
    b.close()
