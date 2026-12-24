import { TAU, clamp, smoothstep } from './Utils.js';
export const DAY_LENGTH = 1500; // real seconds per in-game day
export class TimeManager {
  constructor() { this.total = DAY_LENGTH * (7.5 / 24); this.scale = 1; }
  get day() { return Math.floor(this.total / DAY_LENGTH) + 1; }
  get hour() { return (this.total / DAY_LENGTH % 1) * 24; }
  // Sun is up 5:00-20:00 so the day is longer than the night.
  get sunAngle() { const h = this.hour; return h >= 5 && h < 20 ? (h - 5) / 15 * Math.PI : Math.PI + ((h < 5 ? h + 24 : h) - 20) / 9 * Math.PI; }
  get sunHeight() { return Math.sin(this.sunAngle); }
  get daylight() { return smoothstep(-.12, .22, this.sunHeight); }
  get isNight() { return this.hour < 5.2 || this.hour > 19.8; }
  get clock() { const h = this.hour; return String(Math.floor(h)).padStart(2, '0') + ':' + String(Math.floor(h % 1 * 60 / 5) * 5).padStart(2, '0'); }
  update(dt) { this.total += dt * this.scale; }
  skipTo(hour) { let d = hour - this.hour; if (d <= 0) d += 24; const s = d / 24 * DAY_LENGTH; this.total += s; return s; }
}
