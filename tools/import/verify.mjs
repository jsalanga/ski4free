// Stage 3: check public/mountains/mammoth against the contract and the raw source.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, BASE, loadFine, bilinear, rawAt, stamp } from './lib.mjs';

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
check('summit within 5 m of 3369 m', Math.abs(max + BASE - 3369) <= 5 && Math.abs(M.summitElevation - max - BASE) < 0.2, `${(max + BASE).toFixed(1)} m at x=${M.summit[0]} z=${M.summit[2]}`);

const raw = loadFine();
const samples = [];
for (let i = 0; i < 20; i++) {
  const c = M.courses[i % M.courses.length], p = c.line[Math.floor((c.line.length - 1) * ((Math.floor(i / M.courses.length) + 0.5) / 3))];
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
let bad = 0, high = 0, order = 0, prevCell = -1, kinds = [0, 0];
for (let i = 0; i < t.length; i += 4) {
  const x = t[i] / 10, z = t[i + 1] / 10; kinds[t[i + 3]]++;
  for (const [a, b, ra, rb] of near.get(Math.round(z / 2 + 1024) * 2048 + Math.round(x / 2 + 1024)) ?? []) {
    const dx = b[0] - a[0], dz = b[1] - a[1], u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1e-9)));
    if (Math.hypot(x - a[0] - u * dx, z - a[1] - u * dz) < ra + (rb - ra) * u - 0.25) { bad++; break; }
  }
  if (yAt(x, z) + BASE > 3202) high++;
  const cell = Math.floor((z + 2048) / 64) * 64 + Math.floor((x + 2048) / 64); if (cell < prevCell) order++; prevCell = cell;
}
check('trees outside course/run/lift corridors', bad === 0, `${bad} inside`);
check('no trees above 3200 m, sorted by 64 m cell', high === 0 && order === 0, `count ${M.treeCount}, tall ${kinds[0]}, whitebark ${kinds[1]}, high ${high}, out of order ${order}`);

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
check('course lines monotonic-ish (rise per stretch < 3 m)', worstUp < 3, `worst rise ${worstUp.toFixed(2)} m`);
const nums = [...M.courses.flatMap(c => c.line.flat()), ...M.runs.flatMap(r => r.points.flat()), ...M.lifts.flatMap(l => l.points.flat()), M.height.min, M.height.max, M.far.min, M.far.max, ...M.summit];
check('no NaN', nums.every(Number.isFinite) && M.far.max > M.far.min, `far y ${M.far.min.toFixed(0)}..${M.far.max.toFixed(0)}, height y ${M.height.min.toFixed(0)}..${M.height.max.toFixed(0)}`);
process.exitCode = failed ? 1 : 0;
