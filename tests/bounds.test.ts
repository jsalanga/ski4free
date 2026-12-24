import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildCourse } from '../src/game/courses';
import { angleDiff, Rider } from '../src/game/rider';
import { TUNING as T } from '../src/game/tuning';
import { inp, loadAssets, slopeWorld } from './helpers';
const a = loadAssets(), ids: string[] = a.json.courses.map(c => c.id);
/** Rides straight away from the run, then lets go. */
function rideOff(id: string, frac: number, side: number) {
  const c = buildCourse(a, id), r = new Rider(c.world, 'ski'); r.placeAt(r.length * frac, 14); (r as any).updateProgress(true); let t = 0, reset = 0, far = 0, before = 0, off = 0, offMax = 0; const from = r.progress;
  while (t < 45 && !reset && !r.finished) {
    const l = r.lineAt(r.progress), want = l.yaw + side * 1.25, d = r.progress; r.step(inp({ steer: Math.max(-1, Math.min(1, -angleDiff(want - r.yaw) * 2.5)) })); t += T.step; far = Math.max(far, Math.abs(r.lateral) - r.halfWidth);
    if (Math.abs(r.lateral) > r.halfWidth + 3 && !(r as any).trail) { off += T.step; offMax = Math.max(offMax, off); } else off = 0;
    if (r.events.some(e => e.type === 'reset')) { reset++; before = d; } r.events.length = 0;
  }
  return { r, t, reset, far, before, from, offMax };
}
it('riding off any course always ends back in the middle of the run, moving again', () => {
  const log: string[] = [];
  for (const id of ids) for (const f of [0.08, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9]) for (const side of [-1, 1]) {
    const { r, t, reset, far, before, offMax } = rideOff(id, f, side), tag = `${id} ${f} ${side}`; if (!reset) { log.push(`${tag}: no reset, ${r.finished ? 'finished' : 'riding'} ${t.toFixed(0)}s out ${far.toFixed(0)} longest off ${offMax.toFixed(0)}`); if (!r.finished) expect([tag, offMax < 25]).toEqual([tag, true]); continue; }
    log.push(`${tag}: reset ${t.toFixed(1)}s out ${far.toFixed(0)}`);
    expect([tag, Math.abs(r.lateral) < 2, r.progress <= before + 3, before - r.progress < 70, r.mode]).toEqual([tag, true, true, true, 'ground']);
    expect(far).toBeLessThan(T.softEdge + T.hardEdge + 4); let again = 0; const p0 = r.progress;
    for (let k = 0; k < 120 * 4; k++) { const l = r.lineAt(r.progress + 14); r.step(inp({ steer: Math.max(-1, Math.min(1, -angleDiff(Math.atan2(l.x - r.x, l.z - r.z) - r.yaw) * 2.6)) })); again += r.events.filter(e => e.type === 'reset' || e.type === 'crash').length; r.events.length = 0; }
    expect([tag, again, r.finished || r.progress > p0 + 15]).toEqual([tag, 0, true]);
  }
  if (process.env.LOG) writeFileSync(process.env.LOG, log.join('\n'));
}, 60000);
it('a little way off the run is allowed', () => { const r = new Rider(slopeWorld(12), 'ski'); r.placeAt(200, 12); r.x = 60 + 15; for (let k = 0; k < 120 * 6; k++) r.step(inp({})); expect(r.events.some(e => e.type === 'reset')).toBe(false); });
it('braking to a stop on the run is left alone; being wedged off it is not', () => {
  const r = new Rider(slopeWorld(12), 'ski'); r.placeAt(200, 5); for (let k = 0; k < 120 * 20; k++) r.step(inp({ brake: 1 })); expect(r.events.some(e => e.type === 'reset')).toBe(false);
  const w = new Rider(slopeWorld(12), 'ski'); w.placeAt(200, 0); for (let k = 0; k < 120 * 7; k++) { w.x = 72; w.z = -690; w.vx = w.vz = 0; w.step(inp({ brake: 1 })); if (w.events.some(e => e.type === 'reset')) break; } expect(w.events.some(e => e.type === 'reset')).toBe(true); expect(Math.abs(w.x)).toBeLessThan(1);
});
