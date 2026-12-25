from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", headless=True, args=["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width":1280,"height":720})
    pg.on("console", lambda m: print("CONSOLE", m.type, m.text) if m.type in ("error","warning") else None)
    pg.on("pageerror", lambda e: print("PAGEERROR", e))
    pg.goto("http://127.0.0.1:8123/tests/blank.html")
    res = pg.evaluate("""async () => {
      const THREE = await import('three');
      const { Terrain } = await import('/js/world/Terrain.js');
      const V = await import('/js/data/vehicles.js');
      const { VehiclePhysics } = await import('/js/vehicles/VehiclePhysics.js');
      const F = await import('/js/vehicles/VehicleFactory.js');
      const terrain = new Terrain();
      const out = { factories: {}, sims: {} };
      // Build every model once to catch geometry/data errors.
      for (const def of V.VEHICLES) {
        try {
          const inst = V.createVehicleInstance(def.id);
          const vis = F.buildVehicleModel(def, inst);
          let meshes = 0; vis.root.traverse(o => { if (o.isMesh) meshes++; });
          out.factories[def.id] = { meshes, wheels: vis.wheelPivots.length, eye: vis.eyeRef.toArray().map(v=>+v.toFixed(2)), cockpit: !!vis.cockpit, hCom: +vis.hCom.toFixed(2), mountY: +vis.mountRefY.toFixed(3) };
        } catch (e) { out.factories[def.id] = { error: String(e && e.stack || e) }; }
      }
      // Physics test: Kestrel on main road, full throttle 12s.
      const runSim = (id, x, z, yaw, secs, ctrlFn) => {
        const def = V.VEHICLE_BY_ID[id]; const inst = V.createVehicleInstance(id);
        const events = [];
        const ph = new VehiclePhysics(def, inst, terrain, null, { x, z, yaw, onEvent: (t,d)=>events.push(t) });
        ph.engineOn = true; ph.rpm = def.engine.idleRpm;
        const dt = 1/120; let maxSpeed = 0, maxRoll = 0, maxPitch = 0, maxY = -1e9, minY = 1e9;
        const log = [];
        const steps = Math.round(secs/dt);
        for (let i=0;i<steps;i++) {
          const t = i*dt; Object.assign(ph.controls, ctrlFn(t, ph));
          ph.step(dt);
          const f = new THREE.Vector3(0,0,1).applyQuaternion(ph.quat);
          const u = new THREE.Vector3(0,1,0).applyQuaternion(ph.quat);
          const roll = Math.atan2(u.x, u.y)*180/Math.PI; const pitch = Math.asin(clamp(-f.y,-1,1))*180/Math.PI;
          maxRoll = Math.max(maxRoll, Math.abs(roll)); maxPitch = Math.max(maxPitch, Math.abs(pitch));
          maxSpeed = Math.max(maxSpeed, ph.speedKmh); maxY=Math.max(maxY, ph.pos.y); minY=Math.min(minY, ph.pos.y);
          if (i % Math.round(1/dt) === 0) log.push({t:Math.round(t), v:+ph.speedKmh.toFixed(1), x:+ph.pos.x.toFixed(1), z:+ph.pos.z.toFixed(1), y:+ph.pos.y.toFixed(2), rpm:Math.round(ph.rpm), gear:ph.gearLabel, surf: ph.surface && ph.surface.type, hp: ph.surface && +ph.surface.height.toFixed(1), fuel:+ph.fuel.toFixed(1), temp:+ph.temp.toFixed(0), roll:+roll.toFixed(1), pitch:+pitch.toFixed(1), gnd: ph.groundedWheels});
        }
        return { def: id, maxSpeed:+maxSpeed.toFixed(1), maxRoll:+maxRoll.toFixed(1), maxPitch:+maxPitch.toFixed(1), final:{x:+ph.pos.x.toFixed(1), y:+ph.pos.y.toFixed(2), z:+ph.pos.z.toFixed(1), speed:+ph.speedKmh.toFixed(1), gear:ph.gearLabel, yaw:+Math.atan2(new THREE.Vector3(0,0,1).applyQuaternion(ph.quat).x, new THREE.Vector3(0,0,1).applyQuaternion(ph.quat).z).toFixed(2)}, log, events: [...new Set(events)] };
      };
      function clamp(v,a,b){return Math.max(a,Math.min(b,v));}
      out.sims.kestrelRoad = runSim('kestrel', -790, 504, Math.PI/2, 12, (t)=>({forward:1, backward:0, steer:0, handbrake:0}));
      out.sims.kestrelSteer = runSim('kestrel', -820, 560, Math.PI, 8, (t)=>({forward:0.6, backward:0, steer: t>2&&t<4?1:0, handbrake:0}));
      out.sims.mammothRoad = runSim('mammoth', -470, 508.5, Math.PI/2, 12, (t)=>({forward:1, backward:0, steer:0, handbrake:0}));
      out.sims.goliathRoad = runSim('goliath', -280, 498, Math.PI/2, 14, (t)=>({forward:1, backward:0, steer:0, handbrake:0}));
      return out;
    }""")
    print(json.dumps(res, indent=1)[:12000])
    b.close()
