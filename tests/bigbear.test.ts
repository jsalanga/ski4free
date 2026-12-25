// The other mountains, held to the same standard as Mammoth: every run finishes, has air and rails, and Free Ride never strands anyone.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Bot } from '../src/game/bot';
import { buildCourse, MOUNTAINS } from '../src/game/courses';
import { Rider } from '../src/game/rider';
import { inp, loadAssets, runBot } from './helpers';
for (const m of MOUNTAINS.slice(1)) describe.skipIf(!existsSync(`public/mountains/${m.id}/mountain.json`))(m.name, () => {
  let as: ReturnType<typeof loadAssets> | null = null; const get = () => as ??= loadAssets(m.id);
  it('has data for every run in the menu', () => { const a = get(); expect(a.json.id).toBe(m.id); expect(a.json.courses.map(c => c.id).sort()).toEqual([...m.order].sort()); });
  it('no lift station stands on the riding line', () => { const a = get(); for (const c of a.json.courses) for (const l of a.json.lifts) { if (!/chair|gondola/.test(l.type)) continue; for (const e of [l.points[0], l.points[l.points.length - 1]]) c.line.forEach((p, i) => { if (i > c.line.length * 0.03 && i < c.line.length * 0.97) expect(Math.hypot(p[0] - e[0], p[2] - e[1]), `${l.name} on ${c.id}`).toBeGreaterThan(12); }); } });
  for (const id of m.order) {
    for (const d of ['ski', 'board'] as const) for (const tricks of [false, true]) it(`${d} finishes ${id}${tricks ? ' with tricks' : ''}`, () => {
      const r = runBot(get(), id, d, tricks); console.log(m.id, id, d, tricks ? 'tricks' : '', JSON.stringify(r)); expect(r.finished).toBe(true); expect(r.maxSlow).toBeLessThan(4); expect(r.minGap).toBeGreaterThan(-0.3); expect(r.crashes.length).toBeLessThan(tricks ? 8 : 4);
    });
    it(`${id} has enough to jump off and to grind`, () => {
      const c = buildCourse(get(), id); expect(c.pieces.some(p => p.piece.t === 'kicker' && p.piece.size === 'rail'), 'a rail').toBe(true);
      for (const d of ['ski', 'board'] as const) {
        const r = new Rider(c.world, d), b = new Bot({ swing: 0 }), next = c.pieces.map(p => p.piece.d); let airs = 0, crashes = 0, last = 0, gap = 0, at = 0; r.vx = Math.sin(r.yaw) * c.def.startSpeed; r.vz = Math.cos(r.yaw) * c.def.startSpeed;
        while (!r.finished && r.time < 400) { r.step(b.input(r)); while (next.length && r.progress >= next[0]) { next.shift(); if (r.time - last > gap) { gap = r.time - last; at = r.progress; } last = r.time; } for (const e of r.events) { if (e.type === 'land' && e.airTime >= 0.8) airs++; if (e.type === 'crash') { crashes++; at = r.progress; } } r.events.length = 0; }
        const t = `${d} at ${at.toFixed(0)} m`; expect(r.finished, t).toBe(true); expect(airs, `airs, ${d}`).toBeGreaterThanOrEqual(5); expect(crashes, `crash, ${t}`).toBe(0); expect(gap, `dull stretch, ${t}`).toBeLessThanOrEqual(8);
      }
    });
  }
  it('Free Ride reaches the bottom of every run, and wandering off never leaves you stuck', () => {
    let s = 7, worst = 0; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (const id of m.order) { const c = buildCourse(get(), id), r = new Rider(c.world, 'ski', true), b = new Bot({ swing: 0 }); let bottom = false; r.vx = Math.sin(r.yaw) * 6; r.vz = Math.cos(r.yaw) * 6; while (r.time < 420 && !bottom) { r.step(b.input(r)); bottom = r.events.some(e => e.type === 'bottom'); r.events.length = 0; } expect(bottom, id).toBe(true);
      const w = new Rider(c.world, 'board', true); w.vx = Math.sin(w.yaw) * 6; w.vz = Math.cos(w.yaw) * 6; let steer = 0, next = 0, x = w.x, z = w.z, t = 0;
      while (w.time < 150) { if (w.time > next) { next = w.time + 1 + rnd() * 4; steer = (rnd() - 0.5) * (rnd() < 0.3 ? 2 : 0.7); } w.step(inp({ steer })); for (const e of w.events) { if (e.type === 'reset') t = 0; if (e.type === 'bottom') { t = 0; w.placeAt(0, 6); } } w.events.length = 0; if (Math.hypot(w.x - x, w.z - z) > 8) { x = w.x; z = w.z; t = 0; } else if (w.speed < 3) worst = Math.max(worst, t += 1 / 120); /* circling at speed is riding, not being stuck */ expect(Number.isFinite(w.x + w.y + w.z)).toBe(true); } }
    expect(worst).toBeLessThan(12);
  }, 60000);
});
