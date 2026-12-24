import * as THREE from 'three';
import { clamp, damp, lerp, rnd, weightedPick } from '../core/Utils.js';
import { U } from '../core/SceneManager.js';
import { B } from '../world/BiomeManager.js';
// Weather fronts that cross the island. Each type sets targets that the live values ease toward.
export const TYPES = { clear: { name: 'Clear', cloud: .2, rain: 0, wind: .25, fog: 0, temp: 0 }, cloudy: { name: 'Overcast', cloud: .7, rain: 0, wind: .4, fog: .1, temp: -2 }, rain: { name: 'Rain', cloud: .88, rain: .7, wind: .5, fog: .2, temp: -5 }, storm: { name: 'Thunderstorm', cloud: 1, rain: 1, wind: 1, fog: .3, temp: -7 }, fog: { name: 'Fog', cloud: .5, rain: 0, wind: .08, fog: 1, temp: -3 }, wind: { name: 'High Winds', cloud: .4, rain: 0, wind: 1.1, fog: 0, temp: -4 } };
const ODDS = { clear: [['cloudy', 4], ['wind', 2], ['fog', 1.6], ['clear', 2]], cloudy: [['clear', 4], ['rain', 4], ['storm', 1.5], ['fog', 1]], rain: [['cloudy', 4], ['storm', 2], ['clear', 2], ['fog', 1]], storm: [['rain', 4], ['cloudy', 3]], fog: [['clear', 4], ['cloudy', 2]], wind: [['clear', 3], ['cloudy', 3], ['storm', 1]] };
const N = 2600;
export class WeatherManager {
  constructor(game) {
    this.game = game; this.type = 'clear'; this.left = 220; this.cloud = .2; this.rain = 0; this.wind = .25; this.fog = 0; this.tempOffset = 0; this.snow = false; this.bolt = 8;
    const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) a[i] = Math.random(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); this.u = { uT: { value: 0 }, uA: { value: 0 }, uSnow: { value: 0 }, uC: { value: new THREE.Vector3() }, uWind: U.uWind, uL: { value: new THREE.Color() } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `attribute vec4 aS;uniform float uT,uSnow,uWind;uniform vec3 uC;varying float vA;varying vec2 vU;void main(){float L=mix(34.,26.,uSnow);vec3 f=vec3(uWind*mix(7.,3.,uSnow),-mix(24.,2.6,uSnow)*(.8+aS.w*.4),uWind*mix(4.,2.,uSnow));vec3 p=aS.xyz*L+f*uT;if(uSnow>.5){p.x+=sin(uT*1.3+aS.w*40.)*.5;p.z+=cos(uT*1.1+aS.w*30.)*.5;}p=mod(p-uC+L*.5,L)-L*.5+uC;vec3 d=normalize(mix(f,vec3(0,1,0),uSnow));vec3 v=cameraPosition-p;vec3 s=normalize(cross(d,v));float w=mix(.012,.03,uSnow),h=mix(.75,.06,uSnow);vec3 q=p+s*position.x*w+d*position.y*h;vU=vec2(position.x,position.y*2.-1.);vA=smoothstep(L*.5,L*.3,length(p-uC))*smoothstep(.4,1.5,length(v));gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}`, fragmentShader: `uniform float uA,uSnow;uniform vec3 uL;varying float vA;varying vec2 vU;void main(){float a=mix(1.-abs(vU.x),smoothstep(1.,.3,length(vU)),uSnow);gl_FragColor=vec4(uL,a*vA*uA);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.visible = false; game.sm.scene.add(this.mesh);
  }
  get label() { return this.snow && this.rain > .2 ? (this.type === 'storm' ? 'Blizzard' : 'Snow') : TYPES[this.type].name; }
  set(type, dur = rnd(160, 340)) { const was = this.type; this.type = type; this.left = dur; if (was !== type && type === 'storm') this.game.ui.notify('A storm is rolling in. Find shelter.', 'warn'); this.game.events.emit('weather', type); }
  update(dt) {
    const g = this.game, T = TYPES[this.type], p = g.player.pos, k = .12; this.left -= dt; if (this.left <= 0) this.set(weightedPick(ODDS[this.type])); this.cloud = damp(this.cloud, T.cloud, k, dt); this.rain = damp(this.rain, T.rain, k * 1.4, dt); this.fog = damp(this.fog, T.fog, k, dt); this.wind = damp(this.wind, T.wind, k, dt); this.tempOffset = damp(this.tempOffset, T.temp, k, dt);
    const b = g.gen.biomeAt(p.x, p.z), dry = b === B.VOLCANIC || b === B.BADLANDS; this.snow = b === B.SNOW || (b === B.MOUNTAIN && p.y > 160); const amt = g.zone ? 0 : this.rain * (dry ? .25 : 1); this.local = amt; this.mesh.visible = amt > .03 && !g.player.headUnder; if (this.mesh.visible) { this.u.uT.value += dt; this.u.uC.value.copy(g.sm.camera.position); this.u.uSnow.value = this.snow ? 1 : 0; this.u.uA.value = amt * (this.snow ? .85 : .55); this.u.uL.value.copy(U.uSkyHor.value).multiplyScalar(1.15).addScalar(.06); this.mesh.geometry.instanceCount = Math.floor(N * amt * (g.sm.gfx.grass ? 1 : .45)); }
    if (this.type === 'storm' && this.rain > .6) { this.bolt -= dt; if (this.bolt <= 0) { this.bolt = rnd(6, 20); const d = rnd(120, 900); g.sm.flash = lerp(1, .35, d / 900); if (g.zone) g.sm.flash = 0; setTimeout(() => g.audio.thunder(clamp(1.1 - d / 1100, .15, 1)), d / 340 * 1000); } }
  }
  serialize() { return { type: this.type, left: Math.round(this.left), cloud: +this.cloud.toFixed(2), rain: +this.rain.toFixed(2), wind: +this.wind.toFixed(2), fog: +this.fog.toFixed(2) }; }
  load(o) { if (TYPES[o?.type]) Object.assign(this, o); }
}
