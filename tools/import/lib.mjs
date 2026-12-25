// Shared constants, projection, GeoTIFF reader and raw-source access.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { clamp, smooth } from './math.mjs';
import { MOUNTAINS } from './mountains.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// Which mountain: MOUNTAIN=id, or the id as a script argument.
export const ID = process.env.MOUNTAIN ?? process.argv.slice(2).find(a => Object.hasOwn(MOUNTAINS, a)) ?? 'mammoth';
export const CONFIG = MOUNTAINS[ID];
if (!CONFIG) throw new Error('unknown mountain ' + ID);
export const CACHE = process.env.CACHE_DIR ?? path.join(ROOT, 'data-raw/cache', CONFIG.cache);
export const PREVIEW = process.env.PREVIEW_DIR ?? CACHE;
export const OUT = process.env.OUT_DIR ?? path.join(ROOT, 'public/mountains', ID);
export const OSM = path.join(ROOT, CONFIG.osm);

// UTM zone of the grid: 11 (California) unless a mountain says otherwise (12 for Utah).
export const ZONE = CONFIG.zone ?? 11;
export function utm({ lat, lon }) {
  const a = 6378137, f = 1 / 298.257222101, e = f * (2 - f), k0 = .9996, R = Math.PI / 180, lon0 = ZONE * 6 - 183;
  const p = lat * R, l = (lon - lon0) * R, ep = e / (1 - e), N = a / Math.sqrt(1 - e * Math.sin(p) ** 2);
  const t = Math.tan(p) ** 2, c = ep * Math.cos(p) ** 2, A = l * Math.cos(p);
  const M = a * ((1 - e / 4 - 3 * e * e / 64 - 5 * e ** 3 / 256) * p - (3 * e / 8 + 3 * e * e / 32 + 45 * e ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e * e / 256 + 45 * e ** 3 / 1024) * Math.sin(4 * p) - 35 * e ** 3 / 3072 * Math.sin(6 * p));
  return [k0 * N * (A + (1 - t + c) * A ** 3 / 6) + 5e5, k0 * (M + N * Math.tan(p) * (A * A / 2 + (5 - t + 9 * c + 4 * c * c) * A ** 4 / 24))];
}
const even = v => Math.round(v / 2) * 2;
const [ce, cn] = utm(CONFIG.centre);
export const E0 = even(ce), N0 = even(cn), BASE = CONFIG.base;
export const toXZ = g => { const [e, n] = utm(g); return [e - E0, N0 - n]; };

// Fine source: 2 m pixels, centres on grid points, with a 64 px margin around the 2048 grid.
export const PAD = 64, FN = 2048 + 2 * PAD, FT = 4, FS = FN / FT;
// Far source: 32 m pixels, box filtered to 64 m.
export const FARS = 32, FARN = 2048;
// Imagery: 1 m pixels covering the fine grid, pixel (i,j) centre at x=i-2048+0.5.
export const IMG = 4096, IT = 4;

export function readTiff(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 2) !== 'II') throw new Error('not a TIFF: ' + file);
  const o = b.readUInt32LE(4), n = b.readUInt16LE(o), T = {};
  for (let i = 0; i < n; i++) {
    const p = o + 2 + i * 12, k = b.readUInt16LE(p), ty = b.readUInt16LE(p + 2), c = b.readUInt32LE(p + 4);
    const sz = { 3: 2, 4: 4, 11: 4, 12: 8 }[ty]; if (!sz) continue;
    const q = sz * c <= 4 ? p + 8 : b.readUInt32LE(p + 8);
    T[k] = Array.from({ length: c }, (_, j) => ty === 3 ? b.readUInt16LE(q + j * 2) : ty === 4 ? b.readUInt32LE(q + j * 4) : ty === 12 ? b.readDoubleLE(q + j * 8) : b.readFloatLE(q + j * 4));
  }
  const W = T[256][0], H = T[257][0], tw = T[322][0], th = T[323][0], across = Math.ceil(W / tw);
  if (T[259] && T[259][0] !== 1) throw new Error('compressed TIFF');
  const data = new Float32Array(W * H);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++)
    data[r * W + c] = b.readFloatLE(T[324][Math.floor(r / th) * across + Math.floor(c / tw)] + ((r % th) * tw + (c % tw)) * 4);
  return { W, H, data, px: T[33550][0], X0: T[33922][3], Y0: T[33922][4] };
}

/** Raw elevation mosaic FN x FN (metres above sea level); index (i,j) is x=(i-PAD-1024)*2, z=(j-PAD-1024)*2. */
export function loadFine() {
  const out = new Float32Array(FN * FN);
  for (let ty = 0; ty < FT; ty++) for (let tx = 0; tx < FT; tx++) {
    const t = readTiff(path.join(CACHE, `dem_${tx}_${ty}.tif`));
    for (let r = 0; r < FS; r++) out.set(t.data.subarray(r * FS, (r + 1) * FS), (ty * FS + r) * FN + tx * FS);
  }
  return out;
}
export function bilinear(a, w, h, c, r) {
  c = Math.max(0, Math.min(w - 1.001, c)); r = Math.max(0, Math.min(h - 1.001, r));
  const i = c | 0, j = r | 0, u = c - i, v = r - j, k = j * w + i;
  return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + w] * (1 - u) + a[k + w + 1] * u) * v;
}
export const rawAt = (raw, x, z) => bilinear(raw, FN, FN, x / 2 + 1024 + PAD, z / 2 + 1024 + PAD);

export { clamp, smooth };

export function gauss(src, w, h, sigma) {
  const r = Math.ceil(sigma * 2.5), k = [];
  let s = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); k.push(v); s += v; }
  const K = Float32Array.from(k, v => v / s), tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0; for (let i = -r; i <= r; i++) a += K[i + r] * src[y * w + (x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i)];
    tmp[y * w + x] = a;
  }
  for (let y = 0; y < h; y++) {
    for (let i = -r; i <= r; i++) {
      const row = (y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i) * w, kk = K[i + r];
      for (let x = 0; x < w; x++) out[y * w + x] += kk * tmp[row + x];
    }
  }
  return out;
}

/** Visit grid cells near a polyline. cb(index, distance, segment, t). Cell (i,j) sits at (x0+i*sp, z0+j*sp). */
export function stamp(pts, radius, n, x0, sp, cb) {
  for (let s = 0; s + 1 < pts.length; s++) {
    const [ax, az] = pts[s], [bx, bz] = pts[s + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1e-9;
    const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - radius - x0) / sp)), i1 = Math.min(n - 1, Math.floor((Math.max(ax, bx) + radius - x0) / sp));
    const j0 = Math.max(0, Math.ceil((Math.min(az, bz) - radius - x0) / sp)), j1 = Math.min(n - 1, Math.floor((Math.max(az, bz) + radius - x0) / sp));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = x0 + i * sp, pz = x0 + j * sp, t = clamp(((px - ax) * dx + (pz - az) * dz) / L2, 0, 1);
      const d = Math.hypot(px - ax - t * dx, pz - az - t * dz);
      if (d <= radius) cb(j * n + i, d, s, t);
    }
  }
}
