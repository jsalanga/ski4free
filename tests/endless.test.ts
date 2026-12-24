// The endless mountain: same code, same mountain; always downhill; always a way through; no seams; and it can be ridden.
// ENDLESS_SEEDS="0-49" rides that range of mountains instead of the usual three.
import { expect, it } from 'vitest';
import { codeToSeed, EndlessRider, EndlessWorld, LaneBot, Mountain, randomSeed, seedToCode, SHIFT_Y, SHIFT_Z, type Shift } from '../src/endless';
import { GRADE, run, type ChunkData, type Hit } from '../src/endless/mountain';
import { hash, SEEDS } from '../src/endless/rng';
import { Bot } from '../src/game/bot';
import type { Rider } from '../src/game/rider';

const SEED = [11, 4242, 987654321];
const digest = (d: ChunkData) => { let h = 7; for (const a of [d.height, d.surf, d.cover, d.groom, d.range, d.trees, d.treeStart, d.line]) { const b = new Uint8Array(a.buffer); for (let i = 0; i + 4 <= b.length; i += 4) h = hash(b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24, i, h) | 0; } return `${d.c} ${h} ${JSON.stringify([d.hits, d.solids])}`; };

it('codes are short, survive sloppy typing and round-trip', () => {
  for (const s of [0, 1, 31, 32, 123456789, SEEDS - 1, randomSeed()]) { const c = seedToCode(s); expect(c).toMatch(/^[0-9A-Z]{6}$/); expect(codeToSeed(c)).toBe(s); expect(codeToSeed(` ${c.slice(0, 3).toLowerCase()}-${c.slice(3)}`)).toBe(s); }
  expect(codeToSeed('OIL000')).toBe(codeToSeed('011000')); for (const bad of ['', 'ABC', 'ABC!23', 'ABCDEFG', 'UUUUUU']) expect(codeToSeed(bad)).toBeNull();
});

it('a chunk depends only on the seed and its place, not on what was built before it or in what steps', () => {
  for (const s of SEED) {
    const list = [0, 1, 2, 3, 24, 25, 90, 91], a = new Mountain(s), one = list.map(c => digest(a.chunk(c))), b = new Mountain(s); expect([...list].reverse().map(c => digest(b.chunk(c))).reverse()).toEqual(one); expect(digest(run(new Mountain(s).steps(25)))).toBe(one[5]);
  }
  expect(digest(new Mountain(1).chunk(5))).not.toBe(digest(new Mountain(2).chunk(5)));
});

it('the ride comes out the same however the snow was streamed in', () => {
  const ride = (len: 2500 | 5000, ahead: number, every: number, ms: number) => { const w = new EndlessWorld({ worker: false, length: len }); w.startNow(SEED[1], undefined, ahead); const r = new EndlessRider(w, 'board'), b = new LaneBot(); r.vz = 6; for (let i = 0; i < 120 * 170; i++) { r.step(b.input(r)); r.events.length = 0; if (every && i % every === 0) w.update(ms); } return [r.distance, r.x, r.y, r.z, r.speed, w.origin]; };
  const a = ride(2500, 500, 0, 0); expect(a[0]).toBeGreaterThan(SHIFT_Z / 2); expect(ride(2500, 1500, 2, 0.3)).toEqual(a); expect(ride(5000, 2000, 90, 6)).toEqual(a);
}, 30000);

it('the worker path gives the same mountain, and a newer start replaces an older one', async () => {
  const g = globalThis as any, clone = (v: any) => structuredClone(v); g.self = { postMessage: (v: any) => queueMicrotask(() => box.onmessage?.({ data: clone(v) })) }; const box: any = {}; await import('../src/endless/worker'); const inside = g.self;
  g.Worker = class { set onmessage(f: any) { box.onmessage = f; } postMessage(v: any) { setTimeout(() => inside.onmessage({ data: clone(v) }), 0); } terminate() { /* nothing to stop */ } };
  try {
    const w = new EndlessWorld({ length: 2500 }); expect(w.source.inWorker).toBe(true); const first = w.start(1, { x: 0.8, y: 0.5, z: 0.33 }, 800), second = w.start(seedToCode(SEED[2]), { x: 0.8, y: 0.5, z: 0.33 }, 800); expect(await first).toBe(false); expect(await second).toBe(true); expect(w.code).toBe(seedToCode(SEED[2])); expect(w.live.map(c => c.c)).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7]);
    const p = new EndlessWorld({ worker: false, length: 2500 }); p.startNow(SEED[2], undefined, 800); expect(w.live.map(c => digest(c.data))).toEqual(p.live.map(c => digest(c.data))); expect(w.course.line).toEqual(p.course.line); expect(w.forced).toBe(0);
  } finally { delete g.self; delete g.Worker; }
}, 20000);

