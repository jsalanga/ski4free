// Offline support: the game, its first mountain and first two riders are cached on install and served cache-first. The other mountains and riders, and the detailed models of the Cinematic setting, are kept once opened.
// Files are stored by content hash, so an update only downloads what changed.
const CACHE = 'ski4free-__VERSION__', FILES = __FILES__;
const later = f => (f.startsWith('./mountains/') && !f.startsWith('./mountains/mammoth/')) || /^\.\/models\/(moss|rio|sable|pip)\b/.test(f) || f.startsWith('./art/');
const key = f => new URL(f, registration.scope).href + '?h=' + FILES[f];
/** True when a response holds exactly the file this build was made with. */
const genuine = async (r, f) => { const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer())); return Array.from(d.subarray(0, 6), b => b.toString(16).padStart(2, '0')).join('') === FILES[f]; };
// The host may briefly serve the previous build's files after a deploy: wait and retry rather than store them
async function download(f) {
  for (let i = 0; ; i++) {
    const r = await fetch(key(f), { cache: 'reload' }); if (r.ok && await genuine(r, f)) return r;
    if (i === 3) throw new Error(`${f}: ${r.ok ? 'not the expected version' : r.status}`); await new Promise(q => setTimeout(q, 4000));
  }
}
async function keep(c, f) { const had = await caches.match(key(f), { ignoreVary: true }), ok = had && await genuine(had, f); await c.put(key(f), ok ? had : await download(f)); }
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(async c => {
  const all = Object.keys(FILES); await Promise.all(all.filter(f => !later(f)).map(f => keep(c, f)));
  // Then the mountains and riders this player has opened, also when their data changed. A full disk must never block an update, so failing here is fine
  for (const f of all.filter(later)) try { if (await caches.match(key(f), { ignoreSearch: true, ignoreVary: true })) await keep(c, f); } catch { break; }
})));
// A new build waits until the player agrees to reload, so a run is never interrupted.
// On the first visit files arrive before this worker is in charge: the page then says which it used, and they are kept from the browser's own cache
self.addEventListener('message', e => {
  if (e.data === 'update') self.skipWaiting();
  if (Array.isArray(e.data?.used)) e.waitUntil((async () => { const c = await caches.open(CACHE); for (const f of e.data.used) if (f in FILES && later(f) && !await c.match(key(f), { ignoreVary: true })) try { const r = await fetch(new URL(f, registration.scope).href, { cache: 'force-cache' }); if (r.ok && await genuine(r, f)) await c.put(key(f), r); } catch { break; } })());
});
// Leave the caches alone while an even newer build is on its way in: that build cleans up when its turn comes
self.addEventListener('activate', e => e.waitUntil((async () => {
  if (!registration.installing && !registration.waiting) await Promise.all((await caches.keys()).filter(n => /^(ski4free|fall-line)-/.test(n) && n !== CACHE).map(n => caches.delete(n)));
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(registration.scope)) return;
  const path = './' + decodeURI(u.pathname).slice(new URL(registration.scope).pathname.length), f = path in FILES ? path : e.request.mode === 'navigate' ? './' : null; if (!f) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const had = await c.match(key(f), { ignoreVary: true }); if (had) return had;
    const r = await fetch(key(f), { cache: 'reload' }); const good = r.ok && await genuine(r, f); if (good) await c.put(key(f), r.clone()).catch(() => {});
    return good || !later(f) ? r : Response.error(); // repairs a missing entry; never mixes two versions of a mountain
  }));
});
