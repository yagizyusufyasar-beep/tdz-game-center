from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1280,"height":720})
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=30000)
    res = pg.evaluate("""() => { const v=__GAME__.visuals.visual; const ch=v.chassis; const out=[]; ch.children.forEach((o,i)=>{ if(o.isMesh){ out.push({i, geo:o.geometry.type, mat:o.material.color?o.material.color.getHexString():'?', pos:o.position.toArray().map(x=>isFinite(x)?+x.toFixed(2):String(x)), rot:[+o.rotation.x.toFixed(2),+o.rotation.y.toFixed(2),+o.rotation.z.toFixed(2)]}); }}); return out.filter(o=>o.i>=55&&o.i<=85); }""")
    for r in res: print(r)
    b.close()
