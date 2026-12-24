// Offline support: the whole game, mountain data included, is cached on install and served cache-first.
// Files are stored by content hash, so an update only downloads what changed.
const CACHE = 'ski4free-__VERSION__', FILES = __FILES__;
const key = f => new URL(f, registration.scope).href + '?h=' + FILES[f];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => Promise.all(Object.keys(FILES).map(async f => {
  const k = key(f), had = await caches.match(k, { ignoreVary: true }); if (had) return c.put(k, had);
  const r = await fetch(k, { cache: 'reload' }); if (!r.ok) throw new Error(`${f}: ${r.status}`); return c.put(k, r);
})))));
// A new build waits until the player agrees to reload, so a run is never interrupted.
self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => /^(ski4free|fall-line)-/.test(n) && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(registration.scope)) return;
  const path = './' + decodeURI(u.pathname).slice(new URL(registration.scope).pathname.length), f = path in FILES ? path : e.request.mode === 'navigate' ? './' : null; if (!f) return;
  e.respondWith(caches.open(CACHE).then(async c => (await c.match(key(f), { ignoreVary: true })) ?? fetch(e.request)));
});
