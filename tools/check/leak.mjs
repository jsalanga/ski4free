// Render objects held after repeated course changes; should level off. node tools/check/leak.mjs
import { launch } from './browser.mjs';
const b = await launch(), p = await b.newPage({ viewport: { width: 1000, height: 600 } }); await p.goto('http://localhost:5199/?quality=medium'); await p.waitForFunction('window.__game?.ui?.screen==="title"', null, { timeout: 45000 });
const r = await p.evaluate(async () => { const g = __game, out = []; let live = 0; const O = g.engine.renderer._objects, mk = O.createRenderObject; O.createRenderObject = function (...a) { const o = mk.apply(this, a), d = o.onDispose; live++; o.onDispose = () => { live--; d?.(); }; return o; }; for (let i = 0; i < 10; i++) { g.start(i % 2 ? 'broadway' : 'road-runner', 'ski', true); g.countT = 0.01; await new Promise(q => setTimeout(q, 1500)); out.push(live); } return out; });
console.log('live render objects', r.join(' ')); await b.close(); process.exit(r[9] > r[5] + 15 ? 1 : 0);
