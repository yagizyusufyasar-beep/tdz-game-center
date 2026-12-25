from playwright.sync_api import sync_playwright
import time, json, os, sys
OUT = r"C:\Users\Windows\Documents\Varsayılan Proje\project-extreme-terrain\tests\shots"
os.makedirs(OUT, exist_ok=True)
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist","--autoplay-policy=no-user-gesture-required"])
    ctx = b.new_context(viewport={"width":1280,"height":720})
    pg = ctx.new_page(); pg.set_default_timeout(90000)
    pg.on("console", lambda m: (errors.append(m.text), print("CONSOLE", m.type, m.text[:260])) if m.type == "error" and '404' not in m.text and 'favicon' not in m.text else None)
    pg.on("pageerror", lambda e: (errors.append(str(e)), print("PAGEERROR", str(e)[:700])))
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    pg.evaluate("""() => {
      localStorage.clear();
      const g = __GAME__;
      g.startGame(false);
      window.sim = (secs, ctrl, settle=24) => {
        const dt = 1/120; Object.assign(g.physics.controls, ctrl || {});
        const n = Math.round(secs/dt);
        for (let i=0;i<n;i++){ g.winch.step(dt); g.physics.step(dt); }
        for (let i=0;i<settle;i++){ g.visuals.sync(1/60, g.weather.env, g.time); if (g.inVehicle) g.cameraSystem.updateVehicle(1/60, g.physics, g.visuals, g.input); else g.cameraSystem.updateOnFoot(1/60, g.player, g.input); }
        g.ui.update(1/60); g.renderer.render(g.scene, g.camera);
      };
      window.tp = (x,z,yaw, speed) => { g.physics.placeAt(x,z,yaw); g.physics.engineOn = true; g.physics.rpm = g.physics.def.engine.idleRpm; g.cameraSystem.reset(); g.cameraSystem.orbitYaw = 0; g.cameraSystem.orbitPitch = 0; };
    }""")
    time.sleep(0.5)
    # 1. Road drive test
    r1 = pg.evaluate("""() => { const g=__GAME__; tp(-790,504,Math.PI/2); sim(7,{forward:1,backward:0,steer:0,handbrake:0}); const a={speed:+g.physics.speedKmh.toFixed(1), x:+g.physics.pos.x.toFixed(1), z:+g.physics.pos.z.toFixed(1), gear:g.physics.gearLabel, surf:g.physics.surface&&g.physics.surface.type, body:g.physics.instance.health.body, y:+g.physics.pos.y.toFixed(2)}; return a; }""")
    print("DRIVE", r1)
    # 2. Steering + braking + reverse
    r2 = pg.evaluate("""() => { const g=__GAME__; tp(-700,560,Math.PI/2); sim(2,{forward:1,backward:0,steer:0,handbrake:0}); const y0=Math.atan2(2*(g.physics.quat.x*g.physics.quat.z+g.physics.quat.w*g.physics.quat.y), 1-2*(g.physics.quat.x*g.physics.quat.x+g.physics.quat.y*g.physics.quat.y)); sim(1.6,{forward:1,backward:0,steer:1,handbrake:0}); const y1=Math.atan2(2*(g.physics.quat.x*g.physics.quat.z+g.physics.quat.w*g.physics.quat.y), 1-2*(g.physics.quat.x*g.physics.quat.x+g.physics.quat.y*g.physics.quat.y)); sim(3.5,{forward:0,backward:1,steer:0,handbrake:0}); return {yawDelta:+(y1-y0).toFixed(2), revSpeed:+g.physics.speedKmh.toFixed(1), dir:g.physics.driveDir, gear:g.physics.gearLabel}; }""")
    print("STEER/REVERSE", r2)
    # 3. Snowy/mud surfaces via teleports
    r3 = pg.evaluate("""() => { const g=__GAME__; const out={}; const test=(name,x,z,yaw)=>{ tp(x,z,yaw); sim(4,{forward:1,backward:0,steer:0,handbrake:0}); out[name]={speed:+g.physics.speedKmh.toFixed(1), surf:g.physics.surface&&g.physics.surface.type, sink:g.physics.surface&&+g.physics.surface.sink.toFixed(2), pos:[+g.physics.pos.x.toFixed(1),+g.physics.pos.z.toFixed(1)], water:+g.physics.waterDepth.toFixed(2), body:+g.physics.instance.health.body.toFixed(0)}; }; test('mud',-530,594,0); test('swamp',-120,660,0); test('desert',480,650,0); test('snow',-100,-600,0); return out; }""")
    print("SURFACES", r3)
    # 4. Ford water crossing
    r4 = pg.evaluate("""() => { const g=__GAME__; tp(52,135,Math.PI/2); sim(2.2,{forward:1,backward:0,steer:0,handbrake:0}); return {x:+g.physics.pos.x.toFixed(1), z:+g.physics.pos.z.toFixed(1), speed:+g.physics.speedKmh.toFixed(1), water:+g.physics.waterDepth.toFixed(2), type:g.physics.surface&&g.physics.surface.type, engine:g.physics.engineOn, health:+g.physics.instance.health.engine.toFixed(0), posY:+g.physics.pos.y.toFixed(2)}; }""")
    print("FORD", r4)
    # 5. Exploration discover + mission cargo
    r5 = pg.evaluate("""() => { const g=__GAME__, ms=g.missions, out={}; tp(-695,600,0); ms.update(0.3,g); out.discovered=[...ms.discovered]; const credits0=g.garage.credits; const acc=ms.acceptMission('rustworks_haul'); out.accept=acc.ok; tp(-648,519,Math.PI/2); const m1=g.physics.stats.mass; const act1=ms.tryAction(g); out.load={act:act1, stage:ms.active&&ms.active.stage, cargo:ms.active&&ms.active.cargoLoaded, cargoVisual: !!(g.visuals._cargoGroup&&g.visuals._cargoGroup.visible), massBefore:+m1.toFixed(0), massAfter:+g.physics.stats.mass.toFixed(0)}; tp(-700,-438,Math.PI/2); const act2=ms.tryAction(g); out.deliver={act:act2, active:!!ms.active, completed:[...ms.completed], creditsDelta:g.garage.credits-credits0, xp:g.garage.xp, cargoVisAfter: !!(g.visuals._cargoGroup&&g.visuals._cargoGroup.visible), massAfter:+g.physics.stats.mass.toFixed(0)}; return out; }""")
    print("MISSION", json.dumps(r5))
    # 6. Winch test
    r6 = pg.evaluate("""() => { const g=__GAME__; const anchors=g.world.anchors; const dyn=g.world.dynamicVehicles[0]; // find tree anchor in open area near village
      let best=null, bd=1e9; for(const a of anchors){ if(a.type!=='tree') continue; const d=Math.hypot(a.x+500, a.z-590); if(d<bd){bd=d;best=a;} }
      // teleport 9m south of anchor facing north
      tp(best.x, best.z+9, Math.PI); g.winch.winchMode=false; g.winch.candidates=[]; g.winch.candidateIndex=0;
      g.winch.cycleAnchor();
      // choose best candidate nearest to our chosen anchor if not already
      const idx=g.winch.candidates.findIndex(c=>c.anchor===best); if(idx>=0) g.winch.candidateIndex=idx;
      g.winch.toggleAttach(); const attached = g.winch.attached===best || !!g.winch.attached;
      const d0=g.winch.distance; const x0=g.physics.pos.x, z0=g.physics.pos.z;
      g.winch.setMotor(-1); for(let i=0;i<120*4;i++){ g.winch.step(1/120); g.physics.step(1/120); }
      const res={anchor:best.label, attached, dist0:+d0.toFixed(1), dist1:+g.winch.distance.toFixed(1), tension:+g.winch.tension.toFixed(0), ratio:+g.winch.tensionRatio.toFixed(2), moved:+Math.hypot(g.physics.pos.x-x0, g.physics.pos.z-z0).toFixed(2), cableVisible:g.winch.cable.visible};
      g.winch.setMotor(0); g.winch.updateVisual(1/60,g.camera,true); g.cameraSystem.reset(); for(let i=0;i<20;i++) g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); g.ui.update(1/60); g.renderer.render(g.scene,g.camera); window.__winchRes=res; return res; }""")
    print("WINCH", r6)
    # 7. Dynamic recovery pull test
    r7 = pg.evaluate("""() => { const g=__GAME__; const ent=g.world.dynamicVehicles[0]; tp(ent.x-8, ent.z, Math.PI/2); g.winch.detach(true); g.winch.winchMode=false; g.winch.candidates=[]; g.winch._refreshCandidates(); const idx=g.winch.candidates.findIndex(c=>c.anchor===ent); if(idx<0) return {error:'no candidate', n:g.winch.candidates.length, labels:g.winch.candidates.map(c=>c.anchor.label)}; g.winch.candidateIndex=idx; g.winch.toggleAttach(); g.winch.setMotor(-1); for(let i=0;i<120*5;i++){ g.winch.step(1/120); g.physics.step(1/120); } const res={attached:g.winch.attached&&g.winch.attached.label, pulled:+ent.pulled.toFixed(2), x:+ent.x.toFixed(1), tension:+g.winch.tension.toFixed(0), events: ent.completeEmitted}; g.winch.setMotor(0); return res; }""")
    print("RECOVERY PULL", r7)
    # 8. On foot + garage
    pg.evaluate("""() => { const g=__GAME__; g.winch.detach(true); const gd=g.garage.garageDef('pinewood'); tp(gd.bayX, gd.bayZ+2.5, 0); g.openGarage(gd); }""")
    time.sleep(0.8)
    print("GARAGE OPEN", pg.evaluate("""() => ({state:__GAME__.state, title:document.getElementById('garage-title').textContent, cards:document.querySelectorAll('#garage-content .g-card').length, credits:document.getElementById('garage-credits').textContent})"""))
    pg.screenshot(path=os.path.join(OUT, "garage.png"), timeout=90000)
    print("garage shot done")
    # garage actions
    res = pg.evaluate("""() => { const g=__GAME__, gar=g.garage, out={}; const c0=gar.credits; out.c0=c0;
      // customize tab -> heavy bumper
      __UI__.garageTab='customize'; __UI__.renderGarage(); document.querySelector('[data-action="exterior-option"][data-cat="bumper"][data-opt="heavy"]').click(); out.bumper={eq:gar.activeInst.upgrades.exterior.bumper, credits:gar.credits};
      // perf tab -> engine tier1
      __UI__.garageTab='performance'; __UI__.renderGarage(); const tq0=gar.activeStats.maxTorque; document.querySelector('[data-action="perf-option"][data-kind="engine"][data-tier="1"]').click(); out.engine={tier:gar.activeInst.upgrades.engine, tq0:+tq0.toFixed(0), tq1:+gar.activeStats.maxTorque.toFixed(0), credits:gar.credits};
      // service tab -> repair + refuel
      __UI__.garageTab='service'; __UI__.renderGarage(); const rep=document.querySelector('[data-action="repair"]'); if(rep && !rep.disabled) rep.click(); out.repaired={body:gar.activeInst.health.body, engine:gar.activeInst.health.engine, credits:gar.credits};
      const ref=document.querySelector('[data-action="refuel"]'); if(ref && !ref.disabled) ref.click(); out.fuel={fuel:+gar.activeInst.fuel.toFixed(1), credits:gar.credits};
      // buy vehicle
      __UI__.garageTab='garage'; __UI__.renderGarage(); const buy=document.querySelector('[data-action="buy-vehicle"][data-id="brute"]'); out.canBuyBrute=!!buy && !buy.disabled; if(out.canBuyBrute){ buy.click(); out.active=gar.activeVehicleId; out.vehicles=gar.vehicles.map(v=>v.id); out.creditsAfterBuy=gar.credits; }
      return out; }""")
    print("GARAGE ACTIONS", json.dumps(res))
    pg.screenshot(path=os.path.join(OUT, "garage2.png"), timeout=90000)
    print("garage2 shot done")
    # close garage
    pg.evaluate("() => __GAME__.closeGarage()")
    time.sleep(0.4)
    # Map screenshot + waypoint
    pg.evaluate("() => { const g=__GAME__; g.openMap(); }")
    time.sleep(0.7)
    pg.screenshot(path=os.path.join(OUT, "map.png"), timeout=90000)
    print("map shot done")
    mapres = pg.evaluate("""() => { const c=document.getElementById('map-canvas'); const r=c.getBoundingClientRect(); const x=r.left+r.width*0.55, y=r.top+r.height*0.4; c.dispatchEvent(new PointerEvent('pointerdown',{clientX:x,clientY:y,button:0,pointerId:1,bubbles:true})); c.dispatchEvent(new PointerEvent('pointerup',{clientX:x,clientY:y,button:0,pointerId:1,bubbles:true})); return {wp:__GAME__.missions.waypoint, info:document.getElementById('map-waypoint-info').textContent}; }""")
    print("MAP CLICK", mapres)
    pg.evaluate("() => __GAME__.closeMenu()")
    time.sleep(0.4)
    # Contracts UI + accept
    pg.evaluate("() => __GAME__.openContracts()")
    time.sleep(0.5)
    pg.screenshot(path=os.path.join(OUT, "contracts.png"), timeout=90000)
    print("contracts shot done")
    conres = pg.evaluate("""() => { const items=[...document.querySelectorAll('.contract-item')]; const item=items.find(i=>i.dataset.id==='muddy_mile'); item.click(); document.getElementById('cd-accept').click(); return {state:__GAME__.state, active:__GAME__.missions.active, title:document.getElementById('obj-title').textContent}; }""")
    print("CONTRACT ACCEPT", conres)
    # Storm weather + pause screenshots
    pg.evaluate("() => { const g=__GAME__; g.weather.setWeather('storm', true); g.physics.placeAt(-650,530,0); g.physics.engineOn=true; g.cameraSystem.reset(); for(let i=0;i<25;i++) g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); g.weather.update(0.016,g.physics.pos); g.visuals.sync(0.016,g.weather.env,g.time); g.ui.update(1/60); g.renderer.render(g.scene,g.camera); }")
    time.sleep(0.8)
    pg.screenshot(path=os.path.join(OUT, "storm.png"), timeout=90000)
    print("storm shot done")
    pg.evaluate("() => __GAME__.pause()")
    time.sleep(0.5)
    pg.screenshot(path=os.path.join(OUT, "pause.png"), timeout=90000)
    print("pause shot done")
    pg.evaluate("() => __GAME__.resumeFromPause()")
    # Save & reload
    saved = pg.evaluate("() => { __GAME__.saveGame(false); return {credits:__GAME__.garage.credits, active:__GAME__.garage.activeVehicleId, completed:[...__GAME__.missions.completed], activeMission:__GAME__.missions.active&&__GAME__.missions.active.id, vehicles:__GAME__.garage.vehicles.map(v=>v.id)}; }")
    print("SAVED", saved)
    pg.reload(wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    time.sleep(0.5)
    cont_visible = pg.evaluate("() => !document.getElementById('btn-continue').classList.contains('hidden')")
    pg.click("#btn-continue")
    time.sleep(1.0)
    loaded = pg.evaluate("() => ({state:__GAME__.state, credits:__GAME__.garage.credits, active:__GAME__.garage.activeVehicleId, completed:[...__GAME__.missions.completed], activeMission:__GAME__.missions.active&&__GAME__.missions.active.id, vehicles:__GAME__.garage.vehicles.map(v=>v.id), wp: __GAME__.missions.waypoint, bumper: __GAME__.garage.activeInst.upgrades.exterior.bumper, engineTier: __GAME__.garage.activeInst.upgrades.engine})")
    print("CONTINUE BTN", cont_visible, "LOADED", loaded)
    print("ERRORS", len(errors))
    b.close()
