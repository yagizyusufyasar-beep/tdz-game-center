# PROJECT EXTREME TERRAIN
### AAA-style open-world 4x4 off-road simulation — Three.js / ES Modules / WebGL

A complete, playable browser off-road driving game inspired by SnowRunner, Expeditions and realistic 4x4 simulators. Everything (terrain, roads, bridges, buildings, vehicles, vegetation, textures, sounds and gauges) is generated procedurally at runtime — no external engines, no paid or downloaded art assets.

---

## Quick start

**Windows (recommended):** double-click **`BASLAT.bat`** in this folder. It starts a tiny local Python web server on port `8123` and opens `http://127.0.0.1:8123/index.html` in your browser.

**Manual start (any OS):**
```bash
cd project-extreme-terrain
python -m http.server 8123 --bind 127.0.0.1
# open http://127.0.0.1:8123/index.html
```
> The game must be served over `http://` (ES modules do not load from `file://`). Use a Chromium-based browser (Chrome / Edge) with WebGL 2. Stop the server with **`DURDUR.bat`** or `Ctrl+C`.

On first launch, wait for the loading bar, then click **START EXPEDITION**. Progress autosaves to `localStorage`; **CONTINUE EXPEDITION** restores your career, upgrades, contracts, discoveries and waypoints.

---

## Controls

| Key | Action |
|---|---|
| **W / S** | Accelerate / brake, then reverse (auto gearbox) |
| **A / D** | Steer left / right |
| **SPACE** | Handbrake |
| **SHIFT** | Toggle low range + differential locks (special driving mode) |
| **C** | Cycle camera: Chase → Close → Hood → Cockpit → Cinematic |
| **L** | Headlights on/off |
| **F** | Winch: attach / detach |
| **T** | Winch: open targeting / cycle anchor (trees, boulders, other vehicles) |
| **Q / Z** | Winch: retract / extend cable (hold) |
| **E** | Exit / enter vehicle, interact with garages, fuel pumps, workshops, boards |
| **R** | Engine start / stop |
| **H** | Fit spare tyre in the field (once per trip, requires Spare Tyre part) |
| **X** | Recover a rolled-over vehicle upright |
| **M** | Open expedition map (drag pan, wheel zoom, click = custom waypoint, right-click = clear) |
| **J** | Contract log (accept / abandon / inspect missions) |
| **N** | Cycle weather preview (Clear → Cloudy → Rain → Fog → Storm → Snowstorm) |
| **ESC** | Pause menu / close overlays |
| Mouse | Click the game view to capture the mouse. Move to orbit the camera, wheel to zoom chase/close cameras |

On foot: **W/S** walk, **A/D** turn, **SHIFT** sprint, **E** interact/enter your rig.

---

## What is included

### 1. Massive open world (2,400 m × 2,400 m) with 10+ biomes
- **Pinewood Valley** – start village with garages, houses, barn, silo, chapel, street lamps, fields and fences
- **Whisperwood Forest** – dense conifer/broadleaf forest trails, Mirror Lake and lakeside camp
- **Muddy Hollow** – deep rutted mud forest with camp, mud-hole landmark and testing trail
- **Blackwater Swamp** – bog pools, cypress stumps, reeds, swamp camp and boardwalk landmark
- **Frostpeak snow mountains** – snow-laden pines, snow cross, frozen passes and a snowy summit
- **Granite Pass & Eagle Ridge** – extreme switchback mountain trail carved into the northern range
- **Red Mesa Desert** – sandstone mesas, dunes, cacti, arches, granite boulder crawl loop and a trading outpost
- **Rustworks Industrial** – abandoned foundry hall, 34 m brick smokestack, silos, warehouse, conveyor, containers, wrecks, unlockable outpost garage
- **Rivers, lake, swamp pools and a shallow forded crossing** – one large animated water plane with depth-based physics
- **Hero landmark structures**: steel truss highway bridge, wooden trail bridge/ford posts, working windmill, rock arches, granite spires, summit flag, survey cross, campsites, notice boards

World features:
- 577 × 577 analytic heightfield (Perlin ridged mountains, rolling hills, biome basins) plus carved roads with grade limits, smoothed profiles and washered rock/extreme trails
- Streamed terrain chunks (two LODs, 96 m chunks, built around the player)
- 8 routes: asphalt highway, gravel haul road, mud trail, forest trail, old ford trail, granite pass road, rock crawl loop, extreme switchback trail
- Collision world: oriented boxes, bridge railings, buildings, columns, boulders, tree trunks, stranded vehicles
- Instanced vegetation in frustum/distance-culled tiles: pines, snow pines, hardwoods, cypresses, dead trees, cacti, bushes, reeds and four boulder variants
- Full dynamic shadows, fog, sky dome with clouds/stars, sun/moon directional light, campfires, street lamps and yard lights

