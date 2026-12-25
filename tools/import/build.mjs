// Stage 2: build public/mountains/<id>/ from the cached sources. Usage: node download.mjs <id> && node build.mjs <id> && node verify.mjs <id>
import fs from 'node:fs';
import path from 'node:path';
import { ID, CONFIG, CACHE, PREVIEW, OUT, OSM, E0, N0, ZONE, BASE, PAD, FN, FARN, toXZ, readTiff, loadFine, bilinear, rawAt, clamp, smooth, gauss, stamp } from './lib.mjs';
import { buildCourse, resample, turn } from './courses.mjs';
import { loadImagery, writePNG } from './imagery.mjs';

const t0 = Date.now(), log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a);
const N = 2048, C = 1024, TAN = d => Math.tan(d * Math.PI / 180);

// ---------- raw terrain ----------
const raw = loadFine();
for (const v of raw) if (!(v > 500 && v < 5000)) throw new Error('bad elevation ' + v);
const slopeOf = (a, w, sp) => {
  const s = new Float32Array(w * w);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const l = a[j * w + Math.max(0, i - 1)], r = a[j * w + Math.min(w - 1, i + 1)], u = a[Math.max(0, j - 1) * w + i], d = a[Math.min(w - 1, j + 1) * w + i];
    s[j * w + i] = Math.hypot(r - l, d - u) / (2 * sp);
  }
  return s;
};
const h2 = gauss(raw, FN, FN, 1), h7 = gauss(raw, FN, FN, 3.5), slope = slopeOf(h2, FN, 2);
const wide = gauss(raw, FN, FN, 10);
log('terrain filtered');

// ---------- imagery -> canopy ----------
const { rgb, nir, seam } = loadImagery();
log('imagery', JSON.stringify(seam));
// 4 m grid, sample k at x=(i-512)*4: average the 4x4 one-metre pixels around it.
const canopy = new Float32Array(C * C), bare = new Float32Array(C * C);
for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
  let can = 0, br = 0, n = 0;
  for (let y = j * 4 - 2; y < j * 4 + 2; y++) for (let x = i * 4 - 2; x < i * 4 + 2; x++) {
    const p = (clamp(y, 0, 4095) * 4096 + clamp(x, 0, 4095)) * 3;
    const r = rgb[p], g = rgb[p + 1], b = rgb[p + 2], ir = nir[p];
    const ndvi = (ir - r) / (ir + r + 1), lum = (r + g + b) / 3;
    // conifers: vegetated and dark; very dark pixels with some NIR are shaded crowns
    can += smooth(0.04, 0.16, ndvi) * (1 - smooth(95, 135, lum));
    br += (1 - smooth(0.02, 0.14, ndvi)) * smooth(70, 120, lum); n++;
  }
  canopy[j * C + i] = can / n; bare[j * C + i] = br / n;
}
const density = gauss(canopy, C, C, 2.5);
const cv = (a, x, z) => bilinear(a, C, C, x / 4 + 512, z / 4 + 512);

// Aspens, where the mountain has them: green ground that is brighter than conifer and rough with crowns and their
// shadows (the grass of a summer ski run is as bright, but smooth).
let aspens = null, aspenDensity = null;
if (CONFIG.trees.aspen) {
  const lum = new Uint8Array(4096 * 4096);
  for (let p = 0; p < lum.length; p++) lum[p] = (rgb[p * 3] + rgb[p * 3 + 1] + rgb[p * 3 + 2]) / 3;
  aspens = new Float32Array(C * C);
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    const gate = CONFIG.trees.aspen(rawAt(raw, (i - 512) * 4, (j - 512) * 4)); if (!gate) continue;
    let leaf = 0, s = 0, q = 0, n = 0;
    for (let y = j * 4 - 4; y < j * 4 + 4; y++) for (let x = i * 4 - 4; x < i * 4 + 4; x++) {
      const k = clamp(y, 0, 4095) * 4096 + clamp(x, 0, 4095), l = lum[k], r = rgb[k * 3], ir = nir[k * 3];
      leaf += smooth(0.1, 0.24, (ir - r) / (ir + r + 1)) * smooth(70, 100, l) * (1 - smooth(165, 200, l)); s += l; q += l * l; n++;
    }
    aspens[j * C + i] = gate * (leaf / n) * smooth(9, 19, Math.sqrt(Math.max(0, q / n - (s / n) ** 2)));
  }
  aspenDensity = gauss(aspens, C, C, 2.5);
}
/** How much forest of either kind stands here. */
const wood = (x, z) => cv(density, x, z) + (aspenDensity ? cv(aspenDensity, x, z) : 0);

