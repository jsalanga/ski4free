// Jumps aimed at a rail must catch it; jumps well to the side must not.
import { expect, it } from 'vitest';
import { buildCourse, COURSE_ORDER } from '../src/game/courses';
import { angleDiff, Rider } from '../src/game/rider';
import { DISCIPLINE } from '../src/game/tuning';
import { inp, loadAssets } from './helpers';
const a = loadAssets(); void DISCIPLINE;
type How = 'ride' | 'tap' | 'charge' | 'early';
function jump(c: ReturnType<typeof buildCourse>, i: number, d: 'ski' | 'board', off: number, how: How, speed: number) {
  const ramp = c.pieces[i], r = new Rider(c.world, d), sx = Math.sin(ramp.yaw), cz = Math.cos(ramp.yaw); r.x = ramp.x - sx * 22 - cz * off; r.z = ramp.z - cz * 22 + sx * off; r.y = c.world.field.height(r.x, r.z); r.yaw = ramp.yaw; r.vx = sx * speed; r.vz = cz * speed; (r as any).updateProgress(true);
  let caught = false, crash = false, side = 0, held = 0, worst = 0, off0 = 9;
  for (let k = 0; k < 120 * 6; k++) {
    const u = (r.x - ramp.x) * sx + (r.z - ramp.z) * cz, v = -(r.x - ramp.x) * cz + (r.z - ramp.z) * sx; if (u > 70) break; if (r.mode !== 'rail' && u < 8) off0 = Math.abs(v);
    const steer = r.mode === 'ground' && u < 7 ? Math.max(-1, Math.min(1, angleDiff(ramp.yaw - r.yaw) * -3 - (v - off) * -0.12 * -1)) : 0;
    const press = how === 'tap' ? u > 4.5 && u < 6 : how === 'charge' ? u > -6 && u < 6 : how === 'early' ? u > -9 && u < -1.5 : false;
    r.step(inp({ steer, jump: press })); for (const e of r.events) { if (e.type === 'railOn') caught = true; if (e.type === 'crash') crash = true; if (e.type === 'railOff') { side = e.side; held = e.time; } } r.events.length = 0;
    if (r.mode === 'rail' && r.railTime > 0.25) { const q = r.rail!, t = r.railT; worst = Math.max(worst, Math.hypot(r.x - q.ax - (q.bx - q.ax) * t, r.y - q.ay - (q.by - q.ay) * t, r.z - q.az - (q.bz - q.az) * t)); }
    if (caught && r.mode === 'ground') break;
  }
  return { caught, crash, side, held, worst, off0 };
}
it('every run has something to grind, and jumps aimed at it catch', () => {
  let n = 0, ok = 0, crashes = 0, sideCaught = 0, sides = 0; const miss: Record<string, number> = {};
  for (const id of COURSE_ORDER) {
    const c = buildCourse(a, id), ramps = c.pieces.map((p, i) => p.piece.t === 'kicker' && p.piece.size === 'rail' ? i : -1).filter(i => i >= 0); expect(ramps.length, id).toBeGreaterThan(0);
    for (const i of ramps) for (const d of ['ski', 'board'] as const) {
      for (const speed of [12, 18]) for (const off of [-0.9, 0, 0.9]) for (const how of ['ride', 'tap', 'charge', 'early'] as How[]) { const o = jump(c, i, d, off, how, speed); n++; if (o.caught) ok++; else { const k = `${id} ${how} ${speed}`; miss[k] = (miss[k] ?? 0) + 1; } if (o.crash) crashes++; expect(o.worst).toBeLessThan(0.02); if (d === 'ski' && o.held > 1) expect(o.side).toBeGreaterThan(0.4); }
      // A side slope can carry the rider back in, so only count jumps that really left the snow 2.7 m or more to the side
      for (const off of [-3.2, 3.2]) { const o = jump(c, i, d, off, 'charge', 16); if (o.off0 < 2.7) continue; sides++; if (o.caught) { sideCaught++; miss[`wide ${id} ${off}`] = o.off0; } }
    }
  }
  console.log(`rails: ${ok}/${n} aimed jumps caught, ${sideCaught}/${sides} wide ones, ${crashes} crashes`, JSON.stringify(miss));
  expect(ok / n).toBeGreaterThanOrEqual(0.95); expect(sideCaught / sides).toBeLessThan(0.02) /* a rail that bends towards you may still catch */; expect(crashes / n).toBeLessThan(0.02);
}, 60000);