### 2. Vehicle system — 7 classes
| Vehicle | Class | Character |
|---|---|---|
| **Kestrel 4x4** | 4x4 SUV | Balanced starter, full-time AWD, 430 Nm diesel |
| **Mammoth 1500** | Pickup Truck | 5.7 L V8 petrol, 4WD, long bed |
| **Goliath 6x6** | Heavy Off-Road Truck | 5.8 t, 6 driven wheels, 1,180 Nm, huge diesel |
| **Scorpion Crawler** | Rock Crawler | Tube-frame buggy, 42° steering, 3.2:1 low range, built-in cage |
| **Dune Raider RR** | Rally Raid | Twin-turbo V6, long-travel suspension, 145 L tank |
| **Brute UTV** | Utility Vehicle | Lightweight side-by-side, RWD with selectable 4WD low range |
| **Titan 6x6** | Military Transport | 6.6 t, 1,380 Nm multifuel diesel, canvas canopy, 1.4 m wading |

Every vehicle has its own engine torque curve, gearbox ratios, final drive, low range, steering lock, wheelbase/track, axle count, suspension travel/spring/damper rates, brake capacity, tyres, fuel capacity, drag, wading depth, damage resistance and procedural 3D body + cockpit.

### 3. Realistic driving physics (`js/vehicles/VehiclePhysics.js`)
- Rigid-body simulation at a fixed **120 Hz** substep: linear + 3-axis angular dynamics, world inertia tensor, gravity, aero drag
- **Independent 4/6-wheel raycast suspension**: spring, bump stops, damping, droop, bump stop impacts and landing damage
- **Slip-based tyre model**: longitudinal slip ratio + slip angle curves with friction ellipse, load-sensitive grip, wheel lock logic, rolling resistance and sinkage drag
- **Per-wheel wheelspin dynamics**: wheel inertia, drive torque, brake torque/static hold, rolling/sink drag; wheels spin up in mud/sand or in the air
- **Drivetrain simulation**: automatic gearbox with shift timing/interruption, torque converter-style launch RPM, kickdown, reverse, engine braking, rev limiter, speed limiter, selectable low range, AWD/4WD/RWD torque splits and **open / limited-slip / locking differentials** (axle and centre couplings)
- **Weight transfer & body roll** from suspension geometry and contact forces; rollovers are resolved by chassis/roof ground contacts
- **Terrain-dependent performance** driven by the surface query, not a hidden speed multiplier:
  - **Deep mud / swamp**: very low grip, high rolling drag, sinkage, wheels visually sink, mud particles; mud tyres transform capability
  - **Sand**: slip, heavy-vehicle struggle, persistent tyre tracks
  - **Snow**: low grip, sliding, snow puffs and snowstorm covering reducing grip on every surface
  - **Rocks / rock trail**: stiff suspension response, washboard/rough trail profiles, rocking & bouncing
  - **Water**: hydrodynamic drag, buoyancy relief, bow-wave splash particles, depth-based wading limit; exceeding intake depth causes water ingestion, engine misfire/stall, damage and hydrolock
  - **Weather**: rain raises ground wetness (asphalt, grass, dirt and especially rocks become slippery; mud gets wetter), snowstorms build snow cover
- **Damage system**: body, engine, transmission, suspension, radiator, fuel tank, lights and each tyre; affects power, damping, gearing and grip. Overheating from radiator damage/load, fuel leaks, tyre bursts, broken lights, scratches/dent decals, paint wear, repair at garage/field workshops
- **Consumables**: fuel burn scaled to load/RPM (1 real second = 1 game minute), coolant temperature, odometer, spare-tyre state

### 4. Physical winch — not a scripted teleport
- Select and cycle anchors around **trees, boulders and other vehicles** (including stranded mission vehicles)
- Tension-based spring-damper cable with real maximum pull force (34 / 50 / 70 kN depending on winch upgrade), stall when overloaded, slack, retract/extend speeds
- Force is applied at the vehicle's front/rear fairlead with torque; dynamic vehicles are pulled toward you and become recovery targets
- Camera-facing 3D cable ribbon with sag, hook marker and world-space target ring
- HUD panel with target, distance, cable paid out, live tension (kN), tension bar, state and controls