// ---------- OSM ----------
const osm = JSON.parse(fs.readFileSync(OSM)).elements;
const inside = p => Math.abs(p[0]) < 2046 && Math.abs(p[1]) < 2046;
// Another resort on the same tile is left out: with an outline configured, a way must lie mostly inside it.
const area = CONFIG.area?.map(([lat, lon]) => toXZ({ lat, lon }));
const within = ([x, z]) => area.reduce((odd, [ax, az], i) => { const [bx, bz] = area.at(i - 1); return (az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az) ? !odd : odd; }, false);
const ours = e => !area || e.geometry.filter(g => within(toXZ(g))).length * 2 >= e.geometry.length;
const ways = osm.filter(e => e.type === 'way' && e.geometry);
const downhill = ways.filter(e => e.tags?.['piste:type'] === 'downhill');
const runs = downhill.filter(ours).map(e => ({
  osmId: e.id, name: e.tags.name || '', difficulty: e.tags['piste:difficulty'] || 'unknown',
  groomed: e.tags['piste:grooming'] !== 'backcountry', points: e.geometry.map(toXZ).filter(inside),
})).filter(r => r.points.length > 1);
const lifts = ways.filter(e => e.tags?.aerialway && e.tags.aerialway !== 'station' && ours(e)).map(e => ({
  name: e.tags.name || '', type: e.tags.aerialway, points: e.geometry.map(toXZ).filter(inside),
})).filter(l => l.points.length > 1);

// ---------- courses: centre lines ----------
const EDGE = 1955;
const rawH = (x, z) => bilinear(h7, FN, FN, x / 2 + 1024 + PAD, z / 2 + 1024 + PAD);
const obstacle = (x, z) => 3 * wood(x, z) + 20 * smooth(TAN(36), TAN(46), rawAt(slope, x, z));
const courses = CONFIG.courses.map(([id, ids]) => {
  const segments = ids.map(osmId => {
    const e = downhill.find(e => e.id === osmId); if (!e) throw new Error('missing way ' + osmId);
    const p = CONFIG.trace?.[osmId]?.slice() ?? e.geometry.map(toXZ);
    if (rawH(...p[0]) < rawH(...p.at(-1))) p.reverse();
    const out = p.findIndex(q => Math.abs(q[0]) > EDGE || Math.abs(q[1]) > EDGE); if (out < 1) return p;
    // The real park runs past the detailed terrain: finish just inside it
    const a = p[out - 1], b = p[out], t = Math.min(...[0, 1].map(k => Math.abs(b[k]) > EDGE ? (Math.sign(b[k]) * EDGE - a[k]) / (b[k] - a[k]) : 1));
    return [...p.slice(0, out), [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]];
  });
  const { points, bridges } = buildCourse(segments, rawH, obstacle, CONFIG.sigma(id));
  return { id, osmIds: ids, points, bridges };
});
log('courses routed', courses.map(c => c.id + ':' + c.bridges.map(b => b.length + 'm ' + b.from.join(',') + ' to ' + b.to.join(',')).join('; ')).join(' | '));