it('always descends, gently at first, then steeper, then level', () => {
  for (const s of [...SEED, 5, 6, 7]) {
    const m = new Mountain(s), grade = (z: number) => { const a = m.at(z), b = m.at(z + 5); return (m.height(a.x, a.z) - m.height(b.x, b.z)) / Math.hypot(b.x - a.x, 5); }, mean = (a: number, b: number) => { let t = 0, n = 0; for (let z = a; z < b; z += 5) { t += grade(z); n++; } return t / n; };
    let low = 1, high = 0; for (let z = 0; z < 25000; z += 5) { const g = grade(z); low = Math.min(low, g); high = Math.max(high, g); } expect(low).toBeGreaterThan(0.03); expect(high).toBeLessThan(0.36);
    const a = mean(0, 600), b = mean(6000, 9000), c = mean(20000, 23000); expect(b).toBeGreaterThan(a + 0.03); expect(Math.abs(b - c)).toBeLessThan(0.03); expect(c).toBeGreaterThan(0.14); expect(c).toBeLessThan(0.21);
    for (let z = 0; z < 25000; z += 25) { const p = m.at(z); expect(Math.abs(p.x)).toBeLessThan(160); expect(p.hw).toBeGreaterThan(10.5); }
    expect(m.difficulty(500)).toBeLessThan(m.difficulty(5000)); expect(m.difficulty(30000) - m.difficulty(15000)).toBeLessThan(0.01);
  }
});

it('there is always a clear lane at least 6 m wide', () => {
  const seen: Record<string, number> = {};
  for (const s of SEED.slice(1)) {
    const w = new EndlessWorld({ worker: false }); w.startNow(s, undefined, 4400); let from = 0;
    for (let lap = 0; lap < 4; lap++) {
      const line = w.course.line, end = w.cum[w.cum.length - 1] - 120;
      for (const o of w.obstacles) seen[(o as any).kind] = (seen[(o as any).kind] ?? 0) + 1;
      for (let d = Math.max(from, w.cum[0] + 1); d < end; d += 1.5) {
        const p = w.laneAt(d); w.trees.near(p.x, p.z, 3.4, (i, q) => { expect(q, `tree in the lane, seed ${s} at ${d}`).toBeGreaterThan(3 + 0.3); });
        for (const o of w.obstacles) if (Math.abs(o.z - p.z) < 5) expect(Math.hypot(o.x - p.x, o.z - p.z) - o.r, `${(o as any).kind} in the lane, seed ${s} at ${d}`).toBeGreaterThan(3);
        for (const c of w.live) for (const b of c.pieces) { if (b.piece.t === 'roller' || Math.abs(b.z - p.z) > 90) continue; const dx = p.x - b.x, dz = p.z - b.z, u = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw), v = Math.abs(-dx * Math.cos(b.yaw) + dz * Math.sin(b.yaw)), half = 'w' in b.piece ? b.piece.w / 2 : 0.5; if (u > 0 && u < b.uMax) expect(v - half, `${b.piece.t} in the lane, seed ${s} at ${d}`).toBeGreaterThan(3); }
        const near = line[Math.min(line.length - 1, Math.max(0, w.cum.findIndex(q => q >= d)))]; expect(Math.hypot(p.x - near[0], p.z - near[2])).toBeLessThan(near[3] + 5);
      }
      from = end; w.track(w.live[w.live.length - 2].z0 - 400); while (w.live[0].z0 + 100 < w.live[w.live.length - 1].z0 - 1000) (w as any).drop(); while (w.live.length < 49) (w as any).force();
    }
  }
  expect(seen.stump).toBeGreaterThan(20); expect(seen.rock).toBeGreaterThan(20);
}, 40000);

