// Stage 3: check public/mountains/<id> against the contract and the raw source. Usage: node verify.mjs <id>
import fs from 'node:fs';
import path from 'node:path';
import { ID, CONFIG, OUT, OSM, BASE, toXZ, loadFine, bilinear, rawAt, stamp } from './lib.mjs';

let failed = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${info}`); if (!ok) failed++; };
const M = JSON.parse(fs.readFileSync(path.join(OUT, 'mountain.json')));
const read = n => fs.readFileSync(path.join(OUT, n));
const hb = read('height.bin'), fb = read('far.bin'), cb = read('cover.bin'), tb = read('trees.bin');
let total = 0; for (const f of fs.readdirSync(OUT)) total += fs.statSync(path.join(OUT, f)).size;
check('file sizes', hb.length === 2048 * 2048 * 2 && fb.length === 1024 * 1024 * 2 && cb.length === 1024 * 1024 * 4 && tb.length === M.treeCount * 8,
  `height ${hb.length} far ${fb.length} cover ${cb.length} trees ${tb.length} json ${fs.statSync(path.join(OUT, 'mountain.json')).size}; total ${total}`);

const u16 = new Uint16Array(hb.buffer, hb.byteOffset, hb.length / 2);
const H = Float32Array.from(u16, v => M.height.min + v / 65535 * (M.height.max - M.height.min));
const yAt = (x, z) => bilinear(H, 2048, 2048, x / 2 + 1024, z / 2 + 1024);
let max = -Infinity; for (const v of H) if (v > max) max = v;
const want = CONFIG.summit, top = M.summit[1], onGrid = Math.abs(yAt(M.summit[0], M.summit[2]) - top) < 0.2;
check(`summit within ${want.within} m of ${want.elevation.toFixed(0)} m`, Math.abs(top + BASE - want.elevation) <= want.within && Math.abs(M.summitElevation - top - BASE) < 0.2 && onGrid && (want.nearCourses || Math.abs(max - top) < 0.2),
  `${(top + BASE).toFixed(1)} m at x=${M.summit[0]} z=${M.summit[2]}; highest ground in the tile ${(max + BASE).toFixed(1)} m`);
check('mountain id, and courses as configured', M.id === ID && M.courses.map(c => c.id).join() === CONFIG.courses.map(c => c[0]).join(), M.courses.map(c => c.id).join(' '));

const raw = loadFine();
const samples = [];
for (let i = 0; i < 20; i++) {
  const c = M.courses[i % M.courses.length], p = c.line[Math.floor((c.line.length - 1) * ((Math.floor(i / M.courses.length) + 0.5) / Math.ceil(20 / M.courses.length)))];
  samples.push(yAt(p[0], p[2]) - (rawAt(raw, p[0], p[2]) - BASE));
}
const worst20 = Math.max(...samples.map(Math.abs));
check('20 course points within 5 m of raw source', worst20 <= 5, `worst ${worst20.toFixed(2)} m`);
let worstAll = 0; for (const c of M.courses) for (const [x, , z] of c.line) worstAll = Math.max(worstAll, Math.abs(yAt(x, z) - rawAt(raw, x, z) + BASE));
check('all course points altered by about 3 m at most', worstAll <= 3.6, `worst ${worstAll.toFixed(2)} m`);

const t = new Int16Array(tb.buffer, tb.byteOffset, tb.length / 2);
// 2 m lookup of excluded ground, then exact distance test for each tree
const near = new Map();
const addSegs = (pts, radiusAt) => { for (let s = 0; s + 1 < pts.length; s++) { const r = Math.max(radiusAt(s), radiusAt(s + 1)); stamp([pts[s], pts[s + 1]], r + 2, 2048, -2048, 2, k => { let a = near.get(k); if (!a) near.set(k, a = []); a.push([pts[s], pts[s + 1], radiusAt(s), radiusAt(s + 1)]); }); } };
for (const c of M.courses) addSegs(c.line.map(p => [p[0], p[2]]), i => c.line[i][3] + 3);
for (const r of M.runs) addSegs(r.points, () => 10);
for (const l of M.lifts) addSegs(l.points, () => 8);
let bad = 0, high = 0, order = 0, prevCell = -1, kinds = [0, 0, 0];
for (let i = 0; i < t.length; i += 4) {
  const x = t[i] / 10, z = t[i + 1] / 10; kinds[t[i + 3]]++;
  for (const [a, b, ra, rb] of near.get(Math.round(z / 2 + 1024) * 2048 + Math.round(x / 2 + 1024)) ?? []) {
    const dx = b[0] - a[0], dz = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
    if (Math.hypot(x - a[0] - u * dx, z - a[1] - u * dz) < ra + (rb - ra) * u - 0.25) { bad++; break; }
  }
  if (yAt(x, z) + BASE > CONFIG.trees.ceiling + 2) high++;
  const cell = Math.floor((z + 2048) / 64) * 64 + Math.floor((x + 2048) / 64); if (cell < prevCell) order++; prevCell = cell;
}
check('tree kinds known', kinds[0] + kinds[1] + kinds[2] === M.treeCount && (!!CONFIG.trees.aspen || !kinds[2]), kinds.join(' / '));
check('trees outside course/run/lift corridors', bad === 0, `${bad} inside`);
check(`no trees above ${CONFIG.trees.ceiling} m, sorted by 64 m cell`, high === 0 && order === 0, `count ${M.treeCount}, tall ${kinds[0]}, whitebark ${kinds[1]}, aspen ${kinds[2]}, high ${high}, out of order ${order}`);

console.log('\ncourse            length  drop  avg  max   half-width  uphill: longest run / rise   max turn per 5 m');
let worstUp = 0;
for (const c of M.courses) {
  let len = 0, rise = 0, best = 0, bestRise = 0, total = 0, turnMax = 0;
  for (let i = 1; i < c.line.length; i++) {
    const [ax, ay, az] = c.line[i - 1], [bx, by, bz] = c.line[i];
    if (by > ay + 0.02) { len += Math.hypot(bx - ax, bz - az); rise += by - ay; total += by - ay; if (len > best) { best = len; bestRise = rise; } } else { len = 0; rise = 0; }
    if (i + 1 < c.line.length - 1) { const [cx, , cz] = c.line[i + 1]; const d = Math.atan2(cz - bz, cx - bx) - Math.atan2(bz - az, bx - ax); turnMax = Math.max(turnMax, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 57.3); }
  }
  worstUp = Math.max(worstUp, bestRise);
  const w = c.line.map(p => p[3]);
  console.log(`${c.id.padEnd(17)} ${String(c.length).padStart(6)} ${String(c.drop).padStart(5)} ${String(c.avgDeg).padStart(4)} ${String(c.maxDeg).padStart(4)}   ${Math.min(...w)}-${Math.max(...w)}    ${best.toFixed(0)} m / ${bestRise.toFixed(2)} m (total ${total.toFixed(1)})   ${turnMax.toFixed(0)}deg`);
}
// Where a rider could stall: under 4 degrees (measured over 20 m) for more than 60 m.
console.log('\nflat stretches (under 4 deg for more than 60 m), metres along the course');
for (const c of M.courses) {
  const L = c.line, s = [0], found = [];
  for (let i = 1; i < L.length; i++) s.push(s[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][2] - L[i - 1][2]));
  let from = -1;
  for (let i = 0; i <= L.length; i++) {
    const a = Math.max(0, i - 2), b = Math.min(L.length - 1, i + 2), flat = i < L.length && (L[a][1] - L[b][1]) / (s[b] - s[a]) < Math.tan(4 / 57.29578);
    if (flat && from < 0) from = i;
    if (!flat && from >= 0) { const to = i - 1; if (s[to] - s[from] > 60) { const d = L[from][1] - L[to][1]; found.push(`${s[from].toFixed(0)}-${s[to].toFixed(0)} (${(Math.atan(d / (s[to] - s[from])) * 57.29578).toFixed(1)} deg)`); } from = -1; }
  }
  console.log(`${c.id.padEnd(17)} ${found.join(', ') || 'none'}`);
}
check('course lines monotonic-ish (rise per stretch < 3 m)', worstUp < 3, `worst rise ${worstUp.toFixed(2)} m`);
const nums = [...M.courses.flatMap(c => c.line.flat()), ...M.runs.flatMap(r => r.points.flat()), ...M.lifts.flatMap(l => l.points.flat()), M.height.min, M.height.max, M.far.min, M.far.max, ...M.summit];
check('no NaN', nums.every(Number.isFinite) && M.far.max > M.far.min, `far y ${M.far.min.toFixed(0)}..${M.far.max.toFixed(0)}, height y ${M.height.min.toFixed(0)}..${M.height.max.toFixed(0)}`);

// Big Bear and Park City: room around every run, and published figures present.
if (CONFIG.official) {
  let inner = Infinity, who = '';
  for (const c of M.courses) for (const [x, , z] of c.line) { const d = 2048 - Math.max(Math.abs(x), Math.abs(z)); if (d < inner) { inner = d; who = c.id; } }
  const margin = CONFIG.margin ?? 300;
  check(`courses at least ${margin} m inside the tile`, inner >= margin, `nearest ${inner.toFixed(0)} m (${who})`);
  check('summit, vertical and a rating for every course', M.official?.summitFt === CONFIG.official.summitFt && M.official.verticalFt === CONFIG.official.verticalFt && M.courses.every(c => M.official.ratings[c.id]?.rating), `${M.official?.summitFt} ft, ${M.official?.verticalFt} ft`);
  check('USGS and OpenStreetMap credited', /Geological Survey/.test(M.attribution.join()) && /OpenStreetMap contributors/.test(M.attribution.join()));
}

// How each course compares with its mapped ways, and how much the snow leans across it (at +-5 m).
const ways = JSON.parse(fs.readFileSync(OSM)).elements;
console.log('\ncourse            off the mapped ways: mean / 95% / max m      side tilt: median / 95% / max deg    lowest tree clearance beyond half-width');
for (const c of M.courses) {
  const lines = c.osmIds.map(id => ways.find(e => e.id === id).geometry.map(toXZ)), off = [], tilt = [];
  for (const [x, , z] of c.line) {
    let d = Infinity;
    for (const l of lines) for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], dx = l[i][0] - ax, dz = l[i][1] - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9))); d = Math.min(d, Math.hypot(x - ax - u * dx, z - az - u * dz)); }
    off.push(d);
  }
  for (let i = 4; i < c.line.length - 4; i++) { const [px, , pz] = c.line[i - 4], [qx, , qz] = c.line[i + 4], L = Math.hypot(qx - px, qz - pz) || 1, nx = -(qz - pz) / L, nz = (qx - px) / L, [x, , z] = c.line[i]; tilt.push(Math.atan(Math.abs(yAt(x + nx * 5, z + nz * 5) - yAt(x - nx * 5, z - nz * 5)) / 10) * 57.3); }
  let clear = Infinity;
  for (let i = 0; i < t.length; i += 4) { const x = t[i] / 10, z = t[i + 1] / 10; for (const p of c.line) if (Math.abs(p[0] - x) < 60 && Math.abs(p[2] - z) < 60) clear = Math.min(clear, Math.hypot(p[0] - x, p[2] - z) - p[3]); }
  const stat = a => { const s = [...a].sort((p, q) => p - q); return { mean: a.reduce((p, q) => p + q, 0) / a.length, mid: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], max: s.at(-1) }; }, o = stat(off), k = stat(tilt);
  console.log(`${c.id.padEnd(17)} ${o.mean.toFixed(1)} / ${o.p95.toFixed(1)} / ${o.max.toFixed(1)}   ${k.mid.toFixed(1)} / ${k.p95.toFixed(1)} / ${k.max.toFixed(1)}   ${clear.toFixed(1)} m`);
}
process.exitCode = failed ? 1 : 0;
