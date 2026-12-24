// Fetch any imagery tile the server failed to deliver at half resolution (imagery.mjs rescales it).
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, E0, N0, IMG, IT } from './lib.mjs';
const is = IMG / IT, iw = E0 - IMG / 2, inn = N0 + IMG / 2, jobs = [];
for (let ty = 0; ty < IT; ty++) for (let tx = 0; tx < IT; tx++) for (const [kind, bands] of [['rgb', '0,1,2'], ['nir', '3,0,1']]) {
  const base = path.join(CACHE, `${kind}_${tx}_${ty}`);
  if (fs.existsSync(base + '.png') || fs.existsSync(base + '.jpg')) continue;
  jobs.push([base + '.jpg', 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?' + new URLSearchParams({
    bboxSR: 26911, imageSR: 26911, f: 'image', format: 'jpg', bandIds: bands, size: '512,512', bbox: [iw + tx * is, inn - (ty + 1) * is, iw + (tx + 1) * is, inn - ty * is].join() })]);
}
await Promise.all(jobs.map(async ([file, url]) => {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(80000), headers: { 'User-Agent': 'terrain-import/1.0' } }), b = Buffer.from(await r.arrayBuffer());
    if (b[0] !== 0xff) throw new Error('HTTP ' + r.status);
    fs.writeFileSync(file, b); console.log('got', path.basename(file));
  } catch (e) { console.log('missing', path.basename(file), e.message); }
}));
