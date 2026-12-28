const CHECK_EVERY = 5 * 60_000;
/**
 * Offline support and updates, in production builds only. When a newer build has been downloaded, asks the player to reload.
 * `riding`: controls are live, so the prompt stays hidden. `inRun`: a run would be lost, paused ones included, so never reload unasked.
 */
export function registerPwa(riding: () => boolean, inRun: () => boolean) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker; let asked: unknown = null, stale = false, accepted = false;
  // Another tab may accept an update: follow it, unless that would throw away a run here
  let had = !!sw.controller; sw.addEventListener('controllerchange', () => { if (had) { if (accepted || !inRun()) location.reload(); else stale = true; } had = true; });
  const used = () => { const base = new URL('./', location.href).href; sw.controller?.postMessage({ used: performance.getEntriesByType('resource').map(r => r.name.split('?')[0]).filter(n => n.startsWith(base)).map(n => './' + decodeURI(n.slice(base.length))) }); };
  if (!had) { performance.setResourceTimingBufferSize(600); sw.addEventListener('controllerchange', () => { used(); setTimeout(used, 60_000); }, { once: true }); }
  addEventListener('load', async () => {
    try {
      const reg = await sw.register('./sw.js', { updateViaCache: 'none' }), look = () => { reg.update().catch(() => { /* offline */ }); };
      setInterval(look, CHECK_EVERY); document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); }); addEventListener('online', look);
      setInterval(() => {
        const box = document.getElementById('update'), next = reg.waiting ?? (stale ? 'stale' : null); if (box) box.hidden = riding();
        if (!next || !sw.controller || next === asked || riding()) return; asked = next; box?.remove();
        prompt(() => { accepted = true; if (!reg.waiting) return location.reload(); reg.waiting.postMessage('update'); setTimeout(() => location.reload(), 5000); });
      }, 1000);
    } catch (e) { console.warn('Offline mode unavailable', e); }
  });
}
function prompt(reload: () => void) {
  const d = document.createElement('div'), t = document.createElement('p'), a = document.createElement('button'), b = document.createElement('button'); d.id = 'update'; d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-label', 'Update ready');
  t.textContent = 'A new version of Ski4Free is ready.'; a.textContent = 'Reload now'; b.textContent = 'Later'; a.className = 'go';
  a.onclick = () => { a.disabled = true; a.textContent = 'Reloading…'; reload(); }; b.onclick = () => { d.remove(); };
  // Keep these taps and keys away from the game underneath
  for (const n of ['pointerdown', 'pointerup', 'click', 'keydown', 'keyup', 'touchstart', 'touchend']) d.addEventListener(n, e => e.stopPropagation());
  d.append(t, a, b); document.body.append(d);
}
