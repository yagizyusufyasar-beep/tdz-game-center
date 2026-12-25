from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1280,"height":720})
    pg.on("console", lambda m: None)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=30000)
    res = pg.evaluate("""() => { const g=__GAME__; const out=[]; g.scene.traverse(o=>{ if(o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.position){ const a=o.geometry.attributes.position.array; let nan=false; for(let i=0;i<a.length;i++){ if(!isFinite(a[i])){nan=true;break;} } if(nan){ const par=o.parent; out.push({type:o.geometry.type, mat:o.material&&o.material.color?o.material.color.getHexString():'?', map:!!(o.material&&o.material.map), parentPos:par.position.toArray().map(v=>+v.toFixed(1)), parentRotY:+par.rotation.y.toFixed(2), parentChildren:par.children.length, meshPos:o.position.toArray(), idx:par.children.indexOf(o)}); } } }); return out.slice(0,25); }""")
    for r in res: print(r)
    # inspect kestrel visual unique materials/geometries near NaN
    res2 = pg.evaluate("""() => { const g=__GAME__; const v=g.visuals.visual; const out=[]; v.root.traverse(o=>{ if(o.isMesh && o.geometry.attributes.position){ const a=o.geometry.attributes.position.array; for(let i=0;i<a.length;i+=3){ if(!isFinite(a[i+2])){ let p=o, chain=[]; for(let k=0;k<5&&p;k++){ chain.push({n:p.name||p.type, pos:p.position.toArray().map(v=>+v.toFixed(2))}); p=p.parent; } out.push({geo:o.geometry.type, mat:o.material.color.getHexString(), pos:o.position.toArray(), chain}); break; } } } }); return out; }""")
    print("KESTREL", res2)
    b.close()
