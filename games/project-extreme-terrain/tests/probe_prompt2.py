from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":800,"height":450}); pg.set_default_timeout(60000)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    res = pg.evaluate("""() => { const g=__GAME__, out={}; g.startGame(false); const ms=g.missions; ms.acceptMission('rustworks_haul'); g.physics.placeAt(-648,519,Math.PI/2); g.physics.engineOn=true; g.inVehicle=true; g.player.group.visible=false;
      out.before={state:g.state, inV:g.inVehicle, active:ms.active&&ms.active.id, stage:ms.active&&ms.active.stage, dist:Math.hypot(g.physics.pos.x-(-648), g.physics.pos.z-519)};
      const mp=ms.getActionPrompt(g); out.mp=mp&&{inRange:mp.inRange,text:mp.text,d:mp.distance};
      out.cond = !!(mp && mp.inRange);
      out.p1=g.getInteractionPrompt();
      // monkeypatch to log
      const orig=ms.getActionPrompt.bind(ms); ms.getActionPrompt=(gg)=>{ const r=orig(gg); out.logged={inRange:r&&r.inRange, d:r&&r.distance, same:gg===g, inV:gg.inVehicle}; return r; };
      out.p2=g.getInteractionPrompt();
      return out; }""")
    import json; print(json.dumps(res, indent=1))
    b.close()

