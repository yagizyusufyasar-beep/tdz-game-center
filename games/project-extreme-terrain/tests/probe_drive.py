from playwright.sync_api import sync_playwright
import time, os, json
OUT = r"C:\Users\Windows\Documents\Varsayılan Proje\project-extreme-terrain\tests\shots"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width":1280,"height":720})
    pg = ctx.new_page(); pg.set_default_timeout(90000)
    pg.on("console", lambda m: print("CONSOLE", m.type, m.text[:240]) if m.type in ("error","warning") and '404' not in m.text and 'GPU stall' not in m.text else None)
    pg.on("pageerror", lambda e: print("PAGEERROR", str(e)[:700]))
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    pg.evaluate("__GAME__.startGame(false)")
    time.sleep(1.0)
    # simulate 6s of full throttle + 2s coast by directly stepping physics and syncing visuals/camera/UI
    pg.evaluate("""() => {
      const g = __GAME__, dt = 1/120;
      g.physics.controls.forward = 1; g.physics.controls.backward = 0; g.physics.controls.steer = 0; g.physics.controls.handbrake = 0;
      for (let i=0;i<120*5;i++){ g.winch.step(dt); g.physics.step(dt); }
      g.physics.controls.forward = 0;
      g.cameraSystem.reset(); g.cameraSystem.updateVehicle(0.016, g.physics, g.visuals, g.input);
      g.visuals.sync(0.016, g.weather.env, g.time);
      g.ui.update(0.016);
    }""")
    time.sleep(0.6)
    print("DRIVE", pg.evaluate("""() => { const g=__GAME__; return {speed:+g.physics.speedKmh.toFixed(1), pos:g.physics.pos.toArray().map(v=>+v.toFixed(1)), gear:g.physics.gearLabel, rpm:Math.round(g.physics.rpm), cam:g.camera.position.toArray().map(v=>+v.toFixed(1))}; }"""))
    pg.screenshot(path=os.path.join(OUT, "drive.png"), timeout=90000)
    print("drive shot done")
    b.close()
