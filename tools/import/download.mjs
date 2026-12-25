// Stage 1: fetch USGS elevation and NAIP imagery into data-raw/cache (cached, 3 at once).
import fs from 'node:fs';
import path from 'node:path';
import { CACHE, E0, N0, ZONE, PAD, FT, FS, FARS, FARN, IMG, IT } from './lib.mjs';

const DEM = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage';
const NAIP = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage';
fs.mkdirSync(CACHE, { recursive: true });
const jobs = [];
const add = (file, base, p) => jobs.push({ file: path.join(CACHE, file), url: base + '?' + new URLSearchParams({ bboxSR: 26900 + ZONE, imageSR: 26900 + ZONE, f: 'image', interpolation: 'RSP_BilinearInterpolation', ...p }) });
const dem = { format: 'tiff', pixelType: 'F32' };

// fine tiles: pixel centre of mosaic (0,0) is at x=z=-(1024+PAD)*2
const w = E0 - (1024 + PAD) * 2 - 1, n = N0 + (1024 + PAD) * 2 + 1;
for (let ty = 0; ty < FT; ty++) for (let tx = 0; tx < FT; tx++)
  add(`dem_${tx}_${ty}.tif`, DEM, { ...dem, bbox: [w + tx * FS * 2, n - (ty + 1) * FS * 2, w + (tx + 1) * FS * 2, n - ty * FS * 2].join(), size: `${FS},${FS}` });
// far: 32 m pixels; pairs average onto the 64 m samples x=(i-512)*64
const fw = E0 - 512 * 64 - 32, fn = N0 + 512 * 64 + 32, fs2 = FARN / 2;
for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++)
  add(`far_${tx}_${ty}.tif`, DEM, { ...dem, bbox: [fw + tx * fs2 * FARS, fn - (ty + 1) * fs2 * FARS, fw + (tx + 1) * fs2 * FARS, fn - ty * fs2 * FARS].join(), size: `${fs2},${fs2}` });
const is = IMG / IT, iw = E0 - IMG / 2, inn = N0 + IMG / 2;
for (let ty = 0; ty < IT; ty++) for (let tx = 0; tx < IT; tx++) for (const [kind, bands] of [['rgb', '0,1,2'], ['nir', '3,0,1']])
  add(`${kind}_${tx}_${ty}.jpg`, NAIP, { format: 'jpg', bandIds: bands, bbox: [iw + tx * is, inn - (ty + 1) * is, iw + (tx + 1) * is, inn - ty * is].join(), size: `${is},${is}` });

// lossless tiles from an earlier fetch are accepted in place of jpg
const have_ = f => fs.existsSync(f) || fs.existsSync(f.replace(/jpg$/, 'png'));
let total = 0;
async function get({ file, url }) {
  if (have_(file)) return;
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(110000), headers: { 'User-Agent': 'terrain-import/1.0' } });
      const b = Buffer.from(await r.arrayBuffer());
      const ok = r.ok && (file.endsWith('.tif') ? b.toString('latin1', 0, 2) === 'II' : b[0] === 0xff);
      if (!ok) throw new Error(`HTTP ${r.status} ${b.toString('utf8', 0, 200)}`);
      fs.writeFileSync(file + '.part', b); fs.renameSync(file + '.part', file); total += b.length;
      return;
    } catch (e) {
      if (k >= 4) throw new Error(`${path.basename(file)}: ${e.message}`);
      await new Promise(s => setTimeout(s, 1500 * (k + 1)));
    }
  }
}
const limit = Number(process.env.BUDGET_MS ?? 50000), t0 = Date.now(), queue = [...jobs], errors = [];
await Promise.all(Array.from({ length: 3 }, async () => {
  while (queue.length && Date.now() - t0 < limit) await get(queue.shift()).catch(e => errors.push(e.message));
}));
const have = jobs.filter(j => have_(j.file)).length;
console.log(`${have}/${jobs.length} files cached, ${(total / 1e6).toFixed(1)} MB this run`, errors.join('; '));
if (have < jobs.length) process.exitCode = 1;
