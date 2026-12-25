from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1024,"height":576}); pg.set_default_timeout(60000)
    pg.goto("http://127.0.0.1:8123/tests/blank.html")
    res = pg.evaluate("""async () => { const L=await import('/js/data/worldLayout.js'); const {Terrain}=await import('/js/world/Terrain.js'); const t=new Terrain(); const out={};
      const nearRoute=(x,z)=>{ let best=1e9, rid=''; const pts=[]; for(const r of t.routes){ for(const s of r.samples){ const d=Math.hypot(x-s.x,z-s.z); if(d<best){best=d;rid=r.id;} } } return {d:+best.toFixed(1), rid}; };
      for(const m of L.MISSIONS){ const cps=[]; for(const cp of m.checkpoints){ const s=t.sampleTerrain(cp.x,cp.z,{}); const nr=nearRoute(cp.x,cp.z); cps.push({label:cp.label, x:cp.x,z:cp.z, h:+s.height.toFixed(1), type:s.type, slope:+s.slope.toFixed(2), water:+s.waterDepth.toFixed(1), route:nr.rid, dr:nr.d, r:cp.radius}); } out[m.id]=cps; }
      const ep=[]; for(const e of L.EXPLORATION_POINTS){ const s=t.sampleTerrain(e.x,e.z,{}); ep.push({id:e.id, h:+s.height.toFixed(1), type:s.type, water:+s.waterDepth.toFixed(1), slope:+s.slope.toFixed(2)}); } out.explore=ep;
      // route between checkpoints test: sample route cps distance
      return out; }""")
    for mid,cps in res.items():
        if mid=='explore':
            print('EXPLORE', [(e['id'], e['h'], e['type'], e['water']) for e in cps]); continue
        print('MISSION', mid)
        for c in cps: print('  ', c)
    b.close()
