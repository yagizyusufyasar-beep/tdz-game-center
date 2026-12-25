
  var Module = typeof Module != 'undefined' ? Module : {};

  if (!Module['expectedDataFileDownloads']) Module['expectedDataFileDownloads'] = 0;
  Module['expectedDataFileDownloads']++;
  (() => {
    // Do not attempt to redownload the virtual filesystem data when in a pthread or a Wasm Worker context.
    var isPthread = typeof ENVIRONMENT_IS_PTHREAD != 'undefined' && ENVIRONMENT_IS_PTHREAD;
    var isWasmWorker = typeof ENVIRONMENT_IS_WASM_WORKER != 'undefined' && ENVIRONMENT_IS_WASM_WORKER;
    if (isPthread || isWasmWorker) return;
    async function loadPackage(metadata) {

      var PACKAGE_PATH = '';
      if (typeof window === 'object') {
        PACKAGE_PATH = window['encodeURIComponent'](window.location.pathname.substring(0, window.location.pathname.lastIndexOf('/')) + '/');
      } else if (typeof process === 'undefined' && typeof location !== 'undefined') {
        // web worker
        PACKAGE_PATH = encodeURIComponent(location.pathname.substring(0, location.pathname.lastIndexOf('/')) + '/');
      }
      var PACKAGE_NAME = 'F:/Games_Pinkerton/GTA/re3-miami/build/web/reVC-data.data';
      var REMOTE_PACKAGE_BASE = 'reVC-data.data';
      var REMOTE_PACKAGE_NAME = Module['locateFile'] ? Module['locateFile'](REMOTE_PACKAGE_BASE, '') : REMOTE_PACKAGE_BASE;
      var REMOTE_PACKAGE_SIZE = metadata['remote_package_size'];

      async function fetchRemotePackage(packageName, packageSize) {
        
        if (!Module['dataFileDownloads']) Module['dataFileDownloads'] = {};
        try {
          var response = await fetch(packageName);
        } catch (e) {
          throw new Error(`Network Error: ${packageName}`, {e});
        }
        if (!response.ok) {
          throw new Error(`${response.status}: ${response.url}`);
        }

        const chunks = [];
        const headers = response.headers;
        const total = Number(headers.get('Content-Length') || packageSize);
        let loaded = 0;

        Module['setStatus'] && Module['setStatus']('Downloading data...');
        const reader = response.body.getReader();

        while (1) {
          var {done, value} = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.length;
          Module['dataFileDownloads'][packageName] = {loaded, total};

          let totalLoaded = 0;
          let totalSize = 0;

          for (const download of Object.values(Module['dataFileDownloads'])) {
            totalLoaded += download.loaded;
            totalSize += download.total;
          }

          Module['setStatus'] && Module['setStatus'](`Downloading data... (${totalLoaded}/${totalSize})`);
        }

        const packageData = new Uint8Array(chunks.map((c) => c.length).reduce((a, b) => a + b, 0));
        let offset = 0;
        for (const chunk of chunks) {
          packageData.set(chunk, offset);
          offset += chunk.length;
        }
        return packageData.buffer;
      }

    async function runWithFS(Module) {

      function assert(check, msg) {
        if (!check) throw new Error(msg);
      }
Module['FS_createPath']("/", "Audio", true, true);
Module['FS_createPath']("/", "TEXT", true, true);
Module['FS_createPath']("/", "anim", true, true);
Module['FS_createPath']("/", "data", true, true);
Module['FS_createPath']("/data", "maps", true, true);
Module['FS_createPath']("/data/maps", "airport", true, true);
Module['FS_createPath']("/data/maps", "airportN", true, true);
Module['FS_createPath']("/data/maps", "bank", true, true);
Module['FS_createPath']("/data/maps", "bar", true, true);
Module['FS_createPath']("/data/maps", "bridge", true, true);
Module['FS_createPath']("/data/maps", "cisland", true, true);
Module['FS_createPath']("/data/maps", "club", true, true);
Module['FS_createPath']("/data/maps", "concerth", true, true);
Module['FS_createPath']("/data/maps", "docks", true, true);
Module['FS_createPath']("/data/maps", "downtown", true, true);
Module['FS_createPath']("/data/maps", "downtows", true, true);
Module['FS_createPath']("/data/maps", "golf", true, true);
Module['FS_createPath']("/data/maps", "haiti", true, true);
Module['FS_createPath']("/data/maps", "haitiN", true, true);
Module['FS_createPath']("/data/maps", "hotel", true, true);
Module['FS_createPath']("/data/maps", "islandsf", true, true);
Module['FS_createPath']("/data/maps", "lawyers", true, true);
Module['FS_createPath']("/data/maps", "littleha", true, true);
Module['FS_createPath']("/data/maps", "mall", true, true);
Module['FS_createPath']("/data/maps", "mansion", true, true);
Module['FS_createPath']("/data/maps", "nbeach", true, true);
Module['FS_createPath']("/data/maps", "nbeachbt", true, true);
Module['FS_createPath']("/data/maps", "nbeachw", true, true);
Module['FS_createPath']("/data/maps", "oceandn", true, true);
Module['FS_createPath']("/data/maps", "oceandrv", true, true);
Module['FS_createPath']("/data/maps", "stadint", true, true);
Module['FS_createPath']("/data/maps", "starisl", true, true);
Module['FS_createPath']("/data/maps", "stripclb", true, true);
Module['FS_createPath']("/data/maps", "washintn", true, true);
Module['FS_createPath']("/data/maps", "washints", true, true);
Module['FS_createPath']("/data/maps", "yacht", true, true);
Module['FS_createPath']("/data", "paths", true, true);
Module['FS_createPath']("/", "models", true, true);
Module['FS_createPath']("/", "neo", true, true);
Module['FS_createPath']("/models", "coll", true, true);
Module['FS_createPath']("/models", "generic", true, true);
Module['FS_createPath']("/", "txd", true, true);

        var PACKAGE_UUID = metadata['package_uuid'];
        var IDB_RO = "readonly";
        var IDB_RW = "readwrite";
        var DB_NAME = "EM_PRELOAD_CACHE";
        var DB_VERSION = 1;
        var METADATA_STORE_NAME = 'METADATA';
        var PACKAGE_STORE_NAME = 'PACKAGES';

        async function openDatabase() {
          if (typeof indexedDB == 'undefined') {
            throw new Error('using IndexedDB to cache data can only be done on a web page or in a web worker');
          }
          return new Promise((resolve, reject) => {
            var openRequest = indexedDB.open(DB_NAME, DB_VERSION);
            openRequest.onupgradeneeded = (event) => {
              var db = /** @type {IDBDatabase} */ (event.target.result);

              if (db.objectStoreNames.contains(PACKAGE_STORE_NAME)) {
                db.deleteObjectStore(PACKAGE_STORE_NAME);
              }
              var packages = db.createObjectStore(PACKAGE_STORE_NAME);

              if (db.objectStoreNames.contains(METADATA_STORE_NAME)) {
                db.deleteObjectStore(METADATA_STORE_NAME);
              }
              var metadata = db.createObjectStore(METADATA_STORE_NAME);
            };
            openRequest.onsuccess = (event) => {
              var db = /** @type {IDBDatabase} */ (event.target.result);
              resolve(db);
            };
            openRequest.onerror = reject;
          });
        }

        // This is needed as chromium has a limit on per-entry files in IndexedDB
        // https://cs.chromium.org/chromium/src/content/renderer/indexed_db/webidbdatabase_impl.cc?type=cs&sq=package:chromium&g=0&l=177
        // https://cs.chromium.org/chromium/src/out/Debug/gen/third_party/blink/public/mojom/indexeddb/indexeddb.mojom.h?type=cs&sq=package:chromium&g=0&l=60
        // We set the chunk size to 64MB to stay well-below the limit
        var CHUNK_SIZE = 64 * 1024 * 1024;

        async function cacheRemotePackage(db, packageName, packageData, packageMeta) {
          var transactionPackages = db.transaction([PACKAGE_STORE_NAME], IDB_RW);
          var packages = transactionPackages.objectStore(PACKAGE_STORE_NAME);
          var chunkSliceStart = 0;
          var nextChunkSliceStart = 0;
          var chunkCount = Math.ceil(packageData.byteLength / CHUNK_SIZE);
          var finishedChunks = 0;

          return new Promise((resolve, reject) => {
            for (var chunkId = 0; chunkId < chunkCount; chunkId++) {
              nextChunkSliceStart += CHUNK_SIZE;
              var putPackageRequest = packages.put(
                packageData.slice(chunkSliceStart, nextChunkSliceStart),
                `package/${packageName}/${chunkId}`
              );
              chunkSliceStart = nextChunkSliceStart;
              putPackageRequest.onsuccess = (event) => {
                finishedChunks++;
                if (finishedChunks == chunkCount) {
                  var transaction_metadata = db.transaction(
                    [METADATA_STORE_NAME],
                    IDB_RW
                  );
                  var metadata = transaction_metadata.objectStore(METADATA_STORE_NAME);
                  var putMetadataRequest = metadata.put(
                    {
                      'uuid': packageMeta.uuid,
                      'chunkCount': chunkCount
                    },
                    `metadata/${packageName}`
                  );
                  putMetadataRequest.onsuccess = (event) => resolve(packageData);
                  putMetadataRequest.onerror = reject;
                }
              };
              putPackageRequest.onerror = reject;
            }
          });
        }

        /*
         * Check if there's a cached package, and if so whether it's the latest available.
         * Resolves to the cached metadata, or `null` if it is missing or out-of-date.
         */
        async function checkCachedPackage(db, packageName) {
          var transaction = db.transaction([METADATA_STORE_NAME], IDB_RO);
          var metadata = transaction.objectStore(METADATA_STORE_NAME);
          var getRequest = metadata.get(`metadata/${packageName}`);
          return new Promise((resolve, reject) => {
            getRequest.onsuccess = (event) => {
              var result = event.target.result;
              if (result && PACKAGE_UUID === result['uuid']) {
                resolve(result);
              } else {
                resolve(null);
              }
            }
            getRequest.onerror = reject;
          });
        }

        async function fetchCachedPackage(db, packageName, metadata) {
          var transaction = db.transaction([PACKAGE_STORE_NAME], IDB_RO);
          var packages = transaction.objectStore(PACKAGE_STORE_NAME);

          var chunksDone = 0;
          var totalSize = 0;
          var chunkCount = metadata['chunkCount'];
          var chunks = new Array(chunkCount);

          return new Promise((resolve, reject) => {
            for (var chunkId = 0; chunkId < chunkCount; chunkId++) {
              var getRequest = packages.get(`package/${packageName}/${chunkId}`);
              getRequest.onsuccess = (event) => {
                if (!event.target.result) {
                  reject(`CachedPackageNotFound for: ${packageName}`);
                  return;
                }
                // If there's only 1 chunk, there's nothing to concatenate it with so we can just return it now
                if (chunkCount == 1) {
                  resolve(event.target.result);
                } else {
                  chunksDone++;
                  totalSize += event.target.result.byteLength;
                  chunks.push(event.target.result);
                  if (chunksDone == chunkCount) {
                    if (chunksDone == 1) {
                      resolve(event.target.result);
                    } else {
                      var tempTyped = new Uint8Array(totalSize);
                      var byteOffset = 0;
                      for (var chunkId in chunks) {
                        var buffer = chunks[chunkId];
                        tempTyped.set(new Uint8Array(buffer), byteOffset);
                        byteOffset += buffer.byteLength;
                        buffer = undefined;
                      }
                      chunks = undefined;
                      resolve(tempTyped.buffer);
                      tempTyped = undefined;
                    }
                  }
                }
              };
              getRequest.onerror = reject;
            }
          });
        }

      async function processPackageData(arrayBuffer) {
        assert(arrayBuffer, 'Loading data file failed.');
        assert(arrayBuffer.constructor.name === ArrayBuffer.name, 'bad input to processPackageData ' + arrayBuffer.constructor.name);
        var byteArray = new Uint8Array(arrayBuffer);
        var curr;
        // Reuse the bytearray from the XHR as the source for file reads.
          for (var file of metadata['files']) {
            var name = file['filename'];
            var data = byteArray.subarray(file['start'], file['end']);
            // canOwn this data in the filesystem, it is a slice into the heap that will never change
        Module['FS_createDataFile'](name, null, data, true, true, true);
          }
          Module['removeRunDependency']('datafile_F:/Games_Pinkerton/GTA/re3-miami/build/web/reVC-data.data');
      }
      Module['addRunDependency']('datafile_F:/Games_Pinkerton/GTA/re3-miami/build/web/reVC-data.data');

      if (!Module['preloadResults']) Module['preloadResults'] = {};

        async function preloadFallback(error) {
          console.error(error);
          console.error('falling back to default preload behavior');
          await processPackageData(await fetchRemotePackage(REMOTE_PACKAGE_NAME, REMOTE_PACKAGE_SIZE));
        }

        // reVC web-lite: the page unpacks the data straight into one buffer (Module.reVCLoadPackage), no IndexedDB copy
        if (Module['reVCLoadPackage'] && Module['reVCLoadPackage']()) {
          await processPackageData(await Module['reVCLoadPackage']());
        } else
        try {
          var db = await openDatabase();
          var pkgMetadata = await checkCachedPackage(db, PACKAGE_PATH + PACKAGE_NAME);
          var useCached = !!pkgMetadata;
          Module['preloadResults'][PACKAGE_NAME] = {fromCache: useCached};
          if (useCached) {
            await processPackageData(await fetchCachedPackage(db, PACKAGE_PATH + PACKAGE_NAME, pkgMetadata));
          } else {
            var packageData = await fetchRemotePackage(REMOTE_PACKAGE_NAME, REMOTE_PACKAGE_SIZE);
            try {
              await processPackageData(await cacheRemotePackage(db, PACKAGE_PATH + PACKAGE_NAME, packageData, {uuid:PACKAGE_UUID}))
            } catch (error) {
              console.error(error);
              await processPackageData(packageData);
            }
          }
        } catch(e) {
          await preloadFallback(e);
        }

        Module['setStatus'] && Module['setStatus']('Downloading...');

    }
    // Detect whether the module JS file has already been loaded.
    if (Module['FS_createPath']) {
      runWithFS(Module);
    } else {
      if (!Module['preRun']) Module['preRun'] = [];
      Module['preRun'].push(runWithFS); // FS is not initialized yet, wait for it
    }

    }
    loadPackage({"files": [{"filename": "/Audio/RADIO.mp3", "start": 0, "end": 630381}, {"filename": "/Audio/sfx.RAW", "start": 630381, "end": 15675341}, {"filename": "/Audio/sfx.SDT", "start": 15675341, "end": 15874161}, {"filename": "/Audio/sound.cache", "start": 15874161, "end": 15879057}, {"filename": "/TEXT/american.gxt", "start": 15879057, "end": 16302405}, {"filename": "/TEXT/russian.gxt", "start": 16302405, "end": 16723981}, {"filename": "/anim/cuts.dir", "start": 16723981, "end": 16728717}, {"filename": "/data/WATERPRO.DAT", "start": 16728717, "end": 16750161}, {"filename": "/data/animviewer.dat", "start": 16750161, "end": 16751294}, {"filename": "/data/carcols.dat", "start": 16751294, "end": 16759477}, {"filename": "/data/default.dat", "start": 16759477, "end": 16760007}, {"filename": "/data/default.ide", "start": 16760007, "end": 16781228}, {"filename": "/data/fistfite.dat", "start": 16781228, "end": 16783226}, {"filename": "/data/gta_vc.dat", "start": 16783226, "end": 16785852}, {"filename": "/data/handling.cfg", "start": 16785852, "end": 16811934}, {"filename": "/data/info.zon", "start": 16811934, "end": 16822584}, {"filename": "/data/map.zon", "start": 16822584, "end": 16824773}, {"filename": "/data/navig.zon", "start": 16824773, "end": 16825546}, {"filename": "/data/object.dat", "start": 16825546, "end": 16852254}, {"filename": "/data/occlu.ipl", "start": 16852254, "end": 16874327}, {"filename": "/data/particle.cfg", "start": 16874327, "end": 16891886}, {"filename": "/data/paths/flight.dat", "start": 16891886, "end": 16900262}, {"filename": "/data/paths/flight2.dat", "start": 16900262, "end": 16903876}, {"filename": "/data/paths/flight3.dat", "start": 16903876, "end": 16916166}, {"filename": "/data/paths/spath0.dat", "start": 16916166, "end": 16918052}, {"filename": "/data/ped.dat", "start": 16918052, "end": 16920118}, {"filename": "/data/pedgrp.dat", "start": 16920118, "end": 16928626}, {"filename": "/data/pedstats.dat", "start": 16928626, "end": 16931905}, {"filename": "/data/surface.dat", "start": 16931905, "end": 16932481}, {"filename": "/data/timecyc.dat", "start": 16932481, "end": 16979010}, {"filename": "/data/water.dat", "start": 16979010, "end": 16980329}, {"filename": "/data/weapon.dat", "start": 16980329, "end": 16987237}, {"filename": "/models/INTRO.TXD", "start": 16987237, "end": 17071973}, {"filename": "/models/MISC.TXD", "start": 17071973, "end": 17095949}, {"filename": "/models/coll/peds.col", "start": 17095949, "end": 17117426}, {"filename": "/models/fonts.txd", "start": 17117426, "end": 17642010}, {"filename": "/models/fonts_r.txd", "start": 17642010, "end": 18166594}, {"filename": "/models/fronten1.txd", "start": 18166594, "end": 18364650}, {"filename": "/models/fronten2.txd", "start": 18364650, "end": 19113234}, {"filename": "/models/generic.txd", "start": 19113234, "end": 19375802}, {"filename": "/models/generic/air_vlo.DFF", "start": 19375802, "end": 19382718}, {"filename": "/models/generic/arrow.DFF", "start": 19382718, "end": 19387567}, {"filename": "/models/generic/player.bmp", "start": 19387567, "end": 19454179}, {"filename": "/models/generic/wheels.DFF", "start": 19454179, "end": 19550246}, {"filename": "/models/generic/wheels.TXD", "start": 19550246, "end": 19574222}, {"filename": "/models/generic/zonecylb.DFF", "start": 19574222, "end": 19576482}, {"filename": "/models/gta3.dir", "start": 19576482, "end": 19769858}, {"filename": "/models/hud.txd", "start": 19769858, "end": 19877034}, {"filename": "/models/particle.txd", "start": 19877034, "end": 20331730}, {"filename": "/neo/carTweakingTable.dat", "start": 20331730, "end": 20339117}, {"filename": "/neo/neo.txd", "start": 20339117, "end": 20368085}, {"filename": "/neo/rimTweakingTable.dat", "start": 20368085, "end": 20376959}, {"filename": "/neo/worldTweakingTable.dat", "start": 20376959, "end": 20378172}, {"filename": "/txd/INTRO3.TXD", "start": 20378172, "end": 20641508}, {"filename": "/txd/LOADSC0.TXD", "start": 20641508, "end": 20904844}, {"filename": "/txd/LOADSC1.TXD", "start": 20904844, "end": 21168180}, {"filename": "/txd/LOADSC10.TXD", "start": 21168180, "end": 21431516}, {"filename": "/txd/LOADSC11.TXD", "start": 21431516, "end": 21694852}, {"filename": "/txd/LOADSC12.TXD", "start": 21694852, "end": 21958188}, {"filename": "/txd/LOADSC13.TXD", "start": 21958188, "end": 22221524}, {"filename": "/txd/LOADSC2.TXD", "start": 22221524, "end": 22484860}, {"filename": "/txd/LOADSC3.TXD", "start": 22484860, "end": 22748196}, {"filename": "/txd/LOADSC4.TXD", "start": 22748196, "end": 23011532}, {"filename": "/txd/LOADSC5.TXD", "start": 23011532, "end": 23274868}, {"filename": "/txd/LOADSC6.TXD", "start": 23274868, "end": 23538204}, {"filename": "/txd/LOADSC7.TXD", "start": 23538204, "end": 23801540}, {"filename": "/txd/LOADSC8.TXD", "start": 23801540, "end": 24064876}, {"filename": "/txd/LOADSC9.TXD", "start": 24064876, "end": 24328212}, {"filename": "/txd/SPLASH1.TXD", "start": 24328212, "end": 24460476}, {"filename": "/txd/SPLASH2.TXD", "start": 24460476, "end": 24592740}, {"filename": "/txd/SPLASH3.TXD", "start": 24592740, "end": 24592780}, {"filename": "/txd/intro1.txd", "start": 24592780, "end": 24856116}, {"filename": "/txd/intro1_en.txd", "start": 24856116, "end": 25119452}, {"filename": "/txd/intro2.txd", "start": 25119452, "end": 25382788}, {"filename": "/txd/intro2_en.txd", "start": 25382788, "end": 25646124}, {"filename": "/txd/intro3_en.txd", "start": 25646124, "end": 25909460}, {"filename": "/txd/intro4.txd", "start": 25909460, "end": 26172796}, {"filename": "/txd/intro4_en.txd", "start": 26172796, "end": 26436132}, {"filename": "/txd/outro.txd", "start": 26436132, "end": 26699468}], "remote_package_size": 26699468, "package_uuid": "sha256-0ff56e9c70f0ef433597c24987d5ef80380136186b6d2b9d831d86a4dd29bdc0"});

  })();
