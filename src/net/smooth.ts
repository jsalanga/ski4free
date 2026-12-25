import type { RiderState } from './protocol';
const wrap = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Position through two moments that also matches both speeds, so paths curve instead of kinking at every update. */
const curve = (a: number, va: number, b: number, vb: number, h: number, k: number) => { const k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * h * va + (3 * k2 - 2 * k3) * b + (k3 - k2) * h * vb; };

/** Turns updates that arrive ten times a second, late or not at all into smooth movement. */
export class Smooth {
  private q: RiderState[] = []; /** How far in the past to draw, ms. Grows on a bad connection. */ delay = 150; private late = 0;
  /** `now`: race time when it arrived. */
  push(s: RiderState, now: number) {
    const last = this.q.at(-1); if (last && s.t <= last.t) return; // old news
    // Waiting for this one, we needed to be at least this far behind to have something to draw
    if (last && s.t - last.t < 1000) this.late = Math.max(now - last.t, this.late - 1); this.q.push(s); if (this.q.length > 40) this.q.shift();
    const want = Math.min(700, Math.max(150, this.late + 15)); this.delay += (want - this.delay) * (want > this.delay ? 0.25 : 0.02);
  }
  get last(): RiderState | null { return this.q.at(-1) ?? null; }
  clear() { this.q.length = 0; this.late = 0; this.delay = 150; }
  /** The rider as they should be drawn at race time `now`. */
  at(now: number): (RiderState & { stale: number }) | null {
    const q = this.q; if (!q.length) return null; const t = now - this.delay; let i = q.length - 1; while (i > 0 && q[i].t > t) i--;
    const a = q[i], b = q[i + 1]; if (i > 2) { q.splice(0, i - 2); }
    if (!b || t <= a.t) { // Nothing newer: glide on for a moment, slowing down, then wait
      const over = Math.max(0, t - a.t), g = (1 - Math.exp(-over / 250)) * 0.25 * (a.mode === 'crash' || a.finished ? 0 : 1); return { ...a, x: a.x + a.vx * g, y: a.y + (a.mode === 'air' ? 0 : a.vy * g), z: a.z + a.vz * g, stale: over };
    }
    const h = (b.t - a.t) / 1000, k = (t - a.t) / (b.t - a.t), far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 12 + 60 * h; if (far) return { ...(k < 0.5 ? a : b), stale: 0 }; // put back on the run
    const n = k < 0.5 ? a : b, same = a.mode === b.mode;
    return { ...n, stale: 0, t, x: curve(a.x, a.vx, b.x, b.vx, h, k), y: same ? curve(a.y, a.vy, b.y, b.vy, h, k) : mix(a.y, b.y, k), z: curve(a.z, a.vz, b.z, b.vz, h, k), vx: mix(a.vx, b.vx, k), vy: mix(a.vy, b.vy, k), vz: mix(a.vz, b.vz, k),
      yaw: a.yaw + wrap(b.yaw - a.yaw) * k, yawRate: mix(a.yawRate, b.yawRate, k), lean: mix(a.lean, b.lean, k), slip: mix(a.slip, b.slip, k), charge: mix(a.charge, b.charge, k), tuck: mix(a.tuck, b.tuck, k), brake: mix(a.brake, b.brake, k), progress: mix(a.progress, b.progress, k),
      flip: Math.abs(b.flip - a.flip) > 6 * h + 1.5 ? n.flip : mix(a.flip, b.flip, k), spin: Math.abs(b.spin - a.spin) > 20 * h + 1 ? n.spin : mix(a.spin, b.spin, k), flipVel: mix(a.flipVel, b.flipVel, k) };
  }
}
