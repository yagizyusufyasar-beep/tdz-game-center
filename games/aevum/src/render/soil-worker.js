// Aevum - paints the ground's and the water's textures beside the page during the first load, and keeps them for the
// next visit (IndexedDB) until their painters change
import { paintGround, recipe as ground } from './ground-tex.js';
import { paintWaves, recipe as water } from './water-waves.js';

let h = 0x811c9dc5;
for (const c of ground() + water()) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
const key = 'paint' + (h >>> 0);

const ask = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = no; });
const wait = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms, null))]).catch(() => null);   // (storage may be denied or stall)
async function open() {
  const r = indexedDB.open('aevum-paint', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('px');
  return ask(r);
}
const SLOW = 1200;   // ms for the water: on such a computer the ground takes 3 s and more, the loading sign gets a small one first
const send = (px, more) => self.postMessage({ ...px, own: true, more }, more ? [px.paint.buffer, px.rock.buffer] : [px.paint.buffer, px.rock.buffer, px.wave.buffer]);   // (own: this worker ends itself)
function paint() {
  const t = performance.now(), w = paintWaves();
  let s = w.next(); while (!s.done) s = w.next();
  if (performance.now() - t > SLOW) { const g = paintGround(true); send({ paint: g.paint, rock: g.rock, wave: s.value }, true); }
  const g = paintGround();
  return { paint: g.paint, rock: g.rock, wave: s.value };
}

(async () => {
  const db = await wait(open(), 400);
  let px = db && await wait(ask(db.transaction('px').objectStore('px').get(key)), 800), stored = null;
  if (!(px && px.paint && px.rock && px.wave)) {
    px = paint();
    if (db) try {
      const tx = db.transaction('px', 'readwrite'), s = tx.objectStore('px');
      stored = new Promise((ok) => { tx.oncomplete = tx.onabort = ok; });
      s.clear(); s.put(px, key);
    } catch { /* optional */ }
  }
  send(px, false);
  await stored;
  self.close();
})();
