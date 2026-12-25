from playwright.sync_api import sync_playwright
import json, time
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1024,"height":576}); pg.set_default_timeout(60000)
    errs=[]
    pg.on("pageerror", lambda e: (errs.append(str(e)), print("PAGEERROR", str(e)[:600])))
    pg.on("console", lambda m: (errs.append(m.text), print("CONSOLE", m.type, m.text[:250])) if m.type=="error" and '404' not in m.text and 'favicon' not in m.text else None)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    res = pg.evaluate("""() => { const g=__GAME__, out={}; g.startGame(false);
      const frames=(n=1,dt=1/60)=>{ for(let i=0;i<n;i++){ g.update(dt); __UI__.update(dt); g.input.endFrame(); } };
      const key=(code,dt=1/60)=>{ g.input.justPressed.add(code); frames(1,dt); };
      // camera cycle
      key('KeyC'); out.cam1=g.cameraSystem.mode; key('KeyC'); key('KeyC'); key('KeyC'); key('KeyC'); out.camCycle=g.cameraSystem.mode;
      key('Escape'); out.pause1=g.state; key('Escape'); out.pause2=g.state;
      key('KeyM'); out.map1=g.state; key('Escape'); out.map2=g.state;
      key('KeyJ'); out.contracts1=g.state; key('Escape'); out.contracts2=g.state;
      key('KeyL'); out.lights1=g.visuals.headlightsOn; key('KeyL'); out.lights2=g.visuals.headlightsOn;
      key('ShiftLeft'); out.special=g.physics.special; key('ShiftLeft');
      key('KeyR'); out.engOff=g.physics.engineOn; key('KeyR'); out.cranking=g.physics.cranking; frames(55,0.016); out.engOn=g.physics.engineOn;
      // exit / enter
      g.physics.placeAt(-740,504,Math.PI/2); g.player.placeAt(-735,504,0); frames(2);
      out.promptInVeh = g.getInteractionPrompt(); key('KeyE'); out.exit={inV:g.inVehicle, playerVis:g.player.group.visible, prompt:g.getInteractionPrompt() && g.getInteractionPrompt().action};
      key('KeyE'); out.enter={inV:g.inVehicle, crank:g.physics.cranking>0}; frames(50,0.016); out.enterOn=g.physics.engineOn;
      // winch via keys
      let best=null,bd=1e9; for(const a of g.world.anchors){ if(a.type!=='tree') continue; const d=Math.hypot(a.x+500,a.z-590); if(d<bd){bd=d;best=a;} }
      g.physics.placeAt(best.x, best.z+9, Math.PI); g.physics.engineOn=true; g.winch.detach(true); g.winch.winchMode=false; g.winch.candidates=[]; frames(2);
      key('KeyT'); out.winchT={mode:g.winch.winchMode, n:g.winch.candidates.length, selected:g.winch.candidate&&g.winch.candidate.anchor.label};
      const idx=g.winch.candidates.findIndex(c=>c.anchor===best); out.hasBest=idx>=0;
      key('KeyF'); out.winchF={attached:!!g.winch.attached, label:g.winch.attached&&g.winch.attached.label, dist:+g.winch.distance.toFixed(2)};
      g.input.down.add('KeyQ'); frames(90,1/60); g.input.down.delete('KeyQ'); frames(1);
      out.winchQ={dist:+g.winch.distance.toFixed(2), spool:+g.winch.spoolLength.toFixed(2), tension:+g.winch.tension.toFixed(0), tensionRatio:+g.winch.tensionRatio.toFixed(2), cable:g.winch.cable.visible, panel:!document.getElementById('winch-panel').classList.contains('hidden'), state:document.getElementById('winch-state').textContent};
      key('KeyF'); out.winchDetach={attached:!!g.winch.attached};
      // spare tire
      g.garage.activeInst.upgrades.exterior.spareTire='fullSize'; g.visuals.rebuild(g.scene,g.physics); g.physics.damageTire(0,80,'test'); key('KeyH'); out.spare={tire0:g.physics.instance.health.tires[0], used:g.physics.instance.spareUsed};
      // rollover recover via X
      g.physics.rolloverTimer=1.0; key('KeyX'); out.recover={rollover:g.physics.rolloverTimer, upY:+new (g.physics.pos.constructor)(0,1,0).applyQuaternion(g.physics.quat).y.toFixed(2)};
      out.errors=0; return out; }""")
    print(json.dumps(res, indent=1))
    b.close()