// ---------- winter snowpack smoothing ----------
const corridor = new Float32Array(FN * FN), X0 = -(1024 + PAD) * 2;
const paint = (pts, half) => stamp(pts, half + 12, FN, X0, 2, (k, d) => { const w = 1 - smooth(half, half + 12, d); if (w > corridor[k]) corridor[k] = w; });
for (const r of runs) paint(r.points, 16);
for (const c of courses) paint(c.points, 24);
const snow = new Float32Array(FN * FN);
for (let k = 0; k < snow.length; k++) {
  const cliff = smooth(TAN(39), TAN(48), slope[k]), c = corridor[k];
  const d = (1 - cliff) * ((h2[k] - raw[k]) * (1 - c) + (h7[k] - raw[k]) * c);
  snow[k] = raw[k] + clamp(d, -2.5, 2.5);
}

// Grade courses toward a non-rising profile (isotonic fit), never more than 2.8 m from the raw source.
function isotonic(y) {
  const st = [];
  for (const v of y) {
    let s = v, n = 1;
    while (st.length && st.at(-1)[0] / st.at(-1)[1] < s / n) { const [a, b] = st.pop(); s += a; n += b; }
    st.push([s, n]);
  }
  return st.flatMap(([s, n]) => Array(n).fill(s / n));
}
for (let pass = 0; pass < 3; pass++) {
  const num = new Float32Array(FN * FN), den = new Float32Array(FN * FN), cover = new Float32Array(FN * FN);
  for (const c of courses) {
    const y = c.points.map(p => rawAt(snow, ...p)), iso = isotonic(y.map((v, i) => v + 0.02 * 5 * i)).map((v, i) => v - 0.02 * 5 * i);
    const delta = y.map((v, i) => { const r = rawAt(raw, ...c.points[i]); return clamp(iso[i], r - 2.8, r + 2.8) - v; });
    stamp(c.points, 20, FN, X0, 2, (k, d, s, t) => {
      const w = 1 - smooth(8, 20, d); if (w <= 0) return;
      const v = delta[s] * (1 - t) + delta[s + 1] * t, q = w * w * (0.05 + Math.abs(v));
      num[k] += v * q; den[k] += q; if (w > cover[k]) cover[k] = w;
    });
  }
  for (let k = 0; k < snow.length; k++) if (den[k] > 0) snow[k] = clamp(snow[k] + cover[k] * num[k] / den[k], raw[k] - 3, raw[k] + 3);
}
log('snowpack done');

// ---------- cut the groomed road into the hillside ----------
// The survey data blurs the real road away, so rebuild its shape: flat bed, ridable bank uphill, small berm and fill downhill.
const ROAD = { half: 7.5, reach: 44 };
for (const c of courses.filter(c => CONFIG.roads[c.id])) {
  // soft: an expert face, only ease its worst side slope. from/to: only that stretch (metres along) is a road.
  // spans: several such stretches.
  const { soft, from, to, spans = from === undefined ? null : [[from, to]] } = CONFIG.roads[c.id], along = i => !spans ? 1 : Math.max(...spans.map(([a, b]) => smooth(a - 25, a + 25, i * 5) * (1 - smooth(b - 25, b + 25, i * 5))));
  const P = c.points, n = P.length, at = (a, i) => a[clamp(i, 0, n - 1)], blur = (a, r) => a.map((_, i) => { let s = 0; for (let k = -r; k <= r; k++) s += at(a, i + k); return s / (2 * r + 1); });
  const norm = P.map((_, i) => { const a = at(P, i - 3), b = at(P, i + 3), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; });
  const y = blur(P.map(p => rawAt(snow, ...p)), 3), cross = blur(P.map((p, i) => { const [nx, nz] = norm[i]; return (rawAt(snow, p[0] + nx * 12, p[1] + nz * 12) - rawAt(snow, p[0] - nx * 12, p[1] - nz * 12)) / 24; }), 3);
  const ends = i => smooth(0, 14, i) * smooth(0, 14, n - 1 - i);
  c.road = blur(cross.map((g, i) => (soft ? 0.65 * smooth(TAN(9), TAN(16), Math.abs(g)) : smooth(TAN(2.5), TAN(6), Math.abs(g))) * ends(i) * along(i)), 5);
  const best = new Float32Array(FN * FN).fill(1e9), next = new Float32Array(FN * FN); let cut = 0, fill = 0;
  stamp(P, ROAD.reach, FN, X0, 2, (k, d, s, t) => {
    if (d >= best[k]) return; best[k] = d; const lerp = a => a[s] * (1 - t) + a[s + 1] * t, st = lerp(c.road), yc = lerp(y), g = lerp(cross), h = snow[k];
    const px = X0 + (k % FN) * 2, pz = X0 + (k / FN | 0) * 2, ax = P[s][0] + (P[s + 1][0] - P[s][0]) * t, az = P[s][1] + (P[s + 1][1] - P[s][1]) * t, side = Math.sign((px - ax) * norm[s][0] + (pz - az) * norm[s][1]) * Math.sign(g || 1), q = d * side, R = ROAD.half;
    let v = yc - 0.02 * q; // leans a touch into the hill
    if (q > R) { const e = q - R; v = Math.max(yc, Math.min(h, yc + (e < 8 ? e * e / 16 : 4 + (e - 8)))); }
    else if (q < -R) { const e = -q - R; v = Math.max(h, yc + 0.02 * R + 0.55 * Math.sin(Math.min(1, e / 4) * Math.PI) - Math.max(0, e - 3) * 0.62); }
    const e = d - ROAD.half; let dv = v - h; if (dv < 0 && e > 0) dv = Math.max(dv, -7 * (1 - smooth(6, 22, e)));
    next[k] = dv * st * (1 - smooth(ROAD.reach - 12, ROAD.reach, d));
  });
  for (let k = 0; k < snow.length; k++) if (best[k] < 1e9) { snow[k] += next[k]; cut = Math.min(cut, next[k]); fill = Math.max(fill, next[k]); }
  log('road cut', cut.toFixed(1), 'fill', fill.toFixed(1), 'share', (c.road.reduce((a, b) => a + b, 0) / n).toFixed(2));
}

