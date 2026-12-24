// The endless mountain moves its origin every 5 km. The picture just before and just after must match. node tools/check/seam.mjs [out]
import { mkdirSync } from 'node:fs'; import { launch } from './browser.mjs';
const out = process.argv[2] ?? 'shots/seam'; mkdirSync(out, { recursive: true }); const b = await launch(); let bad = 0;
for (const tier of ['ultra', 'mobile']) {
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }), errs = []; p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.text().slice(0, 300)); }); p.on('pageerror', e => errs.push(e.message)); await p.routeWebSocket(/.*/, () => {});
  await p.goto(`http://localhost:5199/?quality=${tier}`); await p.waitForFunction('window.__game?.ui?.screen==="title"', null, { timeout: 60000 }); await p.evaluate(() => __game.startClassic('ski', 'SK1FR3', true));
  // Ride at double speed with the snow streaming in, stop right before the move
  const r = await p.evaluate(async () => { const g = __game, rd = g.engine.render; g.manual = true; g.wild.chase.next = 1e9; document.getElementById('ui').style.display = 'none'; g.engine.render = () => {}; for (let i = 0; i < 60 * 260 && g.wild.rider.z < 2499; i++) { g.frame(1 / 60); if (i % 20 === 0) await new Promise(r => setTimeout(r, 1)); } g.engine.render = rd; for (let i = 0; i < 6; i++) { g.frame(1e-5); await new Promise(r => setTimeout(r, 40)); } const w = g.wild; return { z: w.rider.z, dist: w.rider.distance, origin: w.world.origin, forced: w.world.forced, live: w.world.live.length, solids: w.world.obstacles.length }; });
  await p.screenshot({ path: `${out}/${tier}-1-before.png` });
  const q = await p.evaluate(async () => { const g = __game, w = g.wild, o = w.world.origin; let n = 0; while (w.world.origin === o && n++ < 60) g.frame(1 / 120); for (let i = 0; i < 6; i++) { g.frame(1e-5); await new Promise(r => setTimeout(r, 40)); } return { steps: n, z: w.rider.z, dist: w.rider.distance, origin: w.world.origin }; });
  await p.screenshot({ path: `${out}/${tier}-2-after.png` }); const ok = q.origin === 5000 && q.dist - r.dist < 3 && !errs.length; if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', tier, JSON.stringify(r), JSON.stringify(q), errs.slice(0, 3).join('\n')); await p.close();
}
await b.close(); process.exit(bad);
