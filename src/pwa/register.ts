const CHECK_EVERY = 5 * 60_000;
/**
 * Offline support and updates, in production builds only. When a newer build has been downloaded, asks the player to reload.
 * `busy` says whether a run is under way; the prompt waits for a menu, a pause or the results.
 */
export function registerPwa(busy: () => boolean) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker; let asked: ServiceWorker | null = null, dismissed: ServiceWorker | null = null, accepted = false;
  // Reload once the new version has taken over, in every open tab that had an older one
  let had = !!sw.controller; sw.addEventListener('controllerchange', () => { if (had && (accepted || !busy())) location.reload(); had = true; });
  addEventListener('load', async () => {
    try {
      const reg = await sw.register('./sw.js', { updateViaCache: 'none' }), look = () => { reg.update().catch(() => { /* offline */ }); };
      setInterval(look, CHECK_EVERY); document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); }); addEventListener('online', look);
      setInterval(() => {
        const w = reg.waiting, box = document.getElementById('update'); if (box) box.hidden = busy(); if (!w || !sw.controller || w === asked || w === dismissed || busy()) return; asked = w; box?.remove();
        prompt(() => { accepted = true; (reg.waiting ?? w).postMessage('update'); }, () => { dismissed = w; });
      }, 1000);
    } catch (e) { console.warn('Offline mode unavailable', e); }
  });
}
function prompt(reload: () => void, later: () => void) {
  const d = document.createElement('div'), t = document.createElement('p'), a = document.createElement('button'), b = document.createElement('button'); d.id = 'update'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-label', 'Update ready');
  t.textContent = 'A new version of Ski4Free is ready.'; a.textContent = 'Reload now'; b.textContent = 'Later'; a.className = 'go';
  a.onclick = () => { a.disabled = true; a.textContent = 'Reloading…'; reload(); }; b.onclick = () => { d.remove(); later(); };
  // Keep these taps and keys away from the game underneath
  for (const n of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup', 'touchstart', 'touchend']) d.addEventListener(n, e => e.stopPropagation());
  d.append(t, a, b); document.body.append(d);
}
