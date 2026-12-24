import { expect, it } from 'vitest';
import { buildCourse } from '../src/game/courses';
import { angleDiff, Rider } from '../src/game/rider';
import { inp, loadAssets } from './helpers';
const a = loadAssets();
it('Road Runner shortcuts can be ridden and rejoin the road', () => {
  const c = buildCourse(a, 'road-runner'), cuts = c.line.cuts!; expect(cuts.length).toBe(2);
  for (const q of cuts) for (const d of ['ski', 'board'] as const) {
    const r = new Rider(c.world, d); r.placeAt(q.from - 25, 14); (r as any).seg = Math.round((q.from - 25) / 5); let crash = 0, got = 0, reset = 0;
    for (let k = 0; k < 120 * 40 && r.progress < q.to + 20; k++) {
      let b = 0, bd = 1e9; q.pts.forEach(([x, z], i) => { const e = Math.hypot(x - r.x, z - r.z); if (e < bd) { bd = e; b = i; } }); const t = got ? r.lineAt(r.progress + 22) : (([x, z]) => ({ x, z }))(q.pts[Math.min(24, b + 4)]);
      const err = angleDiff(Math.atan2(t.x - r.x, t.z - r.z) - r.yaw); r.step(inp({ steer: Math.max(-1, Math.min(1, -err * 2.6)), brake: r.speed > 17 ? 0.8 : 0 })); for (const e of r.events) { if (e.type === 'shortcut') got++; if (e.type === 'crash') crash++; if (e.type === 'reset') reset++; } r.events.length = 0;
    }
    expect([q.from, d, got, reset]).toEqual([q.from, d, 1, 0]); expect(crash).toBeLessThan(2); expect(r.progress).toBeGreaterThan(q.to);
  }
});
