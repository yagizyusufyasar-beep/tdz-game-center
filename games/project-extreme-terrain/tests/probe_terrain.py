from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1280,"height":720})
    pg.on("console", lambda m: print("CONSOLE", m.type, m.text))
    pg.on("pageerror", lambda e: print("PAGEERROR", e))
    pg.goto("http://127.0.0.1:8123/tests/blank.html")
    res = pg.evaluate("""async () => {
      const t0 = performance.now();
      const { Terrain } = await import('/js/world/Terrain.js');
      const terrain = new Terrain();
      const t1 = performance.now();
      const L = await import('/js/data/worldLayout.js');
      const hubs = terrain.hubs.map(h => ({id:h.id, y:+h.y.toFixed(2), x:h.x, z:h.z}));
      const bridges = terrain.bridges.map(b => ({route:b.routeId, n:b.samples.length, y0:+b.samples[0].y.toFixed(2), y1:+b.samples[b.samples.length-1].y.toFixed(2), x0:+b.samples[0].x.toFixed(1), z0:+b.samples[0].z.toFixed(1), x1:+b.samples[b.samples.length-1].x.toFixed(1), z1:+b.samples[b.samples.length-1].z.toFixed(1)}));
      const probes = {};
      const pts = [...L.EXPLORATION_POINTS.map(p=>[p.id,p.x,p.z]), ...L.GARAGES.map(g=>[g.id,g.bayX,g.bayZ]), ...L.FUEL_STATIONS.map(f=>[f.id,f.x,f.z]), ...L.RECOVERY_VEHICLES.map(v=>[v.id,v.x,v.z]), ...L.MISSIONS.map(m=>[m.id,m.checkpoints[0].x,m.checkpoints[0].z]), ...L.WRECKS.map(w=>[w.id,w.x,w.z]), ['summit',602,-832], ['vend',-50,620], ['v1',-700,470], ['v2',-880,505], ['v3',-560,560]];
      for (const [id,x,z] of pts) { const g = terrain.sampleTerrain(x,z,{}); probes[id] = {h:+g.height.toFixed(2), type:g.type, wd:+g.waterDepth.toFixed(2), sl:+g.slope.toFixed(2)}; }
      const routes = terrain.routes.map(r => ({id:r.id, len:Math.round(r.length), minY:+Math.min(...r.samples.map(s=>s.y)).toFixed(1), maxY:+Math.max(...r.samples.map(s=>s.y)).toFixed(1), maxGrade: r.samples.reduce((m,s,i)=> i? Math.max(m, Math.abs(s.y-r.samples[i-1].y)/r.segLen):0, 0).toFixed(2)}));
      return {ms: Math.round(t1-t0), hubs, bridges, probes, routes, riverFord: {x:L.FORD.x, z:L.FORD.z}, river505: L.riverXAt(505)};
    }""")
    print(json.dumps(res, indent=1))
    b.close()
