// Mountain and run lists at desktop, phone upright and phone sideways. node tools/check/menus.mjs <out> [mountain]
import { mkdirSync } from 'node:fs'; import { launch } from './browser.mjs';
const [out = 'shots/menus', m = 'park-city'] = process.argv.slice(2); mkdirSync(out, { recursive: true }); const b = await launch();
for (const [n, w, h] of [['desktop', 1280, 720], ['tall', 390, 844], ['wide', 844, 390]]) { const touch = n !== 'desktop', p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }); await p.routeWebSocket(/.*/, () => {}); await p.goto(`http://localhost:5199/?quality=${touch ? 'mobile' : 'ultra'}`); await p.waitForFunction('window.__game?.ui?.screen==="title"', null, { timeout: 45000 });
  await p.click('[data-act="start"]:visible'); await p.click('[data-act="mode-score"]:visible'); await p.waitForTimeout(600); await p.screenshot({ path: `${out}/${n}-1mountains.png` });
  console.log(n, await p.evaluate(() => { const e = [...document.querySelectorAll('[data-mountain]')].map(x => x.getBoundingClientRect()); return `${e.length} mountains, last ends at ${Math.round(e.at(-1).bottom)} of ${innerHeight}`; }));
  await p.click(`[data-mountain="${m}"]:visible`); await p.waitForFunction(m => __game.assets.json.id === m && document.querySelector('[data-course]')?.offsetParent, m, { timeout: 60000 }); await p.waitForTimeout(900); await p.screenshot({ path: `${out}/${n}-2runs.png` }); await p.close(); }
await b.close();
