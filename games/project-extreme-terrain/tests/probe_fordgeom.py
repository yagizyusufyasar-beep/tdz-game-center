from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1024,"height":576}); pg.set_default_timeout(60000)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    res = pg.evaluate("""() => { const g=__GAME__, t=g.terrain; const prof=[]; for(let x=56;x<=130;x+=4){ const s=t.sampleTerrain(x,137,{}); prof.push([x, +s.height.toFixed(2), s.type, +s.waterDepth.toFixed(2), +s.roadCode]); }
      const near=[]; const cw=g.collisionWorld; for(const c of cw.circles.query(90,137,20,cw._near)){ near.push({tag:c.tag,x:+c.x.toFixed(1),z:+c.z.toFixed(1),r:+c.r.toFixed(1)}); } const boxes=cw.boxes.filter(b=>Math.hypot(b.x-90,b.z-137)<25).map(b=>({tag:b.tag,x:+b.x.toFixed(1),z:+b.z.toFixed(1),hx:b.hx,hz:b.hz}));
      const route=t.routeById.fordTrail; const ss=route.samples.filter(s=>s.x>55&&s.x<125).map(s=>[+s.x.toFixed(1),+s.z.toFixed(1),+s.y.toFixed(2), s.ford?1:0]);
      return {prof, near:near.slice(0,15), boxes, ss: ss.slice(0,20)}; }""")
    import json; print('NEAR', json.dumps(res['near'])); print('BOXES', json.dumps(res['boxes'])); print('SS', json.dumps(res['ss'][:16]))
    b.close()

