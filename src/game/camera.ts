import * as THREE from 'three/webgpu';
import type { Heightfield } from '../core/heightfield';
import type { Rider } from './rider';
import { angleDiff } from './rider';
/** Chase camera: lags, widens with speed, banks into turns, drops low for big air. */
export class ChaseCamera {
  readonly cam: THREE.PerspectiveCamera; private yaw = 0; private pos = new THREE.Vector3(); private look = new THREE.Vector3(); private roll = 0; private fov = 62; private shake = 0; private vy = 0; private airB = 0; private t = 0; motion = 1; private aim = new THREE.Vector3();
  constructor(aspect: number) { this.cam = new THREE.PerspectiveCamera(62, aspect, 0.35, 60000); }
  kick(a: number) { this.shake = Math.min(1, this.shake + a); }
  snap(r: Rider, p: THREE.Vector3, f: Heightfield) { this.yaw = r.yaw; this.airB = 0; this.shake = 0; this.pos.set(p.x - Math.sin(r.yaw) * 6, p.y + 3, p.z - Math.cos(r.yaw) * 6); this.look.copy(p); this.vy = r.vy; for (let i = 0; i < 30; i++) this.update(r, p, f, 0.05); }
  update(r: Rider, p: THREE.Vector3, field: Heightfield, dt: number) {
    this.t += dt; const K = (s: number) => 1 - Math.exp(-s * dt), sp = Math.min(1, r.speed / 34), hs = Math.hypot(r.vx, r.vz), air = r.mode === 'air' ? Math.min(1, r.airTime * 2) : 0; this.airB += (air - this.airB) * K(4);
    const travel = hs > 2 ? Math.atan2(r.vx, r.vz) : r.yaw; this.yaw += angleDiff(travel - this.yaw) * K(r.mode === 'crash' ? 1 : 3.4 + sp * 1.6);
    this.vy += (r.vy - this.vy) * K(3.5); const slope = Math.max(-1.1, Math.min(0.4, this.vy / Math.max(5, hs)));
    const dist = 3.9 + sp * 1.0 + this.airB * 1.5, height = 1.55 + sp * 0.15 + this.airB * 0.45 - slope * dist * 0.72, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    const want = new THREE.Vector3(p.x - fx * dist - rx * r.lean * 0.75 * this.motion, p.y + height, p.z - fz * dist - rz * r.lean * 0.75 * this.motion);
    this.pos.x += (want.x - this.pos.x) * K(15); this.pos.z += (want.z - this.pos.z) * K(15); this.pos.y += (want.y - this.pos.y) * K(11); this.pos.x += r.vx * dt * 0.9 * (1 - K(15)); this.pos.z += r.vz * dt * 0.9 * (1 - K(15)); this.pos.y += this.vy * dt * 0.8 * (1 - K(11));
    let g = -1e9; for (const s of [0, 0.35, 0.7]) g = Math.max(g, field.height(this.pos.x + (p.x - this.pos.x) * s, this.pos.z + (p.z - this.pos.z) * s) + 1.25 - s * 0.9 - Math.max(0, (p.y + 1 - this.pos.y)) * s * 0); if (this.pos.y < g) this.pos.y = g;
    const ahead = 5.5 + sp * 5; this.aim.set(p.x + fx * ahead, p.y + 1.15 + slope * ahead * 0.8, p.z + fz * ahead); this.look.lerp(this.aim, K(13)); this.look.x += r.vx * dt * (1 - K(13)); this.look.y += this.vy * dt * (1 - K(13)); this.look.z += r.vz * dt * (1 - K(13));
    this.shake *= Math.exp(-6 * dt); const rum = (this.shake * 0.16 + (r.mode === 'ground' ? sp * sp * 0.012 : 0)) * this.motion, n = (k: number) => Math.sin(this.t * 31 * k + k * 9) * Math.sin(this.t * 17.3 * k + k);
    this.cam.position.set(this.pos.x + n(1) * rum, this.pos.y + n(1.3) * rum, this.pos.z + n(0.8) * rum); this.roll += (r.lean * 0.075 * sp * this.motion - this.roll) * K(5); this.cam.up.set(-rx * Math.sin(-this.roll), Math.cos(this.roll), -rz * Math.sin(-this.roll)); this.cam.lookAt(this.look);
    this.fov += ((this.cam.aspect < 1 ? 70 : 60) + (sp * 22 + r.tuck * sp * 5) * (0.35 + 0.65 * this.motion) - this.fov) * K(4); this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
  }
}
