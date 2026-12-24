import { readFileSync } from 'node:fs';
import { assemble, Heightfield, TreeField } from '../src/core/heightfield';
import type { Discipline, RideInput } from '../src/core/types';
import { Bot } from '../src/game/bot';
import { buildCourse } from '../src/game/courses';
import { Rider, type RideWorld } from '../src/game/rider';
import { ScoreKeeper } from '../src/game/score';
const buf = (f: string) => { const b = readFileSync('public/mountains/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
export const loadAssets = (m = 'mammoth') => assemble(JSON.parse(readFileSync(`public/mountains/${m}/mountain.json`, 'utf8')), buf(`${m}/height.bin`), buf(`${m}/far.bin`), buf(`${m}/cover.bin`), buf(`${m}/trees.bin`));
export function runBot(a: ReturnType<typeof loadAssets>, id: string, d: Discipline, tricks = false, max = 600) {
  const c = buildCourse(a, id), r = new Rider(c.world, d), s = new ScoreKeeper(d), b = new Bot({ tricks }), ev: Record<string, number> = {}; r.vx = Math.sin(r.yaw) * 5; r.vz = Math.cos(r.yaw) * 5; let slow = 0, maxSlow = 0, minGap = 0, maxLat = 0, airMax = 0; const crashes: number[] = [];
  while (!r.finished && r.time < max) { r.step(b.input(r)); s.update(r, 1 / 120); for (const e of r.events) { ev[e.type] = (ev[e.type] ?? 0) + 1; s.handle(e, r); if (e.type === 'crash') crashes.push(Math.round(r.progress)); if (e.type === 'land') airMax = Math.max(airMax, e.airTime); } r.events.length = 0; if (r.speed < 1.5 && r.mode !== 'crash') { slow += 1 / 120; maxSlow = Math.max(maxSlow, slow); } else slow = 0; minGap = Math.min(minGap, r.y - c.world.field.height(r.x, r.z)); maxLat = Math.max(maxLat, Math.abs(r.lateral) - r.halfWidth); if (!Number.isFinite(r.x + r.y + r.z + r.vx)) throw new Error('NaN position'); }
  return { finished: r.finished, time: +r.time.toFixed(1), top: +(r.topSpeed * 3.6).toFixed(0), avg: +(r.length / r.time * 3.6).toFixed(0), ev, crashes, maxSlow: +maxSlow.toFixed(1), minGap: +minGap.toFixed(2), maxOut: +maxLat.toFixed(1), airMax: +airMax.toFixed(2), score: s.score };
}
/** Flat or tilted synthetic slope for unit tests. */
export function slopeWorld(deg: number): RideWorld {
  const n = 1024, raw = new Uint16Array(n * n), k = Math.tan(deg * Math.PI / 180) * 2, span = k * n || 1; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) raw[j * n + i] = Math.round((1 - j / n) * (k ? 65535 : 0)); const field = new Heightfield(raw, { size: n, spacing: 2, min: 0, max: span });
  const line: [number, number, number, number][] = []; for (let z = -900; z <= 900; z += 5) line.push([0, field.height(0, z), z, 60]); return { field, trees: new TreeField(new Int16Array(0)), rails: [], obstacles: [], groomed: () => 1, course: { id: 't', osmIds: [], line, length: 1800, drop: 0, avgDeg: deg, maxDeg: deg } };
}
export const inp = (o: Partial<RideInput> = {}): RideInput => ({ steer: 0, tuck: 0, brake: 0, jump: false, grab: 0, ...o });
