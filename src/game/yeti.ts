import type { Rider } from './rider';
/**
 * The chase. The yeti runs along the rider's own trail, so it never meets a tree. It runs a little faster than the rider's normal
 * pace: just riding on gets you caught. The speed from gates, jumps and rails is what it cannot match. No three.js here, so it can be tested.
 */
export const YETI = {
  first: 1000,                      // metres ridden before it turns up
  stay: 75, clear: 30,              // after this many seconds it also tires if it is at least this far back
  rest: 900, restLess: 110, restMin: 350, // metres of peace afterwards
  start: 38, reach: 2.4, away: 72,  // metres behind: where it appears, where it grabs, where it gives up
  pace: 1.06, paceMore: 0.015, paceMax: 1.2, floor: 11, top: 30,
  edge: 4, // never more than this much faster than the rider, so there is time to get going again after a fall, m/s
  share: 0.53, // how much of the extra speed from pushes it can match
};
export type YetiState = 'away' | 'chase' | 'giveup' | 'gobble';
export type YetiEvent = 'arrive' | 'close' | 'giveup' | 'caught';
export class Yeti {
  state: YetiState = 'away'; gap: number = YETI.start; speed = 0; visits = 0; escapes = 0; x = 0; y = 0; z = 0; yaw = 0; t = 0; lunge = 0;
  readonly events: YetiEvent[] = []; private next = YETI.first; private s = 0; private at = 0; private avg = 15; /** The rider's pace without pushes. */ private base = 15; private side = 1; private slide = 0; private wasClose = false; private lx = 0; private lz = 0; private first = true;
  /** The rider's last few hundred metres: x, z, distance. */
  private trail: { x: number; z: number; s: number }[] = [];
  constructor(first = YETI.first) { this.next = first; }
  private pushed = 0;
  /** The rider got a push from a gate or a jump. For a while the yeti does not take their speed for their normal pace. */
  push() { this.pushed = 5; }
  get near() { return this.state === 'chase' ? Math.max(0, Math.min(1, 1 - (this.gap - 4) / 40)) : 0; }
  /** The world moved under everybody. */
  shift(dx: number, dy: number, dz: number) { for (const p of this.trail) { p.x += dx; p.z += dz; } this.x += dx; this.y += dy; this.z += dz; this.lx += dx; this.lz += dz; }
  /** `total`: metres ridden so far. */
  update(r: Rider, total: number, dt: number, ground: (x: number, z: number) => number) {
    if (this.first) { this.lx = r.x; this.lz = r.z; this.first = false; }
    const d = Math.hypot(r.x - this.lx, r.z - this.lz); if (d > 5) { // put back on the run: nobody rode that way, so the yeti keeps its distance and comes straight down behind the rider
      this.lx = r.x; this.lz = r.z; const n = Math.ceil(Math.max(60, Math.min(170, this.gap + 12))); this.trail = []; for (let k = n; k >= 0; k--) this.trail.push({ x: r.x - Math.sin(r.yaw) * k, z: r.z - Math.cos(r.yaw) * k, s: this.s - k });
    }
    else if (d > 1) { this.s += d; this.lx = r.x; this.lz = r.z; this.trail.push({ x: r.x, z: r.z, s: this.s }); while (this.trail.length > 2 && this.trail[0].s < this.s - 170) this.trail.shift(); }
    this.t += dt; this.pushed = Math.max(0, this.pushed - dt); this.avg += (Math.max(6, r.speed) - this.avg) * Math.min(1, dt / 7); this.base += (this.avg - this.base) * Math.min(1, dt / (this.pushed > 0 && this.avg > this.base ? 60 : 3));
    if (this.state === 'away') { if (total >= this.next && r.mode === 'ground' && r.speed > Math.max(8, this.base * 0.85) && this.trail.length > 40) this.arrive(); return; }
    if (this.state === 'chase') {
      const v = Math.max(YETI.floor, Math.min(YETI.top, r.speed + YETI.edge, (this.base + (this.avg - this.base) * YETI.share) * Math.min(YETI.paceMax, YETI.pace + this.visits * YETI.paceMore))) * (r.mode === 'crash' ? 0.45 : 1) /* one tumble is a fright, not the end */; this.speed += (v - this.speed) * Math.min(1, dt * 2.5);
      this.at += this.speed * dt; this.gap = this.s + Math.hypot(r.x - this.lx, r.z - this.lz) - this.at; this.lunge += ((this.gap < 7 ? 1 : 0) - this.lunge) * Math.min(1, dt * 6);
      const close = this.gap < 12; if (close && !this.wasClose) this.events.push('close'); this.wasClose = close;
      const high = r.mode === 'air' && r.groundGap > 1.6; if (this.gap < YETI.reach) { if (high) { this.gap = YETI.reach; this.at = this.s - this.gap; } else { this.state = 'gobble'; this.t = 0; this.speed = 0; this.x = r.x; this.z = r.z; this.y = ground(r.x, r.z); this.events.push('caught'); return; } }
      if (this.t > YETI.stay && this.gap > YETI.clear || this.gap > YETI.away) { this.state = 'giveup'; this.t = 0; this.escapes++; this.events.push('giveup'); }
    } else if (this.state === 'giveup') { this.speed *= Math.exp(-2.5 * dt); this.at += this.speed * dt; this.gap = this.s - this.at; this.lunge *= Math.exp(-6 * dt); if (this.t > 6 || this.gap > 140) { this.state = 'away'; this.next = total + Math.max(YETI.restMin, YETI.rest - this.visits * YETI.restLess); return; } }
    else return;
    this.place(dt, ground);
  }
  private arrive() { this.state = 'chase'; this.t = 0; this.visits++; this.gap = Math.min(YETI.start, this.s - this.trail[0].s - 2); this.at = this.s - this.gap; this.speed = this.base * 1.2; this.side = this.visits % 2 ? 1 : -1; this.slide = 16; this.wasClose = false; this.yaw = NaN; this.events.push('arrive'); }
  /** Stands on the trail, coming in from the side at first. */
  private place(dt: number, ground: (x: number, z: number) => number) {
    if (this.trail.length < 2) return; const T = this.trail, s = Math.max(T[0].s, Math.min(T[T.length - 1].s, this.at)); let i = T.length - 1; while (i > 1 && T[i - 1].s > s) i--; const a = T[Math.max(0, i - 1)], b = T[i], f = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s || 1)));
    // Runs a smoothed version of the rider's line: aim a little further along it
    let j = i; while (j < T.length - 1 && T[j].s < s + 6) j++; const yaw = Math.atan2(T[j].x - T[Math.max(0, i - 6)].x, T[j].z - T[Math.max(0, i - 6)].z); let e = yaw - this.yaw; e = Math.atan2(Math.sin(e), Math.cos(e)); this.yaw = Number.isNaN(this.yaw) ? yaw : this.yaw + e * Math.min(1, dt * 6);
    this.slide *= Math.exp(-0.9 * dt); const o = this.slide * this.side; this.x = a.x + (b.x - a.x) * f + Math.cos(this.yaw) * o; this.z = a.z + (b.z - a.z) * f - Math.sin(this.yaw) * o; this.y = ground(this.x, this.z);
  }
}
