from playwright.sync_api import sync_playwright
import json, time
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1024,"height":576}); pg.set_default_timeout(60000)
    pg.on("pageerror", lambda e: print("PAGEERROR", str(e)[:500]))
    pg.goto("http://127.0.0.1:8123/index.html", wait_until="domcontentloaded")
    pg.wait_for_function("window.__GAME_READY__ === true", timeout=60000)
    pg.evaluate("() => { __GAME__.startGame(false); }")
    res = pg.evaluate("""() => { const g=__GAME__, dt=1/120, out={};
      const run=(secs, low)=>{ g.physics.special=low; for(let i=0;i<Math.round(secs/dt);i++){g.physics.step(dt);} };
      const setup=(x,z,yaw, tire)=>{ if(tire){ g.garage.activeInst.upgrades.tires=tire; } g.physics.reconfigure(false); g.physics.placeAt(x,z,yaw); g.physics.engineOn=true; g.physics.rpm=1000; g.physics.controls={forward:1,backward:0,steer:0,handbrake:0}; };
      // mud from stop
      setup(-530,594,0,'allterrain'); run(5,false); out.mud_at_stop_high={v:+g.physics.speedKmh.toFixed(1),x:+g.physics.pos.x.toFixed(1),z:+g.physics.pos.z.toFixed(1)};
      setup(-530,594,0,'allterrain'); run(5,true); out.mud_at_stop_low={v:+g.physics.speedKmh.toFixed(1),x:+g.physics.pos.x.toFixed(1),z:+g.physics.pos.z.toFixed(1)};
      setup(-530,594,0,'mud'); run(5,true); out.mud_at_stop_low_mudtires={v:+g.physics.speedKmh.toFixed(1),x:+g.physics.pos.x.toFixed(1),z:+g.physics.pos.z.toFixed(1)};
      // mud with run-up along mud trail from (-584,588) heading toward (-534,594)
      setup(-585,588,1.45,'allterrain'); g.physics.special=false; for(let i=0;i<120*2;i++){g.physics.step(dt);} const vAt=+g.physics.speedKmh.toFixed(1); run(3,true); out.mud_momentum_low={vAt:+vAt, v:+g.physics.speedKmh.toFixed(1),x:+g.physics.pos.x.toFixed(1),z:+g.physics.pos.z.toFixed(1), surf: g.physics.surface.type};
      // ford crossing from x=62 z=136 heading east at speed
      setup(62,136,Math.PI/2,'allterrain'); g.physics.special=false; let maxDepth=0, minHealth=100, eng=true; for(let i=0;i<120*4;i++){ g.physics.step(dt); maxDepth=Math.max(maxDepth,g.physics.waterDepth); minHealth=Math.min(minHealth,g.physics.instance.health.engine); eng=eng&&g.physics.engineOn; } out.ford={x:+g.physics.pos.x.toFixed(1),z:+g.physics.pos.z.toFixed(1), y:+g.physics.pos.y.toFixed(2), maxDepth:+maxDepth.toFixed(2), engine:eng, health:+minHealth.toFixed(0), v:+g.physics.speedKmh.toFixed(1), hydrolock:+g.physics.hydrolock.toFixed(2)};
      // deep river check hydrolock: teleport into deep river center near z=300
      setup(g.terrain.routes.find(r=>r.id==='mainRoad').samples[Math.floor(g.terrain.routes.find(r=>r.id==='mainRoad').samples.length*0.5)].x, 650, 0, 'allterrain');
      // actually place at river x at z=300
      const riverX = 150; g.physics.placeAt(148, 300, Math.PI/2); g.physics.engineOn=true; let hl=0; for(let i=0;i<120*3;i++){ g.physics.step(dt); hl=Math.max(hl,g.physics.waterDepth); } out.deepWater={x:+g.physics.pos.x.toFixed(1), maxDepth:+hl.toFixed(2), engine:g.physics.engineOn, engineHealth:+g.physics.instance.health.engine.toFixed(0)};
      // weather effect
      g.weather.setWeather('clear', true); g.physics.placeAt(-790,504,Math.PI/2); const clear = g.terrain.sampleTerrain(-760,504,{}); g.weather.setWeather('storm', true); g.weather.update(0.02, g.physics.pos); const storm = g.terrain.sampleTerrain(-760,504,{});
      out.weather={clearGrip:+clear.grip.toFixed(3), stormGrip:+storm.grip.toFixed(3), wet:+g.terrain.conditions.wetness.toFixed(2), snow:+g.terrain.conditions.snowFall.toFixed(2)};
      return out; }""")
    print(json.dumps(res, indent=1))
    b.close()
