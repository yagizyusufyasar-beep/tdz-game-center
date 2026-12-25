from playwright.sync_api import sync_playwright
import time, json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--autoplay-policy=no-user-gesture-required"])
    pg = b.new_context(viewport={"width":1024,"height":576}).new_page(); pg.set_default_timeout(60000)
    errs=[]
    pg.on("console", lambda m: (errs.append(m.text), print("CONSOLE", m.type, m.text[:250])) if m.type=="error" and '404' not in m.text and 'favicon' not in m.text else None)
    pg.on("pageerror", lambda e: (errs.append(str(e)), print("PAGEERROR", str(e)[:600])))
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    pg.click("#btn-new"); time.sleep(1.0)
    print("START", pg.evaluate("({state:__GAME__.state, audio:__GAME__.audio.ready, engine:__GAME__.physics.engineOn, cam:__GAME__.cameraSystem.mode, calls:__GAME__.renderer.info.render.calls})"))
    # Speed up headless test frames by skipping GPU rasterisation during input checks.
    pg.evaluate("() => { __GAME__.renderer.render = () => {}; }")
    def press(k, wait=0.35):
        pg.keyboard.press(k); time.sleep(wait)
    # camera cycle
    press("c"); print("CAM", pg.evaluate("__GAME__.cameraSystem.mode"))
    press("c"); press("c"); print("CAM", pg.evaluate("__GAME__.cameraSystem.mode"))
    press("Escape"); print("PAUSE?", pg.evaluate("__GAME__.state")); press("Escape"); print("RESUME", pg.evaluate("__GAME__.state"))
    press("m"); print("MAP?", pg.evaluate("__GAME__.state")); press("Escape"); print("AFTER MAP ESC", pg.evaluate("__GAME__.state"))
    press("j"); print("CONTRACTS?", pg.evaluate("__GAME__.state")); press("Escape"); print("AFTER J ESC", pg.evaluate("__GAME__.state"))
    # lights, engine
    press("l"); print("LIGHTS", pg.evaluate("__GAME__.visuals.headlightsOn"))
    press("l")
    press("r", 0.4); print("ENGINE AFTER R", pg.evaluate("({on:__GAME__.physics.engineOn, crank:__GAME__.physics.cranking})")); time.sleep(1.2); print("ENGINE AFTER WAIT", pg.evaluate("({on:__GAME__.physics.engineOn, crank:__GAME__.physics.cranking})"))
    press("Shift", 0.6); print("SPECIAL", pg.evaluate("({special:__GAME__.physics.special, low: __GAME__.physics.stats.lowRange})"))
    # teleport to open road, exit / enter
    pg.evaluate("() => { const g=__GAME__; g.physics.placeAt(-740,504,Math.PI/2); g.cameraSystem.reset(); g.player.placeAt(-735,504,0); }")
    time.sleep(0.8)
    press("e", 0.8); print("EXIT", pg.evaluate("({inV:__GAME__.inVehicle, playerVisible:__GAME__.player.group.visible, prompt:__GAME__.getInteractionPrompt()})"))
    press("e", 0.8); print("ENTER", pg.evaluate("({inV:__GAME__.inVehicle, engine:__GAME__.physics.engineOn, crank:__GAME__.physics.cranking})"))
    # Winch via keys at tree anchor
    pg.evaluate("""() => { const g=__GAME__; let best=null,bd=1e9; for(const a of g.world.anchors){ if(a.type!=='tree') continue; const d=Math.hypot(a.x+500,a.z-590); if(d<bd){bd=d;best=a;} } g.physics.placeAt(best.x,best.z+9,Math.PI); g.physics.engineOn=true; g.winch.detach(true); g.winch.winchMode=false; g.winch.candidates=[]; window.__bestTree=best; }""")
    time.sleep(0.4)
    press("t", 0.7); print("WINCH SELECT", pg.evaluate("({mode:__GAME__.winch.winchMode, cands:__GAME__.winch.candidates.length, label:__GAME__.winch.candidate&&__GAME__.winch.candidate.anchor.label, attached:!!__GAME__.winch.attached})"))
    press("f", 0.9); print("WINCH ATTACH", pg.evaluate("({attached:!!__GAME__.winch.attached, label:__GAME__.winch.attached&&__GAME__.winch.attached.label, dist:+__GAME__.winch.distance.toFixed(1)})"))
    pg.keyboard.down("q"); time.sleep(1.6); pg.keyboard.up("q"); print("WINCH Q", pg.evaluate("({tension:+__GAME__.winch.tension.toFixed(0), dist1:+__GAME__.winch.distance.toFixed(1), spool:+__GAME__.winch.spoolLength.toFixed(1), motor:__GAME__.winch.motor, cable:__GAME__.winch.cable.visible})"))
    press("f", 0.6); print("WINCH DETACH", pg.evaluate("({attached:!!__GAME__.winch.attached})"))
    # pause buttons & weather
    press("Escape"); pg.click("#weather-btns button[data-w='fog']"); time.sleep(0.3); print("WEATHER BTN", pg.evaluate("({id:__GAME__.weather.weatherId, state:__GAME__.state})"))
    pg.click("#pause-save"); time.sleep(0.3); print("SAVE INFO", pg.inner_text("#pause-save-info"))
    pg.click("#pause-resume"); time.sleep(0.6); print("RESUMED", pg.evaluate("__GAME__.state"))
    print("ERRORS", len(errs))
    b.close()