### 5. Garage & customisation
Open the service bay at Pinewood Garage (or the unlockable Rustworks Outpost) and press **E**.
- **Exterior** (each visibly modelled and physically effective): 3 bumpers, 3 roof racks, 3 snorkels, 3 auxiliary light kits, 3 roll cages, 3 side-step kits, spare tyre, 3 winches, 9 paint finishes
- **Performance**: Engine (4 tiers), Transmission (4), Suspension (4), Differentials (4), Fuel Tank (4)
- **Tyres**: Highway, All-Terrain, Mud-Terrain, Rock-Crawling, Snow & Ice — each changes tread model, radius, width, per-surface grip and rolling drag
- **Service**: full repair (per-system condition readout), refuel, spare status, range estimate
- **Garage management**: buy/sell vehicles, set active rig, store owned vehicles, unlock second garage, live 3D preview that updates instantly with parts, live performance bars and resale calculations
- **Field support**: fuel stations at Pinewood, Red Mesa and Rustworks (after unlocking the outpost); every campsite has a **Field Workshop** chest (full repair $180); fuel pumps/workshop interact on foot with **E**

### 6. Open-world progression & economy
Start with **$14,000** and a stock Kestrel 4x4. 10 contracts across all requested categories:

1. **Old Pinewood Survey** — Exploration
2. **Muddy Mile** — Mud Challenge (timed)
3. **Rustworks Haul** — Cargo Transport (260 kg crates visibly strapped to your rig, real mass changes handling)
4. **Stuck in the Mire** — Vehicle Recovery (stranded truck can be secured by E or physically winched free >1 m)
5. **Mirror Lake Run** — Timed Off-Road Race
6. **River Ford Expedition** — River Crossing (through the 0.6 m ford)
7. **Granite Crawl** — Rock Crawl
8. **Summit Ascent** — Mountain Climbing (Eagle Ridge switchbacks)
9. **The Lost Surveyor** — Rescue (pick up at Mirror Lake, deliver to garage)
10. **Switchback Peril** — Dangerous Trail (full timed Eagle Ridge run)

- Contract log with categories, difficulty, requirements, checkpoints, route hints, time limits, rewards, XP, abandon/accept; locked contracts require prerequisite completions. For timed contracts, the clock starts when you cross the first gate, so traveling to the start costs no time.
- 13 exploration discoveries across the map with landmark structures, reward + XP + toasts
- In-world 3D checkpoint beams/rings/diamonds, HUD objective tracker with stage dots & distance, contract complete popup, compass & minimap guidance, custom GPS waypoints
- XP levelling, credits, vehicle purchases/sales and upgrade investments

### 7. Weather & day/night
- Dynamic weather state machine: **Clear, Cloudy, Heavy Rain, Dense Fog, Thunderstorm (lightning + delayed thunder), Snowstorm**, auto-cycling with smooth transitions and manual preview (`N` / pause buttons)
- 24-hour day/night cycle (24 real minutes per day, 1 real second = 1 game minute): sun path, sunrise/sunset palettes, moonlit night, stars, exposure adaptation, headlights/aux lights & interior lights
- Volumetric-style sky shader with procedural clouds, sun disc/glow, lightning wash, stars
- CPU particle rain streaks, snow flakes, wheel-surface sprays (mud, dust, snow), water splashes, exhaust smoke, sparks

### 8. Cameras & cockpit
- **Chase** (wheel-adjustable distance, mouse orbit, speed FOV, terrain clamp, smooth spring follow)
- **Close**, **Hood**, **First-person cockpit**, **Cinematic** orbit/dolly
- Shake on impacts/landings; speed-responsive FOV and camera lag
- **Cockpit**: dashboard, seats, steering wheel (rotates with steering), column, console, rear-view mirror, detailed interior panels
- **3D working instruments**: speedometer (km/h), RPM gauge with redline, fuel gauge, coolant temperature gauge, red needles, indicator LEDs (AWD, brake/handbrake, engine, lights), digital gear display — all live; plus HTML HUD gauges
- Third-person on-foot camera, garage orbit preview, title-screen hero orbit

### 9. Interface & audio
- Simulation-style HUD: speed, RPM arc, gear, drive mode, fuel, temperature, body/engine/tyres/suspension/tank condition, AWD/4WD/RWD, differential state, low range, winch status, live terrain chip (surface, grip %, wet/snow, sinkage, water depth), region, coordinates/elevation, clock/weather, credits, level & XP, minimap with GPS route/icons, compass with target markers
- Full map overlay (baked hill-shaded biome map + roads/bridges, pan/zoom, waypoints, POI icons, elevation readout, active contract, quick recover)
- Contract log, garage panel, pause menu with volume, chase distance, weather preview, controls panel, save button, new career; mission popup, toasts, contextual prompts
- **100% procedural Web Audio**: multi-oscillator engine synthesizer with 7 distinct vehicle tones, RPM/load-filtered tone, diesel/petrol character, turbo spool + blow-off, tyre/rolling noise varying per surface, mud/sand/snow parameters, wind, rain, thunder, winch motor, suspension thumps, impacts/crunches, water splashes, gear shifts, cranking/starter, engine start/stop, tyre bursts, UI sounds and mission jingles

