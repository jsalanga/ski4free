import { Game } from './game/game';
import { registerPwa } from './pwa/register';

/** Full-screen notice for failures the game can't recover from. */
function fatal(message: string) {
  const d = document.createElement('div'), p = document.createElement('p'), b = document.createElement('button'); d.setAttribute('role', 'alert');
  d.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-content:center;justify-items:center;gap:16px;background:#0d1b3a;color:#fff6ea;font:18px/1.5 system-ui;padding:24px;text-align:center'; p.style.cssText = 'max-width:34em;margin:0'; b.style.cssText = 'font:inherit;font-weight:700;padding:12px 28px;border:0;background:#ff4b2e;color:#0d1b3a;cursor:pointer';
  p.textContent = message; b.textContent = 'Reload'; b.onclick = () => location.reload(); d.append(p, b); document.body.append(d); b.focus();
}
let game: Game | null = null;
registerPwa(() => game?.ui?.screen === 'ride', () => !!game && game.state !== 'boot' && game.state !== 'menu');
try {
  game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui')!); (window as any).__game = game; try { sessionStorage.removeItem('again'); } catch { /* private mode */ } game.onFatal = fatal;
  game.boot().catch(e => { console.error(e); const net = /fetch|network|load|http/i.test(String(e?.message)); fatal(net ? 'The mountain could not load. Check your connection, then reload.' : 'This browser could not start the 3D graphics. Try updating it, or turn on hardware acceleration in its settings.'); });
} catch (e) { console.error(e); fatal('The game could not start. Reload to try again.'); }
