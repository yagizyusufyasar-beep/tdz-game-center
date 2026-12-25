from playwright.sync_api import sync_playwright
import json, time
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":800,"height":450}); pg.set_default_timeout(60000)
    errs=[]
    pg.on("pageerror", lambda e: (errs.append(str(e)), print("PAGEERROR", str(e)[:700])))
    pg.on("console", lambda m: (errs.append(m.text), print("CONSOLE", m.type, m.text[:300])) if m.type=="error" and '404' not in m.text and 'favicon' not in m.text else None)
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    res = pg.evaluate("""() => { const g=__GAME__, out={}; g.startGame(false); const ms=g.missions;
      const tp=(x,z,yaw=0)=>{ g.physics.placeAt(x,z,yaw); g.physics.engineOn=true; g.inVehicle=true; g.player.group.visible=false; };
      // locked check
      out.locked = ms.acceptMission('mirror_lake_run').ok;
      // survey run
      ms.acceptMission('old_pinewood_survey'); for(const cp of ms.activeMission().checkpoints){ tp(cp.x,cp.z); ms.update(0.1,g); } out.survey={active:!!ms.active, done:ms.isCompleted('old_pinewood_survey'), credits:g.garage.credits, unlocked:ms.isUnlocked(ms.getMission('mirror_lake_run'))};
      // mirror run + timer fail + retry
      ms.acceptMission('mirror_lake_run'); ms.active.elapsed = 999; ms.update(0.1,g); out.timeFail = {active:!!ms.active, completed:ms.isCompleted('mirror_lake_run'), msg:!!ms.popup};
      ms.acceptMission('mirror_lake_run'); for(const cp of ms.activeMission().checkpoints){ tp(cp.x,cp.z); ms.update(0.1,g); } out.mirror={done:ms.isCompleted('mirror_lake_run'), active:!!ms.active};
      // river expedition
      ms.acceptMission('river_ford_expedition'); for(const cp of ms.activeMission().checkpoints){ tp(cp.x,cp.z); ms.update(0.1,g); } out.river={done:ms.isCompleted('river_ford_expedition')};
      // recovery mission via E action
      ms.acceptMission('stuck_in_mire'); const cp=ms.activeCheckpoint(); tp(cp.x-2,cp.z+2); const e0=g.world.dynamicVehicles[0].recovered; const act=ms.tryAction(g); out.recovery={done:ms.isCompleted('stuck_in_mire'), entRecovered:g.world.dynamicVehicles[0].recovered, action:act};
      // rescue mission
      ms.acceptMission('lost_surveyor'); { const cps=ms.activeMission().checkpoints; tp(cps[0].x,cps[0].z); out.lost1=ms.tryAction(g); out.stageAfterRescue=ms.active&&ms.active.stage; tp(cps[1].x,cps[1].z); out.lost2=ms.tryAction(g); out.lostDone=ms.isCompleted('lost_surveyor'); }
      // unlock garage
      g.garage.addCredits(6000,'test'); out.unlock = g.garage.unlockGarage('rustworks'); g.onGarageUnlock('rustworks'); out.barrierHidden = !g.world.garageBarriers['rustworks'].visible; out.garages=g.garage.ownedGarages;
      // tire upgrade flow
      const before = g.garage.activeStats.tire.id; out.tire = g.garage.buyOrEquipTire('mud'); g.onGarageUpgradeChanged({tiresChanged:true}); out.tireId = g.garage.activeStats.tire.id; out.tireRadius = +g.physics.stats.tireRadius.toFixed(3); out.cargoNone=true;
      // camera modes
      g.cameraSystem.setMode('HOOD'); for(let i=0;i<5;i++){ g.visuals.sync(1/60,g.weather.env,g.time); g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); } const hoodPos=g.camera.position.clone();
      g.cameraSystem.setMode('CINEMATIC'); for(let i=0;i<5;i++){ g.visuals.sync(1/60,g.weather.env,g.time); g.cameraSystem.updateVehicle(1/60,g.physics,g.visuals,g.input); } const cinePos=g.camera.position.clone(); out.cams={hoodPos:hoodPos.toArray().map(v=>+v.toFixed(1)), cinePos:cinePos.toArray().map(v=>+v.toFixed(1))};
      // on foot movement
      g.physics.placeAt(-740,560,0); g.player.placeAt(-743,560,0); g.inVehicle=false; g.player.group.visible=true; g.physics.engineOn=false; g.physics.controls.handbrake=1;
      g.input.down.add('KeyW'); for(let i=0;i<120;i++){ g.player.update(1/60,g.input,true); } g.input.down.delete('KeyW'); out.foot={x:+g.player.pos.x.toFixed(1), z:+g.player.pos.z.toFixed(1), y:+g.player.pos.y.toFixed(2), ground:+g.terrain.heightAt(g.player.pos.x,g.player.pos.z).toFixed(2), prompt:g.getInteractionPrompt()};
      // recover to garage via paused path
      g.garage.credits=2000; g.inVehicle=true; g.player.group.visible=false; g.physics.placeAt(900,500,0); g.state='paused'; g.recoverToGarage(); out.recovered={state:g.state, pos:g.physics.pos.x.toFixed(0)+','+g.physics.pos.z.toFixed(0), credits:g.garage.credits};
      // wet weather effect via game weather update + terrain conditions
      g.weather.setWeather('storm', true); for(let i=0;i<400;i++){ g.weather.update(0.05, g.physics.pos); g.terrain.conditions.wetness=g.weather.env.wetness; g.terrain.conditions.snowFall=g.weather.env.snowCover; } const s=g.terrain.sampleTerrain(-700,560,{}); out.wet={wetness:+g.weather.env.wetness.toFixed(2), wet:+s.wetness.toFixed(2), grip:+s.grip.toFixed(2), snow:+g.weather.env.snowCover.toFixed(2)};
      g.weather.setWeather('snowstorm', true); for(let i=0;i<400;i++){ g.weather.update(0.05, g.physics.pos); g.terrain.conditions.wetness=g.weather.env.wetness; g.terrain.conditions.snowFall=g.weather.env.snowCover; } const s2=g.terrain.sampleTerrain(-700,560,{}); out.snowStorm={snowCover:+g.weather.env.snowCover.toFixed(2), grip:+s2.grip.toFixed(2), snowAmount:+s2.snowAmount.toFixed(2), type:s2.type};
      return out; }""")
    print(json.dumps(res, indent=1))
    print("PAGE ERRORS", len(errs))
    b.close()

