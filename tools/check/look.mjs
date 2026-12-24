// Real-physics picture strips of turns, riding switch and grinding. node tools/check/look.mjs [out]
import { mkdirSync } from 'node:fs'; import { launch } from './browser.mjs';
const out = process.argv[2] ?? 'shots/look'; mkdirSync(out, { recursive: true }); const b = await launch(), errs = [];
for (const d of ['ski', 'board']) {
  const p = await b.newPage({ viewport: { width: 480, height: 420 } }); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); p.on('pageerror', e => errs.push(e.message)); await p.routeWebSocket(/.*/, () => {}); await p.goto('http://localhost:5199/?quality=ultra'); await p.waitForFunction('window.__game?.ui?.screen==="title"', null, { timeout: 60000 });
  await p.evaluate(() => { window.sim = n => { const g = __game, rd = g.engine.render; g.engine.render = () => {}; for (let i = 0; i < n; i++) g.frame(1 / 60); g.engine.render = rd; }; window.show = async o => { const g = __game; g.orbit = o; for (let i = 0; i < 4; i++) { g.frame(1e-5); await new Promise(r => setTimeout(r, 30)); } }; });
  const shot = async (n, o) => { await p.evaluate(o => show(o), o); await p.screenshot({ path: `${out}/${d}-${n}.png` }); };
  const start = (c, at) => p.evaluate(([c, d, at]) => { const g = __game; g.manual = true; g.orbit = null; g.start(c, d, false); document.getElementById('ui').style.visibility = 'hidden'; g.countT = 0.01; sim(3); if (at) g.rider.placeAt(at, 15); sim(20); }, [c, d, at]);
  const steer = (s, n) => p.evaluate(([s, n]) => { __game.input.touch.steer = s; sim(n); }, [s, n]);
  await start('broadway', 260); for (const [k, s, n] of [['c1', 0.9, 34], ['c2', -0.9, 16], ['c3', -0.9, 26], ['c4', 0.9, 40]]) { await steer(s, n); await shot(k, null); await shot(k + 'f', [0.5, 4, 1]); } await steer(0, 30);
  await p.evaluate(() => { __game.rider.switchStance = true; __game.input.touch.steer = 0; sim(40); }); await shot('switch', null); await shot('switchf', [0.4, 4, 1.1]);
  const ramp = await p.evaluate(() => { const c = __game.course; const q = c.pieces.find(x => x.piece.size === 'rail'); return { d: q.piece.d, lat: q.piece.lat }; });
  await start('broadway', 5); await p.evaluate(({ lat }) => { const g = __game, r = g.rider, q = g.course.pieces.find(x => x.piece.size === 'rail'), s = Math.sin(q.yaw), c = Math.cos(q.yaw); r.placeAt(q.piece.d - 26, 15); r.x = q.x - s * 26; r.z = q.z - c * 26; r.y = g.assets.field.height(r.x, r.z); r.yaw = q.yaw; r.vx = s * 15; r.vz = c * 15; g.copyPrev(); g.chase.snap(r, g.pos.set(r.x, r.y, r.z), g.assets.field); sim(12); }, ramp);
  await shot('r0', null); const on = await p.evaluate(() => { let i = 0; while (__game.rider.mode !== 'rail' && i++ < 300) sim(1); sim(26); return [__game.rider.mode, i]; }); console.log(d, 'rail', on.join()); await shot('r1', null); await shot('r1f', [0.6, 4, 1]); if (d === 'board') { await p.evaluate(() => { __game.input.touch.steer = 0.9; sim(18); __game.input.touch.steer = 0; sim(12); }); await shot('r2', null); await shot('r2f', [-0.6, 4, 1]); } else { await p.evaluate(() => sim(20)); await shot('r2', null); await shot('r2f', [2.2, 4, 1]); }
  await p.close();
}
await b.close(); console.log('errors', errs.slice(0, 4).join('\n') || 'none'); process.exit(0);
