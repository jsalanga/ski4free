// The chase must be fair: ride steadily and it gives up, stop or crash and it gets you.
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { ChaseCamera } from '../src/game/camera';
import { Yeti, YETI } from '../src/game/yeti';
function chase(speed: (t: number, y: Yeti) => number, secs: number, first = 100) {
  const y = new Yeti(first), r = { x: 0, z: 0, speed: 0, mode: 'ground', groundGap: 0 } as any, log: string[] = []; let total = 0, minGap = 99, jump = 0, px = 0, pz = 0; for (let t = 0; t < secs && y.state !== 'gobble'; t += 1 / 60) {
    r.speed = speed(t, y); const a = Math.sin(t * 0.7) * 0.5; r.x += Math.sin(a) * r.speed / 60; r.z += Math.cos(a) * r.speed / 60; total += r.speed / 60; const s = y.state; y.update(r, total, 1 / 60, () => 0); log.push(...y.events.splice(0)); if (y.state === 'chase') { minGap = Math.min(minGap, y.gap); if (s === 'chase' && y.t > 0.2) jump = Math.max(jump, Math.hypot(y.x - px, y.z - pz)); px = y.x; pz = y.z; } }
  return { y, log, minGap, jump, total };
}
it('stays away until its distance, then arrives', () => { const c = chase(() => 18, 60, 600); expect(c.log[0]).toBe('arrive'); expect(YETI.first).toBe(1000); });
/** Steady riding with a push every `every` seconds that fades again, the way gates and jumps give it. */
const pushes = (every: number, base = 18) => (t: number, y: Yeti) => { if (t % every < 1 / 60) y.push(); return base + 5 * Math.exp(-(t % every) / 4); };
it('just riding on gets you caught', () => { const c = chase(() => 18, 260); expect(c.log).toContain('caught'); expect(c.log).not.toContain('giveup'); expect(c.jump).toBeLessThan(1.2); });
it('gates and jumps in a row shake it off, and it comes back', () => { const c = chase(pushes(4), 260); expect(c.log[1]).toBe('giveup'); expect(c.log.filter(e => e === 'arrive').length).toBeGreaterThanOrEqual(2); expect(c.jump).toBeLessThan(1.2); });
it('stopping gets you eaten', () => { const c = chase((_, y) => y.state === 'chase' && y.t > 5 ? 0 : 18, 120); expect(c.log).toContain('caught'); });
it('one crash early on is survivable if you get pushes afterwards', () => { const f = pushes(4), c = chase((t, y) => y.state === 'chase' && y.visits === 1 && y.t > 6 && y.t < 7.2 ? 4 : f(t, y), 90); expect(c.log).toContain('giveup'); });
it('sooner or later it gets everyone', () => { const f = pushes(5, 17), c = chase((t, y) => f(t, y) - (t % 31 < 1.5 ? 10 : 0), 3600); expect(c.y.state).toBe('gobble'); expect(c.y.escapes).toBeGreaterThan(0); });
it('the chase view keeps the rider a third of the way down and shows 1.25 s of the run ahead', () => {
  const tilt = Math.tan(16 * Math.PI / 180), up = (_: number, z: number) => -z * tilt, field = { height: up, seen: up } as any; for (const aspect of [16 / 9, 2.16, 0.46]) for (const v of [12, 20, 28]) for (const steer of [0, 0.5]) {
    const c = new ChaseCamera(aspect), r = { yaw: 0, vx: 0, vy: -v * Math.sin(0.279), vz: v * Math.cos(0.279), speed: v, mode: 'ground', airTime: 0, lean: 0, tuck: 0, w: { rails: [] } } as any, p = new THREE.Vector3(); c.snap(r, p, field); c.turned = 1;
    for (let i = 0; i < 400; i++) { const a = Math.sin(i / 50) * steer; r.vx = Math.sin(a) * v; p.x += r.vx / 60; p.z += r.vz / 60; p.y = -p.z * tilt; c.update(r, p, field, 1 / 60); }
    const at = (d: number, up = 1) => new THREE.Vector3(p.x, -(p.z + d) * tilt + up, p.z + d).project(c.cam), me = at(0), tag = `aspect ${aspect.toFixed(2)} speed ${v}`; expect(me.y, tag).toBeGreaterThan(0.2); expect(me.y, tag).toBeLessThan(0.5); expect(Math.abs(me.x), tag).toBeLessThan(0.25);
    const ahead = at(v * 1.25, 0); expect(ahead.y, `${tag} ahead`).toBeGreaterThan(-1); expect(Math.abs(at(-YETI.start, 3).y), `${tag} yeti on arrival`).toBeLessThan(1); expect(at(-10, 0).y).toBeGreaterThan(me.y);
  }
});
it('being put back on the run in a chase neither breaks it nor lets you off', () => {
  for (const hop of [20, 75]) { const y = new Yeti(100), r = { x: 0, z: 0, yaw: 0, speed: 18, mode: 'ground', groundGap: 0 } as any; let total = 0; const run = (s: number) => { for (let i = 0; i < s * 120; i++) { r.z += r.speed / 120; total += r.speed / 120; y.update(r, total, 1 / 120, () => 0); } }; run(14); expect(y.state).toBe('chase'); const gap = y.gap;
    r.x += hop; r.z -= 10; y.update(r, total, 1 / 120, () => 0); expect(Math.abs(y.gap - gap)).toBeLessThan(2); expect(Math.hypot(y.x - r.x, y.z - r.z), 'it is drawn where it says it is').toBeGreaterThan(gap * 0.6); run(1); expect(y.state).toBe('chase'); expect(Number.isFinite(y.x + y.y + y.z)).toBe(true); }
});