// ---------- height.bin / far.bin ----------
function encode(a) {
  let min = Infinity, max = -Infinity; for (const v of a) { if (v < min) min = v; if (v > max) max = v; }
  const u = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) u[i] = Math.round((a[i] - min) / (max - min) * 65535);
  return { u, min, max };
}
const H = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = snow[(j + PAD) * FN + i + PAD] - BASE;
const height = encode(H);
let top = 0; for (let k = 1; k < H.length; k++) if (H[k] > H[top]) top = k;
// Where a tile holds higher ground than the resort, the summit is the highest point by the tops of the runs.
if (CONFIG.summit.nearCourses) {
  top = -1;
  for (const c of courses) stamp([c.points[0], c.points[0]], CONFIG.summit.nearCourses, N, -2048, 2, k => { if (top < 0 || H[k] > H[top]) top = k; });
}
const summit = [(top % N - 1024) * 2, +H[top].toFixed(2), ((top / N | 0) - 1024) * 2];
const yAt = (x, z) => bilinear(H, N, N, x / 2 + 1024, z / 2 + 1024);

const big = new Float32Array(FARN * FARN), fs2 = FARN / 2;
for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
  const t = readTiff(path.join(CACHE, `far_${tx}_${ty}.tif`));
  for (let r = 0; r < fs2; r++) big.set(t.data.subarray(r * fs2, (r + 1) * fs2), (ty * fs2 + r) * FARN + tx * fs2);
}
const F = new Float32Array(C * C); let holes = 0;
for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
  let s = 0, n = 0;
  for (const k of [j * 2 * FARN + i * 2, j * 2 * FARN + i * 2 + 1, (j * 2 + 1) * FARN + i * 2, (j * 2 + 1) * FARN + i * 2 + 1])
    if (big[k] > -100 && big[k] < 5000) { s += big[k]; n++; }
  if (!n) holes++;
  F[j * C + i] = (n ? s / n : BASE) - BASE;
}
const far = encode(F);

