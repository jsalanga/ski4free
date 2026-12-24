import type { Discipline, RideInput } from '../core/types';
import { Bot } from '../game/bot';
import type { BuiltPiece } from '../game/courses';
import { angleDiff, Rider } from '../game/rider';
import type { Shift, WorldEvents, EndlessWorld } from './world';

/** Rider's own bookkeeping, private there, that has to follow a line which grows at one end and is trimmed at the other. */
interface Inside { cum: number[]; seg: number; anchor: { z: number }; nearSet: Map<number, number>; passing: Map<number, number> }

/**
 * The normal rider on an endless run. `progress` is metres from the start gate along the line, for ever: trimming removes
 * points but never renumbers distances. The physics is untouched.
 */
export class EndlessRider extends Rider implements WorldEvents {
  /** Furthest point reached, in metres along the run. Never goes down, even when a reset puts the rider back a little. */
  distance = 0; private trimmed: number;
  /** `lead` is the rider the snow follows. Give anyone else on the same run false. */
  constructor(readonly world: EndlessWorld, d: Discipline, readonly lead = true) { super(world, d); const s = this as unknown as Inside; s.cum = world.cum; this.trimmed = world.trimmed; this.placeAt(world.cum[0] ?? 0); this.distance = this.progress; world.join(this); }
  drop() { const s = this as unknown as Inside; s.seg = Math.max(0, s.seg - (this.world.trimmed - this.trimmed)); this.trimmed = this.world.trimmed; for (const [i, t] of s.nearSet) if (this.time - t > 10) s.nearSet.delete(i); /* tree numbers get reused */ }
  shift(m: Shift) { this.x += m.dx; this.y += m.dy; this.z += m.dz; (this as unknown as Inside).anchor.z += m.dz; }
  override step(i: RideInput) { if (this.lead) this.world.track(this.z); super.step(i); if (this.progress > this.distance) this.distance = this.progress; }
}
/** Bot for tests and demos: keeps to the clear lane, or with `hits` lines up every ramp on the way. */
export class LaneBot extends Bot {
  private aim: BuiltPiece | null = null;
  constructor(readonly how: { hits?: boolean } = {}) { super(); }
  override input(r: Rider): RideInput {
    const o = super.input(r); if (!(r instanceof EndlessRider) || r.mode === 'air') return o; const l = 7 + r.speed * 0.6, along = (b: BuiltPiece) => (r.x - b.x) * Math.sin(b.yaw) + (r.z - b.z) * Math.cos(b.yaw); let p: { x: number; z: number } = r.world.laneAt(r.progress + l);
    if (this.how.hits) {
      const w = r.world; if (this.aim && (along(this.aim) > this.aim.uMax || !w.live.some(c => c.pieces.includes(this.aim!)))) this.aim = null;
      if (!this.aim) for (const c of w.live) { if (c.z0 > r.z + 90) break; if (c.z0 + 200 > r.z) this.aim = c.pieces.find(b => b.feature && along(b) < -2 && along(b) > -90) ?? null; if (this.aim) break; }
      const b = this.aim; if (b) { const u = Math.max(along(b) + l, along(b) < -20 ? -14 : -99); p = { x: b.x + Math.sin(b.yaw) * u, z: b.z + Math.cos(b.yaw) * u }; }
    }
    o.steer = Math.max(-1, Math.min(1, -angleDiff(Math.atan2(p.x - r.x, p.z - r.z) - r.yaw) * 2.8)); return o;
  }
}
