import { describe, expect, it } from 'vitest';
import { settle } from '../src/render/settle';
describe('rider pose', () => {
  it('stands up within 0.4 s of an unfinished flip', () => { for (const off of [-1, -0.5, 0.5, 1]) for (const turns of [-2, -1, 0, 1, 2]) { let a = turns * Math.PI * 2 + off; for (let i = 0; i < 24; i++) a = settle(a, 1 / 60); expect(Math.abs(a)).toBeLessThan(0.02); } });
});
