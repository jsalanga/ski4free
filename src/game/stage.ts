import * as THREE from 'three/webgpu';
import type { Heightfield } from '../core/heightfield';
import type { RiderModel } from '../render/riderModel';
import type { Rider } from './rider';

/** Standing still at the top of the run. */
const IDLE = { mode: 'ground', speed: 0, vx: 0, vy: 0, vz: 0, yaw: 0, yawRate: 0, lean: 0, slip: 0, charge: 0, tuck: 0, brake: 0, idle: true, grab: 0, spinVel: 0, flipVel: 0, airFlip: 0, crashSpin: 0, switchStance: false, finished: false, powder: 0, rail: null, normal: { x: 0, y: 1, z: 0 } } as unknown as Rider;

/** The gear screen: the chosen rider on a small mound of snow, turning slowly, with the valley behind. */
export class Stage {
  private at = new THREE.Vector3(); private yaw = 0; private turn = 0; private flat: Heightfield; model: RiderModel | null = null;
  private wide = false;
  constructor(readonly mound: THREE.Mesh) { mound.visible = false; const self = this; this.flat = { height: () => self.at.y, seen: () => self.at.y } as unknown as Heightfield; }
  /** Stands the rider on a course line, facing back up at the camera. */
  open(line: [number, number, number, number][], field: Heightfield) {
    const i = Math.min(6, line.length - 2), p = line[i], q = line[Math.min(line.length - 1, i + 12)]; this.yaw = Math.atan2(q[0] - p[0], q[2] - p[2]); this.turn = 0; this.at.set(p[0], field.height(p[0], p[2]) + 0.35, p[2]); this.mound.position.copy(this.at); this.mound.visible = true;
  }
  wear(m: RiderModel | null) { if (this.model === m) return; this.model?.show(false); if (m?.rider !== this.model?.rider || m?.disc !== this.model?.disc) this.turn = 0; this.model = m; if (m) { m.reset(); m.root.scale.setScalar(1); m.setOutline(0.0065); m.goggles(true); m.setLight(1); m.show(true); } }
  close() { this.model?.goggles(false); this.model?.show(false); this.model = null; this.mound.visible = false; }
  get spot() { return this.at; }
  update(dt: number, cam: THREE.PerspectiveCamera, reduce: boolean) {
    this.turn += reduce ? 0 : dt * 0.5; /* all the way round, lingering on the face */ const face = this.yaw + Math.PI + this.turn - 0.8 * Math.sin(this.turn), m = this.model; m?.update(IDLE, this.flat, dt, this.at, face + (m.disc === 'board' ? 1.25 : 0.4));
    // Beside the panel on wide screens, above it on tall ones
    this.wide = cam.aspect > 1; const back = this.wide ? 5.4 : 7.4, side = this.wide ? 1.05 : 0, s = Math.sin(this.yaw), c = Math.cos(this.yaw); cam.up.set(0, 1, 0); cam.position.set(this.at.x - s * back, this.at.y + 1.55, this.at.z - c * back);
    cam.lookAt(this.at.x - c * side, this.at.y + (this.wide ? 0.85 : 0.35), this.at.z + s * side); cam.fov = 32; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
/** Packed snow under the rider's feet. */
export function moundGeometry() { const g = new THREE.CylinderGeometry(1.25, 2.6, 0.9, 40, 6), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.4) { const x = p.getX(i), z = p.getZ(i), k = 1 + 0.05 * Math.sin(Math.atan2(z, x) * 5) + 0.03 * Math.sin(Math.atan2(z, x) * 9 + 2); p.setX(i, x * k); p.setZ(i, z * k); } g.translate(0, -0.45, 0); g.computeVertexNormals(); return g; }
