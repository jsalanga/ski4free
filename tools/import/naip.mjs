// Fills imagery tiles the USGS server will not serve, from the same NAIP photos on Microsoft's Planetary Computer (public, no account). Reads only the
// parts of the file it needs. node naip.mjs <id> <stac item> [--compare rgb_0_3,nir_1_3]   compare: measures against tiles we have, writes nothing
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { execFileSync } from 'node:child_process';
import { CACHE, E0, N0, IMG, IT } from './lib.mjs';
const item = process.argv[3], c = process.argv.indexOf('--compare'), is = IMG / IT, API = 'https://planetarycomputer.microsoft.com/api/';
const get = async (u, range) => { for (let k = 0; ; k++) try { const r = await fetch(u, { headers: { 'User-Agent': 'terrain-import/1.0', ...(range && { Range: `bytes=${range[0]}-${range[1]}` }) }, signal: AbortSignal.timeout(40000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); } catch (e) { if (k > 3) throw e; } };
const json = async u => JSON.parse(await get(API + u)), [meta, sas] = await Promise.all([json('stac/v1/collections/naip/items/' + item), json('sas/v1/token/naip')]), url = meta.assets.image.href + '?' + sas.token;
const h = await get(url, [0, 1048575]), big = h.readUInt16LE(2) === 43, W = big ? 8 : 4, num = p => big ? Number(h.readBigUInt64LE(p)) : h.readUInt32LE(p);
let d = num(big ? 8 : 4), n = big ? num(d) : h.readUInt16LE(d), T = {}; d += big ? 8 : 2;
const SZ = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 12: 8, 16: 8 };
for (let i = 0; i < n; i++) { const p = d + i * (big ? 20 : 12), type = h.readUInt16LE(p + 2), cnt = num(p + 4), at = SZ[type] * cnt <= W ? p + 4 + W : num(p + 4 + W); T[h.readUInt16LE(p)] = () => Array.from({ length: cnt }, (_, j) => { const q = at + j * SZ[type]; return type === 3 ? h.readUInt16LE(q) : type === 4 ? h.readUInt32LE(q) : type === 16 ? Number(h.readBigUInt64LE(q)) : type === 12 ? h.readDoubleLE(q) : h[q]; }); }
const [w] = T[256](), [ht] = T[257](), [tw] = T[322](), [px] = T[33550](), tie = T[33922](), offs = T[324](), lens = T[325](), pred = T[317]?.()[0], across = Math.ceil(w / tw);
if (T[259]()[0] !== 8 || T[277]()[0] !== 4) throw new Error('unexpected format: compression ' + T[259]()[0] + ', bands ' + T[277]()[0]);
const cache = new Map(), block = i => { if (!cache.has(i)) cache.set(i, get(url, [offs[i], offs[i] + lens[i] - 1]).then(b => { const o = zlib.inflateSync(b); if (pred === 2) for (let y = 0; y < tw; y++) for (let k = y * tw * 4 + 4, e = (y + 1) * tw * 4; k < e; k++) o[k] = o[k] + o[k - 4]; return o; })); return cache.get(i); };
async function tile(kind, tx, ty) { // 1 m pixels, bilinear, as the USGS server makes them
  const bands = kind === 'rgb' ? [0, 1, 2] : [3, 0, 1], x0 = (E0 - IMG / 2 + tx * is - tie[3]) / px, y0 = (tie[4] - (N0 + IMG / 2 - ty * is)) / px, x1 = x0 + is / px, y1 = y0 + is / px;
  if (x0 < 1 || y0 < 1 || x1 > w - 2 || y1 > ht - 2) throw new Error(`${kind}_${tx}_${ty} is not inside this photo`);
  const need = []; for (let r = Math.floor(y0 / tw); r <= Math.floor((y1 + 1) / tw); r++) for (let q = Math.floor(x0 / tw); q <= Math.floor((x1 + 1) / tw); q++) need.push(r * across + q);
  const got = new Map(), todo = [...need]; await Promise.all([0, 1, 2, 3].map(async () => { for (let i; (i = todo.shift()) !== undefined;) got.set(i, await block(i)); }));
  const at = (x, y, b) => got.get(Math.floor(y / tw) * across + Math.floor(x / tw))[((y % tw) * tw + x % tw) * 4 + b], out = Buffer.alloc(is * is * 3);
  for (let j = 0; j < is; j++) for (let i = 0; i < is; i++) { const x = x0 + (i + 0.5) / px - 0.5, y = y0 + (j + 0.5) / px - 0.5, X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y; for (let b = 0; b < 3; b++) out[(j * is + i) * 3 + b] = Math.round((at(X, Y, bands[b]) * (1 - f) + at(X + 1, Y, bands[b]) * f) * (1 - g) + (at(X, Y + 1, bands[b]) * (1 - f) + at(X + 1, Y + 1, bands[b]) * f) * g); }
  return out;
}
if (c > 0) for (const name of process.argv[c + 1].split(',')) { const [k, x, y] = name.split('_'), a = await tile(k, +x, +y), b = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(CACHE, name + '.jpg'), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 4e6 });
  console.log(item, name, [0, 1, 2].map(q => { let sa = 0, sb = 0, ab = 0, aa = 0, bb = 0, df = 0; const m = a.length / 3; for (let i = q; i < a.length; i += 3) { const u = a[i], v = b[i]; sa += u; sb += v; ab += u * v; aa += u * u; bb += v * v; df += Math.abs(u - v); } return `match ${((ab / m - sa * sb / m / m) / Math.sqrt((aa / m - (sa / m) ** 2) * (bb / m - (sb / m) ** 2))).toFixed(3)}, off by ${(df / m).toFixed(1)}`; }).join(' | ')); }
else for (let ty = 0; ty < IT; ty++) for (let tx = 0; tx < IT; tx++) for (const k of ['rgb', 'nir']) { const f = path.join(CACHE, `${k}_${tx}_${ty}`); if (fs.existsSync(f + '.jpg') || fs.existsSync(f + '.png')) continue; execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${is}x${is}`, '-i', '-', f + '.png'], { input: await tile(k, tx, ty) }); console.log('made', path.basename(f) + '.png'); }