### 10. Performance
- Two-LOD terrain chunk streaming with precomputed masks/slopes
- Static geometry merged by material for buildings, props, wrecks, vehicle chassis and wheels (hero vehicle: ~70 draw calls instead of ~330)
- Instanced vegetation in 400 m tiles with frustum + distance culling
- Only active vehicles step physics at fixed 120 Hz with an accumulator capped per frame
- Shared procedural materials/textures, limited real-time lights (~18 total), single 2048 shadow cascade
- Cached HUD DOM values, 4 Hz region scans, throttled candidate search, pooled particles with a single draw call

---

## Project structure

```
project-extreme-terrain/
├─ index.html                # App shell, HUD, overlays, screens
├─ css/style.css             # Full simulation-style UI
├─ js/
│  ├─ main.js                # Boot
│  ├─ core/
│  │  ├─ Game.js             # Orchestrator, state machine, interactions, saving
│  │  ├─ Input.js            # Keyboard/mouse/wheel with edge-triggered presses
│  │  ├─ AudioEngine.js      # Procedural Web Audio engine & SFX
│  │  ├─ SaveManager.js      # localStorage persistence
│  │  ├─ GeometryMerge.js    # Static material-bucket geometry merging
│  │  └─ MathUtils.js        # Seeded noise/Perlin/fbm/ridged, helpers
│  ├─ data/
│  │  ├─ vehicles.js         # 7 vehicles, tyre compounds, upgrades, parts, economy formulas
│  │  └─ worldLayout.js      # River, hubs, 8 routes, garages, fuel, boards, POIs, 10 missions
│  ├─ world/
│  │  ├─ Terrain.js          # Heightfield, mountains/desert/swamp/mud/lake/river, carving, queries, colours
│  │  ├─ TerrainStreamer.js  # LOD terrain chunk streaming
│  │  ├─ SkyWeather.js       # Sky shader, sun/moon, weather machine, rain/snow/lightning
│  │  ├─ Water.js            # Animated shader water
│  │  ├─ Materials.js        # Procedural textures, signs, shared materials
│  │  ├─ RoadBuilder.js      # Road ribbons, shoulders, truss/wood bridges & collision railings
│  │  ├─ WorldBuilder.js     # Village, garages, fuel, Rustworks, Red Mesa, camps, landmarks, wrecks, signs
│  │  ├─ Vegetation.js       # Tiled instanced trees/rocks/bushes/reeds + winch anchors & colliders
│  │  └─ CollisionWorld.js   # Spatial-hash circles + oriented boxes, vehicle collision response
│  ├─ vehicles/
│  │  ├─ VehiclePhysics.js   # 120 Hz rigid-body/raycast vehicle simulation
│  │  ├─ VehicleLayout.js    # Shared physics/visual wheel layout
│  │  ├─ VehicleGeometry.js  # Extrusions, wheels (tread variants), gauge faces
│  │  ├─ VehicleBodyStyles.js# 7 procedural body/cockpit shells
│  │  ├─ VehicleFactory.js   # Assembly, upgrades, lights, interior, gauges, merging
│  │  └─ VehicleVisuals.js   # Sync, lights, cockpit needles, scratch decals, cargo crate
│  ├─ systems/
│  │  ├─ CameraSystem.js     # 5 vehicle cameras + on-foot, showcase, garage preview
│  │  ├─ WinchSystem.js      # Anchor targeting, cable constraint, dynamic pulls, ribbon
│  │  ├─ MissionSystem.js    # Contracts, checkpoints, timers, exploration, waypoints, markers
│  │  ├─ GarageSystem.js     # Credits, vehicles, upgrades, repair/refuel, outposts
│  │  ├─ PlayerController.js # On-foot character & movement
│  │  ├─ EffectsSystem.js    # Pooled spray/smoke/splash/spark particles
│  │  └─ SkidMarks.js        # Persistent sand/mud/snow/skid quad trails
│  ├─ ui/
│  │  ├─ UIManager.js        # HUD, map, contracts, garage, pause, toasts, start/loading
│  │  └─ MapPanel.js         # Baked map, live map, minimap, compass renderer
│  └─ net/
│     └─ NetworkAdapter.js   # Multiplayer transport boundary & snapshot contract
├─ assets/fonts/             # Barlow woff2 (SIL Open Font License)
├─ vendor/three.module.js    # Three.js r188 (MIT) + THREE_LICENSE
├─ tests/                    # Automated Playwright probes & screenshots
├─ BASLAT.bat / DURDUR.bat   # Windows launcher & server stopper
└─ README.md
```

