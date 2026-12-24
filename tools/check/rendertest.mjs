import { launch } from './browser.mjs';
const b = await launch({ uncapped: true });
for (const q of ['', '?gl']) { const p = await b.newPage({ viewport: { width: 2560, height: 1440 } }); p.on('console', m => m.type() == 'error' && console.log('ERR', m.text())); p.on('pageerror', e => console.log('PE', e.message));
  await p.goto('http://localhost:5199/tools/check/rendertest.html' + q); await p.waitForFunction('window.__r', null, { timeout: 25000 }).catch(e => console.log('timeout')); console.log(q || 'webgpu', await p.evaluate('window.__r')); console.log(await p.evaluate(async()=>{const a=await navigator.gpu?.requestAdapter();return a?.info?.vendor+' '+a?.info?.architecture})); await p.close(); }
await b.close();
