// Regressions for problems found in code review.
import { describe, expect, it } from 'vitest';
import { buildCourse } from '../src/game/courses';
import { Bot } from '../src/game/bot';
import { Rider } from '../src/game/rider';
import { ScoreKeeper } from '../src/game/score';
import { inp, loadAssets, slopeWorld } from './helpers';
const a = loadAssets();
/** Drives a rider with a scripted input and a real score keeper. */
function ride(id: string, input: (r: Rider, k: number) => ReturnType<typeof inp>, secs: number) {
  const c = buildCourse(a, id), r = new Rider(c.world, 'ski'), s = new ScoreKeeper('ski'), n: Record<string, number> = {}; r.vx = Math.sin(r.yaw) * 6; r.vz = Math.cos(r.yaw) * 6;
  for (let k = 0; k < secs * 120 && !r.finished; k++) { r.step(input(r, k)); s.update(r, 1 / 120); for (const e of r.events) { n[e.type] = (n[e.type] ?? 0) + 1; s.handle(e, r); } r.events.length = 0; } return { r, s, n, c };
}
describe('review regressions', () => {
  it('holding tuck over rollers does not force a flip', () => { for (const id of ['broadway', 'cornice', 'climax']) { const b = new Bot({ tricks: false }), { r, n } = ride(id, r => ({ ...b.input(r), tuck: 1, brake: 0 }), 400); expect(r.finished).toBe(true); expect(n.crash ?? 0).toBeLessThan(3); } });
  it('a fresh tuck press in the air still flips', () => { const r = new Rider(slopeWorld(10), 'ski'); for (let k = 0; k < 480; k++) r.step(inp()); for (let k = 0; k < 72; k++) r.step(inp({ jump: true, tuck: 1 })); r.step(inp()); for (let k = 0; k < 60; k++) r.step(inp({ tuck: 1 })); expect(Math.abs(r.airFlip)).toBeGreaterThan(1); });
  it('hopping on the spot cannot reach gold', () => { const { s, c } = ride('saddle-main-park', (r, k) => inp({ brake: r.mode === 'ground' ? 1 : 0, jump: k % 90 < 60, steer: r.mode === 'air' ? 1 : 0, grab: r.mode === 'air' ? 1 + (Math.floor(k / 90) % 3) as 1 | 2 | 3 : 0 }), 120); s.bank(); expect(s.score).toBeLessThan(c.def.medals[1]); });
  it('a trick in the air at the line counts, and nothing after it does', () => { const r = new Rider(slopeWorld(10), 'ski'), s = new ScoreKeeper('ski'); r.mode = 'air'; r.airSpin = Math.PI * 2; r.airTime = 1; s.handle({ type: 'finish' } as any, r); const v = s.score; expect(v).toBeGreaterThan(0); s.handle({ type: 'crash', reason: 'landing' }, r); expect(s.score).toBe(v); expect(s.crashes).toBe(0); });
});