---

## Multiplayer-ready architecture

No fake online features exist (the HUD honestly shows `SOLO SESSION`). The codebase is factored so real multiplayer can be layered in later:

- **`NetworkAdapter`** (`js/net/NetworkAdapter.js`) is a transport boundary. It builds rate-limited 12 Hz snapshots containing player id, active vehicle id/ownership, full vehicle physics state (position, quaternion, velocity, angular velocity, steering, RPM, gear, engine, special mode, fixed-time stamp), on-foot pose and shared world state (weather, clock, mission id/stage, waypoint).
- Connect a real WebSocket/WebRTC transport with `network.connect(transport)`; snapshots flow through `transport.send(snapshot)`.
- **`VehiclePhysics.serializeState()` / `applyRemoteState(snapshot)`** are implemented for remote kinematic proxies.
- **Ownership model**: every owned vehicle instance has a `networkId`; snapshots carry `playerId` and vehicle ownership. `GarageSystem` serializes the per-player garage cleanly.
- **Deterministic world**: terrain, biome masks, routes, resources, weather seeds and road profiles are fully deterministic from `WORLD.seed`, enabling late-joining peers to generate the same world locally. Missions/waypoints/world state are plain serialisable objects.
- **Decoupled systems**: input, camera, UI, audio, mission/economy and network adapter do not share private transport state — the local client is simply the first `NetworkAdapter` consumer.

To add real multiplayer: implement an authoritative or peer-relayed transport (WebSocket server or WebRTC data channels), spawn remote vehicle proxies using `VehicleVisuals` + `applyRemoteState`, interpolate/hold remote snapshots, and route mission completions/rewards through the authority. No changes to terrain generation, vehicle physics, UI, garage or mission data are required.

---

## Automated tests

The `tests/` folder contains the Playwright test harnesses used during development (run with Edge via Python Playwright and the local server on port 8123):

- `run_game_probe.py` — boot, title screen, start, state/camera/draw-call sanity
- `test_logic.py` — road driving, steering, reverse, terrain surfaces, water crossing, cargo mission, winch, garage purchase/upgrade/repair/refuel, map waypoint, contract accept, storm, pause, save & reload persistence
- `test_keys_sim.py` — every hotkey path: camera cycle, pause, map, contracts, lights, low range, engine start/stop, exit/enter, winch T/F/Q, spare tyre, rollover recover
- `test_more_logic.py` — mission gating, completion for each mission type, time failure, rescue/recovery, outpost unlock, tyre upgrade, hood/cinematic cameras, on-foot movement, recover-to-garage, wet weather & snowstorm grip effects
- `test_interactions.py` — sand tyre marks, handbrake, camp workshop repair, fuel station interaction, pause→map→ESC flow, Rustworks unlock, new career reset
- `probe_tuning.py`, `probe_missions.py`, `probe_terrain.py`, `probe_visuals.py` — terrain/mission geometry validation, physics tuning & screenshot generation

Run any of them from the workspace root after starting the server:
```bash
python project-extreme-terrain/tests/test_more_logic.py
```

The latest full run reports **0 page errors / 0 console errors**, all missions and economy flows passing, and save/continue persistence verified.

---

## Assets & licenses

- **Three.js r188** — MIT license (`vendor/THREE_LICENSE`).
- **Barlow** font files — SIL Open Font License (weights 400–700, copied from the local workspace font pack).
- **All 3D models, textures, signs, maps, gauges, terrain, sky, effects and audio** are procedurally generated in code for this project. No paid or third-party art/audio assets are used.

## Known notes / tips

- Deep water is dangerous: above your wading depth the engine will ingest water and stall. Fit a snorkel or use the shallow Old Ford (0.6 m) instead.
- If you get stuck in mud without mud tyres, use **SHIFT** low range, momentum, and the winch (**T** select a tree/rock → **F** attach → hold **Q** to reel in).
- Mud-Terrain tyres make a dramatic difference in Muddy Hollow and Blackwater Swamp; Snow tyres do the same in the northern ranges and snowstorms.
- If a vehicle rolls onto its roof, press **X**. If it is completely stranded, use **Recover to Garage** ($250) from the pause menu or map.
- The game starts in front of Pinewood Garage. Drive into the open service bay or walk to its bay/terminal and press **E** to open the garage.
- Autosaves every ~25–30 s and on major actions. Manual save is in the pause menu.
