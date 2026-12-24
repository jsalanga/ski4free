// Creeping along a rail must not pay better than riding it.
import { expect, it } from 'vitest';
import { ScoreKeeper } from '../src/game/score';
it('the same rail is worth the same at any speed, and a longer slide is worth more', () => {
  const slide = (metres: number, v: number) => { const s = new ScoreKeeper('ski'), r = { x: 0, z: 0, speed: v, mode: 'rail', switchStance: false } as any; s.handle({ type: 'railOn', kind: 'rail' } as any, r); r.z = metres; s.handle({ type: 'railOff', time: metres / v, side: 1, kind: 'rail' } as any, r); return s.pending; };
  expect(slide(20, 6)).toBe(slide(20, 14)); expect(slide(20, 20)).toBe(slide(20, 14)); expect(slide(30, 14)).toBeGreaterThan(slide(20, 14) * 1.3); expect(slide(20, 14)).toBeGreaterThan(300);
});
