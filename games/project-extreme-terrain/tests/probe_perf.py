from playwright.sync_api import sync_playwright
import time
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1024,"height":576}); pg.set_default_timeout(60000)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    pg.click("#btn-new"); time.sleep(1)
    pg.evaluate("() => { __GAME__.renderer.render = () => {}; }"); pg.add_style_tag(content="*{backdrop-filter:none !important; box-shadow:none !important; text-shadow:none !important;}")
    t0=time.time(); a=pg.evaluate("({time:__GAME__.time, ft:performance.now()})"); time.sleep(2.0); bb=pg.evaluate("({time:__GAME__.time, ft:performance.now()})"); print("real", round(time.time()-t0,2), "game dt", round(bb['time']-a['time'],2), "perf dt", round((bb['ft']-a['ft'])/1000,2))
    # measure time of game.update and ui.update
    r=pg.evaluate("() => { const g=__GAME__; const t0=performance.now(); for(let i=0;i<10;i++) g.update(0.016); const t1=performance.now(); for(let i=0;i<10;i++) __UI__.update(0.016); const t2=performance.now(); return {update:(t1-t0)/10, ui:(t2-t1)/10}; }")
    print(r)
    b.close()

