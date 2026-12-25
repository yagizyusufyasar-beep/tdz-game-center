from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":800,"height":450}); pg.set_default_timeout(60000)
    errs=[]
    pg.on("pageerror", lambda e: (errs.append(str(e)), print("PAGEERROR", str(e)[:700])))
    pg.on("console", lambda m: (errs.append(m.text), print("CONSOLE", m.type, m.text[:300])) if m.type=="error" and 'favicon' not in m.text else None)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    res = pg.evaluate("""() => { const g=__GAME__, out={}; g.startGame(false); const dt=1/120;
      g.physics.placeAt(480,650,0); g.physics.engineOn=true; g.physics.controls={forward:1,backward:0,steer:0,handbrake:0};
      for(let i=0;i<360;i++){ g.physics.step(dt); g.skidMarks.update(dt,g.physics); }
      out.skid={write:g.skidMarks.write, spots:g.skidMarks.last.filter(Boolean).length, surf:g.physics.surface&&g.physics.surface.type};
      g.physics.controls.forward=0; g.physics.controls.handbrake=1; for(let i=0;i<360;i++){ g.physics.step(dt); g.skidMarks.update(dt,g.physics); } out.handbrake={speed:+g.physics.speedKmh.toFixed(1), marks:g.skidMarks.write};
      const pad=g.world.campPads[0]; g.physics.placeAt(pad.x, pad.z+2, 0); g.physics.engineOn=false; g.physics.controls={forward:0,backward:0,steer:0,handbrake:1};
      g.physics.damagePart('engine',40,'test'); g.physics.damageTire(0,70,'test'); g.garage.credits=1000; g.inVehicle=false; g.player.group.visible=true; g.player.placeAt(pad.workshop.x+0.5, pad.workshop.z, 0);
      out.promptCamp=g.getInteractionPrompt() && g.getInteractionPrompt().text; g.useCampWorkshop(pad); out.campRepair={credits:+g.garage.credits.toFixed(0), eng:g.physics.instance.health.engine, tire0:g.physics.instance.health.tires[0], temp:+g.physics.temp.toFixed(0)};
      g.garage.activeInst.fuel=20; g.physics.fuel=20; g.physics.placeAt(-648,519,0); g.garage.credits=1000; g.inVehicle=true; g.player.group.visible=false; g.physics.engineOn=true;
      out.promptFuel=g.getInteractionPrompt() && g.getInteractionPrompt().text; g.handleInteract(); out.refuel={fuel:+g.garage.activeInst.fuel.toFixed(1), credits:+g.garage.credits.toFixed(1), inV:g.inVehicle, state:g.state};
      g.state='playing'; g.pause(); g.openMapFromPause(); out.flow1={state:g.state, ret:g._returnToPause}; g.closeMenu(); out.flow2={state:g.state}; g.resumeFromPause(); out.flow3={state:g.state};
      g.garage.credits=6000; g.garage.unlockGarage('rustworks'); g.onGarageUnlock('rustworks'); out.activeFuel=g._activeFuelStations().map(f=>f.id);
      g.newExpeditionFromPause(); out.career={credits:g.garage.credits, vehicles:g.garage.vehicles.map(v=>v.id), state:g.state, missions:g.missions.completed.size, garages:g.garage.ownedGarages};
      return out; }""")
    print(json.dumps(res, indent=1)); print("ERRORS", len(errs))
    b.close()
