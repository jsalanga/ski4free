// Every run must give a rider who only steers plenty of air, with no dull stretches.
import { expect, it } from 'vitest';
import { Bot } from '../src/game/bot';
import { buildCourse, COURSE_ORDER } from '../src/game/courses';
import { Rider } from '../src/game/rider';
import { loadAssets } from './helpers';
const a = loadAssets();
for (const id of COURSE_ORDER) it(`${id} has enough to jump off`, () => {
  const c = buildCourse(a, id); for (const d of ['ski', 'board'] as const) {
    const r = new Rider(c.world, d), b = new Bot({ swing: 0 }), next = c.pieces.map(p => p.piece.d); let airs = 0, crashes = 0, last = 0, gap = 0; r.vx = Math.sin(r.yaw) * c.def.startSpeed; r.vz = Math.cos(r.yaw) * c.def.startSpeed;
    while (!r.finished && r.time < 400) { r.step(b.input(r)); while (next.length && r.progress >= next[0]) { next.shift(); gap = Math.max(gap, r.time - last); last = r.time; } for (const e of r.events) { if (e.type === 'land' && e.airTime >= 0.8) airs++; if (e.type === 'crash') crashes++; } r.events.length = 0; }
    expect(r.finished).toBe(true); expect(airs).toBeGreaterThanOrEqual(5); expect(crashes).toBe(0); expect(gap).toBeLessThanOrEqual(8);
  }
});
