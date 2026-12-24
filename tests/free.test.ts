// Free Ride: a whole run without interruptions, then wandering anywhere without ever getting stuck.
import { expect, it } from 'vitest';
import { Bot } from '../src/game/bot';
import { buildCourse, COURSE_ORDER } from '../src/game/courses';
import { Rider } from '../src/game/rider';
import { inp, loadAssets } from './helpers';
const a = loadAssets(), builds = COURSE_ORDER.map(id => buildCourse(a, id));
it('rides every run to the bottom and offers a choice instead of ending', () => {
  for (const c of builds) { const r = new Rider(c.world, 'ski', true), b = new Bot({ swing: 0 }), seen: string[] = []; r.vx = Math.sin(r.yaw) * 6; r.vz = Math.cos(r.yaw) * 6; while (r.time < 420 && !seen.includes('bottom')) { r.step(b.input(r)); for (const e of r.events) seen.push(e.type); r.events.length = 0; }
    expect(seen, c.id).toContain('bottom'); expect(seen).not.toContain('finish'); expect(seen).not.toContain('offCourse'); expect(r.finished).toBe(false); }
});
it('wandering off never leaves you stuck or off the map', () => {
  let resets = 0, bottoms = 0, worst = 0, far = 0, s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (const c of builds) for (const d of ['ski', 'board'] as const) {
    const r = new Rider(c.world, d, true); r.vx = Math.sin(r.yaw) * 6; r.vz = Math.cos(r.yaw) * 6; let steer = 0, next = 0, x = r.x, z = r.z, t = 0;
    while (r.time < 150) {
      if (r.time > next) { next = r.time + 1 + rnd() * 4; steer = (rnd() - 0.5) * (rnd() < 0.3 ? 2 : 0.7); } r.step(inp({ steer })); far = Math.max(far, Math.abs(r.lateral));
      for (const e of r.events) { if (e.type === 'reset') { resets++; t = 0; } if (e.type === 'bottom') { bottoms++; t = 0; r.placeAt(0, 6); } } r.events.length = 0;
      if (Math.hypot(r.x - x, r.z - z) > 8) { x = r.x; z = r.z; t = 0; } else worst = Math.max(worst, t += 1 / 120); expect(Number.isFinite(r.x + r.y + r.z)).toBe(true); expect(Math.max(Math.abs(r.x), Math.abs(r.z))).toBeLessThan(2048);
    }
  }
  console.log(`free ride: ${resets} put back, ${bottoms} bottoms, longest standstill ${worst.toFixed(1)} s, furthest from the run ${far.toFixed(0)} m`); expect(worst).toBeLessThan(12); expect(far).toBeGreaterThan(200);
}, 60000);
