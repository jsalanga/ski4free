// Slalom gates on the endless mountain, and the push they give. As in the old game: string gates and jumps together to outrun the yeti. No three.js here, so it can be tested.
import type { EndlessWorld } from '../endless';
export const GATES = { first: 70, every: 75, half: 3.1, weave: 2.8 }; // metres. A wider weave would leave the picture on an upright phone
export const PUSH = { time: 0.8, accel: 7.5, top: 30 }; // seconds, m/s2, and no faster than this, m/s
export interface Gate { n: number; x: number; y: number; z: number; yaw: number; done: boolean }
export class Gates {
  readonly live: Gate[] = []; /** Counts up when `live` changes, so the drawing knows. */ version = 0; hits = 0; private next = 0; private px = 0; private pz = 0; private seen = false;
  constructor(readonly world: EndlessWorld) {}
  shift(dx: number, dy: number, dz: number) { for (const g of this.live) { g.x += dx; g.y += dy; g.z += dz; } this.px += dx; this.pz += dz; this.version++; }
  /** Puts up the gates of the mountain that is ready, and takes down those left behind. */
  update(z: number) {
    const w = this.world, end = w.cum[w.cum.length - 1] ?? 0; while (GATES.first + this.next * GATES.every < end - 60) { const g = this.make(this.next++); if (g) { this.live.push(g); this.version++; } }
    while (this.live.length && this.live[0].z < z - 160) { this.live.shift(); this.version++; }
  }
  private make(n: number): Gate | null {
    const w = this.world, d = GATES.first + n * GATES.every; if (d < (w.cum[0] ?? 0)) return null; const l = w.laneAt(d), cx = Math.cos(l.yaw), sz = -Math.sin(l.yaw);
    // Weaves from side to side where there is room; the lane itself is always clear
    for (const o of [GATES.weave, GATES.weave / 2, 0]) { const s = n % 2 ? o : -o, x = l.x + cx * s, z = l.z + sz * s; if (o === 0 || this.clear(x, z, l.yaw)) return { n, x, y: w.field.height(x, z), z, yaw: l.yaw, done: false }; }
    return null;
  }
  private clear(x: number, z: number, yaw: number) {
    const w = this.world, r = GATES.half + 2.5; let ok = true; w.trees.near(x, z, r + 1, () => { ok = false; }); if (!ok || w.obstacles.some(o => Math.hypot(o.x - x, o.z - z) < r + 1)) return false; const fx = Math.sin(yaw), fz = Math.cos(yaw);
    return !w.live.some(c => c.pieces.some(b => { const u = (x - b.x) * fx + (z - b.z) * fz, v = (x - b.x) * fz - (z - b.z) * fx; return u > -12 && u < b.uMax + 25 && Math.abs(v) < b.vHalf + r; }));
  }
  /** Call after every physics step. The gate just ridden through, if any. */
  pass(x: number, y: number, z: number): Gate | null {
    const ax = this.px, az = this.pz; this.px = x; this.pz = z; if (!this.seen) { this.seen = true; return null; } if (Math.hypot(x - ax, z - az) > 5) return null; // put back on the run
    for (const g of this.live) {
      if (g.done || Math.abs(g.z - z) > 8) continue; const s = Math.sin(g.yaw), c = Math.cos(g.yaw), u0 = (ax - g.x) * s + (az - g.z) * c, u1 = (x - g.x) * s + (z - g.z) * c;
      if (u0 < 0 && u1 >= 0 && Math.abs((x - g.x) * c - (z - g.z) * s) < GATES.half + 0.4 && y - g.y < 3.5) { g.done = true; this.hits++; return g; }
    }
    return null;
  }
}
