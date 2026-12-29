import * as THREE from 'three/webgpu';
import type { Heightfield } from '../core/heightfield';
import type { Rail, Rider } from './rider';
import { angleDiff } from './rider';
/** How high to stay so a rail beside or under the camera is never cut open by it: a soft hump along each rail that starts well before its ends. */
export function overRails(rails: Rail[], x: number, z: number): number {
  let g = -1e9; for (const q of rails) { const dx = q.bx - q.ax, dz = q.bz - q.az, l = Math.hypot(dx, dz) || 1, u = ((x - q.ax) * dx + (z - q.az) * dz) / l, over = Math.max(0, -u, u - l); if (over > 7) continue;
    const side = Math.abs((x - q.ax) * dz - (z - q.az) * dx) / l; if (side > 1.4) continue; const t = Math.max(0, Math.min(1, u / l)); g = Math.max(g, q.ay + (q.by - q.ay) * t + 0.8 - 1.1 * Math.max(0, side - 0.3) - 0.16 * over); }
  return g;
}
/** Chase camera: lags, widens with speed, banks into turns, drops low for big air. */
export class ChaseCamera {
  readonly cam: THREE.PerspectiveCamera; private yaw = 0; private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private roll = 0; private fov = 62; private shake = 0; private vy = 0; private airB = 0; private t = 0; motion = 1; private aim = new THREE.Vector3();
  constructor(aspect: number) { this.cam = new THREE.PerspectiveCamera(62, aspect, 0.35, 60000); }
  kick(a: number) { this.shake = Math.min(1, this.shake + a); }
  private low = 0; /** 0 behind the rider, 1 swung round in front, looking back up the hill. */ turned = 0; private run = 0;
  /**
   * The chase view, after the old game: ahead of the rider, pulled back and up. The rider sits about a third of the way down the screen,
   * whatever is behind them shows above, and the hill still to come fills the rest, at least a second and a quarter of it.
   */
  private front(r: Rider, p: THREE.Vector3, field: Heightfield, slope: number, k: number) {
    const v = r.speed, tall = this.cam.aspect < 1, D = tall ? Math.max(32.5, 1.9 * v + 1) * 1.03 : 25 + 1.55 * v, H = D * (tall ? 0.62 : 0.42), e = k * k * (3 - 2 * k), a = this.run + Math.PI * (1 - e), x0 = this.pos.x - p.x, z0 = this.pos.z - p.z, near = Math.hypot(x0, z0), d = near + (D - near) * e, sx = Math.sin(a), cz = Math.cos(a);
    const x = p.x + sx * d, z = p.z + cz * d, hill = p.y + slope * d * e, y = Math.max((this.pos.y - p.y) * (1 - e) + p.y * (1 - e) + (hill + H) * e, field.seen(x, z) + 1.5 + 7 * e);
    this.cam.position.set(x, y, z); const fov = (tall ? 62 : 40), dx = p.x - x, dy = p.y + 1 - y, dz = p.z - z, h = Math.hypot(dx, dz), pitch = Math.atan2(dy, h) - Math.atan((tall ? 0.24 : 0.23) * Math.tan(fov * Math.PI / 360)) * e, l = Math.hypot(h, dy); this.aim.set(x + dx / h * Math.cos(pitch) * l, y + Math.sin(pitch) * l, z + dz / h * Math.cos(pitch) * l);
    this.cam.up.set(0, 1, 0); this.cam.lookAt(this.aim); this.cam.fov = this.fov + (fov - this.fov) * e; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  /** Moves the camera with the world. */
  shift(dx: number, dy: number, dz: number) { this.pos.x += dx; this.pos.y += dy; this.pos.z += dz; this.look.x += dx; this.look.y += dy; this.look.z += dz; }
  snap(r: Rider, p: THREE.Vector3, f: Heightfield) { this.show = null; this.run = r.yaw; this.yaw = r.yaw; this.airB = 0; this.shake = 0; this.pos.set(p.x - Math.sin(r.yaw) * 6, p.y + 3, p.z - Math.cos(r.yaw) * 6); this.look.copy(p); this.vy = r.vy; for (let i = 0; i < 30; i++) this.update(r, p, f, 0.05); }
  private show: { a: number; to: number; d: number; h: number; far: number } | null = null;
  /** Results view: swings round to the rider's front, choosing the side with no tree in the way or right behind them. */
  celebrate(r: Rider, p: THREE.Vector3, field: Heightfield, trees: { near(x: number, z: number, r: number, f: (i: number) => void): void }, far = 5.2) {
    if (this.turned > 0.5) { this.pos.copy(this.cam.position); this.look.copy(this.aim); this.fov = this.cam.fov; } this.turned = 0;
    const face = r.yaw + (r.switchStance ? Math.PI : 0) - (r.discipline === 'board' ? 0.2 : 0); let best = 1e9, to = face;
    for (const o of [0.55, -0.55, 0.25, -0.25, 0.9, -0.9, 1.3, -1.3]) {
      const x = Math.sin(face + o), z = Math.cos(face + o); let cost = Math.abs(o); for (const [d, w, k] of [[5.4, 3, 9], [2.8, 2, 9], [-5, 4, 4], [-11, 5, 1.5]]) trees.near(p.x + x * d, p.z + z * d, w, () => { cost += k; });
      cost += Math.max(0, field.seen(p.x + x * 5.4, p.z + z * 5.4) - p.y - 0.8) * 4; if (cost < best) { best = cost; to = face + o; }
    }
    const from = Math.atan2(this.pos.x - p.x, this.pos.z - p.z); this.show = { a: from, to: from + angleDiff(to - from), d: Math.hypot(this.pos.x - p.x, this.pos.z - p.z), h: this.pos.y - p.y, far };
  }
  private present(p: THREE.Vector3, field: Heightfield, dt: number) {
    const s = this.show!, k = 1 - Math.exp(-2.6 * dt); s.a += (s.to - s.a) * k; s.d += (s.far - s.d) * k; s.h += (s.far * 0.24 - s.h) * k; const x = p.x + Math.sin(s.a) * s.d, z = p.z + Math.cos(s.a) * s.d;
    this.pos.set(x, Math.max(p.y + s.h, field.seen(x, z) + 0.8), z); this.look.lerp(this.aim.set(p.x, p.y + (s.far > 6 ? 1.75 : 1.05), p.z), 1 - Math.exp(-6 * dt)); this.fov += ((this.cam.aspect < 1 ? 58 : 40) - this.fov) * k; this.roll *= 1 - k;
    this.cam.position.copy(this.pos); this.cam.up.set(0, 1, 0); this.cam.lookAt(this.look); this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
  update(r: Rider, p: THREE.Vector3, field: Heightfield, dt: number) {
    if (this.show) return this.present(p, field, dt);
    this.t += dt; const K = (s: number) => 1 - Math.exp(-s * dt), sp = Math.min(1, r.speed / 34), hs = Math.hypot(r.vx, r.vz), air = r.mode === 'air' ? Math.min(1, r.airTime * 2) : 0; this.airB += (air - this.airB) * K(4); this.low += ((r.mode === 'rail' ? 1 : 0) - this.low) * K(4.5);
    const travel = hs > 2 ? Math.atan2(r.vx, r.vz) : r.yaw; this.yaw += angleDiff(travel - this.yaw) * K(r.mode === 'crash' ? 1 : 3.4 + sp * 1.6);
    this.vy += (r.vy - this.vy) * K(3.5); const slope = Math.max(-1.1, Math.min(0.4, this.vy / Math.max(5, hs)));
    const dist = 3.9 + sp * 1.0 + this.airB * 1.5 - this.low * 0.25, height = 1.55 + sp * 0.15 + this.airB * 0.45 - this.low * 0.55 - slope * dist * 0.72, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    const want = new THREE.Vector3(p.x - fx * dist - rx * r.lean * 0.75 * this.motion, p.y + height, p.z - fz * dist - rz * r.lean * 0.75 * this.motion);
    this.pos.x += (want.x - this.pos.x) * K(15); this.pos.z += (want.z - this.pos.z) * K(15); this.pos.y += (want.y - this.pos.y) * K(11); this.pos.x += r.vx * dt * 0.9 * (1 - K(15)); this.pos.z += r.vz * dt * 0.9 * (1 - K(15)); this.pos.y += this.vy * dt * 0.8 * (1 - K(11));
    let g = -1e9; for (const s of [0, 0.35, 0.7]) g = Math.max(g, field.seen(this.pos.x + (p.x - this.pos.x) * s, this.pos.z + (p.z - this.pos.z) * s) + 1.25 - s * 0.9 - Math.max(0, (p.y + 1 - this.pos.y)) * s * 0); g = Math.max(g, overRails(r.w.rails, this.pos.x, this.pos.z)); if (this.pos.y < g) this.pos.y = g;
    const ahead = 5.5 + sp * 5; this.aim.set(p.x + fx * ahead, p.y + 1.15 + slope * ahead * 0.8, p.z + fz * ahead); this.look.lerp(this.aim, K(13)); this.look.x += r.vx * dt * (1 - K(13)); this.look.y += this.vy * dt * (1 - K(13)); this.look.z += r.vz * dt * (1 - K(13));
    this.shake *= Math.exp(-6 * dt); const rum = (this.shake * 0.16 + (r.mode === 'ground' ? sp * sp * 0.012 : r.mode === 'rail' ? 0.012 : 0)) * this.motion, n = (k: number) => Math.sin(this.t * 31 * k + k * 9) * Math.sin(this.t * 17.3 * k + k);
    this.cam.position.set(this.pos.x + n(1) * rum, this.pos.y + n(1.3) * rum, this.pos.z + n(0.8) * rum); this.roll += (r.lean * 0.075 * sp * this.motion - this.roll) * K(5); this.cam.up.set(-rx * Math.sin(-this.roll), Math.cos(this.roll), -rz * Math.sin(-this.roll)); this.cam.lookAt(this.look); if (this.cam.aspect < 1) this.cam.rotateX(-0.15 * (1 - this.turned)); /* upright phones: the rider rides higher, clear of the buttons */
    this.fov += ((this.cam.aspect < 1 ? 70 : 60) + (sp * 22 + r.tuck * sp * 5) * (0.35 + 0.65 * this.motion) - this.fov) * K(4); this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    // Follows the way the run goes, not every turn, so the picture stays calm
    this.run += angleDiff(this.yaw - this.run) * K(0.9); if (this.turned > 0.001) this.front(r, p, field, slope, this.turned);
  }
}
