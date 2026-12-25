from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":800,"height":450}); pg.set_default_timeout(60000)
    errs=[]
    pg.on("pageerror", lambda e: (errs.append(str(e)), print("PAGEERROR", str(e)[:600])))
    pg.on("console", lambda m: (errs.append(m.text), print("CONSOLE", m.type, m.text[:250])) if m.type=="error" and 'favicon' not in m.text else None)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    res = pg.evaluate("""() => { const g=__GAME__, ms=g.missions, out={}; g.startGame(false);
      ms.acceptMission('rustworks_haul'); g.physics.placeAt(-648,519,Math.PI/2); g.physics.engineOn=true; g.inVehicle=true; g.player.group.visible=false;
      out.prompt1=g.getInteractionPrompt(); g.handleInteract(); out.afterLoad={stage:ms.active.stage, cargo:ms.active.cargoLoaded, mass:+g.physics.stats.mass.toFixed(0)};
      g.physics.placeAt(-700,-438,Math.PI/2); out.prompt2=g.getInteractionPrompt(); g.handleInteract(); out.afterDrop={active:!!ms.active, done:ms.isCompleted('rustworks_haul')};
      // timed mission timer start at first gate
      ms.acceptMission('mirror_lake_run'); out.timer0={started:ms.active.timerStarted, elapsed:ms.active.elapsed}; ms.update(1.0,g); out.timer1={started:ms.active.timerStarted, elapsed:+ms.active.elapsed.toFixed(2)}; const cp0=ms.activeCheckpoint(); g.physics.placeAt(cp0.x,cp0.z,0); ms.update(0.1,g); out.timer2={started:ms.active.timerStarted, elapsed:+ms.active.elapsed.toFixed(2), stage:ms.active.stage};
      return out; }""")
    print(res); print("ERRORS", len(errs))
    b.close()
