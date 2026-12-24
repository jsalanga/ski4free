// Classic only: gates and jumps give a short push, and stringing them together is how to outrun the yeti.
import { describe, expect, it, vi } from 'vitest';
import { angleDiff } from '../src/game/rider';
import { EndlessRider, EndlessWorld, LaneBot } from '../src/endless';
import { GATES, Gates, PUSH } from '../src/game/gates';
import { Yeti } from '../src/game/yeti';
vi.mock('../src/render/yeti', () => ({})); vi.mock('../src/render/effects', () => ({})); vi.mock('../src/render/endless', () => ({}));
import { Classic } from '../src/game/classic';
/** The real rules without the drawing. */
function game(seed: number, first = 1000) { const w = new EndlessWorld({ worker: false, length: 2500 }); w.startNow(seed, undefined, 1000); const c = Object.create(Classic.prototype) as any; Object.assign(c, { world: w, push: 0, onRamp: 9, glow: 0, chase: new Yeti(first), rider: new EndlessRider(w, 'ski'), gates: new Gates(w), powder: { shift() {} }, fx: new Map() }); w.on({ shift: s => c.shift(s) }); c.rider.vz = 8; c.gates.update(0); return c; }
function play(seed: number, how: 'straight' | 'gates', secs: number, first = 1000) {
  const c = game(seed, first), r = c.rider, bot = new LaneBot(), log: string[] = [], at: number[] = []; let air = 0;
  for (let i = 0; i < secs * 120 && c.chase.state !== 'gobble'; i++) {
    if (how === 'straight') c.gates.live.length = 0; /* takes none, not even by accident */
    const o = { ...bot.input(r), tuck: 0, brake: 0, jump: false }; const g = how === 'gates' && c.gates.live.find((q: any) => !q.done && q.z > r.z + 1); if (g && r.mode === 'ground' && Math.hypot(g.x - r.x, g.z - r.z) < 70) o.steer = Math.max(-1, Math.min(1, -angleDiff(Math.atan2(g.x - r.x, g.z - r.z) - r.yaw) * 2.8));
    r.step(o); c.tick(1 / 120); if (how === 'gates') for (const e of r.events) if (c.earned(e)) air++; r.events.length = 0; for (const e of c.chase.events.splice(0)) { log.push(e); at.push(r.time); } if (i % 60 === 0) c.world.update(5);
  }
  return { c, log, at, air, gates: c.gates.hits, dist: r.distance, time: r.time };
}
describe('gates and pushes', () => {
  it('stand on clear snow, all the way down', () => { for (const seed of [5, 77, 4242]) { const c = game(seed); expect(c.gates.live.length).toBeGreaterThan(8); for (const g of c.gates.live) { c.world.trees.near(g.x, g.z, GATES.half + 0.3, () => expect.fail('a tree in a gate')); for (const o of c.world.obstacles) expect(Math.hypot(o.x - g.x, o.z - g.z)).toBeGreaterThan(GATES.half); } } });
  it('a push is short: faster at once, back to normal within ten seconds', () => {
    const run = (push: boolean) => { const c = game(9), r = c.rider, b = new LaneBot(), v: number[] = []; c.gates.live.length = 0; for (let i = 0; i < 120 * 32; i++) { if (push && i === 120 * 18) c.boost(); r.step({ ...b.input(r), tuck: 0, brake: 0 }); r.events.length = 0; c.gates.live.length = 0; c.tick(1 / 120); if (i % 120 === 0) v.push(r.speed); } return v; };
    const a = run(false), b = run(true); console.info('speed with and without', b[20].toFixed(1), a[20].toFixed(1), 'later', b[30].toFixed(1), a[30].toFixed(1)); expect(b[20]).toBeGreaterThan(a[20] + 2); expect(Math.abs(b[30] - a[30])).toBeLessThan(1.6); expect(Math.max(...b)).toBeLessThan(PUSH.top + 2);
  });
  it('a hop on the flat earns nothing, a ramp does', () => { const c = game(3); c.onRamp = 5; expect(c.earned({ type: 'land', airTime: 1 })).toBe(false); c.onRamp = 1.1; expect(c.earned({ type: 'land', airTime: 1 })).toBe(true); });
  it('riding straight gets you caught, gates get you away', () => {
    let eaten = 0, away = 0; const seeds = [1, 22, 333, 4444]; for (const s of seeds) { const a = play(s, 'straight', 130), b = play(s, 'gates', 130); console.info(s, 'chases last', a.log.map((e, i) => e + '@' + a.at[i].toFixed(0)).join(' '), '|', b.log.map((e, i) => e + '@' + b.at[i].toFixed(0)).join(' ')); console.info(s, 'straight', a.log.join(), a.dist | 0, a.time | 0, a.gates, a.air, '| gates', b.log.join(), b.dist | 0, b.time | 0, b.gates, b.air); if (a.log.includes('caught') && !a.log.includes('giveup')) eaten++; if (b.log.includes('giveup')) away++; }
    expect(eaten).toBe(4); expect(away).toBe(4);
  }, 60000);
});