// ---------- course lines ----------
const nearest = (a, i) => a[clamp(i, 0, a.length - 1)];
for (const c of courses) {
  const pts = c.points, ys = pts.map(p => yAt(...p)), s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  // clear width from the imagery: rays to each side until forest or cliff
  let w = pts.map((p, i) => {
    const a = nearest(pts, i - 2), b = nearest(pts, i + 2), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    let sum = 0;
    for (const side of [-1, 1]) {
      let d = 4; while (d < 34 && wood(p[0] + side * nx * d, p[1] + side * nz * d) < 0.3 && rawAt(slope, p[0] + side * nx * d, p[1] + side * nz * d) < TAN(42)) d += 2;
      sum += d;
    }
    const [lo, hi] = CONFIG.widths(c.id);
    return clamp(sum / 2, lo, hi);
  });
  const blurW = a => a.map((_, i) => { let q = 0; for (let k = -6; k <= 6; k++) q += nearest(a, i + k); return q / 13; });
  w = blurW(blurW(w));
  if (c.id === 'hangmans' || c.id === 'climax') {
    // throat = steepest 30 m window near the top
    let throat = 0, best = 0;
    for (let i = 3; i < pts.length - 3 && s[i] < 400; i++) { const g = (ys[i - 3] - ys[i + 3]) / (s[i + 3] - s[i - 3]); if (g > best) { best = g; throat = s[i]; } }
    if (c.id === 'hangmans') w = w.map((v, i) => {
      const d = s[i] - throat;
      const chute = d < -20 ? 8 + 6 * smooth(20, 70, -d) : d < 25 ? 8 : 8 + 27 * smooth(25, 150, d);
      return chute + (v - chute) * smooth(200, 320, d);
    });
    c.throat = Math.round(throat);
  }
  if (c.id === 'road-runner') w = w.map((v, i) => v + (11 - v) * c.road[i]);
  if (c.id === 'cornice') w = w.map((v, i) => 33 + (v - 33) * smooth(350, 550, s[i]));
  c.line = pts.map((p, i) => [+p[0].toFixed(2), +ys[i].toFixed(2), +p[1].toFixed(2), +w[i].toFixed(1)]);
  c.cuts = (CONFIG.cuts[c.id] ?? []).map(([from, to]) => {
    const at = d => { const i = s.findIndex(v => v >= d), a = nearest(pts, i - 2), b = nearest(pts, i + 2), L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [pts[i], [(b[0] - a[0]) / L, (b[1] - a[1]) / L]]; };
    const [p, u] = at(from), [q, v] = at(to), k = Math.min(60, Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.45), out = [];
    for (let i = 0; i <= 24; i++) { const t = i / 24, m = 1 - t, w = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t]; out.push([0, 1].map(a => +(w[0] * p[a] + w[1] * (p[a] + u[a] * k) + w[2] * (q[a] - v[a] * k) + w[3] * q[a]).toFixed(1))); }
    return { from, to, pts: out, drop: +(yAt(...p) - yAt(...q)).toFixed(1) };
  });
  c.length = +s.at(-1).toFixed(1);
  c.drop = +(ys[0] - ys.at(-1)).toFixed(1);
  c.avgDeg = +(Math.atan(c.drop / c.length) * 180 / Math.PI).toFixed(1);
  let m = 0; for (let i = 0; i + 6 < pts.length; i++) m = Math.max(m, (ys[i] - ys[i + 6]) / (s[i + 6] - s[i]));
  c.maxDeg = +(Math.atan(m) * 180 / Math.PI).toFixed(1);
  let turnMax = 0; for (let i = 1; i + 1 < pts.length - 1; i++) turnMax = Math.max(turnMax, turn(pts[i - 1], pts[i], pts[i + 1]));
  c.turnMax = turnMax;
}