it('jumps have a clear run-in, nothing past the lip, and a landing that falls away', () => {
  const kinds = new Set<string>();
  for (const s of [...SEED, 21, 22, 23]) {
    const m = new Mountain(s), solids: { x: number; z: number }[] = [], hits: Hit[] = []; for (let b = 0; b < 45; b++) { const q = m.block(b); hits.push(...q.hits); solids.push(...q.solids, ...q.trees.map(t => ({ x: t[0], z: t[1] }))); }
    expect(hits.length).toBeGreaterThan(80);
    for (const h of hits) {
      const p = h.piece; kinds.add(p.t === 'kicker' ? p.size : p.t === 'rail' ? p.kind : p.t); if (p.t === 'rail' || p.t === 'roller' || p.t === 'whoops' || p.t === 'kicker' && p.size === 'rail') continue;
      const sx = Math.sin(h.yaw), cz = Math.cos(h.yaw), half = 'w' in p ? p.w / 2 : 3, at = (u: number, v = 0) => m.height(h.x + sx * u - cz * v, h.z + cz * u + sx * v);
      for (const o of solids) { if (Math.abs(o.z - h.z) > 120) continue; const dx = o.x - h.x, dz = o.z - h.z, u = dx * sx + dz * cz, v = Math.abs(-dx * cz + dz * sx); if (u > -30 && u < h.uMax + 18) expect(v).toBeGreaterThan(half + 1.5); }
      for (const o of hits) if (o !== h && Math.abs(o.z - h.z) < 120) { const dx = o.x - h.x, dz = o.z - h.z, u = dx * sx + dz * cz, v = Math.abs(-dx * cz + dz * sx); if (u > 5 && u < h.uMax + 18) expect(v).toBeGreaterThan(half); }
      const lip = 'L' in p ? p.L : 12; expect((at(lip) - at(h.uMax + 12)) / (h.uMax + 12 - lip)).toBeGreaterThan(0.04);
    }
  }
  for (const k of ['S', 'M', 'L', 'X', 'R', 'roller', 'whoops', 'step', 'lip', 'rail', 'box', 'log']) expect(kinds.has(k), k).toBe(true);
}, 30000);

it('the snow is continuous between chunks and does not move when the origin does', () => {
  const w = new EndlessWorld({ worker: false, length: 2500 }), m = new Mountain(SEED[0]); w.startNow(SEED[0], undefined, 1000); const f = w.field;
  for (let z = -200; z < 900; z += 100) for (let x = -900; x < 900; x += 13) { const a = f.height(x, z - 0.01), b = f.height(x, z + 0.01); expect(Math.abs(a - b)).toBeLessThan(0.06); expect(Math.abs((f.base(x, z + 0.5) - f.base(x, z)) - (f.base(x, z) - f.base(x, z - 0.5)))).toBeLessThan(0.12); }
  const r = new EndlessRider(w, 'ski'), b = new LaneBot(), shifts: Shift[] = []; r.vz = 6; let before: number[] = [], pts: number[][] = []; const sample = (dz: number) => pts.flatMap(([x, z]) => [f.height(x, z + dz), f.normal(x, z + dz, { x: 0, y: 0, z: 0 }).x, w.groomed(x, z + dz), f.featureHeight(x, z + dz)]);
  const near = (z: number) => { const o: number[] = []; w.trees.near(20, z, 60, (i, d) => o.push(d, w.trees.h[i], w.trees.y[i] - f.base(w.trees.x[i], w.trees.z[i]))); return o; }; let woods: number[] = [], zAt = 0;
  w.on({ shift: s => { shifts.push(s); const now = sample(s.dz); now.forEach((v, i) => expect(v - (i % 4 ? 0 : SHIFT_Y)).toBeCloseTo(before[i], 5)); const q = near(zAt + s.dz); expect(q.length).toBe(woods.length); q.forEach((v, i) => expect(v).toBeCloseTo(woods[i], 3)); } });
  while (w.origin < SHIFT_Z * 2) {
    if (r.z > SHIFT_Z / 2 - 8 && r.z <= SHIFT_Z / 2) { pts = []; for (let i = 0; i < 300; i++) pts.push([(i * 37) % 300 - 150, r.z - 200 + (i * 7.3) % 460]); before = sample(0); zAt = r.z; woods = near(zAt); }
    const o = w.origin, y = r.y, z = r.z, d = r.progress, sp = r.speed; r.step(b.input(r)); r.events.length = 0; w.update(0); if (w.origin !== o) { expect(r.z - (z - SHIFT_Z)).toBeCloseTo(sp / 120, 0); expect(Math.abs(r.y - (y + SHIFT_Y))).toBeLessThan(0.3); expect(Math.abs(r.progress - d)).toBeLessThan(0.4); }
  }
  expect(shifts).toEqual([{ dx: 0, dy: 1000, dz: -5000 }, { dx: 0, dy: 1000, dz: -5000 }]); expect(woods.length).toBeGreaterThan(6);
  // The grid ridden and drawn is the formula, however far down
  for (const c of w.live.slice(5, 8)) for (let i = 0; i < 40; i++) { const x = (i * 71) % 1800 - 900, z = c.z0 + (i * 2.4); expect(f.base(x, z)).toBeCloseTo(m.surface(x, z + w.origin) - GRADE * z, 3); }
}, 30000);

