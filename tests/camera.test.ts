// The camera must never sit so close to a rail that the near edge of the view cuts it open, and must rise over it gently.
import { expect, it } from 'vitest';
import { overRails } from '../src/game/camera';
const rail = [{ ax: 0, ay: 5, az: 0, bx: 0, by: 5, bz: 20 }];
it('stays clear above a rail and leaves the camera alone away from it', () => {
  expect(overRails(rail, 0, 10)).toBeCloseTo(5.8); expect(overRails(rail, 0.3, 10)).toBeCloseTo(5.8); expect(overRails(rail, 1.5, 10)).toBeLessThan(-1e8); expect(overRails(rail, 0, 40)).toBeLessThan(-1e8); expect(overRails([], 0, 0)).toBeLessThan(-1e8);
});
it('rises without a step on the way to the rail', () => {
  let last = overRails(rail, 0, -6.9); for (let z = -6.9; z < 26.9; z += 0.1) { const g = overRails(rail, 0, z); expect(Math.abs(g - last)).toBeLessThan(0.02); last = g; }
});
