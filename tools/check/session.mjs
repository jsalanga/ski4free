// Three runs in one session through the results screen, with frames right after landings. node tools/check/session.mjs <outDir>
import { mkdirSync } from 'node:fs'; import { launch } from './browser.mjs';
const out = process.argv[2] ?? 'shots/session'; mkdirSync(out, { recursive: true });
const b = await launch(), p = await b.newPage({ viewport: { width: 1600, height: 900 } }), errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push(e.message)); await p.routeWebSocket(/.*/, () => {});
await p.goto('http://localhost:5199/?quality=ultra&' + (process.env.Q ?? '')); await p.waitForFunction('window.__game?.ui?.screen==="title"', null, { timeout: 45000 });
let k = 0; for (const [c, d] of [['south-park', 'board'], ['broadway', 'ski'], ['climax', 'board']]) { k++;
  await p.evaluate(([c, d]) => { const g = __game; g.manual = true; g.start(c, d, { tricks: true }); }, [c, d]);
  // `until`: advance without drawing to the n-th landing plus `after` seconds, or to the results
  const go = (n, after) => p.evaluate(async ([n, after]) => { const g = __game, rd = g.engine.render; g.engine.render = () => {}; let air = false, seen = 0, i = 0; while (i++ < 20000 && g.state !== 'done') { g.frame(1 / 60); const a = g.rider.mode === 'air'; if (air && !a && g.state === 'ride' && ++seen >= n) break; air = a; } if (n > 99) for (let j = 0; j < 400; j++) g.frame(1 / 60); else for (let j = 0; j < after * 60; j++) g.frame(1 / 60); g.engine.render = rd; for (let j = 0; j < 8; j++) { g.frame(1e-5); document.querySelector('.hud-count')?.replaceChildren(); await new Promise(q => setTimeout(q, 40)); } return `${g.state} ${g.ui.screen} ${g.rider.mode} ${(g.rider.progress / g.rider.length).toFixed(2)} above snow ${(g.rider.y - g.assets.field.height(g.rider.x, g.rider.z)).toFixed(2)} m`; }, [n, after]);
  for (const [n, a] of [[1, 0.05], [2, 0.3], [2, 0.8]]) { console.log(k, c, a, await go(n, a)); await p.screenshot({ path: `${out}/${k}-${c}-land${a}.png` }); }
  console.log(k, c, 'results', await go(999, 0)); await p.screenshot({ path: `${out}/${k}-${c}-results.png` }); }
await b.close(); console.log('errors:', errs.join('\n') || 'none');