/** Rides until `goal` metres, checking the promises that matter while it goes. */
function ride(seed: number, goal: number, bot: (r: EndlessRider) => ReturnType<Bot['input']>, d: 'ski' | 'board') {
  const w = new EndlessWorld({ worker: false, length: 2500 }); w.startNow(seed, undefined, 600); const r = new EndlessRider(w, d), ev: Record<string, number> = {}; let slow = 0, maxSlow = 0, last = 0, speed = 0, n = 0, gap = 0, big = 0, air = 0; r.vz = 6;
  while (r.distance < goal && r.time < goal / 8) {
    r.step(bot(r)); n++; speed += r.speed; if (n % 4 === 0) w.update(0); for (const e of r.events) { ev[e.type] = (ev[e.type] ?? 0) + 1; if (e.type === 'land' && e.airTime > 0.6) air++; } r.events.length = 0;
    if (!Number.isFinite(r.x + r.y + r.z + r.speed)) throw new Error(`NaN on ${seedToCode(seed)}`); expect(r.distance).toBeGreaterThanOrEqual(last); last = r.distance;
    if (r.speed < 1.5 && r.mode !== 'crash') { slow += 1 / 120; maxSlow = Math.max(maxSlow, slow); } else slow = 0; gap = Math.min(gap, r.y - w.field.height(r.x, r.z)); big = Math.max(big, Math.abs(r.z), Math.abs(r.x), Math.abs(r.y));
  }
  return { code: seedToCode(seed), dist: Math.round(r.distance), time: Math.round(r.time), avg: +(speed / n).toFixed(1), crash: ev.crash ?? 0, reset: ev.reset ?? 0, air, maxSlow: +maxSlow.toFixed(1), gap: +gap.toFixed(2), big: Math.round(big), points: w.course.line.length, solids: w.obstacles.length, near: (r as any).nearSet.size, finished: r.finished };
}
/** Steers for the lane without tucking or braking: how fast the mountain itself carries you. */
const coast = (lane: LaneBot) => (r: Rider) => ({ ...lane.input(r), tuck: 0, brake: 0 });

const range = /^(\d+)-(\d+)$/.exec(process.env.ENDLESS_SEEDS ?? ''), rides = range ? Array.from({ length: +range[2] - +range[1] + 1 }, (_, i) => +range[1] + i) : [0, 1, 2];
for (const i of rides) it(`mountain ${i} can be ridden for 20 km`, () => {
  const seed = hash(i, 99, 1) % SEEDS, d = i % 2 ? 'board' : 'ski', lane = new LaneBot(), plain = new Bot(), hits = new LaneBot({ hits: true }); const o = i % 3 === 0 ? ride(seed, 20000, coast(lane), d) : i % 3 === 1 ? ride(seed, 20000, r => hits.input(r), d) : ride(seed, 20000, r => plain.input(r), d); console.info(i, ['lane', 'hits', 'plain'][i % 3], JSON.stringify(o));
  expect(o.dist).toBeGreaterThanOrEqual(20000); expect(o.finished).toBe(false); expect(o.maxSlow).toBeLessThan(4); expect(o.gap).toBeGreaterThan(-0.3); expect(o.big).toBeLessThan(2700); expect(o.points).toBeLessThan(520); expect(o.solids).toBeLessThan(900); expect(o.near).toBeLessThan(80);
  if (i % 3 === 0) { expect(o.crash + o.reset).toBe(0); expect(o.avg).toBeGreaterThan(13); expect(o.avg).toBeLessThan(21.5); } else { expect(o.crash).toBeLessThan(25); expect(o.reset).toBeLessThan(6); } if (i % 3 === 1) expect(o.air).toBeGreaterThan(60);
}, 60000);
