// Loads the published site, rides for a few seconds and checks it installs for offline use. node tools/check/live.mjs [url]
import { launch } from './browser.mjs';
const url = process.argv[2] ?? 'https://jsalanga.github.io/ski4free/', b = await launch(), errs = []; let bad = 0; const ok = (n, v, x = '') => { console.log(v ? 'PASS' : 'FAIL', n, x); if (!v) bad++; };
for (const [name, o] of [['desktop', { viewport: { width: 1600, height: 900 } }], ['phone', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const c = await b.newContext(o), p = await c.newPage(), t0 = Date.now(); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(e.message));
  await p.goto(url); await p.waitForFunction('window.__game?.ui?.screen==="title"', null, { timeout: 45000 }); const load = ((Date.now() - t0) / 1000).toFixed(1); const n = await p.evaluate(() => { __game.start('broadway', 'ski', true); return __game.engine.backend; }); await p.waitForTimeout(7000); const v = await p.evaluate(() => __game.rider.speed * 2.237); ok(`${name} loads and rides`, v > 10, `${load}s ${n} ${v.toFixed(0)} mph`); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 }); ok(`${name} ready offline`, true); await p.screenshot({ path: `shots/e2e/live-${name}.png` }); await c.close();
}
ok('no console errors', !errs.length, errs.slice(0, 3).join(' | ')); await b.close(); process.exit(bad ? 1 : 0);
