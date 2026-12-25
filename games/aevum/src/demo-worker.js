// A worker entry must be same-origin. Reuse the page's pinned module URLs
// for its dependencies so the live site needn't download the sim twice.
function modules(base) {
  return Promise.all([import(base + 'sim/game.js'), import(base + 'demo.js'), import(base + 'render/world-ahead.js')]);
}

// A single unused, randomly generated demo, separate from player saves.
// Read and delete in one transaction so two tabs cannot claim the same map.
function exchange(key, next) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('aevum-menu', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('village');
    open.onerror = open.onblocked = reject;
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('village', 'readwrite');
      const store = tx.objectStore('village');
      const read = next ? null : store.get(key);
      store.clear();
      if (next) store.put(next, key);
      tx.oncomplete = () => resolve(read?.result);
      tx.onabort = reject;
      db.close();
    };
  });
}

// the buffers of plain data, to hand it over without a copy
function buffersOf(o, out = new Set()) {
  if (ArrayBuffer.isView(o)) out.add(o.buffer);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) buffersOf(v, out);
  return out;
}

function generate([{ Game }, { demoConfig }, { worldAhead, aheadCode }]) {
  const game = new Game(demoConfig());
  const saved = game.serialize();
  // Retain float heights rather than the save format's rounded millimetres.
  delete saved.map.h16;
  saved.map.heights = game.map.heights;
  // The slow part of the picture travels with it (the page draws it, never the sim).
  saved.ahead = worldAhead(game);
  saved.code = aheadCode();
  return saved;
}

self.onmessage = async ({ data: { draft, commit, cache } }) => {
  const pinned = /^[0-9a-f]{40}$/.test(commit);
  // Local builds lack a deployment pin. Scope them to this installation
  // and bump the format tag if the initial demo configuration changes.
  const version = pinned ? commit : 'v4:' + self.location?.pathname;
  const key = version + (draft ? '-draft' : '-classic');
  try {
    // A denied or stalled storage request must never block the worker.
    let available = cache;
    const take = cache && Promise.race([
      exchange(key).catch(() => { available = false; return null; }),
      new Promise(resolve => setTimeout(resolve, 500)),   // (making one anew takes longer than that)
    ]);
    const load = async () => (pinned && await modules('https://c' + commit.slice(0, 12) + '.aevum-cdn.pages.dev/src/').catch(() => null))
      || await modules('./');
    // A stored village goes out before the modules are here (the page checks that its picture is of today's code).
    const loading = load().catch(() => null), cached = await take, send = (s) => self.postMessage(s, [...buffersOf([s.map.heights, s.ahead])]);
    // The page signals after the fade: make the next one. Reuse the loaded modules and JIT.
    if (available) self.onmessage = async () => {
      try { await exchange(key, generate(await loading)); }
      catch { /* optional cache */ }
      finally { self.close(); }
    };
    if (cached?.map?.heights instanceof Float32Array) send(cached);
    else send(generate(await loading));
    if (cache && !available) self.close();
  } catch (err) {
    console.warn('[demo] worker unavailable', err);
    self.postMessage(null);
  }
};
