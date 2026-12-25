from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":800,"height":450}); pg.set_default_timeout(60000)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    res = pg.evaluate("""() => { const g=__GAME__, ms=g.missions, out={}; g.startGame(false);
      out.acc=ms.acceptMission('rustworks_haul'); out.active=ms.active && {id:ms.active.id,stage:ms.active.stage}; out.cp=ms.activeCheckpoint(); g.physics.placeAt(-648,519,Math.PI/2); g.physics.engineOn=true; g.inVehicle=true; g.player.group.visible=false;
      out.ap=ms.getActionPrompt(g); out.fn=g.getInteractionPrompt.toString().slice(0,520); out.prompt=g.getInteractionPrompt(); return out; }""")
    print(res)
    b.close()

