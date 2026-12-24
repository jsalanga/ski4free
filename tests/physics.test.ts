import { describe, expect, it } from 'vitest';
import { Rider } from '../src/game/rider';
import { inp, slopeWorld } from './helpers';
const go = (r: Rider, s: number, i = inp()) => { for (let k = 0; k < s * 120; k++) r.step(i); };
describe('riding', () => {
  it('accelerates downhill and tucking is faster', () => { const a = new Rider(slopeWorld(15), 'ski'), b = new Rider(slopeWorld(15), 'ski'); go(a, 20); go(b, 20, inp({ tuck: 1 })); expect(a.speed).toBeGreaterThan(14); expect(b.speed).toBeGreaterThan(a.speed + 3); expect(b.speed).toBeLessThan(46.1); });
  it('steers right towards -x and left towards +x', () => { const a = new Rider(slopeWorld(12), 'board'), b = new Rider(slopeWorld(12), 'board'); go(a, 3); go(b, 3); go(a, 1, inp({ steer: 1 })); go(b, 1, inp({ steer: -1 })); expect(a.x).toBeLessThan(-1); expect(b.x).toBeGreaterThan(1); });
  it('brakes to a slow speed', () => { const r = new Rider(slopeWorld(15), 'ski'); go(r, 8); const v = r.speed; go(r, 3, inp({ brake: 1 })); expect(r.speed).toBeLessThan(v * 0.4); });
  it('keeps most of its speed through a carve', () => { const r = new Rider(slopeWorld(12), 'ski'); go(r, 10); const v = r.speed; go(r, 0.7, inp({ steer: 0.7 })); expect(r.speed).toBeGreaterThan(v * 0.85); });
  it('keeps moving on flat ground', () => { const r = new Rider(slopeWorld(0), 'board'); go(r, 6); expect(r.speed).toBeGreaterThan(5); });
  it('jumps higher with a longer charge', () => { const air = (t: number) => { const r = new Rider(slopeWorld(10), 'ski'); go(r, 4); go(r, t, inp({ jump: true })); r.events.length = 0; go(r, 4); const l = r.events.find(e => e.type === 'land'); return l && l.type === 'land' ? l.airTime : 0; }; expect(air(0.6)).toBeGreaterThan(air(0.08) + 0.3); });
  it('lands a held spin and flips stance on a 180', () => { const r = new Rider(slopeWorld(10), 'board'); go(r, 4); go(r, 0.6, inp({ jump: true })); r.step(inp()); let k = 0; while (r.mode === 'air' && Math.abs(r.airSpin) < 2.4 && k++ < 300) r.step(inp({ steer: 1 })); while (r.mode === 'air') r.step(inp()); expect(r.mode).toBe('ground'); expect(r.switchStance).toBe(true); });
  it('crashes when landing mid flip, then recovers', () => { const r = new Rider(slopeWorld(10), 'ski'); go(r, 4); go(r, 0.15, inp({ jump: true })); r.step(inp()); let crashed = false; for (let k = 0; k < 240 && !crashed; k++) { r.step(inp({ tuck: 1 })); crashed = r.events.some(e => e.type === 'crash'); } expect(crashed).toBe(true); go(r, 3); expect(r.mode).toBe('ground'); });
  it('is deterministic', () => { const run = () => { const r = new Rider(slopeWorld(14), 'ski'); for (let k = 0; k < 2000; k++) r.step(inp({ steer: Math.sin(k / 90), jump: k % 400 < 60 })); return [r.x, r.y, r.z]; }; expect(run()).toEqual(run()); });
  it('never leaves the surface on a smooth slope without jumping', () => { const r = new Rider(slopeWorld(20), 'ski'); go(r, 10); expect(r.events.filter(e => e.type === 'land').length).toBe(0); });
});
