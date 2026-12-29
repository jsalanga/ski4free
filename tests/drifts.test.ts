import { expect, it } from 'vitest';
import { Heightfield } from '../src/core/heightfield';
import { snowDrifts } from '../src/render/drifts';

it('drifts keep clear of the middle of the runs and of jumps, and never change the ground you ride on', () => {
  const n = 256, f = new Heightfield(new Uint16Array(n * n).fill(9000), { size: n, spacing: 2, min: 0, max: 500 }), line = [[-150, 0, -120, 14], [0, 0, 0, 20], [90, 0, 160, 14]];
  const before = f.height(40, -90), { lift } = snowDrifts({ field: f, json: { courses: [{ line }] } } as any, [[0, 0, 24]]); f.lift = lift;
  for (let s = 0; s <= 100; s++) { const t = s / 50, i = Math.min(1, Math.floor(t)), k = t - i, a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), w = a[3] + (b[3] - a[3]) * k; for (const e of [-0.95, -0.5, 0, 0.5, 0.95]) { const x = a[0] + dx * k - dz / l * w * e, z = a[2] + dz * k + dx / l * w * e, v = f.liftAt(x, z); expect(v).toBeLessThan(1.6); if (Math.abs(w * e) < 8 || Math.hypot(x, z) < 20) expect(v).toBeLessThan(0.06); } }
  expect(f.height(40, -90)).toBe(before); expect(f.seen(40, -90)).toBeGreaterThanOrEqual(before);
  let most = 0, least = 0; for (const v of lift) { most = Math.max(most, v); least = Math.min(least, v); } expect(least).toBe(0); expect(most).toBeGreaterThan(0.8); expect(most).toBeLessThan(5.5);
});
