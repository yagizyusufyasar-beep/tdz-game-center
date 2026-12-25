from playwright.sync_api import sync_playwright
import time
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1280,"height":720})
    pg.on("console", lambda m: print("CONSOLE", m.type, m.text[:260]) if m.type in ("error",) and '404' not in m.text else None)
    pg.on("pageerror", lambda e: print("PAGEERROR", str(e)[:500]))
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    try:
        pg.wait_for_function("window.__GAME_READY__ === true", timeout=30000)
    except Exception as e:
        print("TIMEOUT", pg.inner_text("#loading-status"))
    if pg.evaluate("window.__GAME_READY__ === true"):
        res = pg.evaluate("""() => { const g=__GAME__; const bad=[]; g.scene.traverse(o=>{ if(o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position){ const a=o.geometry.attributes.position.array; let nan=false; for(let i=0;i<a.length;i+=Math.max(1,Math.floor(a.length/300))){ if(!isFinite(a[i])){nan=true;break;} } if(nan){ let p=o.parent, names=[]; for(let k=0;k<4&&p;k++){names.push(p.name||p.type); p=p.parent;} bad.push({type:o.geometry.type, pos:o.position.toArray().map(v=>isFinite(v)?+v.toFixed(1):'NaN'), parent:names.join('<'), count:a.length}); } } }); return {bad: bad.slice(0,20), badCount:bad.length, state:g.state, lights:g.world.lights.length, calls:g.renderer.info.render.calls}; }""")
        print(res)
    b.close()
