from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page()
    pg.on("pageerror", lambda e: print("PAGEERROR", e))
    pg.goto("http://127.0.0.1:8123/tests/blank.html")
    res = pg.evaluate("""async () => {
      const { Terrain } = await import('/js/world/Terrain.js');
      const t = new Terrain();
      const r = t.routeById.fordTrail;
      const ss = r.samples;
      const mx = ss.reduce((m, s, i) => i ? Math.max(m, Math.abs(s.y - ss[i-1].y) / r.segLen) : 0, 0);
      return {
        bridges: t.bridges.map(b => b.routeId),
        routes: t.routes.map(r => [r.id, Math.round(r.length), r.samples.reduce((m, s, i) => i ? Math.max(m, Math.abs(s.y - r.samples[i-1].y) / r.segLen) : 0, 0).toFixed(2)]),
        maxGrade: mx.toFixed(2),
        minY: Math.min(...ss.map(s => s.y)).toFixed(2),
        s: ss.filter(s => s.x > 45 && s.x < 135).map(s => [+s.x.toFixed(0), +s.y.toFixed(1), s.ford ? 1 : 0, s.isBridge ? 1 : 0])
      };
    }""")
    print(json.dumps(res))
    b.close()
