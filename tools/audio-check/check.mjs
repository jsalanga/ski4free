// Offline audio measurements. Usage: node tools/audio-check/check.mjs [layers music sfx mix clicks nodes live]
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { launch } from '../check/browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { port: 5220, strictPort: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] } });
await server.listen();
const browser = await launch();
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://localhost:5220/tools/audio-check/index.html');
  await page.waitForFunction(() => window.suites);
  const names = process.argv.slice(2).length ? process.argv.slice(2) : ['layers', 'music', 'sfx', 'mix', 'clicks', 'nodes', 'live'];
  for (const n of names) {
    const started = Date.now(), r = await page.evaluate(n => window.suites[n](), n);
    console.log(`\n== ${n} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
    for (const [k, v] of Object.entries(r)) console.log(k.padEnd(20), typeof v === 'string' ? v : JSON.stringify(v));
  }
  if (errors.length) console.log('\nPAGE ERRORS', errors.slice(0, 8));
} finally { await browser.close(); await server.close(); }
