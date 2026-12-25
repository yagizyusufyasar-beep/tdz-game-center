// Downloads one Brotli part and unpacks it off the main thread (no page freezes while loading).
// Message in: {url, raw}. Message out: {ok:true, buf} (transferred) or {ok:false, err}.
// the decoder is loaded with the same ?v= as this worker (cache busting)
let BrotliDecode = null;
const ready = import('./brotli-decode.min.js' + self.location.search).then(m => { BrotliDecode = m.BrotliDecode; });
// The page's part cache (cache storage 'reVC-parts', see cachedFetch in index.html): a part downloaded once is taken
// from disk on the next visit. The copy is written before answering, because the page closes this worker right after.
async function getBytes(url) {
  let c = null;
  try { if (self.caches) { c = await caches.open('reVC-parts'); const hit = await c.match(url); if (hit) return await hit.arrayBuffer(); } } catch (e) { c = null; }
  const r = await fetch(url);
  if (!r.ok) throw new Error(r.status + ': ' + url);
  const buf = await r.arrayBuffer();
  if (c) try { await c.put(url, new Response(buf, { headers: { 'Content-Type': 'application/octet-stream' } })); } catch (e) {}
  return buf;
}
self.onmessage = async (e) => {
  const { url, raw, id } = e.data;
  try {
    const buf = await getBytes(url);
    await ready;
    let out;
    if (buf.byteLength === raw) out = new Uint8Array(buf);                 // the server already decoded it (Content-Encoding: br)
    else { const d = BrotliDecode(new Int8Array(buf)); out = new Uint8Array(d.buffer, d.byteOffset, d.length); }
    if (out.length !== raw) throw new Error('bad size after decode: ' + url);
    const b = (out.byteOffset === 0 && out.byteLength === out.buffer.byteLength) ? out.buffer : out.slice().buffer;
    self.postMessage({ id, ok: true, buf: b }, [b]);
  } catch (err) { self.postMessage({ id, ok: false, err: String(err && err.message || err) }); }
};
