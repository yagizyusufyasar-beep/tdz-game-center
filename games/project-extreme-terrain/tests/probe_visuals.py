from playwright.sync_api import sync_playwright
import time, os, json
OUT = r"C:\Users\Windows\Documents\Varsayılan Proje\project-extreme-terrain\tests\shots"
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--autoplay-policy=no-user-gesture-required"])
    pg = b.new_context(viewport={"width":1280,"height":720}).new_page(); pg.set_default_timeout(90000)
    pg.on("pageerror", lambda e: print("PAGEERROR", str(e)[:600]))
    pg.on("console", lambda m: print("CONSOLE", m.type, m.text[:200]) if m.type=="error" and '404' not in m.text and 'favicon' not in m.text else None)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    pg.evaluate("""() => { localStorage.clear(); const g=__GAME__; g.startGame(false);
      window.simTo = (secs, ctrl) => { const dt=1/120; Object.assign(g.physics.controls, ctrl||{}); for(let i=0;i<Math.round(secs/dt);i++){g.winch.step(dt); g.physics.step(dt);} g.cameraSystem.reset(); for(let i=0;i<30;i++){ g.visuals.sync(1/60, g.weather.env, g.time); g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); } g.ui.update(1/60); g.renderer.render(g.scene,g.camera); };
      window.tp = (x,z,yaw) => { g.physics.placeAt(x,z,yaw); g.physics.engineOn=true; g.physics.rpm=900; g.cameraSystem.reset(); };
    }""")
    # 1 road drive
    pg.evaluate("""() => { const g=__GAME__; tp(-770,504,Math.PI/2); simTo(5.0,{forward:1,backward:0,steer:0,handbrake:0}); g.physics.controls.forward=0; g.cameraSystem.reset(); for(let i=0;i<30;i++){ g.visuals.sync(1/60, g.weather.env, g.time); g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); } g.ui.update(1/60); g.renderer.render(g.scene,g.camera); }""")
    time.sleep(0.5); pg.screenshot(path=os.path.join(OUT, "road.png"), timeout=90000); print("road done", pg.evaluate("({v:+__GAME__.physics.speedKmh.toFixed(1), x:+__GAME__.physics.pos.x.toFixed(0)})"))
    # 2 cockpit
    pg.evaluate("""() => { const g=__GAME__; tp(-700,560,0.6); g.physics.stopEngine(); g.physics.engineOn=true; g.physics.rpm=1400; g.cameraSystem.setMode('COCKPIT'); for(let i=0;i<20;i++){ g.visuals.sync(1/60, g.weather.env, g.time); g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); } g.ui.update(1/60); g.renderer.render(g.scene,g.camera); }""")
    time.sleep(0.5); pg.screenshot(path=os.path.join(OUT, "cockpit.png"), timeout=90000); print("cockpit done")
    # camera cycle test
    modes = pg.evaluate("""() => { const g=__GAME__; const list=[]; g.cameraSystem.setMode('CHASE'); for(let i=0;i<5;i++){ list.push(g.cameraSystem.mode); g.cameraSystem.cycle(); } return list; }""")
    print("MODES", modes)
    # 3 garage
    pg.evaluate("""() => { const g=__GAME__; const gd=g.garage.garageDef('pinewood'); g.cameraSystem.setMode('CHASE'); g.physics.placeAt(gd.bayX, gd.bayZ+2, 0); g.openGarage(gd); }""")
    time.sleep(1.0)
    pg.evaluate("""() => { const g=__GAME__; for(let i=0;i<8;i++) g._updateGarage(1/60); g.renderer.render(g.scene,g.camera); }""")
    time.sleep(0.4); pg.screenshot(path=os.path.join(OUT, "garage_fixed.png"), timeout=90000); print("garage done")
    pg.evaluate("""() => { const g=__GAME__; g.closeGarage(); g.inVehicle = true; g.player.group.visible = false; g.weather.setTime(21.5); g.weather.setWeather('snowstorm', true); g.weather.update(0.02, g.physics.pos); tp(-80,-560,0.7); g.physics.engineOn = true; g.visuals.setHeadlights(true); g.visuals.sync(1/60, g.weather.env, g.time); for(let i=0;i<25;i++){ g.weather.update(0.02, g.physics.pos); g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); } g.visuals.sync(1/60, g.weather.env, g.time); g.ui.update(1/60); g.renderer.render(g.scene,g.camera); }""")
    time.sleep(0.7); pg.screenshot(path=os.path.join(OUT, "night_snow.png"), timeout=90000); print("night done")
    b.close()
