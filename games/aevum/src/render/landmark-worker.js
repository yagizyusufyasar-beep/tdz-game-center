// Aevum - sculpts the landmarks of a map beside the game (landmarks.js); the same code runs on the page without workers
import { landmarkJob } from './landmark-shapes.js';

self.onmessage = (ev) => {
  for (const q of ev.data) {
    try { const g = landmarkJob(q); let s = g.next(); while (!s.done) s = g.next(); const m = s.value; self.postMessage(m, Object.values(m.geo).filter((a) => a.buffer).map((a) => a.buffer)); }
    catch (err) { self.postMessage({ id: q.id, error: String(err && err.message) }); }
  }
  self.postMessage({ end: true });
};