// ---------- cover.bin ----------
const rock = new Float32Array(C * C), ao = new Float32Array(C * C), mask = new Float32Array(C * C);
for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
  const x = (i - 512) * 4, z = (j - 512) * 4; let steep = 0, mid = 0, convex = 0;
  for (const dz of [-1, 1]) for (const dx of [-1, 1]) {
    const s = rawAt(slope, x + dx, z + dz);
    steep += smooth(TAN(38), TAN(47), s) / 4; mid += smooth(TAN(30), TAN(40), s) / 4;
  }
  convex = smooth(0.5, 3, rawAt(h2, x, z) - rawAt(wide, x, z));
  const k = j * C + i;
  rock[k] = clamp(steep + mid * bare[k] * (0.25 + 0.6 * convex) * CONFIG.rockBare, 0, 1) * (1 - 0.8 * smooth(0.2, 0.6, density[k]) * (1 - steep));
}
const rockSoft = gauss(rock, C, C, 0.8);
const dirs = Array.from({ length: 8 }, (_, k) => [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]);
for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
  const x = (i - 512) * 4, z = (j - 512) * 4, y = yAt(x, z) + 1; let occ = 0;
  for (const [dx, dz] of dirs) {
    let m = 0; for (const d of [8, 16, 32, 64, 128]) { const t = (yAt(x + dx * d, z + dz * d) - y) / d; if (t > m) m = t; }
    occ += m / Math.sqrt(1 + m * m) / 8;
  }
  ao[j * C + i] = clamp(1 - 1.2 * occ, 0, 1);
}
const paintMask = (pts, halfAt, level) => {
  const maxH = Math.max(...pts.map((_, i) => halfAt(i)));
  stamp(pts, maxH + 8, C, -2048, 4, (k, d, s, t) => {
    const h = halfAt(s) * (1 - t) + halfAt(s + 1) * t, v = level * (1 - smooth(h - 3, h + 6, d));
    if (v > mask[k]) mask[k] = v;
  });
};
for (const r of runs) paintMask(r.points, () => 13, r.groomed ? 1 : 0.5);
for (const c of courses) paintMask(c.points, i => c.line[i][3], c.id === 'hangmans' || c.id === 'climax' ? 0.6 : 1);
// ungroomed chutes stay ungroomed even where a course passes; the lower groomed parts are painted by their runs
const cover = new Uint8Array(C * C * 4);
for (let k = 0; k < C * C; k++) {
  cover[k * 4] = Math.round(255 * clamp(density[k] * 1.5 + (aspenDensity ? aspenDensity[k] * 0.7 : 0), 0, 1));
  cover[k * 4 + 1] = Math.round(255 * clamp(rockSoft[k], 0, 1));
  cover[k * 4 + 2] = Math.round(255 * mask[k]);
  cover[k * 4 + 3] = Math.round(255 * ao[k]);
}
log('cover done');

// ---------- trees ----------
// The tree budget favours ground within sight of a run or course; the distant woods are thinner.
const nearRun = new Float32Array(C * C);
for (const pts of [...runs.map(r => r.points), ...courses.map(c => c.points)])
  stamp(pts, 220, C, -2048, 4, (k, d) => { const w = 1 - smooth(90, 220, d); if (w > nearRun[k]) nearRun[k] = w; });
