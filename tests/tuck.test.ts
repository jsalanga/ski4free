import { expect, it } from 'vitest';
import { TuckLatch } from '../src/ui/tuck';
it('tapping tuck switches it on and off, and holding it in the air flips', () => {
  const t = new TuckLatch(); t.press(false); t.lift(); expect([t.on, t.flip]).toEqual([true, false]);
  t.press(true); expect([t.on, t.flip]).toEqual([true, true]); t.lift(); expect([t.on, t.flip]).toEqual([true, false]);
  t.press(false); t.lift(); expect(t.on).toBe(false); t.press(false); t.off(); expect(t.on).toBe(false);
});
it('a press that began on the snow never turns into a flip', () => { const t = new TuckLatch(); t.press(false); expect(t.flip).toBe(false); });
