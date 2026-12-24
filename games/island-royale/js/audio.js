/* ==========================================================================
   ISLAND ROYALE — PROCEDURAL AUDIO ENGINE (Web Audio API, zero assets)
   ========================================================================== */
(function () {
  'use strict';
  const IR = window.IR;

  const GUN_PROFILES = {
    'Pistol':       { dur: 0.16, body: 950, crack: 2600, thump: 150, gain: 0.34, thumpGain: 0.24 },
    'SMG':          { dur: 0.13, body: 1150, crack: 3000, thump: 170, gain: 0.30, thumpGain: 0.18 },
    'Assault Rifle':{ dur: 0.19, body: 820, crack: 2400, thump: 125, gain: 0.40, thumpGain: 0.30 },
    'Shotgun':      { dur: 0.36, body: 520, crack: 1900, thump: 80,  gain: 0.58, thumpGain: 0.48 },
    'DMR':          { dur: 0.23, body: 860, crack: 2300, thump: 115, gain: 0.44, thumpGain: 0.32 },
    'Sniper Rifle': { dur: 0.52, body: 430, crack: 1700, thump: 62,  gain: 0.68, thumpGain: 0.58 },
    'LMG':          { dur: 0.20, body: 760, crack: 2200, thump: 110, gain: 0.42, thumpGain: 0.32 }
  };

  class AudioManager {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.comp = null;
      this.volume = 0.7;
      this.noiseBuf = null;
      this.engine = null;
      this.wind = null;
      this.plane = null;
      this.started = false;
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return;
      }
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      try {
        this.ctx = new Ctx();
        this.comp = this.ctx.createDynamicsCompressor();
        this.comp.threshold.value = -14;
        this.comp.knee.value = 22;
        this.comp.ratio.value = 6;
        this.comp.attack.value = 0.003;
        this.comp.release.value = 0.2;
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.comp);
        this.comp.connect(this.ctx.destination);
        this._makeNoise();
      } catch (e) {
        console.warn('Audio unavailable', e);
        this.ctx = null;
      }
    }

    setVolume(v) {
      this.volume = IR.clamp(v, 0, 1);
      if (this.master) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }

    _makeNoise() {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }

    _out(pan) {
      if (!pan) return this.master;
      if (this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = IR.clamp(pan, -1, 1);
        p.connect(this.master);
        return p;
      }
      return this.master;
    }

    _noise(dur, opts) {
      if (!this.ctx) return;
      const o = opts || {};
      const t0 = this.ctx.currentTime + (o.when || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const flt = this.ctx.createBiquadFilter();
      flt.type = o.type || 'lowpass';
      flt.frequency.setValueAtTime(o.freq || 1000, t0);
      if (o.freqEnd) flt.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t0 + dur);
      flt.Q.value = o.q || 0.7;
      const g = this.ctx.createGain();
      const peak = o.gain === undefined ? 0.3 : o.gain;
      const att = o.attack || 0.002;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(this._out(o.pan));
      src.start(t0, Math.random() * 1.2, dur + 0.12);
      src.stop(t0 + dur + 0.05);
    }

    _tone(freq, dur, opts) {
      if (!this.ctx) return;
      const o = opts || {};
      const t0 = this.ctx.currentTime + (o.when || 0);
      const osc = this.ctx.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t0 + dur);
      const g = this.ctx.createGain();
      const peak = o.gain === undefined ? 0.2 : o.gain;
      const att = o.attack || 0.004;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + att);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(this._out(o.pan));
      osc.start(t0); osc.stop(t0 + dur + 0.05);
    }

    /* -------------------------------------------------------- WEAPONS */
    playGun(cat, opts) {
      if (!this.ctx) return;
      const o = opts || {};
      const p = GUN_PROFILES[cat] || GUN_PROFILES['Assault Rifle'];
      const vol = (o.volume === undefined ? 1 : o.volume) * (o.muffled ? 0.45 : 1);
      const pan = o.pan || 0;
      if (vol <= 0.01) return;
      // body / muzzle blast
      this._noise(p.dur * 1.6, { type: 'lowpass', freq: p.body * 1.8, freqEnd: p.body * 0.35, gain: p.gain * vol, pan, attack: 0.002 });
      // crack
      this._noise(p.dur, { type: 'bandpass', freq: p.crack, freqEnd: p.crack * 0.45, q: 0.7, gain: p.gain * 0.62 * vol, pan, attack: 0.001 });
      // low thump
      this._tone(p.thump, p.dur * 1.25, { type: 'sine', freqEnd: p.thump * 0.38, gain: p.thumpGain * vol, pan, attack: 0.003 });
      // mechanical click
      this._noise(0.035, { type: 'highpass', freq: 3800, gain: 0.05 * vol, pan, attack: 0.001, when: 0.015 });
      if (o.tail) {
        this._noise(0.85, { type: 'lowpass', freq: 420, freqEnd: 130, gain: 0.11 * vol, pan, attack: 0.04, when: 0.03 });
      }
    }
    playDryFire() {
      if (!this.ctx) return;
      this._noise(0.035, { type: 'highpass', freq: 2500, gain: 0.12, attack: 0.001 });
      this._tone(900, 0.03, { type: 'square', gain: 0.04 });
    }
    playReload(dur) {
      if (!this.ctx) return;
      this._noise(0.05, { type: 'bandpass', freq: 2600, q: 2, gain: 0.12, attack: 0.001 });
      this._noise(0.06, { type: 'bandpass', freq: 1900, q: 2, gain: 0.13, attack: 0.001, when: Math.max(0.12, dur * 0.36) });
      this._noise(0.045, { type: 'bandpass', freq: 3300, q: 2.5, gain: 0.14, attack: 0.001, when: Math.max(0.15, dur * 0.74) });
      this._noise(0.06, { type: 'bandpass', freq: 2800, q: 2, gain: 0.15, attack: 0.001, when: Math.max(0.17, dur * 0.94) });
    }
    playEquip() {
      if (!this.ctx) return;
      this._noise(0.06, { type: 'bandpass', freq: 2000, q: 1.5, gain: 0.1, attack: 0.001 });
      this._tone(320, 0.05, { type: 'triangle', freqEnd: 190, gain: 0.06, when: 0.03 });
    }
    playSwitch() {
      if (!this.ctx) return;
      this._noise(0.07, { type: 'bandpass', freq: 2800, q: 1.5, gain: 0.09, attack: 0.001 });
      this._noise(0.04, { type: 'bandpass', freq: 1700, q: 2, gain: 0.11, attack: 0.001, when: 0.16 });
    }
    playHitmarker(head, kill) {
      if (!this.ctx) return;
      if (kill) {
        this._tone(880, 0.09, { type: 'square', gain: 0.09 });
        this._tone(1320, 0.13, { type: 'triangle', gain: 0.1, when: 0.05 });
      } else if (head) {
        this._tone(1450, 0.07, { type: 'triangle', gain: 0.11 });
        this._tone(1900, 0.06, { type: 'sine', gain: 0.06, when: 0.02 });
      } else {
        this._tone(980, 0.045, { type: 'triangle', gain: 0.09 });
      }
    }
    playFlesh() { if (this.ctx) this._noise(0.07, { type: 'lowpass', freq: 520, gain: 0.22, attack: 0.001 }); }
    playImpact() { if (this.ctx) this._noise(0.06, { type: 'bandpass', freq: 1500, q: 0.8, gain: 0.09, attack: 0.001 }); }
    playHurt() {
      if (!this.ctx) return;
      this._noise(0.18, { type: 'lowpass', freq: 520, freqEnd: 160, gain: 0.32, attack: 0.002 });
      this._tone(110, 0.2, { type: 'sine', freqEnd: 55, gain: 0.28 });
    }
    playArmorBreak() {
      if (!this.ctx) return;
      this._noise(0.16, { type: 'highpass', freq: 1800, gain: 0.14, attack: 0.001 });
      this._tone(240, 0.18, { type: 'sawtooth', freqEnd: 80, gain: 0.08 });
    }

    /* -------------------------------------------------------- LOOT & HEALING */
    playPickup(rarity) {
      if (!this.ctx) return;
      const base = { 1: 520, 2: 620, 3: 700, 4: 820, 5: 920 }[rarity] || 560;
      this._tone(base, 0.09, { type: 'triangle', gain: 0.12 });
      this._tone(base * 1.5, 0.12, { type: 'triangle', gain: 0.11, when: 0.06 });
      if (rarity >= 3) this._tone(base * 2, 0.16, { type: 'sine', gain: 0.08, when: 0.12 });
    }
    playHealStart() {
      if (!this.ctx) return;
      this._noise(0.22, { type: 'bandpass', freq: 1800, q: 0.8, gain: 0.09, attack: 0.03 });
      this._tone(420, 0.12, { type: 'sine', gain: 0.06 });
    }
    playHealDone() {
      if (!this.ctx) return;
      this._tone(660, 0.13, { type: 'sine', gain: 0.13 });
      this._tone(880, 0.18, { type: 'sine', gain: 0.12, when: 0.1 });
    }
    playBoostDone() {
      if (!this.ctx) return;
      this._tone(520, 0.12, { type: 'triangle', gain: 0.1 });
      this._tone(780, 0.14, { type: 'triangle', gain: 0.1, when: 0.08 });
      this._tone(1040, 0.18, { type: 'sine', gain: 0.08, when: 0.16 });
    }

    /* -------------------------------------------------------- UI & WORLD */
    playClick() { if (this.ctx) this._tone(640, 0.035, { type: 'triangle', gain: 0.08 }); }
    playStep(running) {
      if (!this.ctx) return;
      this._noise(running ? 0.09 : 0.07, { type: 'lowpass', freq: running ? 480 : 360, gain: running ? 0.075 : 0.045, attack: 0.006 });
    }
    playZoneWarn() {
      if (!this.ctx) return;
      this._tone(440, 0.18, { type: 'sawtooth', gain: 0.08, attack: 0.01 });
      this._tone(440, 0.18, { type: 'sawtooth', gain: 0.08, attack: 0.01, when: 0.26 });
    }
    playZoneTick() {
      if (!this.ctx) return;
      this._tone(330, 0.12, { type: 'sine', gain: 0.08, attack: 0.01 });
      this._tone(392, 0.16, { type: 'sine', gain: 0.08, attack: 0.01, when: 0.16 });
    }
    playAirdrop() {
      if (!this.ctx) return;
      this._tone(180, 0.6, { type: 'sawtooth', freqEnd: 140, gain: 0.08, attack: 0.1 });
      this._tone(180, 0.6, { type: 'sawtooth', freqEnd: 140, gain: 0.06, attack: 0.1, when: 0.8 });
      this._tone(180, 0.9, { type: 'sawtooth', freqEnd: 120, gain: 0.05, attack: 0.1, when: 1.6 });
    }
    playCrateOpen() {
      if (!this.ctx) return;
      this._noise(0.35, { type: 'bandpass', freq: 700, q: 1.2, gain: 0.2, attack: 0.02 });
      this._tone(330, 0.22, { type: 'triangle', gain: 0.11, when: 0.1 });
      this._tone(494, 0.3, { type: 'triangle', gain: 0.11, when: 0.22 });
    }
    playVehicleHit(strength) {
      if (!this.ctx) return;
      this._noise(0.14, { type: 'lowpass', freq: 360, gain: 0.18 * Math.min(1, strength), attack: 0.002 });
      this._tone(85, 0.16, { type: 'square', freqEnd: 45, gain: 0.08 * Math.min(1, strength) });
    }
    playKill() {
      if (!this.ctx) return;
      this._tone(196, 0.22, { type: 'triangle', gain: 0.12 });
      this._tone(261, 0.26, { type: 'triangle', gain: 0.11, when: 0.08 });
      this._tone(392, 0.3, { type: 'triangle', gain: 0.08, when: 0.16 });
    }

    /* -------------------------------------------------------- LOOPS */
    startEngine() {
      if (!this.ctx || this.engine) return;
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const flt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth'; osc2.type = 'square';
      osc.frequency.value = 48; osc2.frequency.value = 24;
      flt.type = 'lowpass'; flt.frequency.value = 260; flt.Q.value = 1.2;
      const g2 = this.ctx.createGain(); g2.gain.value = 0.35;
      g.gain.value = 0.0001;
      osc.connect(flt); osc2.connect(g2); g2.connect(flt); flt.connect(g); g.connect(this.master);
      osc.start(); osc2.start();
      g.gain.setTargetAtTime(0.09, this.ctx.currentTime, 0.1);
      this.engine = { osc, osc2, flt, g };
    }
    updateEngine(speed, throttle) {
      if (!this.ctx || !this.engine) return;
      const t = this.ctx.currentTime;
      const s = Math.abs(speed);
      const f = 42 + s * 3.2 + Math.abs(throttle) * 16;
      this.engine.osc.frequency.setTargetAtTime(f, t, 0.06);
      this.engine.osc2.frequency.setTargetAtTime(f * 0.5, t, 0.06);
      this.engine.flt.frequency.setTargetAtTime(200 + s * 14 + Math.abs(throttle) * 180, t, 0.08);
      this.engine.g.gain.setTargetAtTime(0.055 + Math.abs(throttle) * 0.055 + s * 0.0015, t, 0.08);
    }
    stopEngine() {
      if (!this.ctx || !this.engine) return;
      const e = this.engine; this.engine = null;
      const t = this.ctx.currentTime;
      e.g.gain.setTargetAtTime(0.0001, t, 0.08);
      setTimeout(() => { try { e.osc.stop(); e.osc2.stop(); } catch (err) {} }, 400);
    }

    startWind() {
      if (!this.ctx || this.wind) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass'; flt.frequency.value = 520; flt.Q.value = 0.55;
      const g = this.ctx.createGain(); g.gain.value = 0.0001;
      src.connect(flt); flt.connect(g); g.connect(this.master);
      src.start();
      this.wind = { src, flt, g };
    }
    updateWind(intensity) {
      if (!this.ctx || !this.wind) return;
      const t = this.ctx.currentTime;
      const i = IR.clamp(intensity, 0, 1);
      this.wind.g.gain.setTargetAtTime(0.02 + i * 0.26, t, 0.12);
      this.wind.flt.frequency.setTargetAtTime(340 + i * 560, t, 0.15);
    }
    stopWind() {
      if (!this.ctx || !this.wind) return;
      const w = this.wind; this.wind = null;
      const t = this.ctx.currentTime;
      w.g.gain.setTargetAtTime(0.0001, t, 0.12);
      setTimeout(() => { try { w.src.stop(); } catch (err) {} }, 600);
    }

    startPlane() {
      if (!this.ctx || this.plane) return;
      const o1 = this.ctx.createOscillator(), o2 = this.ctx.createOscillator();
      const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
      const g = this.ctx.createGain(); g.gain.value = 0.0001;
      const ng = this.ctx.createGain(); ng.gain.value = 0.14;
      o1.type = 'sawtooth'; o1.frequency.value = 62; o2.type = 'square'; o2.frequency.value = 93;
      o1.connect(lp); o2.connect(lp); src.connect(ng); ng.connect(lp); lp.connect(g); g.connect(this.master);
      o1.start(); o2.start(); src.start();
      g.gain.setTargetAtTime(0.085, this.ctx.currentTime, 0.4);
      this.plane = { o1, o2, src, lp, g };
    }
    stopPlane() {
      if (!this.ctx || !this.plane) return;
      const p = this.plane; this.plane = null;
      p.g.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.35);
      setTimeout(() => { try { p.o1.stop(); p.o2.stop(); p.src.stop(); } catch (err) {} }, 1400);
    }

    /* -------------------------------------------------------- STINGERS */
    playVictory() {
      if (!this.ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
      notes.forEach((n, i) => {
        this._tone(n, 0.55, { type: 'triangle', gain: 0.13, when: i * 0.14, attack: 0.01 });
        this._tone(n / 2, 0.6, { type: 'sine', gain: 0.09, when: i * 0.14, attack: 0.01 });
      });
      this._tone(523.25, 1.8, { type: 'sine', gain: 0.1, when: 0.9, attack: 0.2 });
      this._tone(659.25, 1.8, { type: 'sine', gain: 0.08, when: 0.9, attack: 0.2 });
      this._tone(783.99, 1.8, { type: 'sine', gain: 0.08, when: 0.9, attack: 0.2 });
    }
    playDefeat() {
      if (!this.ctx) return;
      const notes = [392, 349.23, 311.13, 233.08];
      notes.forEach((n, i) => {
        this._tone(n, 0.7, { type: 'triangle', gain: 0.11, when: i * 0.23, attack: 0.015 });
        this._tone(n / 2, 0.8, { type: 'sine', gain: 0.08, when: i * 0.23, attack: 0.02 });
      });
    }
  }

  IR.audio = new AudioManager();
})();
