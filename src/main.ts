import { Game } from './game/game';
import { registerPwa } from './pwa/register';
registerPwa();
const game = new Game(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui')!);
(window as any).__game = game;
game.boot().catch(e => { console.error(e); const d = document.createElement('div'); d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;color:#fff;font:18px system-ui;padding:24px;text-align:center'; d.textContent = 'The mountain could not load. Check your connection and reload the page.'; document.body.append(d); });
