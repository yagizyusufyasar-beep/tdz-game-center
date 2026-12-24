/* Voxel Haven — fully synthesized sound effects, ambience & gentle generative music */
(function () {
  'use strict';
  const VH = window.VH = window.VH || {};

  const MATERIAL = {
    grass: { freq: 650, q: 0.7, type: 'lowpass', thump: 118, tvol: 0.07 },
    stone: { freq: 1500, q: 1.3, type: 'bandpass', thump: 195, tvol: 0.1 },
    wood: { freq: 820, q: 2.2, type: 'bandpass', thump: 155, tvol: 0.09 },
    sand: { freq: 1100, q: 0.45, type: 'lowpass', thump: 85, tvol: 0.05 },
    gravel: { freq: 1600, q: 0.7, type: 'bandpass', thump: 115, tvol: 0.07 },
    glass: { freq: 4200, q: 2.6, type: 'bandpass', thump: 880, tvol: 0.03 },
    wool: { freq: 420, q: 0.5, type: 'lowpass', thump: 70, tvol: 0.04 },
    snow: { freq: 950, q: 0.4, type: 'lowpass', thump: 80, tvol: 0.04 },
    water: { freq: 900, q: 0.5, type: 'lowpass', thump: 100, tvol: 0.03 }
  };

  class AudioManager {
    constructor() {
      this.ctx = null;
      this.ready = false;
      this.volume = 0.7;
      this.musicEnabled = true;
      this.musicTimer = 3.5;
      this.chordIndex = 0;
      this.ambientStarted = false;
      this.rainTarget = 0;
      this.windTarget = 0.25;
    }

    init() {
      if (this.ctx) { this.resume(); return; }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume * 0.72;
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
        this.master.connect(comp); comp.connect(this.ctx.destination);
        this.sfx = this.ctx.createGain(); this.sfx.gain.value = 0.95; this.sfx.connect(this.master);
        this.ambient = this.ctx.createGain(); this.ambient.gain.value = 0.9; this.ambient.connect(this.master);
        this.music = this.ctx.createGain(); this.music.gain.value = 0.85; this.music.connect(this.master);
        this.noiseBuf = this._makeNoiseBuffer(3.0);
        this._setupAmbient();
        this.ready = true;
      } catch (e) {
        console.warn('Audio unavailable', e);
      }
    }

    resume() {
      if (this.ctx && this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) { /* ignore */ } }
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this.master) this.master.gain.setTargetAtTime(this.volume * 0.72, this.ctx.currentTime, 0.05);
    }

    setMusicEnabled(v) { this.musicEnabled = !!v; }

    _makeNoiseBuffer(seconds) {
      const len = Math.floor(this.ctx.sampleRate * seconds);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        // slightly pink-ish noise
        b0 = 0.99 * b0 + 0.05 * w; b1 = 0.96 * b1 + 0.12 * w; b2 = 0.85 * b2 + 0.3 * w;
        d[i] = (b0 + b1 + b2 + w * 0.35) * 0.55;
      }
      return buf;
    }

    _setupAmbient() {
      if (this.ambientStarted) return;
      this.ambientStarted = true;
      const ctx = this.ctx;
      try {
        // Wind
        const windSrc = ctx.createBufferSource(); windSrc.buffer = this.noiseBuf; windSrc.loop = true;
        const windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 420; windFilter.Q.value = 0.45;
        const windGain = ctx.createGain(); windGain.gain.value = 0.0;
        windSrc.connect(windFilter); windFilter.connect(windGain); windGain.connect(this.ambient);
        windSrc.start(0);
        this.windFilter = windFilter; this.windGain = windGain;
        // slow modulation of wind
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
        const lfoGain = ctx.createGain(); lfoGain.gain.value = 150;
        lfo.connect(lfoGain); lfoGain.connect(windFilter.frequency); lfo.start(0);
        // Rain / snow hiss
        const rainSrc = ctx.createBufferSource(); rainSrc.buffer = this.noiseBuf; rainSrc.loop = true;
        const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 700;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
        const rainGain = ctx.createGain(); rainGain.gain.value = 0;
        rainSrc.connect(hp); hp.connect(lp); lp.connect(rainGain); rainGain.connect(this.ambient);
        rainSrc.start(0);
        this.rainGain = rainGain;
        windGain.gain.setTargetAtTime(0.035, ctx.currentTime, 1.5);
      } catch (e) { /* ignore */ }
    }

    setAmbience(rain, wind, night) {
      if (!this.ready) return;
      const t = this.ctx.currentTime;
      try {
        if (this.rainGain) this.rainGain.gain.setTargetAtTime(Math.max(0, Math.min(1, rain)) * 0.14, t, 0.8);
        if (this.windGain) this.windGain.gain.setTargetAtTime(0.025 + Math.max(0, Math.min(1, wind)) * 0.06, t, 1.2);
      } catch (e) { /* ignore */ }
    }

    // ---------- primitives ----------
    _env(gain, t, attack, peak, decay, sustain = 0.0001) {
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + attack);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, decay), t + attack + (sustain || 0));
    }

    _tone(o) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
      const osc = ctx.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.freq, t);
      if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.freqEnd), t + o.dur);
      let node = osc;
      const g = ctx.createGain();
      const peak = o.vol == null ? 0.16 : o.vol;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + (o.attack || 0.008));
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; node.connect(f); node = f; }
      node.connect(g); g.connect(this.sfx);
      if (o.vibrato) {
        const lfo = ctx.createOscillator(); lfo.frequency.value = o.vibrato.rate || 14;
        const lg = ctx.createGain(); lg.gain.value = o.vibrato.depth || 18;
        lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t); lfo.stop(t + o.dur + 0.05);
      }
      osc.start(t); osc.stop(t + o.dur + 0.05);
      return { osc, g };
    }

    _noise(o) {
      if (!this.ready) return;
      const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.freq || 1000, t); f.Q.value = o.q || 1;
      if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.freqEnd), t + o.dur);
      const g = ctx.createGain();
      const peak = o.vol == null ? 0.15 : o.vol;
      g.gain.setValueAtTime(0.0001, t);
      if (o.attack) g.gain.linearRampToValueAtTime(peak, t + o.attack); else g.gain.linearRampToValueAtTime(peak, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
      src.connect(f); f.connect(g); g.connect(this.sfx);
      const dur = o.dur + (o.delay || 0) + 0.1;
      src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.05);
    }

    // ---------- public sfx ----------
    play(name, opts) {
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.resume();
      opts = opts || {};
      const v = opts.vol == null ? 1 : opts.vol;
      const p = opts.pitch || 1;
      try {
        switch (name) {
          case 'click':
            this._tone({ freq: 520 * p, freqEnd: 720 * p, dur: 0.06, type: 'sine', vol: 0.1 * v });
            break;
          case 'select':
            this._tone({ freq: 380 * p, freqEnd: 520 * p, dur: 0.045, type: 'triangle', vol: 0.07 * v });
            this._noise({ freq: 2400, q: 1.2, dur: 0.025, vol: 0.035 * v });
            break;
          case 'open':
            this._tone({ freq: 340 * p, freqEnd: 470 * p, dur: 0.11, type: 'triangle', vol: 0.08 * v });
            this._noise({ freq: 1200, q: 0.8, dur: 0.08, vol: 0.04 * v });
            break;
          case 'close':
            this._tone({ freq: 470 * p, freqEnd: 310 * p, dur: 0.1, type: 'triangle', vol: 0.07 * v });
            break;
          case 'pickup':
            this._tone({ freq: 640 * p, freqEnd: 980 * p, dur: 0.075, type: 'sine', vol: 0.1 * v });
            this._tone({ freq: 1280 * p, dur: 0.04, type: 'sine', vol: 0.045 * v, delay: 0.035 });
            break;
          case 'craft':
            this._tone({ freq: 523 * p, dur: 0.13, type: 'triangle', vol: 0.09 * v });
            this._tone({ freq: 659 * p, dur: 0.13, type: 'triangle', vol: 0.085 * v, delay: 0.07 });
            this._tone({ freq: 784 * p, dur: 0.2, type: 'sine', vol: 0.09 * v, delay: 0.14 });
            this._noise({ freq: 1300, q: 1.4, dur: 0.05, vol: 0.045 * v, delay: 0.01 });
            break;
          case 'craftFail':
            this._tone({ freq: 190 * p, freqEnd: 130 * p, dur: 0.13, type: 'square', vol: 0.045 * v, lp: 800 });
            break;
          case 'dig': {
            const m = MATERIAL[opts.material] || MATERIAL.stone;
            this._noise({ freq: m.freq * (0.85 + Math.random() * 0.3) * p, q: m.q, type: m.type, dur: 0.075, vol: 0.12 * v });
            this._tone({ freq: m.thump * p, freqEnd: m.thump * 0.65 * p, dur: 0.055, type: 'sine', vol: m.tvol * v });
            break;
          }
          case 'break': {
            const m = MATERIAL[opts.material] || MATERIAL.stone;
            this._noise({ freq: m.freq * (0.75 + Math.random() * 0.2) * p, freqEnd: m.freq * 0.45, q: m.q, type: m.type, dur: 0.19, vol: 0.22 * v });
            this._tone({ freq: m.thump * p, freqEnd: m.thump * 0.5 * p, dur: 0.13, type: 'sine', vol: m.tvol * 1.7 * v });
            if (opts.material === 'glass') {
              for (let i = 0; i < 4; i++) this._tone({ freq: 1700 + Math.random() * 1900, dur: 0.16, type: 'sine', vol: 0.06 * v, delay: 0.01 + i * 0.025 });
              this._noise({ freq: 4600, q: 2.2, dur: 0.18, vol: 0.14 * v });
            } else if (opts.material === 'wood') {
              this._tone({ freq: 150 * p, freqEnd: 85 * p, dur: 0.16, type: 'triangle', vol: 0.14 * v });
            }
            break;
          }
          case 'place': {
            const m = MATERIAL[opts.material] || MATERIAL.stone;
            this._noise({ freq: m.freq * 0.9, q: m.q, type: m.type, dur: 0.07, vol: 0.1 * v });
            this._tone({ freq: m.thump * 1.15 * p, freqEnd: m.thump * 0.7 * p, dur: 0.08, type: 'sine', vol: m.tvol * 1.25 * v });
            break;
          }
          case 'step': {
            const m = MATERIAL[opts.material] || MATERIAL.grass;
            this._noise({ freq: m.freq * (0.7 + Math.random() * 0.3), q: m.q, type: m.type, dur: 0.055, vol: (opts.vol == null ? 0.065 : opts.vol) * v });
            break;
          }
          case 'hit':
            this._noise({ freq: 340, q: 0.9, type: 'lowpass', dur: 0.09, vol: 0.22 * v });
            this._tone({ freq: 150 * p, freqEnd: 62 * p, dur: 0.12, type: 'sine', vol: 0.22 * v });
            break;
          case 'swing':
            this._noise({ freq: 850, freqEnd: 380, q: 0.8, type: 'bandpass', dur: 0.11, vol: 0.07 * v, attack: 0.025 });
            break;
          case 'hurt':
            this._tone({ freq: 235 * p, freqEnd: 95 * p, dur: 0.22, type: 'sawtooth', vol: 0.15 * v, lp: 950 });
            this._noise({ freq: 520, q: 0.8, type: 'bandpass', dur: 0.14, vol: 0.13 * v });
            break;
          case 'death':
            this._tone({ freq: 280, freqEnd: 70, dur: 0.7, type: 'sawtooth', vol: 0.16 * v, lp: 800 });
            this._tone({ freq: 180, freqEnd: 55, dur: 0.9, type: 'triangle', vol: 0.14 * v, delay: 0.12 });
            break;
          case 'eat':
            for (let i = 0; i < 3; i++) {
              this._noise({ freq: 620 + i * 90, q: 1.6, type: 'bandpass', dur: 0.07, vol: 0.16 * v, delay: i * 0.14 });
              this._tone({ freq: 170 - i * 18, dur: 0.05, type: 'sine', vol: 0.08 * v, delay: i * 0.14 });
            }
            break;
          case 'burp':
            this._tone({ freq: 130, freqEnd: 80, dur: 0.2, type: 'sawtooth', vol: 0.1 * v, lp: 500 });
            break;
          case 'splash':
            this._noise({ freq: 1300, freqEnd: 500, q: 0.6, type: 'lowpass', dur: 0.3, vol: 0.15 * v, attack: 0.02 });
            break;
          case 'mob_pig':
            this._tone({ freq: 310 * p, freqEnd: 195 * p, dur: 0.13, type: 'square', vol: 0.085 * v, lp: 950 });
            this._tone({ freq: 350 * p, freqEnd: 220 * p, dur: 0.15, type: 'square', vol: 0.075 * v, lp: 950, delay: 0.15 });
            break;
          case 'mob_cow':
            this._tone({ freq: 145 * p, freqEnd: 92 * p, dur: 0.65, type: 'sawtooth', vol: 0.12 * v, lp: 550, attack: 0.08, vibrato: { rate: 5, depth: 4 } });
            this._tone({ freq: 72 * p, freqEnd: 58 * p, dur: 0.55, type: 'triangle', vol: 0.13 * v, attack: 0.06 });
            break;
          case 'mob_sheep':
            this._tone({ freq: 430 * p, freqEnd: 345 * p, dur: 0.55, type: 'sawtooth', vol: 0.085 * v, lp: 1300, attack: 0.04, vibrato: { rate: 17, depth: 26 } });
            break;
          case 'mob_chicken':
            for (let i = 0; i < 3; i++) this._tone({ freq: 920 * p - i * 80, freqEnd: 690 * p, dur: 0.065, type: 'square', vol: 0.05 * v, lp: 2200, delay: i * 0.08 });
            break;
          case 'mob_zombie':
            this._tone({ freq: 92 * p, freqEnd: 64 * p, dur: 0.75, type: 'sawtooth', vol: 0.13 * v, lp: 480, attack: 0.08, vibrato: { rate: 7, depth: 9 } });
            this._noise({ freq: 260, q: 0.9, type: 'lowpass', dur: 0.65, vol: 0.07 * v, attack: 0.1 });
            break;
          case 'creeper_hiss':
            this._noise({ freq: 1900, freqEnd: 2800, q: 0.8, type: 'highpass', dur: 1.05, vol: 0.17 * v, attack: 0.5 });
            break;
          case 'explosion':
            this._noise({ freq: 520, freqEnd: 45, q: 0.7, type: 'lowpass', dur: 0.95, vol: 0.55 * v });
            this._noise({ freq: 1700, freqEnd: 180, q: 0.8, type: 'bandpass', dur: 0.28, vol: 0.22 * v });
            this._tone({ freq: 75, freqEnd: 26, dur: 0.8, type: 'sine', vol: 0.46 * v });
            break;
          case 'thunder':
            this._noise({ freq: 190, freqEnd: 48, q: 0.55, type: 'lowpass', dur: 1.9, vol: 0.4 * v, attack: 0.03 });
            this._noise({ freq: 420, freqEnd: 80, q: 0.7, type: 'lowpass', dur: 1.1, vol: 0.22 * v, delay: 0.3, attack: 0.08 });
            break;
          case 'tool_break':
            this._tone({ freq: 380, freqEnd: 150, dur: 0.18, type: 'triangle', vol: 0.12 * v });
            this._noise({ freq: 1600, q: 1.5, dur: 0.15, vol: 0.12 * v });
            break;
          case 'bucket':
            this._noise({ freq: 600, freqEnd: 300, q: 0.6, type: 'lowpass', dur: 0.2, vol: 0.12 * v });
            break;
          default: break;
        }
      } catch (e) { /* audio must never crash game */ }
    }

    // ---------- generative ambient music ----------
    updateMusic(dt, active, night) {
      if (!this.ready || !active || !this.musicEnabled) return;
      this.musicTimer -= dt;
      if (this.musicTimer > 0) return;
      this.musicTimer = 8.2 + Math.random() * 3.5;
      try { this._playChord(night); } catch (e) { /* ignore */ }
    }

    _playChord(night) {
      const ctx = this.ctx, t = ctx.currentTime;
      const chords = [
        [146.83, 220.0, 329.63, 369.99],
        [123.47, 185.0, 293.66, 369.99],
        [98.0, 146.83, 246.94, 293.66],
        [110.0, 164.81, 277.18, 329.63],
        [130.81, 196.0, 261.63, 329.63]
      ];
      const chord = chords[this.chordIndex % chords.length];
      this.chordIndex++;
      const dur = 9.5;
      for (const f of chord) {
        for (const [type, gainMul] of [['sine', 0.02], ['triangle', 0.008]]) {
          const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = f * (night ? 0.986 : 1);
          osc.detune.value = (Math.random() - 0.5) * 9;
          const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
          const g = ctx.createGain(); const peak = gainMul * (night ? 1.15 : 1.0);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.linearRampToValueAtTime(peak, t + 2.8);
          g.gain.setValueAtTime(peak, t + dur - 4.2);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          osc.connect(lp); lp.connect(g); g.connect(this.music);
          osc.start(t + Math.random() * 0.5); osc.stop(t + dur + 0.1);
        }
      }
      // sparse distant bell note
      if (Math.random() < 0.75) {
        const scale = night ? [587.33, 659.25, 783.99, 880.0, 987.77] : [587.33, 659.25, 739.99, 880.0, 987.77];
        const f = scale[Math.floor(Math.random() * scale.length)];
        const d = 2.5 + Math.random() * 3.0;
        for (const [mul, vol] of [[1, 0.028], [2, 0.009]]) {
          const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f * mul;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, t + d);
          g.gain.linearRampToValueAtTime(vol, t + d + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + d + 3.4);
          osc.connect(g); g.connect(this.music);
          osc.start(t + d); osc.stop(t + d + 3.5);
        }
      }
    }
  }

  VH.AudioManager = AudioManager;
})();
