// Fully synthesised audio: adaptive music, biome ambience, positional creature calls and SFX.
import { clamp, rand, pick, lerp, damp } from './Utils.js';

const CHORDS = [
  [50, 57, 62, 65], // D A D F
  [46, 53, 58, 62], // Bb F Bb D
  [43, 50, 55, 58], // G D G Bb
  [48, 55, 60, 64], // C G C E
  [50, 57, 62, 65, 69],
  [45, 52, 57, 60], // A E A C
];

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.started = false;
    this.vol = { master: 0.8, music: 0.55, sfx: 0.85, ambience: 0.7 };
    this.muted = false;
    this.biome = 'plains';
    this.night = false;
    this.inCave = false;
    this.weather = 'clear';
    this.intensity = 0;
    this.targetIntensity = 0;
    this._musicTimer = 0.2;
    this._chordIndex = 0;
    this._ambTimer = 1.5;
    this._cricketTimer = 0;
    this._lastCall = 0;
    this.listener = { pos: { x: 0, y: 0, z: 0 }, right: { x: 1, y: 0, z: 0 }, yaw: 0 };
    this._nodes = {};
  }

  init() {
    if (this.started) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.started = true;
      this._buildGraph();
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { console.warn('Audio init failed', e); }
  }

  _buildGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -16; this.comp.knee.value = 18; this.comp.ratio.value = 4; this.comp.attack.value = 0.005; this.comp.release.value = 0.22;
    this.master.connect(this.comp); this.comp.connect(ctx.destination);
    this.musicBus = ctx.createGain(); this.musicBus.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.connect(this.master);
    this.ambBus = ctx.createGain(); this.ambBus.connect(this.master);

    // generated noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // generated reverb impulse
    this.reverb = ctx.createConvolver();
    const ilen = Math.floor(ctx.sampleRate * 2.4);
    const ir = ctx.createBuffer(2, ilen, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < ilen; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / ilen, 2.7);
    }
    this.reverb.buffer = ir;
    this.reverbGain = ctx.createGain(); this.reverbGain.gain.value = 0.55;
    this.reverb.connect(this.reverbGain); this.reverbGain.connect(this.master);

    this._buildAmbience();
    this.applyVolumes();
  }

  _buildAmbience() {
    const ctx = this.ctx;
    const mkNoise = (type, freq, q, gainVal) => {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gainVal;
      src.connect(f); f.connect(g); g.connect(this.ambBus); src.start();
      return { src, f, g };
    };
    this.wind = mkNoise('bandpass', 380, 0.45, 0.0);
    this.ocean = mkNoise('lowpass', 520, 0.3, 0.0);
    this.rain = mkNoise('highpass', 1400, 0.3, 0.0);
    this.fire = mkNoise('bandpass', 900, 0.8, 0.0);
    // cave low drone
    const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = 48;
    const og = ctx.createGain(); og.gain.value = 0.0; osc.connect(og); og.connect(this.ambBus); osc.start();
    this.drone = { osc, g: og };
    // slow LFO for ocean swell
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.12;
    const lg = ctx.createGain(); lg.gain.value = 0.035; lfo.connect(lg); lg.connect(this.ocean.g.gain); lfo.start();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const v = this.vol;
    this.master.gain.setTargetAtTime(this.muted ? 0 : v.master, this.ctx.currentTime, 0.05);
    this.musicBus.gain.setTargetAtTime(v.music, this.ctx.currentTime, 0.05);
    this.sfxBus.gain.setTargetAtTime(v.sfx, this.ctx.currentTime, 0.05);
    this.ambBus.gain.setTargetAtTime(v.ambience, this.ctx.currentTime, 0.05);
  }
  setVolume(kind, val) { this.vol[kind] = clamp(val, 0, 1); this.applyVolumes(); }
  setMuted(m) { this.muted = m; this.applyVolumes(); }

  setListener(pos, right, yaw) { this.listener.pos = pos; this.listener.right = right; this.listener.yaw = yaw; }
  setBiome(b) { this.biome = b; }
  setNight(n) { this.night = n; }
  setWeather(w) { this.weather = w; }
  setInCave(c) { this.inCave = c; }
  setIntensity(v) { this.targetIntensity = clamp(v, 0, 1); }

  spatial(pos, range = 60) {
    if (!pos) return { pan: 0, vol: 1 };
    const l = this.listener;
    const dx = pos.x - l.pos.x, dy = (pos.y || 0) - l.pos.y, dz = pos.z - l.pos.z;
    const d = Math.hypot(dx, dz);
    const pan = d > 0.01 ? clamp((dx * l.right.x + dz * l.right.z) / d, -1, 1) * 0.85 : 0;
    const vol = clamp(1 - d / range, 0, 1) ** 1.6;
    return { pan, vol: vol * clamp(1 - Math.abs(dy) / 120, 0.2, 1) };
  }

  update(dt) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.intensity = damp(this.intensity, this.targetIntensity, 0.8, dt);
    const wet = ['rain', 'thunderstorm', 'snow', 'blizzard'].includes(this.weather);
    const storm = ['thunderstorm', 'blizzard'].includes(this.weather);
    const cave = this.inCave;
    const cold = this.biome === 'snow' || this.biome === 'highlands';
    // ambience mix
    this.wind.g.gain.setTargetAtTime(cave ? 0.01 : (cold ? 0.11 : 0.045) + (wet ? 0.05 : 0) + (storm ? 0.14 : 0), t, 0.8);
    this.wind.f.frequency.setTargetAtTime(cave ? 200 : (storm ? 620 : 360) + (cold ? 180 : 0), t, 1.2);
    const coastal = ['beach', 'mangrove'].includes(this.biome) || this.biome === 'ocean';
    this.ocean.g.gain.setTargetAtTime(cave ? 0 : coastal ? 0.16 : 0.025, t, 1.2);
    this.rain.g.gain.setTargetAtTime(cave ? 0.005 : (this.weather === 'thunderstorm' ? 0.14 : this.weather === 'rain' ? 0.085 : 0), t, 1.0);
    this.drone.g.gain.setTargetAtTime(cave ? 0.16 : 0.0, t, 1.2);
    this.drone.osc.frequency.setTargetAtTime(cave ? 42 : 48, t, 2);

    // random ambience one-shots (birds, drips, insects)
    this._ambTimer -= dt;
    if (this._ambTimer <= 0) {
      this._ambTimer = cave ? rand(1.2, 3.5) : rand(1.2, 3.8) * (this.night ? 1.3 : 1);
      if (cave) this._drip();
      else if (!this.night && !['snow', 'volcano', 'badlands'].includes(this.biome)) this._birdChirp();
      else if (this.night) this._cricket();
    }

    // adaptive music scheduler
    this._musicTimer -= dt;
    if (this._musicTimer <= 0) {
      this._musicTimer = 4.8;
      this._scheduleBar(t + 0.08);
    }
  }

  _scheduleBar(t0) {
    const chord = CHORDS[this._chordIndex % CHORDS.length];
    this._chordIndex++;
    const cave = this.inCave;
    const night = this.night;
    const inten = this.intensity;
    // pad layer
    const padGain = cave ? 0.075 : night ? 0.075 : 0.055;
    chord.forEach((m, i) => {
      const f = this._midi(m);
      this._tone({ freq: f, type: cave ? 'sine' : i === 0 ? 'triangle' : 'sine', dur: 5.2, gain: padGain, attack: 1.6, release: 2.0, bus: this.musicBus, reverb: 0.7, when: t0, detune: i % 2 ? 5 : -4, vibrato: 0.15 });
    });
    // low root drone
    this._tone({ freq: this._midi(chord[0] - 12), type: 'sine', dur: 4.8, gain: 0.07, attack: 1.2, release: 1.8, bus: this.musicBus, when: t0 });
    if (cave) return;
    // ambient pluck motif
    const beat = 0.6;
    const scale = chord.map((m) => m + 12);
    const steps = 8;
    for (let s = 0; s < steps; s++) {
      if (s % 2 === 0 || Math.random() < 0.25 + inten * 0.35) {
        const m = pick(scale) + (Math.random() < 0.25 ? 12 : 0);
        this._tone({ freq: this._midi(m), type: 'triangle', dur: 0.55, gain: 0.035 + inten * 0.02, attack: 0.008, release: 0.45, bus: this.musicBus, when: t0 + s * beat, reverb: 0.35 });
      }
    }
    // tension layers
    if (inten > 0.35) {
      for (let b = 0; b < 8; b += 2) this._drum(t0 + b * beat, 0.12 + inten * 0.1);
      for (let b = 1; b < 8; b += 2) this._tick(t0 + b * beat, 0.035 + inten * 0.03);
    }
    if (inten > 0.62) {
      for (let b = 0; b < 8; b += 2) {
        this._tone({ freq: this._midi(chord[0] - 12), type: 'sawtooth', dur: 0.45, gain: 0.045 + inten * 0.035, attack: 0.02, release: 0.25, bus: this.musicBus, when: t0 + b * beat, filter: 520, reverb: 0.2 });
      }
      for (let b = 0; b < 8; b++) this._tick(t0 + b * beat + beat * 0.5, 0.02);
    }
  }

  _midi(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  _panner(pan, bus) {
    const ctx = this.ctx;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan || 0, -1, 1); p.connect(bus || this.sfxBus); return p; }
    const g = ctx.createGain(); g.connect(bus || this.sfxBus); return g;
  }

  _tone({ freq, toFreq, dur = 0.2, type = 'sine', gain = 0.15, attack = 0.005, release, pan = 0, when = 0, bus = null, reverb = 0, detune = 0, filter = 0, vibrato = 0 }) {
    const ctx = this.ctx; if (!ctx) return;
    const t = (when || 0) + ctx.currentTime * (when ? 0 : 1);
    const start = when && when > ctx.currentTime ? when : ctx.currentTime + 0.001;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, start);
    if (detune) osc.detune.value = detune;
    if (toFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), start + dur);
    if (vibrato) { const l = ctx.createOscillator(); l.frequency.value = 5; const lg = ctx.createGain(); lg.gain.value = vibrato * freq; l.connect(lg); lg.connect(osc.frequency); l.start(start); l.stop(start + dur + 0.1); }
    const g = ctx.createGain();
    const rel = release ?? Math.min(dur * 0.6, 0.25);
    const peak = gain;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + Math.min(attack, dur * 0.5));
    g.gain.setValueAtTime(peak, start + Math.max(attack, dur - rel));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    let node = osc;
    if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; node.connect(f); node = f; }
    node.connect(g);
    const out = this._panner(pan, bus || this.sfxBus);
    g.connect(out);
    if (reverb) { const rg = ctx.createGain(); rg.gain.value = reverb * 0.4; g.connect(rg); rg.connect(this.reverb); }
    osc.start(start); osc.stop(start + dur + 0.05);
  }

  _noise({ dur = 0.15, gain = 0.15, type = 'lowpass', freq = 800, toFreq, q = 0.8, pan = 0, when = 0, bus = null, attack = 0.004, reverb = 0 }) {
    const ctx = this.ctx; if (!ctx) return;
    const start = when && when > ctx.currentTime ? when : ctx.currentTime + 0.001;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, start); f.Q.value = q;
    if (toFreq) f.frequency.exponentialRampToValueAtTime(Math.max(30, toFreq), start + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gain, start + Math.min(attack, dur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f); f.connect(g);
    const out = this._panner(pan, bus || this.sfxBus); g.connect(out);
    if (reverb) { const rg = ctx.createGain(); rg.gain.value = reverb * 0.4; g.connect(rg); rg.connect(this.reverb); }
    src.start(start, Math.random() * 1.5, dur + 0.05);
  }

  _drum(when, gain = 0.2) {
    const t = when;
    this._tone({ freq: 92, toFreq: 42, dur: 0.34, type: 'sine', gain, attack: 0.003, release: 0.22, bus: this.musicBus, when: t });
    this._noise({ dur: 0.09, gain: gain * 0.35, type: 'lowpass', freq: 400, when: t, bus: this.musicBus });
  }
  _tick(when, gain = 0.04) { this._noise({ dur: 0.045, gain, type: 'highpass', freq: 5200, when, bus: this.musicBus }); }

  _birdChirp() {
    const base = rand(1700, 3300);
    const n = Math.floor(rand(1, 4));
    const pan = rand(-0.8, 0.8);
    for (let i = 0; i < n; i++) {
      const w = this.ctx.currentTime + i * rand(0.09, 0.16);
      this._tone({ freq: base * rand(0.9, 1.15), toFreq: base * rand(1.2, 1.7), dur: rand(0.07, 0.14), type: 'sine', gain: 0.028, pan, when: w, reverb: 0.5, vibrato: 0.06 });
    }
  }
  _cricket() {
    const w = this.ctx.currentTime, pan = rand(-0.8, 0.8), f = rand(3600, 4800);
    for (let i = 0; i < 4; i++) this._tone({ freq: f, dur: 0.04, type: 'triangle', gain: 0.012, pan, when: w + i * 0.075 });
  }
  _drip() {
    const w = this.ctx.currentTime + rand(0, 0.3), f = rand(900, 1700);
    this._tone({ freq: f, toFreq: f * 0.45, dur: 0.16, type: 'sine', gain: 0.09, pan: rand(-0.7, 0.7), when: w, reverb: 1.2 });
  }

  // ---------- Public SFX ----------
  play(name, opts = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const pan = opts.pan || 0;
    const g = opts.gain ?? 1;
    switch (name) {
      case 'uiClick': this._tone({ freq: 620, toFreq: 760, dur: 0.06, type: 'triangle', gain: 0.06 * g }); break;
      case 'uiHover': this._tone({ freq: 480, dur: 0.035, type: 'sine', gain: 0.022 * g }); break;
      case 'uiOpen': this._tone({ freq: 300, toFreq: 520, dur: 0.14, type: 'triangle', gain: 0.07 * g }); this._noise({ dur: 0.16, gain: 0.035 * g, type: 'bandpass', freq: 1400, toFreq: 2600 }); break;
      case 'uiClose': this._tone({ freq: 480, toFreq: 260, dur: 0.12, type: 'triangle', gain: 0.06 * g }); break;
      case 'uiError': this._tone({ freq: 180, toFreq: 140, dur: 0.16, type: 'square', gain: 0.045 * g, filter: 700 }); break;
      case 'pickup': this._tone({ freq: 760, toFreq: 1140, dur: 0.09, type: 'triangle', gain: 0.075 * g }); this._tone({ freq: 1140, toFreq: 1500, dur: 0.08, type: 'sine', gain: 0.05 * g, when: this.ctx.currentTime + 0.055 }); break;
      case 'gather': this._noise({ dur: 0.14, gain: 0.1 * g, type: 'bandpass', freq: 1900, q: 1.1, pan }); this._tone({ freq: 520, toFreq: 700, dur: 0.07, type: 'sine', gain: 0.04 * g, pan }); break;
      case 'chop': this._noise({ dur: 0.11, gain: 0.22 * g, type: 'bandpass', freq: 780, q: 1.8, pan }); this._tone({ freq: 170, toFreq: 95, dur: 0.14, type: 'triangle', gain: 0.17 * g, pan }); break;
      case 'mine': this._noise({ dur: 0.08, gain: 0.18 * g, type: 'highpass', freq: 2600, pan }); this._tone({ freq: 1300, toFreq: 720, dur: 0.1, type: 'triangle', gain: 0.08 * g, pan }); this._tone({ freq: 220, toFreq: 120, dur: 0.1, type: 'sine', gain: 0.12 * g, pan }); break;
      case 'swing': this._noise({ dur: 0.16, gain: 0.12 * g, type: 'bandpass', freq: 600, toFreq: 1900, q: 1.6, pan }); break;
      case 'hit': this._noise({ dur: 0.09, gain: 0.22 * g, type: 'lowpass', freq: 1500, toFreq: 400, pan }); this._tone({ freq: 140, toFreq: 60, dur: 0.13, type: 'sine', gain: 0.22 * g, pan }); break;
      case 'hitmarker': this._tone({ freq: 1350, toFreq: 1050, dur: 0.045, type: 'square', gain: 0.035 * g, filter: 2200 }); break;
      case 'headshot': this._tone({ freq: 1800, toFreq: 1500, dur: 0.09, type: 'triangle', gain: 0.075 * g }); this._tone({ freq: 2400, dur: 0.07, type: 'sine', gain: 0.045 * g, when: this.ctx.currentTime + 0.04 }); break;
      case 'bow': this._tone({ freq: 170, toFreq: 85, dur: 0.18, type: 'triangle', gain: 0.12 * g, pan }); this._noise({ dur: 0.14, gain: 0.09 * g, type: 'bandpass', freq: 1500, toFreq: 700, pan }); break;
      case 'slingshot': this._tone({ freq: 420, toFreq: 180, dur: 0.1, type: 'triangle', gain: 0.09 * g }); this._noise({ dur: 0.1, gain: 0.07 * g, type: 'bandpass', freq: 1800, pan }); break;
      case 'crossbow': this._tone({ freq: 120, toFreq: 55, dur: 0.14, type: 'square', gain: 0.09 * g, filter: 650, pan }); this._noise({ dur: 0.12, gain: 0.16 * g, type: 'bandpass', freq: 1900, toFreq: 500, pan }); break;
      case 'rifle': this._noise({ dur: 0.28, gain: 0.42 * g, type: 'lowpass', freq: 3200, toFreq: 240, pan, reverb: 0.6 }); this._tone({ freq: 130, toFreq: 42, dur: 0.3, type: 'sine', gain: 0.3 * g, pan }); break;
      case 'explosion': this._noise({ dur: 1.0, gain: 0.5 * g, type: 'lowpass', freq: 900, toFreq: 60, pan, reverb: 0.9 }); this._tone({ freq: 90, toFreq: 28, dur: 0.9, type: 'sine', gain: 0.4 * g, pan }); break;
      case 'eat': for (let i = 0; i < 3; i++) this._noise({ dur: 0.08, gain: 0.08 * g, type: 'bandpass', freq: rand(700, 1200), q: 1.5, when: this.ctx.currentTime + i * 0.11 }); break;
      case 'drink': for (let i = 0; i < 3; i++) this._tone({ freq: rand(300, 420), toFreq: rand(520, 680), dur: 0.09, type: 'sine', gain: 0.07 * g, when: this.ctx.currentTime + i * 0.12 }); break;
      case 'potion': this._tone({ freq: 520, toFreq: 880, dur: 0.3, type: 'sine', gain: 0.07 * g, reverb: 0.5 }); break;
      case 'hurt': this._noise({ dur: 0.16, gain: 0.18 * g, type: 'lowpass', freq: 700, pan }); this._tone({ freq: 190, toFreq: 95, dur: 0.2, type: 'sawtooth', gain: 0.09 * g, filter: 600 }); break;
      case 'death': this._tone({ freq: 220, toFreq: 55, dur: 1.2, type: 'sawtooth', gain: 0.14 * g, filter: 480, reverb: 0.8 }); break;
      case 'jump': this._noise({ dur: 0.12, gain: 0.06 * g, type: 'bandpass', freq: 450, toFreq: 900 }); break;
      case 'land': this._tone({ freq: 110, toFreq: 55, dur: 0.14, type: 'sine', gain: 0.15 * g }); this._noise({ dur: 0.1, gain: 0.07 * g, type: 'lowpass', freq: 500 }); break;
      case 'splash': this._noise({ dur: 0.38, gain: 0.2 * g, type: 'bandpass', freq: 900, toFreq: 2600, q: 0.7, pan }); break;
      case 'swim': this._noise({ dur: 0.3, gain: 0.07 * g, type: 'lowpass', freq: 600, toFreq: 1200, pan }); break;
      case 'place': this._noise({ dur: 0.1, gain: 0.16 * g, type: 'lowpass', freq: 600, pan }); this._tone({ freq: 160, toFreq: 95, dur: 0.14, type: 'triangle', gain: 0.17 * g, pan }); break;
      case 'build': this._noise({ dur: 0.08, gain: 0.12 * g, type: 'bandpass', freq: 1200 }); this._tone({ freq: 340, toFreq: 460, dur: 0.07, type: 'triangle', gain: 0.07 * g }); break;
      case 'demolish': this._noise({ dur: 0.36, gain: 0.24 * g, type: 'lowpass', freq: 800, toFreq: 180, pan }); this._tone({ freq: 120, toFreq: 50, dur: 0.3, type: 'sine', gain: 0.18 * g, pan }); break;
      case 'craft': this._tone({ freq: 330, toFreq: 440, dur: 0.1, type: 'triangle', gain: 0.08 * g }); this._tone({ freq: 440, toFreq: 660, dur: 0.16, type: 'triangle', gain: 0.08 * g, when: this.ctx.currentTime + 0.09 }); break;
      case 'levelUp': [392, 523, 659, 784, 1046].forEach((f, i) => this._tone({ freq: f, dur: 0.55, type: 'triangle', gain: 0.1 * g, when: this.ctx.currentTime + i * 0.1, reverb: 0.7 })); break;
      case 'discover': [330, 494, 659].forEach((f, i) => this._tone({ freq: f, dur: 0.7, type: 'sine', gain: 0.085 * g, when: this.ctx.currentTime + i * 0.13, reverb: 0.9 })); break;
      case 'quest': [440, 554, 659, 880].forEach((f, i) => this._tone({ freq: f, dur: 0.35, type: 'triangle', gain: 0.075 * g, when: this.ctx.currentTime + i * 0.08, reverb: 0.5 })); break;
      case 'journal': this._noise({ dur: 0.22, gain: 0.08 * g, type: 'bandpass', freq: 1600, toFreq: 2800 }); break;
      case 'whistle': this._tone({ freq: 1150, toFreq: 1750, dur: 0.14, type: 'sine', gain: 0.11 * g }); this._tone({ freq: 1500, toFreq: 2000, dur: 0.22, type: 'sine', gain: 0.1 * g, when: this.ctx.currentTime + 0.13 }); break;
      case 'tameFeed': this._tone({ freq: 420, toFreq: 640, dur: 0.18, type: 'sine', gain: 0.08 * g }); break;
      case 'tameSuccess': [392, 494, 587, 784, 988].forEach((f, i) => this._tone({ freq: f, dur: 0.5, type: 'triangle', gain: 0.095 * g, when: this.ctx.currentTime + i * 0.09, reverb: 0.7 })); break;
      case 'eggLay': this._tone({ freq: 260, toFreq: 190, dur: 0.18, type: 'triangle', gain: 0.09 * g }); break;
      case 'hatch': this._noise({ dur: 0.09, gain: 0.1 * g, type: 'highpass', freq: 3000 }); this._tone({ freq: 700, toFreq: 1100, dur: 0.22, type: 'sine', gain: 0.08 * g, when: this.ctx.currentTime + 0.06 }); break;
      case 'chest': this._tone({ freq: 180, toFreq: 240, dur: 0.25, type: 'triangle', gain: 0.1 * g, filter: 800 }); this._noise({ dur: 0.15, gain: 0.05 * g, type: 'bandpass', freq: 1100 }); break;
      case 'equip': this._noise({ dur: 0.09, gain: 0.1 * g, type: 'bandpass', freq: 2200, q: 2 }); this._tone({ freq: 620, dur: 0.06, type: 'triangle', gain: 0.05 * g }); break;
      case 'relic': [523, 659, 784, 1046, 1318].forEach((f, i) => this._tone({ freq: f, dur: 0.8, type: 'sine', gain: 0.085 * g, when: this.ctx.currentTime + i * 0.12, reverb: 1.2 })); break;
      case 'caveEnter': this._tone({ freq: 140, toFreq: 60, dur: 1.0, type: 'sine', gain: 0.14 * g, reverb: 1.2 }); this._noise({ dur: 0.9, gain: 0.08 * g, type: 'lowpass', freq: 300, toFreq: 90 }); break;
      case 'caveExit': this._noise({ dur: 0.8, gain: 0.08 * g, type: 'bandpass', freq: 300, toFreq: 1800 }); break;
      case 'thunder': this._noise({ dur: 2.4, gain: 0.32 * g, type: 'lowpass', freq: 420, toFreq: 65, q: 0.5, reverb: 1.0 }); this._noise({ dur: 0.25, gain: 0.14 * g, type: 'lowpass', freq: 900, toFreq: 180 }); break;
      case 'fire': this._noise({ dur: 0.5, gain: 0.05 * g, type: 'bandpass', freq: rand(600, 1200), q: 0.6, pan }); break;
      case 'sleep': [220, 277, 330, 440].forEach((f, i) => this._tone({ freq: f, dur: 1.6, type: 'sine', gain: 0.06 * g, when: this.ctx.currentTime + i * 0.22, reverb: 0.8 })); break;
      case 'bossRoar': this._bossRoar(pan, g); break;
      case 'heartbeat': this._tone({ freq: 58, toFreq: 42, dur: 0.16, type: 'sine', gain: 0.2 * g }); this._tone({ freq: 52, toFreq: 38, dur: 0.14, type: 'sine', gain: 0.14 * g, when: this.ctx.currentTime + 0.17 }); break;
      default: this._tone({ freq: 500, dur: 0.06, type: 'sine', gain: 0.05 * g });
    }
  }

  footstep(surface = 'grass', vol = 1, sprint = false) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const g = (sprint ? 1.35 : 0.85) * vol;
    const maps = {
      grass: { type: 'bandpass', freq: rand(900, 1400), q: 0.7, gain: 0.055 },
      sand: { type: 'highpass', freq: rand(1600, 2400), q: 0.5, gain: 0.045 },
      rock: { type: 'bandpass', freq: rand(500, 850), q: 1.6, gain: 0.075 },
      snow: { type: 'bandpass', freq: rand(280, 520), q: 0.6, gain: 0.085 },
      mud: { type: 'lowpass', freq: rand(350, 520), q: 0.8, gain: 0.08 },
      wood: { type: 'bandpass', freq: rand(320, 460), q: 2.2, gain: 0.09 },
      water: { type: 'bandpass', freq: rand(700, 1100), q: 0.5, gain: 0.075 },
      cave: { type: 'bandpass', freq: rand(420, 700), q: 1.4, gain: 0.07 },
    };
    const m = maps[surface] || maps.grass;
    this._noise({ dur: surface === 'snow' || surface === 'mud' ? 0.16 : 0.09, gain: m.gain * g, type: m.type, freq: m.freq, q: m.q, attack: 0.008 });
    if (surface === 'wood' || surface === 'rock' || surface === 'cave') this._tone({ freq: surface === 'wood' ? 115 : 90, toFreq: 60, dur: 0.07, type: 'sine', gain: 0.05 * g });
  }

  creatureCall(call, pos, vol = 1) {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    const sp = this.spatial(pos, call.range || 80);
    const v = sp.vol * vol * (call.vol ?? 0.6);
    if (v < 0.015) return;
    const now = this.ctx.currentTime;
    const pattern = call.pattern || [0.25];
    let t = now + 0.01;
    const pitch = call.pitch || 320;
    const type = call.wave || 'sawtooth';
    pattern.forEach((dur, i) => {
      const mul = 1 + (i % 2 ? 0.12 : 0) + (call.sweep ?? 0.1) * (i / Math.max(1, pattern.length - 1));
      const f0 = pitch * mul * rand(0.96, 1.04);
      this._tone({ freq: f0, toFreq: f0 * (call.fall ?? 0.78), dur: dur * rand(0.92, 1.1), type, gain: v * 0.36, attack: 0.03, release: dur * 0.45, pan: sp.pan, when: t, filter: call.filter || 1400, reverb: 0.5, vibrato: 0.035 });
      if (call.growl) this._noise({ dur: dur * 1.05, gain: v * 0.24, type: 'bandpass', freq: pitch * 1.8, toFreq: pitch * 0.7, q: 1.4, pan: sp.pan, when: t, reverb: 0.4 });
      t += dur + 0.04;
    });
  }

  _bossRoar(pan, g) {
    const now = this.ctx.currentTime;
    this._tone({ freq: 85, toFreq: 42, dur: 2.6, type: 'sawtooth', gain: 0.38 * g, attack: 0.12, release: 1.2, pan, filter: 520, reverb: 1.2, vibrato: 0.05 });
    this._tone({ freq: 128, toFreq: 58, dur: 2.2, type: 'sawtooth', gain: 0.22 * g, attack: 0.1, release: 1.0, pan, filter: 780, reverb: 1.2, when: now + 0.05 });
    this._noise({ dur: 2.8, gain: 0.3 * g, type: 'lowpass', freq: 520, toFreq: 110, q: 0.7, pan, reverb: 1.0 });
    this._noise({ dur: 0.5, gain: 0.18 * g, type: 'bandpass', freq: 260, toFreq: 140, q: 1.5, pan, when: now + 0.2 });
  }
}
