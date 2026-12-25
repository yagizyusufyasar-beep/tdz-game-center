// Fully procedural Web Audio soundscape: engine, turbo, tyres, wind, rain, thunder, splashes, impacts, UI.
import { clamp, lerp, damp } from './MathUtils.js';

const ENGINE_PROFILES = {
  diesel4: { octave: 2.0, waveA: 'sawtooth', waveB: 'square', mixB: 0.45, sub: 0.35, cutoffBase: 260, cutoffRange: 1700, gain: 0.17, idleLope: 0.05 },
  petrolV8: { octave: 2.0, waveA: 'sawtooth', waveB: 'sawtooth', mixB: 0.55, sub: 0.5, cutoffBase: 310, cutoffRange: 2400, gain: 0.19, idleLope: 0.03 },
  dieselHeavy: { octave: 1.0, waveA: 'square', waveB: 'sawtooth', mixB: 0.5, sub: 0.55, cutoffBase: 180, cutoffRange: 1250, gain: 0.24, idleLope: 0.07 },
  petrolV6: { octave: 3.0, waveA: 'sawtooth', waveB: 'square', mixB: 0.35, sub: 0.28, cutoffBase: 360, cutoffRange: 2500, gain: 0.15, idleLope: 0.04 },
  turboV6: { octave: 3.0, waveA: 'sawtooth', waveB: 'sawtooth', mixB: 0.42, sub: 0.25, cutoffBase: 420, cutoffRange: 3200, gain: 0.16, idleLope: 0.03 },
  twinHigh: { octave: 4.0, waveA: 'sawtooth', waveB: 'square', mixB: 0.3, sub: 0.2, cutoffBase: 520, cutoffRange: 3400, gain: 0.13, idleLope: 0.05 },
  dieselMil: { octave: 1.0, waveA: 'square', waveB: 'sawtooth', mixB: 0.6, sub: 0.6, cutoffBase: 170, cutoffRange: 1150, gain: 0.25, idleLope: 0.08 },
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.ready = false;
    this.masterVolume = 0.8;
    this.muted = false;
    this.profile = ENGINE_PROFILES.diesel4;
    this.engineTone = 'diesel4';
    this.turbo = 0.3;
    this.smooth = { rpm: 0, speed: 0, load: 0, slip: 0 };
    this.winch = { active: false, speed: 0, tension: 0 };
  }

  init() {
    if (this.ready) { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.masterVolume;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 22; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
      this.master.connect(comp); comp.connect(ctx.destination);

      // 2-second noise buffer.
      const sr = ctx.sampleRate;
      const buf = ctx.createBuffer(1, sr * 2, sr);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.22;
      }
      this.noiseBuffer = buf;

      // Engine: 3 oscillators + noise through lowpass and waveshaper.
      this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
      this.engFilter = ctx.createBiquadFilter(); this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 450; this.engFilter.Q.value = 1.5;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 1.7); }
      shaper.curve = curve;
      this.engFilter.connect(shaper); shaper.connect(this.engGain); this.engGain.connect(this.master);
      this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
      this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
      this.oscSub = ctx.createOscillator(); this.oscSub.type = 'triangle';
      this.gainA = ctx.createGain(); this.gainA.gain.value = 0.5;
      this.gainB = ctx.createGain(); this.gainB.gain.value = 0.22;
      this.gainSub = ctx.createGain(); this.gainSub.gain.value = 0.115;
      this.oscA.connect(this.gainA); this.oscB.connect(this.gainB); this.oscSub.connect(this.gainSub);
      this.gainA.connect(this.engFilter); this.gainB.connect(this.engFilter); this.gainSub.connect(this.engFilter);
      // Engine noise/induction.
      this.engNoise = ctx.createBufferSource(); this.engNoise.buffer = buf; this.engNoise.loop = true;
      this.engNoiseFilter = ctx.createBiquadFilter(); this.engNoiseFilter.type = 'bandpass'; this.engNoiseFilter.frequency.value = 220; this.engNoiseFilter.Q.value = 0.8;
      this.engNoiseGain = ctx.createGain(); this.engNoiseGain.gain.value = 0.0;
      this.engNoise.connect(this.engNoiseFilter); this.engNoiseFilter.connect(this.engNoiseGain); this.engNoiseGain.connect(this.engGain);
      this.oscA.start(); this.oscB.start(); this.oscSub.start(); this.engNoise.start();

      // Turbo whistle.
      this.turboOsc = ctx.createOscillator(); this.turboOsc.type = 'sine';
      this.turboGain = ctx.createGain(); this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain); this.turboGain.connect(this.master); this.turboOsc.start();

      // Tyre / rolling noise.
      this.tireNoise = ctx.createBufferSource(); this.tireNoise.buffer = buf; this.tireNoise.loop = true;
      this.tireFilter = ctx.createBiquadFilter(); this.tireFilter.type = 'bandpass'; this.tireFilter.frequency.value = 420; this.tireFilter.Q.value = 0.7;
      this.tireGain = ctx.createGain(); this.tireGain.gain.value = 0;
      this.tireNoise.connect(this.tireFilter); this.tireFilter.connect(this.tireGain); this.tireGain.connect(this.master); this.tireNoise.start();

      // Wind.
      this.windNoise = ctx.createBufferSource(); this.windNoise.buffer = buf; this.windNoise.loop = true;
      this.windNoise.playbackRate.value = 0.8;
      this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 380; this.windFilter.Q.value = 0.6;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      this.windNoise.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master); this.windNoise.start();

      // Rain.
      this.rainNoise = ctx.createBufferSource(); this.rainNoise.buffer = buf; this.rainNoise.loop = true; this.rainNoise.playbackRate.value = 1.4;
      this.rainFilter = ctx.createBiquadFilter(); this.rainFilter.type = 'highpass'; this.rainFilter.frequency.value = 1300; this.rainFilter.Q.value = 0.4;
      this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
      this.rainNoise.connect(this.rainFilter); this.rainFilter.connect(this.rainGain); this.rainGain.connect(this.master); this.rainNoise.start();

      // Winch motor.
      this.winchOsc = ctx.createOscillator(); this.winchOsc.type = 'sawtooth'; this.winchOsc.frequency.value = 95;
      this.winchFilter = ctx.createBiquadFilter(); this.winchFilter.type = 'lowpass'; this.winchFilter.frequency.value = 900;
      this.winchGain = ctx.createGain(); this.winchGain.gain.value = 0;
      this.winchNoise = ctx.createBufferSource(); this.winchNoise.buffer = buf; this.winchNoise.loop = true; this.winchNoise.playbackRate.value = 0.6;
      this.winchNoiseGain = ctx.createGain(); this.winchNoiseGain.gain.value = 0;
      this.winchOsc.connect(this.winchFilter); this.winchFilter.connect(this.winchGain); this.winchGain.connect(this.master);
      this.winchNoise.connect(this.winchFilter); this.winchNoise.connect(this.winchNoiseGain); this.winchNoiseGain.connect(this.master);
      this.winchOsc.start(); this.winchNoise.start();

      this.ready = true;
    } catch (e) {
      console.warn('Audio init failed', e);
    }
  }

  setVolume(v) {
    this.masterVolume = clamp(v, 0, 1);
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.05);
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.masterVolume, this.ctx.currentTime, 0.05);
  }

  setVehicle(def) {
    const tone = def.engine.tone || 'diesel4';
    this.engineTone = tone;
    this.profile = ENGINE_PROFILES[tone] || ENGINE_PROFILES.diesel4;
    this.turbo = def.engine.turbo || 0;
    if (!this.ready) return;
    const p = this.profile;
    this.oscA.type = p.waveA; this.oscB.type = p.waveB;
    this.gainA.gain.value = 0.5; this.gainB.gain.value = p.mixB * 0.5; this.gainSub.gain.value = p.sub * 0.33;
  }

  updateVehicle(dt, tel, surface, redline = 5500, cylinder = 4) {
    if (!this.ready) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const p = this.profile;
    const rpm = tel.rpm || 0, red = Math.max(1000, redline);
    const rpmNorm = clamp(rpm / red, 0, 1.15);
    const engOn = tel.engineOn && tel.cranking <= 0;
    const cranking = tel.cranking > 0;
    // Firing frequency (octave-shifted for audibility).
    const f0 = clamp((rpm / 60) * (cylinder / 2) * 0.5 * p.octave, 14, 360);
    const lope = cranking ? Math.sin(now * 22) * 5 : 0;
    this.oscA.frequency.setTargetAtTime(f0 + lope, now, 0.035);
    this.oscB.frequency.setTargetAtTime(f0 * 2.01 + lope, now, 0.035);
    this.oscSub.frequency.setTargetAtTime(f0 * 0.5 + lope * 0.4, now, 0.05);
    const load = tel.throttle || 0;
    let cutoff = p.cutoffBase + p.cutoffRange * rpmNorm + load * 700;
    if (cranking) cutoff = 220;
    this.engFilter.frequency.setTargetAtTime(cutoff, now, 0.04);
    // Master engine gain.
    let eg = 0;
    if (engOn) eg = p.gain * (0.55 + 0.5 * load + 0.22 * rpmNorm);
    else if (cranking) eg = 0.06 * (0.7 + 0.3 * Math.abs(Math.sin(now * 26)));
    this.engGain.gain.setTargetAtTime(eg, now, 0.05);
    this.engNoiseGain.gain.setTargetAtTime(engOn ? (0.035 + 0.09 * load + 0.04 * rpmNorm) : 0, now, 0.06);
    this.engNoiseFilter.frequency.setTargetAtTime(170 + rpmNorm * 700, now, 0.07);
    // Turbo whistle rises with boost/load.
    const boost = engOn ? this.turbo * load * clamp((rpm - red * 0.22) / (red * 0.6), 0, 1) : 0;
    this.turboOsc.frequency.setTargetAtTime(1100 + 4300 * rpmNorm + boost * 900, now, 0.08);
    this.turboGain.gain.setTargetAtTime(engOn ? boost * 0.085 : 0, now, 0.09);

    // Tyres / rolling.
    const speed = tel.speedKmh || 0;
    const sf = clamp(speed / 120, 0, 1.2);
    let tFreq = 420, tGain = 0, tQ = 0.7, tType = 'bandpass';
    const fam = surface ? surface.family : 'asphalt';
    if (fam === 'mud' || fam === 'swamp') { tFreq = 190; tQ = 0.9; tGain = 0.11; tType = 'lowpass'; }
    else if (fam === 'sand') { tFreq = 480; tQ = 0.6; tGain = 0.065; }
    else if (fam === 'snow') { tFreq = 1250; tQ = 0.5; tGain = 0.06; }
    else if (fam === 'gravel' || fam === 'dirt' || fam === 'rock') { tFreq = 720 + sf * 500; tQ = 0.6; tGain = 0.085; }
    else if (fam === 'grass' || fam === 'forest') { tFreq = 520; tQ = 0.5; tGain = 0.045; }
    else { tFreq = 330 + sf * 300; tQ = 0.7; tGain = 0.05; }
    const slip = tel.slip || 0;
    if (slip > 0.28) { tGain += clamp((slip - 0.25) * 0.16, 0, 0.14); tFreq += (fam === 'asphalt' || fam === 'gravel') ? slip * 300 : 0; }
    if (surface && surface.wetness > 0.3) { tGain += 0.025; tFreq += 260 * surface.wetness; }
    this.tireFilter.type = tType; this.tireFilter.Q.setTargetAtTime(tQ, now, 0.1);
    this.tireFilter.frequency.setTargetAtTime(tFreq, now, 0.08);
    this.tireGain.gain.setTargetAtTime(speed > 0.6 ? tGain * clamp(speed / 35, 0.15, 1.0) : 0, now, 0.08);

    // Winch motor.
    const w = this.winch;
    const wg = w.active ? 0.05 + 0.06 * w.speed + 0.035 * w.tension : 0;
    this.winchGain.gain.setTargetAtTime(wg, now, 0.06);
    this.winchNoiseGain.gain.setTargetAtTime(w.active ? 0.02 + 0.04 * w.speed : 0, now, 0.06);
    this.winchOsc.frequency.setTargetAtTime(72 + w.speed * 55 + w.tension * 60, now, 0.08);
    this.winchFilter.frequency.setTargetAtTime(500 + w.tension * 900, now, 0.1);
  }

  updateEnvironment(dt, env, speedKmh, inVehicle = true) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const windBase = env ? env.wind : 0.2;
    const sf = clamp(speedKmh / 110, 0, 1.3);
    const wg = clamp(0.035 + windBase * 0.09 + sf * sf * 0.24, 0.02, 0.45);
    this.windGain.gain.setTargetAtTime(inVehicle ? wg : wg * 0.7, now, 0.15);
    this.windFilter.frequency.setTargetAtTime(280 + windBase * 380 + sf * 900, now, 0.2);
    const rain = env ? env.rain : 0;
    this.rainGain.gain.setTargetAtTime(clamp(rain * 0.16, 0, 0.25), now, 0.25);
  }

  setWinch(active, speed = 0, tension = 0) {
    this.winch.active = active; this.winch.speed = speed; this.winch.tension = tensorClamp(tension);
  }

  /** One-shot synthesized sound effects. */
  playEvent(type, opts = {}) {
    if (!this.ready) return;
    const ctx = this.ctx, now = ctx.currentTime;
    const noiseBurst = (dur, filterType, freq, gainPeak, freqEnd = null, q = 0.8, rate = 1) => {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer; src.loop = true; src.playbackRate.value = rate;
      const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.setValueAtTime(freq, now); f.Q.value = q;
      if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(f); f.connect(g); g.connect(this.master); src.start(now); src.stop(now + dur + 0.05);
    };
    const tone = (freq, freqEnd, dur, gainPeak, wave = 'sine', delay = 0) => {
      const t0 = now + delay;
      const o = ctx.createOscillator(); o.type = wave; o.frequency.setValueAtTime(freq, t0);
      if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05);
    };
    switch (type) {
      case 'landing': {
        const s = clamp(opts.strength || 1, 0.3, 6);
        tone(86, 38, 0.22, 0.18 * s, 'sine');
        noiseBurst(0.16, 'lowpass', 340, 0.12 * s, 110, 0.6);
        break;
      }
      case 'impact':
      case 'collision': {
        const s = clamp(opts.strength || 2, 0.5, 8);
        tone(70, 32, 0.32, 0.24 * Math.min(2.5, s * 0.6), 'sine');
        noiseBurst(0.28, 'bandpass', 900 + (opts.strength || 2) * 140, 0.22 * Math.min(3, s * 0.7), 180, 0.7, 0.8);
        noiseBurst(0.12, 'highpass', 2600, 0.09 * Math.min(2, s), 2200, 0.5, 1.2);
        break;
      }
      case 'water_splash': {
        const s = clamp((opts.speed || 5) / 10, 0.2, 1.5);
        noiseBurst(0.5, 'bandpass', 1500, 0.16 * s, 520, 0.5, 1.1);
        noiseBurst(0.3, 'highpass', 3200, 0.06 * s, 1800, 0.5, 1.4);
        break;
      }
      case 'mud_splash': noiseBurst(0.35, 'lowpass', 420, 0.12, 140, 1.0, 0.7); break;
      case 'shift': {
        tone(140, 90, 0.08, 0.08, 'triangle');
        noiseBurst(0.06, 'highpass', 2600, 0.04);
        if (this.turbo > 0.4) noiseBurst(0.28, 'bandpass', 3400, 0.06, 1200, 1.2, 1.6);
        break;
      }
      case 'cranking': {
        const t = now;
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(64, t); o.frequency.linearRampToValueAtTime(92, t + 0.55);
        const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.065, t + 0.04); g.gain.setValueAtTime(0.06, t + 0.52); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.64);
        const lfo = ctx.createOscillator(); lfo.frequency.value = 18; const lg = ctx.createGain(); lg.gain.value = 10; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + 0.7);
        o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.7);
        noiseBurst(0.6, 'bandpass', 2400, 0.045, 1800, 1.0, 1.2);
        break;
      }
      case 'engine_start': tone(90, 120, 0.45, 0.14, 'sawtooth'); noiseBurst(0.35, 'bandpass', 280, 0.08, 500, 0.8, 0.8); break;
      case 'engine_stop': tone(110, 40, 0.4, 0.12, 'sawtooth'); break;
      case 'start_fail': tone(150, 100, 0.16, 0.08, 'square'); break;
      case 'tire_burst': noiseBurst(0.35, 'bandpass', 900, 0.25, 220, 1.2, 0.8); tone(120, 50, 0.2, 0.14, 'sine'); break;
      case 'tire_damage': noiseBurst(0.1, 'bandpass', 1200, 0.05, 500, 1.0, 1.0); break;
      case 'damage': tone(220, 140, 0.14, 0.05, 'square'); noiseBurst(0.12, 'bandpass', 1600, 0.06, 600, 0.8, 1.0); break;
      case 'hydrolock': noiseBurst(0.8, 'lowpass', 1400, 0.2, 160, 0.8, 0.6); tone(80, 30, 0.5, 0.16, 'sawtooth'); break;
      case 'winch_clank': tone(340, 190, 0.12, 0.055, 'square'); noiseBurst(0.09, 'highpass', 2400, 0.05); break;
      case 'winch_attach': tone(220, 300, 0.1, 0.06, 'triangle'); noiseBurst(0.1, 'bandpass', 1900, 0.04, 900, 1.0); break;
      case 'winch_detach': tone(300, 170, 0.12, 0.05, 'triangle'); break;
      case 'spare_used': tone(180, 240, 0.14, 0.08, 'triangle'); noiseBurst(0.2, 'bandpass', 700, 0.06, 300, 0.8); break;
      case 'special': tone(260, 330, 0.1, 0.045, 'square'); tone(330, 420, 0.1, 0.04, 'square', 0.08); break;
      case 'ui_click': tone(640, 760, 0.05, 0.035, 'triangle'); break;
      case 'ui_back': tone(420, 300, 0.06, 0.03, 'triangle'); break;
      case 'ui_buy': tone(520, 780, 0.09, 0.05, 'triangle'); tone(780, 1040, 0.12, 0.045, 'triangle', 0.08); break;
      case 'discovery': tone(523, 523, 0.18, 0.055, 'sine'); tone(659, 659, 0.2, 0.055, 'sine', 0.11); tone(784, 784, 0.32, 0.06, 'sine', 0.22); break;
      case 'mission_complete': {
        const notes = [523, 659, 784, 1047];
        notes.forEach((f, i) => tone(f, f, i === 3 ? 0.55 : 0.25, 0.065, 'triangle', i * 0.13));
        noiseBurst(0.25, 'highpass', 5000, 0.025, 4500, 0.5, 1.3);
        break;
      }
      case 'checkpoint': tone(660, 880, 0.11, 0.055, 'sine'); break;
      case 'fail': tone(300, 190, 0.3, 0.06, 'triangle'); tone(190, 150, 0.35, 0.055, 'triangle', 0.18); break;
      case 'thunder': break;
      default: break;
    }
  }

  thunder(delay = 0.5, strength = 0.8) {
    if (!this.ready) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const dur = 2.8 + Math.random() * 1.8;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer; src.loop = true; src.playbackRate.value = 0.45;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, t0); f.frequency.exponentialRampToValueAtTime(65, t0 + dur); f.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.45 * strength, t0 + 0.06);
    g.gain.exponentialRampToValueAtTime(0.22 * strength, t0 + 0.5);
    g.gain.exponentialRampToValueAtTime(0.32 * strength, t0 + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t0); src.stop(t0 + dur + 0.1);
    // Low rumble layer.
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(52, t0); o.frequency.exponentialRampToValueAtTime(28, t0 + dur);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.0001, t0); og.gain.exponentialRampToValueAtTime(0.14 * strength, t0 + 0.15); og.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(og); og.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
}

function tensorClamp(v) { return clamp(v, 0, 1); }
