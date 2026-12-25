// Vice City: the newest save game in the player's Yandex cloud data as well as in this browser (IndexedDB), so that
// progress survives a cleared browser or another device. The page (vc_pack.py patches index.html) calls
// vcCloud.load(dir, done) once its IndexedDB saves are read, before the game starts, and vcCloud.store(dir) after
// every save. One slot goes up (the newest file, deflated, base64: Yandex keeps up to 200 KB per player); a cloud
// save newer than the browser's copy of that slot, or missing here, is written back before the game sees the files.
(function () {
  'use strict';
  var KEY = 'vcSave', LIMIT = 190000, WAIT_MS = 6000, SAVE = /^GTAVCsf\d+\.b$/i;
  var playerP = null;
  function player() {
    if (!playerP) playerP = (window.vcYsdk || Promise.resolve(null)).then(function (s) {
      return s && s.getPlayer ? s.getPlayer({ scopes: false }) : null;
    }).then(function (pl) {
      var auth = '?';
      try { auth = pl && pl.isAuthorized ? String(pl.isAuthorized()) : auth; } catch (e) {}
      console.log('cloud saves: player ' + (pl ? 'ready, signed in: ' + auth : 'unavailable (no Yandex SDK)') +
                  (auth === 'false' ? ' - without a Yandex account the cloud is this browser\'s own' : ''));
      return pl;
    }).catch(function (e) { console.warn('cloud saves: no player', e); return null; });
    return playerP;
  }
  function timeout(p, ms) {
    return Promise.race([p, new Promise(function (r) { setTimeout(function () { r(null); }, ms); })]);
  }
  function pipe(bytes, stream) {
    return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function toBase64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function fromBase64(text) {
    var s = atob(text), bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  }
  function saves(dir) {   // [{name, mtime}] of the save slots here
    var out = [];
    try {
      FS.readdir(dir).forEach(function (name) {
        if (SAVE.test(name)) out.push({ name: name, mtime: +FS.stat(dir + '/' + name).mtime });
      });
    } catch (e) {}
    return out;
  }
  var can = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
  var lastStored = 0;

  window.vcCloud = {
    load: function (dir, done) {
      var finished = false;
      function finish() { if (!finished) { finished = true; done(); } }
      if (!can) { console.warn('cloud saves: no CompressionStream in this browser'); finish(); return; }
      setTimeout(finish, WAIT_MS * 2);   // the game never waits for the cloud for long
      timeout(player(), WAIT_MS).then(function (pl) {
        return pl ? timeout(pl.getData([KEY]), WAIT_MS) : null;
      }).then(function (data) {
        var c = data && data[KEY];
        if (!c || !c.name || !SAVE.test(c.name) || !c.data) {
          console.log('cloud saves: nothing in the cloud' + (data ? '' : ' (no answer)'));
          return null;
        }
        var here = saves(dir).filter(function (f) { return f.name.toLowerCase() === c.name.toLowerCase(); })[0];
        lastStored = c.mtime;
        console.log('cloud saves: cloud has ' + c.name + ' of ' + new Date(c.mtime).toISOString() +
                    (here ? ', this browser ' + new Date(here.mtime).toISOString() : ', this browser none'));
        if (here && here.mtime >= c.mtime) return null;
        return pipe(fromBase64(c.data), new DecompressionStream('deflate-raw')).then(function (bytes) {
          if (bytes.length !== c.size) throw new Error('size ' + bytes.length + ' != ' + c.size);
          var path = dir + '/' + c.name;
          FS.writeFile(path, bytes);
          FS.utime(path, c.mtime, c.mtime);
          console.log('cloud saves: ' + c.name + ' restored from the cloud');
          FS.syncfs(false, function () {});
        });
      }).catch(function (e) { console.warn('cloud saves: load failed', e); }).then(finish);
    },
    store: function (dir) {
      if (!can) return;
      var newest = saves(dir).sort(function (a, b) { return b.mtime - a.mtime; })[0];
      if (!newest || newest.mtime <= lastStored) {
        console.log('cloud saves: nothing new to store');
        return;
      }
      var bytes;
      try { bytes = FS.readFile(dir + '/' + newest.name); } catch (e) { return; }
      var mtime = newest.mtime;
      pipe(bytes, new CompressionStream('deflate-raw')).then(function (packed) {
        var text = toBase64(packed);
        if (text.length > LIMIT) { console.warn('cloud saves: ' + newest.name + ' too big (' + text.length + ')'); return null; }
        return player().then(function (pl) {
          if (!pl) return null;
          var o = {};
          o[KEY] = { name: newest.name, mtime: mtime, size: bytes.length, data: text };
          return pl.setData(o, true).then(function () {
            lastStored = mtime;
            console.log('cloud saves: ' + newest.name + ' stored (' + text.length + ' chars)');
          });
        });
      }).catch(function (e) { console.warn('cloud saves: store failed', e); });
    }
  };
})();
