// Aevum - the land past the edge of a match, worked out beside the page (view only). It took the page 0.12-0.27 s, all
// in one frame when the view reached the edge early. The worker is made ready while the menu stands, because one made
// while a match is being built only starts once the page is free again; it then has the land about when the match opens.

let worker = null, dead = false, last = 0, take = null;

function stop() { if (worker) worker.terminate(); worker = null; dead = true; const f = take; take = null; if (f) f(null); }

/** have the worker ready; false: none here */
export function landWorker() {
  if (worker || dead) return !dead;
  if (typeof Worker === 'undefined' || typeof Blob === 'undefined') { dead = true; return false; }
  try {
    // (a blob that imports the real module: works from the CDN's origin too, as in landmarks.js)
    const url = URL.createObjectURL(new Blob(['import ' + JSON.stringify(new URL('./outer-worker.js', import.meta.url).href) + ';'], { type: 'text/javascript' }));
    worker = new Worker(url, { type: 'module' });
    worker.onmessage = ({ data }) => {
      if (data.id !== last || !take) return;   // (of a match that is over)
      const f = take; take = null;
      if (data.error) console.warn('[outer land]', data.error);
      f(data.parts || null);
    };
    worker.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); stop(); };
    return true;
  } catch { stop(); return false; }
}

/** ask for the land; done(parts) comes later, done(null) when the page has to do it. false: no worker */
export function askLand(map, H, G, climate, done) {
  take = null;
  if (!landWorker()) return false;
  try {
    worker.postMessage({ id: ++last, N: map.size, H, climate, ground: G.data(), map: { size: map.size, tiles: map.tiles, marks: map.marks, outer: map.outer } });
    take = done;
    return true;
  } catch (err) { console.warn('[outer land]', err); return false; }
}
