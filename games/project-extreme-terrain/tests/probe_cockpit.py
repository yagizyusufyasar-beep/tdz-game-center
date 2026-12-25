from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1024,"height":576}); pg.set_default_timeout(60000)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    res = pg.evaluate("""() => { const g=__GAME__; g.startGame(false); const v=g.visuals.visual; const cp=v.cockpit; g.cameraSystem.setMode('COCKPIT'); g.visuals.sync(1/60,g.weather.env,g.time); for(let i=0;i<5;i++) g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); g.scene.updateMatrixWorld(true); g.camera.updateMatrixWorld(true); g.camera.matrixWorldInverse.copy(g.camera.matrixWorld).invert();
      const out={cam:g.camera.position.toArray().map(x=>+x.toFixed(2)), fov:g.camera.fov, dials:[]};
      const circles=[]; cp.cluster.traverse(o=>{ if(o.isMesh && o.geometry && o.geometry.type==='CircleGeometry') circles.push(o); });
      for(const c of circles.slice(0,4)){ const w=c.getWorldPosition(new c.position.constructor()); const ndc=w.clone().project(g.camera); out.dials.push({ndc:ndc.toArray().map(x=>+x.toFixed(2)), px:[Math.round((ndc.x*.5+.5)*1024), Math.round((-ndc.y*.5+.5)*576)], vis:c.visible, matType:c.material.type, side:c.material.side}); }
      const wheelW=cp.steeringMount.getWorldPosition(new cp.steeringMount.position.constructor()).project(g.camera); out.wheel={ndc:wheelW.toArray().map(x=>+x.toFixed(2)), px:[Math.round((wheelW.x*.5+.5)*1024), Math.round((-wheelW.y*.5+.5)*576)]};
      // hide wheel and check objects at dial center with Raycaster
      return out; }""")
    print(json.dumps(res, indent=1))
    b.close()
