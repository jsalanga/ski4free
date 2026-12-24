import * as THREE from 'three/webgpu';
import type { Discipline } from '../core/types';
import { EndlessRider, EndlessWorld, type Shift } from '../endless';
import { Powder, RideEffects } from '../render/effects';
import { EndlessView } from '../render/endless';
import type { Engine } from '../render/engine';
import { env } from '../render/env';
import type { RiderModel } from '../render/riderModel';
import { loadYeti, YetiModel } from '../render/yeti';
import type { ChaseCamera } from './camera';
import { Yeti } from './yeti';

/** Seconds from the catch: the lunge, then the meal. The results come up when it is over. */
type Meal = { t: number; from: THREE.Vector3; as: THREE.Quaternion };
const tmp = new THREE.Vector3(), hand = new THREE.Vector3(), out = new THREE.Vector3(), head = new THREE.Vector3(), nose = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), tip = new THREE.Quaternion(), none = new THREE.Quaternion();
/** Classic Ski Free: the endless mountain, the yeti, and what belongs to them. Made the first time the mode is opened. */
export class Classic {
  readonly world: EndlessWorld; readonly view: EndlessView; readonly powder: Powder; readonly fx = new Map<Discipline, RideEffects>(); rider!: EndlessRider; chase = new Yeti(); active = false; /** Rider and yeti are drawn a little larger while the camera is far off. */ size = 1; private step = 0; private meal: Meal | null = null;
  constructor(readonly engine: Engine, readonly model: YetiModel) {
    const e = engine, mobile = e.tier === 'mobile'; this.world = new EndlessWorld({ length: mobile ? 2500 : 5000 });
    this.view = new EndlessView(this.world, e.renderer as THREE.WebGPURenderer, e.shadowNode, { lod: e.cfg.lod, trees: e.cfg.trees, props: mobile ? 500 : 900 }); this.powder = new Powder(e.cfg.particles, this.world.field);
    for (const d of ['ski', 'board'] as const) this.fx.set(d, new RideEffects(this.powder, this.world.field, d === 'board', this.view.terrain.sunBaked, e.cfg.trackLen)); e.scene.add(this.view.group, this.powder.mesh, model.root); for (const f of this.fx.values()) for (const t of f.tracks) e.scene.add(t.mesh); this.leave();
  }
  static async make(e: Engine) { return new Classic(e, new YetiModel(await loadYeti(e.tier === 'mobile'), e.shadowNode)); }
  /** Puts a new rider on the mountain, which world.start() has just made. */
  enter(d: Discipline) { this.rider = new EndlessRider(this.world, d); this.chase = new Yeti(); this.meal = null; this.active = true; this.model.setGear(d === 'board'); this.powder.clear(); this.powder.mesh.visible = true; this.model.root.visible = false; this.view.enter(); return this.rider; }
  leave() { this.active = false; this.meal = null; this.view.leave(); this.powder.mesh.visible = this.model.root.visible = false; for (const f of this.fx.values()) for (const t of f.tracks) t.mesh.visible = false; }
  shift(s: Shift) { this.chase.shift(s.dx, s.dy, s.dz); this.powder.shift(s); for (const f of this.fx.values()) for (const t of f.tracks) t.shift(s); }
  get chased() { return this.chase.state === 'chase' || this.chase.state === 'giveup' && this.chase.t < 2.2; }
  /** One physics step of the chase. */
  tick(dt: number) { this.chase.update(this.rider, this.rider.distance, dt, (x, z) => this.world.field.height(x, z)); }
  /** Draws the yeti. Returns true each time a foot lands. */
  draw(dt: number, light: number): boolean {
    const y = this.chase, m = this.model; m.root.visible = y.state !== 'away'; if (!m.root.visible) return false;
    if (!this.meal) { if (y.state === 'giveup') { if (m.current !== 'giveup' && y.speed < 6) m.play('giveup', 0.3); } else m.play('run', 0.15); m.root.position.set(y.x, y.y, y.z); m.root.rotation.y = y.yaw; m.root.scale.setScalar(1 + (this.size - 1) * 0.42); }
    m.setLight(light); m.update(dt, y.speed); const n = Math.floor(m.phase * 2), foot = m.current === 'run' && n !== this.step; this.step = n;
    if (foot && dt > 0) for (let i = 0; i < 12; i++) { const a = Math.random() * 6.283, s = 1 + Math.random() * 2.5; this.powder.emit(y.x + Math.cos(a) * 0.4, y.y + 0.15, y.z + Math.sin(a) * 0.4, Math.cos(a) * s + Math.sin(y.yaw) * y.speed * 0.4, 1 + Math.random() * 2.4, Math.sin(a) * s + Math.cos(y.yaw) * y.speed * 0.4, 0.14 + Math.random() * 0.22, 0.8); }
    return foot;
  }
  /** Caught: the yeti stands an arm's length behind the rider and reaches. */
  catch(at: THREE.Vector3, rider: RiderModel) { const y = this.chase, m = this.model; this.meal = { t: 0, from: at.clone(), as: rider.root.quaternion.clone() }; const x = at.x - Math.sin(y.yaw) * 1.9, z = at.z - Math.cos(y.yaw) * 1.9; m.root.visible = true; m.root.position.set(x, this.world.field.height(x, z), z); m.root.rotation.y = y.yaw; m.root.scale.setScalar(1); m.showSki = false; m.play('lunge', 0.1); }
  /** The meal. Moves the rider from the snow to the hand to the mouth. True once it is finished. */
  eat(dt: number, light: number, rider: RiderModel): 'grab' | 'gulp' | 'done' | null {
    const e = this.meal!, m = this.model, c = m.asset.clips, was = e.t, reach = c.lunge.grab ?? 0.4, bite = c.lunge.dur + (c.gobble.mouth ?? 1), gulp = c.lunge.dur + (c.gobble.gulp ?? 1.4); e.t += dt; if (was < c.lunge.dur && e.t >= c.lunge.dur) m.play('gobble', 0.12); m.setLight(light); m.update(dt, 0);
    const passed = (t: number) => was < t && e.t >= t; if (e.t >= reach) {
      // Held by the middle until the paw is up, then tipped over and slurped head first, legs last
      const go = (a: number, b: number) => { const k = Math.max(0, Math.min(1, (e.t - a) / Math.max(0.05, b - a))); return k * k * (3 - 2 * k); }, k = go(reach, reach + 0.12), turn = go(bite - 0.28, bite + 0.04), left = 1 - go(bite + 0.06, gulp), yaw = m.root.rotation.y; rider.headAt(head); m.showSki = left <= 0.03; /* the leftover only once the rider is gone */
      out.set(Math.sin(yaw) * 0.62 + Math.cos(yaw) * 0.62, 0.48, Math.cos(yaw) * 0.62 - Math.sin(yaw) * 0.62).normalize(); /* feet point out of the mouth, up and to the side */ tip.setFromUnitVectors(nose.copy(head).normalize().applyQuaternion(e.as), tmp.copy(out).negate()); tip.multiply(e.as); tip.copy(none.copy(e.as).slerp(tip, turn));
      m.hand(hand); tmp.copy(e.from).lerp(hand.addScaledVector(UP, -0.9), k); tmp.lerp(m.mouth(hand).addScaledVector(out, -0.12).sub(nose.copy(head).multiplyScalar(turn < 1 ? 1 : left).applyQuaternion(tip)), turn); /* the head, wherever the crouch has it, meets the mouth */ rider.root.quaternion.copy(tip); rider.root.visible = left > 0.03; rider.scarfMesh.visible = e.t < reach; rider.root.position.copy(tmp); rider.root.scale.setScalar(Math.max(0.03, turn < 1 ? 1 : left)); rider.root.updateMatrixWorld(true);
    }
    return passed(reach) ? 'grab' : passed(bite) ? 'gulp' : e.t > c.lunge.dur + c.gobble.dur + 0.3 ? 'done' : null;
  }
  /** Where the yeti is on screen, for the arrow at the edge. */
  spot(chase: ChaseCamera) { if (!this.chased || this.meal) return null; const y = this.chase, c = chase.cam; tmp.set(y.x, y.y + 1.6, y.z).applyMatrix4(c.matrixWorldInverse); const behind = tmp.z > 0; tmp.applyMatrix4(c.projectionMatrix); const s = behind ? -1 : 1; return { x: tmp.x * s, y: behind ? -Math.abs(tmp.y) - 1 : tmp.y, gap: y.gap, seen: !behind && Math.abs(tmp.x) < 0.98 && Math.abs(tmp.y) < 0.98 }; }
  get sun() { return env.sunDir.value as THREE.Vector3; }
}