const blocked = new Uint8Array(N * N); // 2 m grid matching height.bin
const block = (pts, radiusAt) => {
  for (let s = 0; s + 1 < pts.length; s++) { const r = Math.max(radiusAt(s), radiusAt(s + 1)); stamp([pts[s], pts[s + 1]], r + 1.5, N, -2048, 2, k => { blocked[k] = 1; }); }
};
for (const c of courses) block(c.points, i => c.line[i][3] + 3);
for (const c of courses) for (const q of c.cuts) block(q.pts, () => 13);
for (const r of runs) block(r.points, () => 10);
for (const l of lifts) block(l.points, () => 8);
let seed = 12345;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const STEP = 5.5, cand = [], TREES = CONFIG.trees;
for (let gz = -2040; gz < 2040; gz += STEP) for (let gx = -2040; gx < 2040; gx += STEP) {
  const x = gx + (rnd() - 0.5) * STEP * 0.8, z = gz + (rnd() - 0.5) * STEP * 0.8, u = rnd(), hv = rnd(), kv = rnd();
  const y = yAt(x, z), e = y + BASE, can = cv(canopy, x, z), den = cv(density, x, z);
  const leaf = aspenDensity ? cv(aspens, x, z) : 0, grove = aspenDensity ? cv(aspenDensity, x, z) : 0, asp = leaf > 0.2 || (grove > 0.3 && leaf > 0.08);
  if (e >= TREES.ceiling || (!asp && can < 0.22 && !(den > 0.3 && can > 0.08))) continue;
  if (blocked[Math.round(z / 2 + 1024) * N + Math.round(x / 2 + 1024)]) continue;
  if (rawAt(slope, x, z) > TAN(43)) continue;
  const p = TREES.density(e) * smooth(0.05, 0.6, Math.max(can, den, leaf, grove)) * (0.45 + 0.55 * cv(nearRun, x, z));
  cand.push({ x, z, e, u, p, hv, kv, aspen: smooth(0.17, 0.45, grove / (grove + den + 1e-6)) /* whole groves of one kind, as aspens grow, not a sprinkle */ });
}
const TARGET = TREES.target;
let lo = 0, hi = 10;
for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; let n = 0; for (const c of cand) if (c.u < c.p * m) n++; if (n > TARGET) hi = m; else lo = m; }
const trees = cand.filter(c => c.u < c.p * lo).map(c => {
  const kind = TREES.kind(c.kv, c.e, c.aspen), h = TREES.height(kind, c.hv, c.e);
  return [Math.round(c.x * 10) / 10, Math.round(c.z * 10) / 10, h, kind];
});
const cell = t => Math.floor((t[1] + 2048) / 64) * 64 + Math.floor((t[0] + 2048) / 64);
trees.sort((a, b) => cell(a) - cell(b));
const tb = new Int16Array(trees.length * 4);
trees.forEach(([x, z, h, k], i) => tb.set([Math.round(x * 10), Math.round(z * 10), Math.round(h * 10), k], i * 4));
log('trees', trees.length, 'of', cand.length, 'candidates');

// ---------- write ----------
fs.mkdirSync(OUT, { recursive: true });
const write = (name, a) => fs.writeFileSync(path.join(OUT, name), Buffer.from(a.buffer, a.byteOffset, a.byteLength));
write('height.bin', height.u); write('far.bin', far.u); write('cover.bin', cover); write('trees.bin', tb);
// Published figures and trail-map ratings, checked by hand (data-raw/bigbear/ratings.json)
function officialFigures() {
  const R = JSON.parse(fs.readFileSync(path.join(path.dirname(OSM), 'ratings.json'))).mountains[ID];
  return { ...CONFIG.official, checkedOn: R.checkedOn, source: R.source, ratings: Object.fromEntries(courses.map(c => [c.id, R.courses[c.id]])) };
}
const r1 = p => [+p[0].toFixed(1), +p[1].toFixed(1)];
fs.writeFileSync(path.join(OUT, 'mountain.json'), JSON.stringify({
  id: ID, name: CONFIG.name, region: CONFIG.region,
  origin: { utmE: E0, utmN: N0, zone: ZONE }, baseElevation: BASE, summitElevation: +(summit[1] + BASE).toFixed(1), summit,
  height: { size: N, spacing: 2, min: height.min, max: height.max },
  far: { size: C, spacing: 64, min: far.min, max: far.max },
  cover: { size: C, spacing: 4 }, treeCount: trees.length,
  runs: runs.map(r => ({ osmId: r.osmId, name: r.name, difficulty: r.difficulty, points: r.points.map(r1) })),
  lifts: lifts.map(l => ({ name: l.name, type: l.type, points: l.points.map(r1) })),
  courses: courses.map(({ id, osmIds, line, length, drop, avgDeg, maxDeg, road, cuts }) => ({ id, osmIds, line, length, drop, avgDeg, maxDeg, ...(id === "road-runner" && { road: road.map(v => +v.toFixed(2)) }), ...(cuts.length && { cuts }) })),
  attribution: CONFIG.attribution,
  ...(CONFIG.official && { official: officialFigures() }),
}));
for (const c of courses) log(c.id, `len ${c.length} drop ${c.drop} avg ${c.avgDeg} max ${c.maxDeg} turn ${c.turnMax.toFixed(0)}deg throat ${c.throat ?? '-'} bridges ${JSON.stringify(c.bridges.map(b => b.length))}`);
log('summit', summit, 'far holes', holes);

