import type { RideInput } from '../core/types';
import { angleDiff, type Rider } from './rider';
/** Scripted rider: follows the course line, slows for tight turns, dodges trees and does simple tricks. */
export class Bot {
  private jumpT = 0; private next = 5; private trick = 0;
  constructor(readonly opts: { tricks?: boolean; swing?: number } = {}) {}
  input(r: Rider): RideInput {
    const look = 9 + r.speed * 0.85, a = r.lineAt(r.progress + look), swing = this.opts.swing ?? 0.32;
    const off = Math.sin(r.progress / 34) * Math.min(a.hw, 22) * swing;
    let tx = a.x + Math.cos(a.yaw) * off, tz = a.z - Math.sin(a.yaw) * off;
    // Steer away from trees ahead
    const hx = Math.sin(r.yaw), hz = Math.cos(r.yaw); let avoid = 0;
    r.w.trees.near(r.x + hx * look * 0.5, r.z + hz * look * 0.5, look * 0.6, i => { const dx = r.w.trees.x[i] - r.x, dz = r.w.trees.z[i] - r.z, f = dx * hx + dz * hz, s = dx * hz - dz * hx; if (f > 0 && f < look && Math.abs(s) < 2.6) avoid += (s > 0 ? 1 : -1) * (1 - f / look) * 1.4; });
    const err = angleDiff(Math.atan2(tx - r.x, tz - r.z) - r.yaw);
    const far = r.lineAt(r.progress + look * 2.2), bend = Math.abs(angleDiff(far.yaw - r.yaw)), limit = (r.halfWidth < 11 ? 13 : 27) - bend * 9;
    let steer = Math.max(-1, Math.min(1, -err * 2.6 + avoid)); let jump = false, tuck = r.speed < limit - 4 && bend < 0.5 ? 1 : 0, brake = r.speed > limit ? Math.min(1, (r.speed - limit) / 5) : 0, grab: 0 | 1 | 2 | 3 = 0;
    if (r.mode === 'air') { steer = 0; tuck = 0; brake = 0; if (this.opts.tricks && r.airTime < 0.62) { steer = this.trick % 2 ? 1 : -1; grab = ((this.trick % 3) + 1) as 1 | 2 | 3; } }
    else if (this.opts.tricks && r.mode === 'ground' && bend < 0.35 && r.speed > 12 && r.halfWidth > 13) { if (r.time > this.next) { this.jumpT = 0.5; this.next = r.time + 7; this.trick++; } }
    if (this.jumpT > 0) { this.jumpT -= 1 / 120; jump = this.jumpT > 0; }
    return { steer, tuck, brake, jump, grab };
  }
}
