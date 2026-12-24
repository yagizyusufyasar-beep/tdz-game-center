/* ÇELİK UFUK — prosedürel ses motoru (Web Audio) */
(function () {
  'use strict';

  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.muted = false;
      this.noiseBuf = null;
      this.last = {};
    }

    init() {
      if (this.ctx) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.3;
        this.master.connect(this.ctx.destination);
        this.buildNoise();
      } catch (e) { this.ctx = null; }
    }

    buildNoise() {
      const len = Math.floor(this.ctx.sampleRate * 1.2);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }

    ensure() {
      this.init();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }

    setMuted(m) {
      this.muted = !!m;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.3;
    }

    throttle(key, ms) {
      const now = performance.now();
      if (this.last[key] && now - this.last[key] < ms) return false;
      this.last[key] = now;
      return true;
    }

    now() { return this.ctx.currentTime; }

    tone(freq, dur, type, vol, slideTo, delay) {
      if (!this.ensure() || this.muted) return;
      const t = this.now() + (delay || 0);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.05);
    }

    noise(dur, vol, freq, q, delay, type) {
      if (!this.ensure() || this.muted) return;
      const t = this.now() + (delay || 0);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = type || 'lowpass';
      filt.frequency.setValueAtTime(freq || 900, t);
      filt.Q.value = q || 0.8;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filt); filt.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.05);
    }

    click() {
      if (!this.throttle('click', 40)) return;
      this.tone(620, 0.05, 'triangle', 0.06, 720);
    }

    hover() {
      if (!this.throttle('hover', 70)) return;
      this.tone(900, 0.025, 'sine', 0.025);
    }

    shot(kind, proximity) {
      const p = proximity === undefined ? 1 : U.clamp(proximity, 0.05, 1);
      if (p < 0.08) return;
      if (kind === 'mg') {
        if (!this.throttle('mg' + Math.round(p * 10), 42)) return;
        this.noise(0.045, 0.13 * p, 2400, 1.4, 0, 'highpass');
        this.tone(230, 0.035, 'square', 0.035 * p, 120);
      } else if (kind === 'torpedo') {
        if (!this.throttle('torp', 80)) return;
        this.noise(0.4, 0.18 * p, 700, 0.7);
        this.tone(120, 0.32, 'sine', 0.12 * p, 60);
      } else if (kind === 'bomb') {
        this.noise(0.3, 0.16 * p, 500, 0.6);
        this.tone(160, 0.22, 'sawtooth', 0.06 * p, 70);
      } else if (kind === 'auto') {
        if (!this.throttle('auto', 90)) return;
        this.noise(0.06, 0.08 * p, 1800, 1);
        this.tone(200, 0.05, 'square', 0.03 * p, 90);
      } else {
        if (!this.throttle('gun' + Math.round(p * 5), 55)) return;
        this.noise(0.16, 0.3 * p, 850, 0.7);
        this.noise(0.09, 0.18 * p, 2600, 1.2, 0, 'highpass');
        this.tone(95, 0.18, 'sine', 0.2 * p, 42);
      }
    }

    explosion(size, proximity) {
      const p = proximity === undefined ? 1 : U.clamp(proximity, 0.05, 1);
      const s = U.clamp(size || 1, 0.4, 3);
      if (p < 0.06) return;
      if (!this.throttle('exp', 55)) return;
      this.noise(0.6 * s, 0.34 * p, 280, 0.5);
      this.tone(70 * (1 / s), 0.5 * s, 'sine', 0.24 * p, 28);
      this.noise(0.3 * s, 0.16 * p, 1400, 0.8, 0.04, 'lowpass');
    }

    splash(proximity) {
      const p = proximity === undefined ? 1 : U.clamp(proximity, 0.05, 1);
      if (!this.throttle('splash', 45)) return;
      this.noise(0.22, 0.13 * p, 900, 0.9, 0, 'bandpass');
    }

    hit() {
      if (!this.throttle('hit', 50)) return;
      this.tone(260, 0.08, 'square', 0.07, 110);
      this.noise(0.08, 0.12, 1200, 1);
    }

    torpedoHit() {
      this.noise(0.7, 0.3, 260, 0.5);
      this.tone(60, 0.6, 'sine', 0.24, 25);
    }

    repair() {
      this.tone(440, 0.2, 'sine', 0.06, 660);
      this.tone(660, 0.24, 'sine', 0.05, 880, 0.12);
    }

    boost() {
      this.noise(0.5, 0.1, 500, 0.7);
      this.tone(140, 0.4, 'sawtooth', 0.05, 260);
    }

    capture(team) {
      const base = team === 'red' ? 320 : 540;
      this.tone(base, 0.14, 'triangle', 0.09);
      this.tone(base * 1.25, 0.16, 'triangle', 0.08, null, 0.1);
      this.tone(base * 1.5, 0.28, 'triangle', 0.07, null, 0.2);
    }

    kill() {
      this.tone(720, 0.1, 'triangle', 0.09);
      this.tone(980, 0.18, 'sine', 0.08, null, 0.08);
    }

    death() {
      this.noise(0.5, 0.28, 400, 0.5);
      this.tone(180, 0.7, 'sawtooth', 0.1, 55);
    }

    victory() {
      const notes = [392, 523, 659, 784];
      notes.forEach((n, i) => this.tone(n, 0.5, 'triangle', 0.1, null, i * 0.14));
    }

    defeat() {
      const notes = [392, 330, 262, 196];
      notes.forEach((n, i) => this.tone(n, 0.55, 'sine', 0.1, null, i * 0.18));
    }

    purchase() {
      [660, 880, 1100].forEach((n, i) => this.tone(n, 0.18, 'triangle', 0.08, null, i * 0.07));
    }

    warn() {
      this.tone(220, 0.16, 'square', 0.06, 180);
      this.tone(220, 0.16, 'square', 0.06, 180, 0.22);
    }

    /* Telsiz anonsu: bip + Türkçe konuşma sentezi (varsa) */
    radio(text) {
      if (!this.throttle('radio', 3200)) return;
      if (this.muted) return;
      this.tone(1180, 0.06, 'square', 0.035, 1400);
      this.tone(1180, 0.06, 'square', 0.035, 1400, 0.1);
      try {
        if (window.GameUI && window.GameUI.save && window.GameUI.save.radioVoice === false) return;
        if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'tr-TR';
        u.rate = 1.12;
        u.pitch = 0.82;
        u.volume = 0.55;
        window.speechSynthesis.speak(u);
      } catch (e) { /* konuşma sentezi yoksa sessiz geç */ }
    }

    stopRadio() {
      try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* no-op */ }
    }

    streak(level) {
      const base = 440 + Math.min(5, level) * 70;
      this.tone(base, 0.12, 'triangle', 0.1);
      this.tone(base * 1.25, 0.14, 'triangle', 0.09, null, 0.09);
      this.tone(base * 1.5, 0.22, 'triangle', 0.08, null, 0.18);
      if (level >= 3) this.tone(base * 2, 0.3, 'sine', 0.07, null, 0.3);
    }

    ability(kind) {
      if (kind === 'artillery') {
        this.tone(140, 0.3, 'sawtooth', 0.09, 60);
        this.noise(0.5, 0.16, 420, 0.7);
      } else if (kind === 'smoke') {
        this.noise(0.7, 0.14, 700, 0.4, 0, 'highpass');
      } else if (kind === 'drone') {
        this.tone(880, 0.25, 'sine', 0.06, 1320);
        this.tone(1320, 0.3, 'sine', 0.05, 880, 0.2);
      } else if (kind === 'airstrike') {
        this.tone(200, 0.5, 'sawtooth', 0.07, 420);
        this.noise(1.1, 0.14, 500, 0.5);
      } else if (kind === 'mine') {
        this.tone(520, 0.07, 'square', 0.05, 300);
        this.tone(520, 0.07, 'square', 0.05, 300, 0.14);
      } else {
        this.tone(660, 0.12, 'triangle', 0.07);
      }
    }

    thunder() {
      if (!this.throttle('thunder', 2500)) return;
      this.noise(1.2, 0.2, 140, 0.4);
      this.tone(48, 1.1, 'sine', 0.16, 24);
    }

    /* Dinamik müzik: çatışma yoğunluğuna göre açılan düşük frekanslı katman */
    ensureMusic() {
      if (!this.ensure() || this.music) return;
      try {
        const ctx = this.ctx;
        const out = ctx.createGain();
        out.gain.value = 0.0001;
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.value = 320;
        filt.Q.value = 1.2;
        const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 55;
        const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 55 * 1.5; o2.detune.value = 7;
        const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = 82.4;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.35;
        const lfoGain = ctx.createGain(); lfoGain.gain.value = 140;
        lfo.connect(lfoGain); lfoGain.connect(filt.frequency);
        o1.connect(filt); o2.connect(filt); o3.connect(filt);
        filt.connect(out); out.connect(this.master);
        o1.start(); o2.start(); o3.start(); lfo.start();
        this.music = { out, filt, o1, o2, o3, lfo, target: 0 };
      } catch (e) { this.music = null; }
    }

    setIntensity(v) {
      this.ensureMusic();
      if (!this.music) return;
      const t = U.clamp(v || 0, 0, 1);
      this.music.target = t;
      const now = this.ctx.currentTime;
      const peak = 0.015 + t * 0.075;
      this.music.out.gain.cancelScheduledValues(now);
      this.music.out.gain.setTargetAtTime(peak, now, 0.8);
      this.music.filt.frequency.setTargetAtTime(260 + t * 760, now, 0.9);
      this.music.lfo.frequency.setTargetAtTime(0.3 + t * 2.4, now, 0.8);
    }

    stopMusic() {
      if (!this.music) return;
      try {
        const now = this.ctx.currentTime;
        this.music.out.gain.setTargetAtTime(0.0001, now, 0.3);
        const m = this.music;
        this.music = null;
        setTimeout(() => {
          try { m.o1.stop(); m.o2.stop(); m.o3.stop(); m.lfo.stop(); } catch (e) { /* no-op */ }
        }, 900);
      } catch (e) { this.music = null; }
    }
  }

  window.AudioEngine = AudioEngine;
})();