// ---------- preview: hillshade + trees + runs + courses + lifts, north up ----------
const P = 1024, img = Buffer.alloc(P * P * 3);
for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) {
  const x = (i - 512) * 4, z = (j - 512) * 4;
  const gx = (yAt(x + 4, z) - yAt(x - 4, z)) / 8, gz = (yAt(x, z + 4) - yAt(x, z - 4)) / 8;
  const shade = clamp((gx * 0.5 + gz * 0.5 + 0.7) / Math.sqrt(1 + gx * gx + gz * gz), 0, 1); // light from north-west
  const k = j * C + i, v = 60 + 190 * shade, r = rockSoft[k];
  img.set([v * (1 - 0.35 * r), v * (1 - 0.5 * r), Math.min(255, v * (1 - 0.6 * r) + 8)], k * 3);
}
const dot = (x, z, col) => { const i = Math.round(x / 4 + 512), j = Math.round(z / 4 + 512); if (i >= 0 && j >= 0 && i < P && j < P) img.set(col, (j * P + i) * 3); };
for (const [x, z, , k] of trees) dot(x, z, k === 2 ? [200, 90, 220] : k ? [110, 150, 60] : [20, 90, 40]);
const draw = (pts, col) => { for (const p of resample(pts, 2)) dot(p[0], p[1], col); };
for (const r of runs) draw(r.points, [230, 170, 0]);
for (const l of lifts) draw(l.points, [0, 0, 0]);
const hues = [[0, 200, 0], [0, 80, 255], [0, 200, 255], [255, 0, 255], [255, 0, 0], [130, 0, 180], [255, 100, 0], [0, 160, 160]];
courses.forEach((c, i) => { for (const p of resample(c.points, 2)) for (const d of [-3, 0, 3]) { dot(p[0] + d, p[1], hues[i]); dot(p[0], p[1] + d, hues[i]); } });
writePNG(path.join(PREVIEW, 'preview.png'), img, P, P);
// imagery preview (seam-corrected), same framing
const ip = Buffer.alloc(P * P * 3);
for (let j = 0; j < P; j++) for (let i = 0; i < P; i++) rgb.copy(ip, (j * P + i) * 3, (j * 4 * 4096 + i * 4) * 3, (j * 4 * 4096 + i * 4) * 3 + 3);
writePNG(path.join(PREVIEW, 'preview-imagery.png'), ip, P, P);
// close-up check: imagery with tree positions, 1 m per pixel from CONFIG.zoom
const q = Buffer.alloc(P * P * 3), [zx, zz] = CONFIG.zoom;
for (let j = 0; j < P; j++) rgb.copy(q, j * P * 3, ((j + 2048 + zz) * 4096 + 2048 + zx) * 3, ((j + 2048 + zz) * 4096 + 2048 + zx + P) * 3);
const mark = (x, z, col) => { const i = Math.round(x - zx), j = Math.round(z - zz); if (i >= 0 && j >= 0 && i < P && j < P) q.set(col, (j * P + i) * 3); };
for (const [x, z] of trees) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) mark(x + a, z + b, [255, 0, 255]);
for (const c of courses) for (const p of resample(c.points, 1)) mark(p[0], p[1], [255, 255, 0]);
writePNG(path.join(PREVIEW, 'preview-zoom.png'), q, P, P);
// cover channels at quarter size: rock in red, run mask in blue, forest in green
const cp = Buffer.alloc(P * P * 3);
for (let k = 0; k < C * C; k++) cp.set([cover[k * 4 + 1], cover[k * 4], cover[k * 4 + 2]], k * 3);
writePNG(path.join(PREVIEW, 'preview-cover.png'), cp, P, P);
log('written', 'peak memory', Math.round(process.resourceUsage().maxRSS / 1024), 'MB');
