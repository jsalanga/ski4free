import * as THREE from 'three/webgpu';
import type { Discipline } from '../core/types';
import type { Heightfield } from '../core/heightfield';
import type { Rider } from '../game/rider';
import { cel, env, haze, noise } from './env';
import { box, capsule, ellipsoid, meshSdf, subtract, union, type Sdf, type V3 } from './sdf';
import { HeroPose, type HeroAsset } from './hero';
import { settle } from './settle';
import { N } from './tsl';
const { attribute, positionLocal, normalLocal, normalWorld, positionWorld, cameraPosition, vec2, vec3, float, mix, smoothstep, step, abs, uniform, normalize, dot, max, pow, reflect, varying, sin } = N;

// Rest skeleton: rider faces +z, left side is +x
const J: Record<string, V3> = { hips: [0, 0.94, 0], chest: [0, 1.24, 0], neck: [0, 1.46, 0], head: [0, 1.74, 0], shL: [0.185, 1.4, 0], elL: [0.38, 1.21, 0], wrL: [0.565, 1.02, 0], haL: [0.64, 0.945, 0], shR: [-0.185, 1.4, 0], elR: [-0.38, 1.21, 0], wrR: [-0.565, 1.02, 0], haR: [-0.64, 0.945, 0], hiL: [0.1, 0.9, 0], knL: [0.115, 0.5, 0.01], anL: [0.12, 0.1, 0], toL: [0.12, 0.05, 0.17], hiR: [-0.1, 0.9, 0], knR: [-0.115, 0.5, 0.01], anR: [-0.12, 0.1, 0], toR: [-0.12, 0.05, 0.17] };
const BONES: [string, string, string][] = [['pelvis', 'hips', 'chest'], ['torso', 'chest', 'neck'], ['head', 'neck', 'head'], ['uaL', 'shL', 'elL'], ['faL', 'elL', 'wrL'], ['haL', 'wrL', 'haL'], ['uaR', 'shR', 'elR'], ['faR', 'elR', 'wrR'], ['haR', 'wrR', 'haR'], ['thL', 'hiL', 'knL'], ['shL', 'knL', 'anL'], ['ftL', 'anL', 'toL'], ['thR', 'hiR', 'knR'], ['shR', 'knR', 'anR'], ['ftR', 'anR', 'toR']];
const mir = (f: (s: number) => Sdf): Sdf[] => [f(1), f(-1)];

function parts(): Record<string, { f: Sdf; min: V3; max: V3; s: number; bones: number[] }> {
  const jacket = union(0.05, capsule([0, 0.9, 0], [0, 1.06, 0], 0.166, 0.158, 1.1, 0.92), capsule([0, 1.06, 0], [0, 1.33, 0.005], 0.158, 0.172, 1.12, 0.85), ellipsoid([0, 1.375, 0], [0.225, 0.095, 0.135]),
    ...mir(s => capsule([s * 0.19, 1.39, 0], [s * 0.38, 1.21, 0], 0.09, 0.078)), ...mir(s => capsule([s * 0.38, 1.21, 0], [s * 0.545, 1.04, 0], 0.078, 0.07)), ...mir(s => ellipsoid([s * 0.43, 1.145, -0.005], [0.085, 0.07, 0.08])),
    capsule([-0.075, 1.46, -0.085], [0.075, 1.46, -0.085], 0.078), ellipsoid([0, 1.4, -0.13], [0.13, 0.1, 0.075]), capsule([0, 1.42, 0.02], [0, 1.5, 0.015], 0.1, 0.092));
  const pants = union(0.01, ellipsoid([0, 0.88, 0], [0.165, 0.13, 0.142]), ...mir(s => capsule([s * 0.1, 0.86, 0], [s * 0.12, 0.5, 0.012], 0.12, 0.09)), ...mir(s => capsule([s * 0.12, 0.5, 0.012], [s * 0.128, 0.2, -0.005], 0.09, 0.096)), ...mir(s => ellipsoid([s * 0.13, 0.215, -0.01], [0.1, 0.055, 0.112])));
  const boots = union(0.03, ...mir(s => capsule([s * 0.12, 0.27, -0.015], [s * 0.12, 0.11, -0.005], 0.076, 0.082)), ...mir(s => box([s * 0.12, 0.055, 0.045], [0.062, 0.055, 0.155], 0.045)));
  const gloves = union(0.02, ...mir(s => capsule([s * 0.555, 1.03, 0], [s * 0.6, 0.985, 0.005], 0.056, 0.05)), ...mir(s => ellipsoid([s * 0.625, 0.96, 0.01], [0.055, 0.055, 0.05])), ...mir(s => capsule([s * 0.595, 0.985, 0.045], [s * 0.625, 0.94, 0.062], 0.021)));
  const shell = ellipsoid([0, 1.668, -0.008], [0.143, 0.147, 0.165]);
  const helmet = union(0.018, subtract(shell, union(0.02, ellipsoid([0, 1.585, 0.15], [0.128, 0.105, 0.14]), box([0, 1.48, 0.06], [0.2, 0.065, 0.2], 0.02)), 0.018), capsule([-0.085, 1.7, 0.128], [0.085, 1.7, 0.128], 0.016), ...mir(s => ellipsoid([s * 0.128, 1.6, -0.005], [0.032, 0.058, 0.056])));
  const face = union(0.03, ellipsoid([0, 1.6, 0.03], [0.1, 0.115, 0.108]), ellipsoid([0, 1.558, 0.075], [0.05, 0.045, 0.06]), ellipsoid([0, 1.592, 0.138], [0.014, 0.018, 0.02]));
  const goggles = union(0.02, ellipsoid([0, 1.64, 0.098], [0.112, 0.055, 0.06]), ellipsoid([0, 1.637, 0.11], [0.092, 0.044, 0.056]));
  const strap = union(0.01, ellipsoid([0, 1.645, -0.006], [0.15, 0.024, 0.172]));
  const gaiter = union(0.03, capsule([0, 1.45, 0.01], [0, 1.52, 0.02], 0.088, 0.094), ellipsoid([0, 1.545, 0.05], [0.093, 0.045, 0.088]));
  return { jacket: { f: jacket, min: [-0.68, 0.64, -0.3], max: [0.68, 1.62, 0.26], s: 0.0165, bones: [0, 1, 3, 4, 6, 7] }, pants: { f: pants, min: [-0.32, 0.08, -0.22], max: [0.32, 1.1, 0.22], s: 0.0165, bones: [0, 9, 10, 12, 13] }, boots: { f: boots, min: [-0.26, -0.05, -0.18], max: [0.26, 0.4, 0.26], s: 0.013, bones: [11, 14] }, gloves: { f: gloves, min: [-0.74, 0.86, -0.1], max: [0.74, 1.13, 0.13], s: 0.011, bones: [5, 8] }, helmet: { f: helmet, min: [-0.2, 1.46, -0.22], max: [0.2, 1.86, 0.2], s: 0.01, bones: [2] }, strap: { f: strap, min: [-0.18, 1.6, -0.2], max: [0.18, 1.69, 0.2], s: 0.0095, bones: [2] }, face: { f: face, min: [-0.14, 1.45, -0.11], max: [0.14, 1.75, 0.2], s: 0.01, bones: [2] }, goggles: { f: goggles, min: [-0.15, 1.55, 0.0], max: [0.15, 1.73, 0.2], s: 0.0085, bones: [2] }, gaiter: { f: gaiter, min: [-0.14, 1.32, -0.12], max: [0.14, 1.63, 0.18], s: 0.0125, bones: [2, 1] } };
}
const v = (a: V3 | number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
const frame = (a: THREE.Vector3, b: THREE.Vector3, fwd: THREE.Vector3, out: THREE.Matrix4) => { const y = tmpA.subVectors(b, a).normalize(), x = tmpB.crossVectors(y, fwd).normalize(), z = tmpC.crossVectors(x, y); return out.makeBasis(x, y, z).setPosition(a); };

export interface Outfit { jacket: string; panel: string; accent: string; pants: string; helmet: string; lens: string; lens2: string; gear: string; gear2: string }
export const OUTFITS: Record<Discipline, Outfit> = {
  ski: { jacket: '#ff4b2e', panel: '#fff1dc', accent: '#ffc22e', pants: '#1c2350', helmet: '#fff6ea', lens: '#ff5fb0', lens2: '#37d5ff', gear: '#ffcb1f', gear2: '#ff3d5a' },
  board: { jacket: '#13b5b1', panel: '#1b2454', accent: '#ff5c8a', pants: '#f3dcb0', helmet: '#232a5c', lens: '#ffb42e', lens2: '#ff4d8d', gear: '#6a3df0', gear2: '#27e0d0' },
};
type Pose = Record<string, THREE.Vector3>;

export class RiderModel {
  readonly root = new THREE.Group(); private body = new THREE.Group(); private bones: THREE.Bone[] = []; private rest: THREE.Matrix4[] = []; private pose: Pose = {}; private smooth: Pose = {};
  private gear: THREE.Object3D[] = []; private poles: THREE.Object3D[] = []; private vis = uniform(1); private outlineW = uniform(0.009); private ink: any;
  private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private crouch = 0.3; private land = 0; private lean = 0; private look = 0; private flipQ = new THREE.Quaternion(); private wasSwitch = false; private stanceYaw = 0; private airB = 0; private t = 0; private grabB = 0; private lastGrab = 1;
  private scarf: { p: THREE.Vector3[]; o: THREE.Vector3[] } = { p: [], o: [] }; private scarfGeo!: THREE.BufferGeometry; readonly scarfMesh: THREE.Mesh;
  readonly footL = new THREE.Vector3(); readonly footR = new THREE.Vector3();
  constructor(readonly disc: Discipline, shadowNode: any, readonly fit: Outfit = OUTFITS[disc], hero?: HeroAsset) {
    const inkM = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }), camD = positionWorld.sub(cameraPosition).length();
    this.ink = inkM; inkM.positionNode = positionLocal.add(normalLocal.mul(this.outlineW).mul(smoothstep(0, 14, camD).mul(1.6).add(0.55))); inkM.colorNode = haze(vec3(0.028, 0.022, 0.06));
    if (hero) { this.buildHero(hero, shadowNode); this.buildContact(); } else this.buildBody(shadowNode);
    for (const k in J) { this.pose[k] = v(J[k]); this.smooth[k] = v(J[k]); }
    this.buildGear(shadowNode); this.root.add(this.body); this.scarfMesh = this.buildScarf(shadowNode);
  }
  private hero: HeroPose | null = null;
  /** The Blender riders: colours are baked per vertex; shading, outline and gear are the game's own. */
  private buildHero(a: HeroAsset, sh: any) {
    this.hero = new HeroPose(a, this.disc); this.outlineW.value = 0.0065; for (let i = 0; i < a.joints.length; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = false; this.bones.push(b); this.body.add(b); } const skel = new THREE.Skeleton(this.bones, a.inverse);
    // Deep bends stretch the cloth, and its skinned normals lag behind the real surface: rim light only where the two agree
    const eye = normalize(cameraPosition.sub(positionWorld)), face = normalize(N.cross(N.dFdx(positionWorld), N.dFdy(positionWorld))), edge = smoothstep(0.55, 0.9, dot(normalize(normalWorld), face.mul(N.sign(dot(face, eye)))));
    for (const { name, geometry: g } of a.parts) {
      let m: THREE.Material; if (name === 'lens') { g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new THREE.Vector3()), r = g.getAttribute('position').clone(); for (let i = 0; i < r.count; i++) r.setY(i, r.getY(i) - c.y + 1.64); g.setAttribute('rest', r); m = this.material('goggles', sh); } else { const q = new THREE.MeshBasicNodeMaterial(); q.colorNode = this.shade(varying(attribute('tint', g.getAttribute('tint').itemSize === 4 ? 'vec4' : 'vec3')).xyz, sh, edge.mul(name === 'skin' ? 0.3 : 0.55)); m = q; }
      const mesh = new THREE.SkinnedMesh(g, m); mesh.bind(skel, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.castShadow = true; this.body.add(mesh); if (name !== 'lens' && name !== 'strap') { const o = new THREE.SkinnedMesh(g, this.ink); o.bind(skel, new THREE.Matrix4()); o.frustumCulled = false; this.body.add(o); }
    }
  }
  private level = 0;
  /** Skis and boards are stiff: on curved snow, tip them up and lift the rider so neither end goes under. */
  private settleGear(field: Heightfield) {
    const half = this.disc === 'board' ? 0.62 : 0.74; let lift = 0; const sink = (g: THREE.Object3D, z: number) => { const q = tmpA.set(0, 0, z).applyMatrix4(g.matrixWorld); return Math.max(0, field.height(q.x, q.z) + 0.012 - q.y); };
    for (const g of this.gear) { const a = sink(g, half), b = sink(g, -half), m = sink(g, 0); g.rotateX(-Math.max(-0.2, Math.min(0.2, (a - b) / (2 * half)))); lift = Math.max(lift, m, Math.min(a, b), (a + b) / 2); }
    if (lift > 0.001) this.body.position.y += Math.min(0.18, lift); this.root.updateMatrixWorld(true);
  }
  private contact: THREE.Mesh | null = null; private contactA = uniform(0);
  /** Soft dark patch under the gear, so the rider sits on the snow even in shade. */
  private buildContact() {
    const board = this.disc === 'board', g = new THREE.PlaneGeometry(board ? 0.75 : 0.85, board ? 1.95 : 2.05).rotateX(-Math.PI / 2), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, }), q = N.uv().mul(2).sub(1).abs();
    m.colorNode = haze(env.shade.mul(0.35)); m.opacityNode = smoothstep(1, 0.25, q.x).mul(smoothstep(1, 0.6, q.y)).mul(this.contactA); this.contact = new THREE.Mesh(g, m); this.contact.position.y = 0.014; this.contact.renderOrder = 6; this.contact.frustumCulled = false; this.root.add(this.contact);
  }
  /** Gear height under the boots of the new riders. */
  private driveHero(r: Rider, dt: number, roll: number) {
    const board = this.disc === 'board', th = board ? 0.026 : 0.024, h = this.hero!.update(r, dt, this.t, this.land, this.lean, roll, th, this.bones, this.level), s = this.smooth, y = tmpA.set(0, 1, 0).clone(); s.neck.copy(h.neck); this.bodyF.copy(h.back).negate(); s.anL.copy(h.ankle.L); s.anR.copy(h.ankle.R); s.haL.copy(h.hand.L); s.haR.copy(h.hand.R);
    if (board) { const g = this.gear[0]; g.quaternion.copy(h.board); g.position.copy(h.boardAt).add(new THREE.Vector3(0, -th + 0.002, 0).applyQuaternion(h.board)); }
    else (['L', 'R'] as const).forEach((S, i) => { const g = this.gear[i]; g.quaternion.copy(h.sole[S]); g.position.copy(h.ankle[S]).add(new THREE.Vector3(0, -this.ankle - th + 0.002, 0.045).applyQuaternion(h.sole[S])); const p = this.poles[i]; p.position.copy(h.hand[S]); p.quaternion.setFromUnitVectors(y, h.stick[S].clone().negate()); });
  }
  private ankle = 0.118;
  private buildBody(shadowNode: any) {
    const inkM = this.ink;
    for (const [, a, b] of BONES) { const m = new THREE.Matrix4(); frame(v(J[a]), v(J[b]), new THREE.Vector3(0, 0, 1), m); this.rest.push(m.clone().invert()); const bn = new THREE.Bone(); bn.matrixAutoUpdate = false; this.bones.push(bn); this.body.add(bn); }
    const skel = new THREE.Skeleton(this.bones, BONES.map(() => new THREE.Matrix4())); for (let i = 0; i < BONES.length; i++) skel.boneInverses[i].copy(this.rest[i]);
    const P = parts();
    for (const k in P) {
      const p = P[k], g = meshSdf(p.f, p.min, p.max, p.s), pos = g.getAttribute('position'), n = pos.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); const w = p.bones.map(b => { const a = J[BONES[b][1]], c = J[BONES[b][2]], side = Math.sign(a[0]); let q = 0, l = 0; for (let m = 0; m < 3; m++) { q += ([x, y, z][m] - a[m]) * (c[m] - a[m]); l += (c[m] - a[m]) ** 2; } const t = Math.max(0, Math.min(1, q / l)); let d = Math.hypot(x - a[0] - (c[0] - a[0]) * t, y - a[1] - (c[1] - a[1]) * t, z - a[2] - (c[2] - a[2]) * t); if (side && x * side < -0.005) d += 0.25; if (k === 'jacket' && b < 2) d *= Math.abs(x) < 0.17 || y < 0.98 ? (b === 0 && y < 0.97 ? 0.2 : 0.42) : 0.9; if (k === 'pants' && b === 0) d *= y > 0.92 ? 0.35 : 1.15; return { b, w: 1 / Math.pow(d + 0.012, 5) }; }).sort((a, b) => b.w - a.w).slice(0, 4); const s = w.reduce((a, b) => a + b.w, 0); w.forEach((e, m) => { si[i * 4 + m] = e.b; sw[i * 4 + m] = e.w / s; }); }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setAttribute('rest', pos.clone());
      const mesh = new THREE.SkinnedMesh(g, this.material(k, shadowNode)); mesh.bind(skel, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.castShadow = true; this.body.add(mesh);
      if (k !== 'goggles' && k !== 'strap') { const o = new THREE.SkinnedMesh(g, inkM); o.bind(skel, new THREE.Matrix4()); o.frustumCulled = false; this.body.add(o); }
    }
  }
  private shade(alb: any, sh: any, rim = 0.55) { const n = normalize(normalWorld); return haze(cel(alb, n, this.vis.mul(sh), rim, 0.03)); }
  private material(k: string, sh: any) {
    const m = new THREE.MeshBasicNodeMaterial(), o = this.fit, r = varying(attribute('rest', 'vec3')), c = (s: string) => { const q = new THREE.Color(s); return vec3(q.r, q.g, q.b); }, band = (x: any, a: number, b: number) => step(a, x).mul(step(x, b)); let a: any;
    if (k === 'jacket') { const arm = step(0.2, abs(r.x)); const yoke = step(1.3, r.y.add(abs(r.x).mul(0.35))); a = mix(c(o.jacket), c(o.panel), yoke.mul(float(1).sub(arm.mul(step(r.y, 1.27))))); const ar = abs(r.x); a = mix(a, c(o.accent), band(ar, 0.43, 0.462)); a = mix(a, c(o.panel), band(ar, 0.472, 0.485)); a = mix(a, c(o.accent), band(r.y, 0.9, 0.925).mul(float(1).sub(arm))); const zip = step(abs(r.x), 0.006).mul(step(0, r.z)); a = mix(a, vec3(0.05, 0.05, 0.1), zip); const pocket = band(abs(r.x).sub(0.085).abs(), 0.0, 0.036).mul(band(r.y, 1.07, 1.075)).mul(step(0, r.z)); a = mix(a, vec3(0.05, 0.05, 0.1), pocket); a = mix(a, c(o.jacket).mul(0.62), step(r.z, -0.11).mul(step(1.33, r.y))); }
    else if (k === 'pants') { a = c(o.pants); a = mix(a, c(o.accent), band(r.y, 0.47, 0.5).mul(step(0.16, abs(r.x)))); a = mix(a, c(o.pants).mul(0.55), step(r.y, 0.225)); a = mix(a, c(o.jacket), band(abs(r.x), 0.195, 0.3).mul(step(0.5, r.y))); }
    else if (k === 'boots') a = mix(vec3(0.09, 0.09, 0.15), c(o.accent), band(r.y, 0.13, 0.155)); else if (k === 'gloves') a = mix(vec3(0.07, 0.07, 0.13), c(o.accent), band(abs(r.x), 0.565, 0.582));
    else if (k === 'helmet') { a = mix(c(o.helmet), c(o.jacket), step(abs(r.x), 0.022).mul(step(1.7, r.y))); a = mix(a, c(o.accent), band(abs(r.x), 0.03, 0.038).mul(step(1.7, r.y))); } else if (k === 'strap') a = c(o.accent);
    else if (k === 'face') { a = vec3(0.86, 0.55, 0.4); a = mix(a, vec3(0.62, 0.24, 0.22), step(length2(r.x.div(0.021), r.y.sub(1.548).div(0.0045)), 1).mul(step(0.1, r.z))); } else if (k === 'gaiter') a = c(o.accent).mul(0.9);
    else { const n = normalize(normalWorld), vw = normalize(positionWorld.sub(cameraPosition)), rf = reflect(vw, n), sk = mix(c(o.lens), c(o.lens2), smoothstep(-0.35, 0.75, rf.y.add(r.x.mul(1.5)))); const gl = step(0.965, dot(rf, env.sunDir)).mul(1.6), streak = band(r.x.add(r.y.sub(1.64).mul(0.7)), 0.018, 0.034).add(band(r.x.add(r.y.sub(1.64).mul(0.7)), 0.042, 0.048)).mul(0.55); m.colorNode = haze(sk.mul(this.vis.mul(0.35).add(0.75)).add(gl).add(streak)); return m; }
    if (k === 'jacket' || k === 'pants') { const f = noise(vec2(r.x.mul(1.1).add(r.z), r.y.mul(2.3))); const fold = f.x.sub(0.5).mul(0.55); const n = normalize(normalWorld.add(vec3(fold.mul(0.6), fold, fold.mul(0.4)))); m.colorNode = haze(cel(a, n, this.vis.mul(sh), 0.6, 0.03)); return m; }
    m.colorNode = this.shade(a, sh, k === 'face' ? 0.3 : 0.6); return m;
  }
  private buildGear(sh: any) {
    const plank = (len: number, w: number, waist: number, tip: number, th: number) => { const L = 30, W = 6, p: number[] = [], ix: number[] = []; for (const t of [1, 0]) for (let i = 0; i <= L; i++) for (let j = 0; j <= W; j++) { const u = i / L * 2 - 1, au = Math.abs(u), end = au > 0.86 ? Math.sqrt(Math.max(0, 1 - ((au - 0.86) / 0.14) ** 2)) : 1, hw = (waist + (w - waist) * au * au) * end * 0.5 + 0.002, x = (j / W * 2 - 1) * hw, y = Math.max(0, au - 0.78) ** 2 * tip * 20 + t * th; p.push(x, y, u * len / 2); } const S = (L + 1) * (W + 1); for (let i = 0; i < L; i++) for (let j = 0; j < W; j++) { const a = i * (W + 1) + j, b = a + W + 1; ix.push(a, b, a + 1, a + 1, b, b + 1, S + a, S + a + 1, S + b, S + a + 1, S + b + 1, S + b); } for (let i = 0; i < L; i++) for (const j of [0, W]) { const a = i * (W + 1) + j, b = a + W + 1; if (j) ix.push(a, b, S + a, b, S + b, S + a); else ix.push(a, S + a, b, b, S + a, S + b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
    const c = (s: string) => { const q = new THREE.Color(s); return vec3(q.r, q.g, q.b); }, o = this.fit, P = varying(N.positionGeometry), m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), d = P.z.add(abs(P.x).mul(this.disc === 'ski' ? 2.4 : 0.9));
    let a = mix(c(o.gear), c(o.gear2), step(0.5, sin(d.mul(this.disc === 'ski' ? 9 : 11)).mul(0.5).add(0.5))); a = mix(a, vec3(0.96, 0.95, 0.92), step(abs(P.z), this.disc === 'ski' ? 0.17 : 0.07)); a = mix(a, vec3(0.05, 0.05, 0.09), step(P.y, 0.004)); m.colorNode = this.shade(a, sh, 0.4);
    const mk = (g: THREE.BufferGeometry) => { const grp = new THREE.Group(), q = new THREE.Mesh(g, m), i = new THREE.Mesh(g, this.ink); q.castShadow = true; q.frustumCulled = i.frustumCulled = false; grp.add(q, i); this.body.add(grp); this.gear.push(grp); return grp; };
    const bind = new THREE.MeshBasicNodeMaterial(); bind.colorNode = this.shade(vec3(0.1, 0.1, 0.17), sh, 0.5); const back = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); back.colorNode = bind.colorNode;
    if (this.disc === 'ski') { for (let i = 0; i < 2; i++) { const s = mk(plank(1.72, 0.125, 0.092, 0.09, 0.022)); for (const z of [0.15, -0.14]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.08), bind); b.position.set(0, 0.045, z); b.castShadow = true; s.add(b); } }
      const pm = new THREE.MeshBasicNodeMaterial(); pm.colorNode = this.shade(mix(c(o.gear), vec3(0.06, 0.06, 0.1), step(0.25, P.y.add(0.5))), sh, 0.4); for (let i = 0; i < 2; i++) { const g = new THREE.Group(), s = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.007, 1.12, 7), pm), k = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 10), bind), h = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), bind); s.position.y = -0.48; k.position.y = -0.97; s.castShadow = true; g.add(s, k, h); this.body.add(g); this.poles.push(g); } }
    else { const s = mk(plank(1.56, 0.3, 0.25, 0.1, 0.024)); for (const z of [0.255, -0.255]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.13), bind); b.position.set(0, 0.045, z); b.castShadow = true; s.add(b); const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.07, 0.17, 10, 1, true, Math.PI / 2 - 0.95, 1.9), back); hb.position.set(0.036, 0.135, z); hb.rotation.set(0, z > 0 ? 0.26 : -0.14, 0.2); hb.castShadow = true; s.add(hb); } }
  }
  private buildScarf(sh: any) {
    const S = 10; for (let i = 0; i < S; i++) { this.scarf.p.push(new THREE.Vector3(0, -999, 0)); this.scarf.o.push(new THREE.Vector3()); }
    const g = this.scarfGeo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(S * 6), 3)); const uv = new Float32Array(S * 4), ix: number[] = []; for (let i = 0; i < S; i++) { uv.set([0, i / (S - 1), 1, i / (S - 1)], i * 4); if (i < S - 1) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(S * 6), 3)); g.setIndex(ix);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), q = (s: string) => { const k = new THREE.Color(s); return vec3(k.r, k.g, k.b); }, u = N.uv(); let a = mix(q(this.fit.accent), q(this.fit.panel), step(0.74, u.y).mul(step(u.y, 0.86))); const e = step(abs(u.x.sub(0.5)), 0.42).mul(step(u.y, 0.97)); a = mix(vec3(0.03, 0.02, 0.06), a, e); const l = smoothstep(-0.1, 0.15, dot(normalize(normalWorld), env.sunDir).abs()); m.colorNode = haze(a.mul(mix(env.shade.mul(0.95), env.sun.mul(1.15), l.mul(this.vis))));
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = true; return mesh;
  }
  private ik(a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) { const d = tmpA.subVectors(c, a), l = Math.min(d.length(), (l1 + l2) * 0.999); d.normalize(); c.copy(a).addScaledVector(d, l); const x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); tmpB.copy(pole).addScaledVector(d, -pole.dot(d)).normalize(); out.copy(a).addScaledVector(d, x).addScaledVector(tmpB, h); }
  private flipShow = 0;
  /** Back to a neutral stance, so nothing from the last run shows in the next one. */
  reset() {
    for (const k in J) { this.pose[k].set(...J[k]); this.smooth[k].set(...J[k]); } this.up.set(0, 1, 0); this.crouch = 0.3; this.land = this.lean = this.airB = this.grabB = this.flipShow = this.stanceYaw = 0; this.lastGrab = 1; this.wasSwitch = false; this.hero?.reset();
    for (const p of this.scarf.p) p.set(0, -999, 0);
  }
  onLand(impact: number) { this.land = Math.min(1, 0.25 + impact / 16); }
  setLight(v: number) { this.vis.value = v; }
  setOutline(w: number) { this.outlineW.value = w; }
  /** Pose from the rider state. Everything here is presentation only. */
  update(r: Rider, field: Heightfield, dt: number, pos: THREE.Vector3, yaw: number) {
    this.t += dt; const K = (s: number) => 1 - Math.exp(-s * dt), air = r.mode === 'air' ? 1 : 0, crash = r.mode === 'crash', board = this.disc === 'board', sp = Math.min(1, r.speed / 28);
    this.airB += (air - this.airB) * K(9); this.land *= Math.exp(-5 * dt); this.lean += (r.lean - this.lean) * K(9); if (r.grab) this.lastGrab = r.grab; this.grabB += ((r.grab && air ? 1 : 0) - this.grabB) * K(11);
    const want = 0.26 + sp * 0.12 + r.tuck * 0.42 + r.charge * 0.42 + this.land * 0.55 + r.brake * 0.12 + Math.abs(this.lean) * 0.16 + this.airB * (0.16 + 0.34 * this.grabB) + (Math.abs(r.flipVel) > 2 ? 0.35 : 0); this.crouch += (Math.min(want, 0.95) - this.crouch) * K(12); const cr = this.crouch;
    // Root orientation: follow the slope, bank into the turn
    const n = r.mode === 'ground' ? tmpA.set(r.normal.x, r.normal.y, r.normal.z) : tmpA.set(r.normal.x * 0.3, 1, r.normal.z * 0.3).normalize(); this.up.lerp(n, K(air ? 2.5 : 16)).normalize();
    if (r.switchStance !== this.wasSwitch) { this.wasSwitch = r.switchStance; this.stanceYaw = Math.PI * (r.switchStance ? 1 : 0); }
    this.flipShow = crash ? r.crashSpin : air ? r.airFlip : settle(this.flipShow, dt);
    const m = new THREE.Matrix4(), f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), x = new THREE.Vector3().crossVectors(this.up, f).normalize(), z = new THREE.Vector3().crossVectors(x, this.up); m.makeBasis(x, this.up, z); this.root.quaternion.setFromRotationMatrix(m); this.root.position.copy(pos);
    const roll = this.lean * (board ? 0.72 : 0.58) * (1 - this.airB * 0.6), slide = r.mode === 'ground' ? r.brake * (board ? 1.25 : 0.0) : 0, pivot = 0.85;
    this.q.setFromAxisAngle(tmpA.set(0, 0, 1), roll); this.flipQ.setFromAxisAngle(tmpA.set(1, 0, 0), this.flipShow); const yq = new THREE.Quaternion().setFromAxisAngle(tmpA.set(0, 1, 0), this.stanceYaw + slide); this.body.quaternion.copy(this.q).multiply(this.flipQ).multiply(yq);
    const lift = new THREE.Vector3(0, pivot, 0).applyQuaternion(this.flipQ); this.body.position.set(0, pivot - lift.y + 0.0, -lift.z); if (Math.abs(roll) > 0.01 && r.mode === 'ground') this.body.position.y += Math.abs(Math.sin(roll)) * (board ? 0.1 : 0.05);
    if (this.contact) { this.contactA.value = r.mode === 'ground' ? 0.34 * (1 - this.airB) : 0; this.contact.rotation.y = slide; }
    if (this.hero) { const w = tmpA.set(0, 1, 0).applyQuaternion(this.root.quaternion.clone().multiply(this.body.quaternion).invert()); this.level = Math.max(-0.4, Math.min(0.4, -Math.atan2(w.x, w.y))) * 0.85; this.driveHero(r, dt, roll); this.root.updateMatrixWorld(true); if (r.mode === 'ground') this.settleGear(field); this.footL.copy(this.smooth.anL).applyMatrix4(this.body.matrixWorld); this.footR.copy(this.smooth.anR).applyMatrix4(this.body.matrixWorld); this.updateScarf(dt, r); return; }
    if (board) this.poseBoard(r, cr, sp, crash); else this.poseSki(r, cr, sp, crash);
    // Smooth, then drive bones
    const k = K(crash ? 14 : 20); for (const j in this.pose) this.smooth[j].lerp(this.pose[j], k); const s = this.smooth, fwd = this.bodyF, M = new THREE.Matrix4();
    BONES.forEach(([nm, a, b], i) => { const F = nm === 'head' ? this.headF : nm.startsWith('ft') ? tmpC.set(0, 1, 0).clone() : nm[0] === 'f' || nm[0] === 'u' || nm[0] === 'h' ? this.armF : fwd; if (nm.startsWith('ft')) { frame(s[a], s[b], this.footUp, M); const rm = new THREE.Matrix4(); frame(v(J[a]), v(J[b]), this.footUp, rm); this.bones[i].matrix.copy(M).multiply(rm.invert()).multiply(this.rest[i].clone().invert()); } else { frame(s[a], s[b], F, M); this.bones[i].matrix.copy(M); } });
    this.root.updateMatrixWorld(true); this.footL.copy(s.anL).applyMatrix4(this.body.matrixWorld); this.footR.copy(s.anR).applyMatrix4(this.body.matrixWorld);
    this.updateScarf(dt, r);
  }
  private bodyF = new THREE.Vector3(0, 0, 1); private headF = new THREE.Vector3(0, 0, 1); private armF = new THREE.Vector3(0, 0, 1); private footUp = new THREE.Vector3(0, 1, 0);
  private torso(hip: THREE.Vector3, pitch: number, side: number, twist: number) {
    // Builds spine, shoulders and head from hip position, forward pitch and sideways bend, facing `twist`
    const p = this.pose, sF = Math.sin(twist), cF = Math.cos(twist), F = this.bodyF.set(sF, 0, cF), L = new THREE.Vector3(cF, 0, -sF), up = new THREE.Vector3(0, 1, 0), S = up.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(F, Math.sin(pitch)).addScaledVector(L, side).normalize();
    p.hips.copy(hip); p.chest.copy(hip).addScaledVector(up, 0.12).addScaledVector(S, 0.18); p.neck.copy(p.chest).addScaledVector(S, 0.22); F.addScaledVector(S, -F.dot(S)).normalize(); const Lp = new THREE.Vector3().crossVectors(S, F);
    p.shL.copy(p.neck).addScaledVector(S, -0.06).addScaledVector(Lp, 0.185); p.shR.copy(p.neck).addScaledVector(S, -0.06).addScaledVector(Lp, -0.185); p.hiL.copy(hip).addScaledVector(L, 0.1).addScaledVector(up, -0.04); p.hiR.copy(hip).addScaledVector(L, -0.1).addScaledVector(up, -0.04); return { S, F: F.clone(), L: Lp };
  }
  private arms(tl: THREE.Vector3, tr: THREE.Vector3, pl: THREE.Vector3, pr: THREE.Vector3) { const p = this.pose; p.wrL.copy(tl); p.wrR.copy(tr); this.ik(p.shL, p.wrL, 0.271, 0.262, pl, p.elL); this.ik(p.shR, p.wrR, 0.271, 0.262, pr, p.elR); p.haL.copy(p.wrL).addScaledVector(tmpA.subVectors(p.wrL, p.elL).normalize(), 0.1); p.haR.copy(p.wrR).addScaledVector(tmpA.subVectors(p.wrR, p.elR).normalize(), 0.1); }
  private poseSki(r: Rider, cr: number, sp: number, crash: boolean) {
    const p = this.pose, l = this.lean, w = 0.13 + sp * 0.03 + this.airB * 0.02, plow = r.mode === 'ground' ? r.brake : 0, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), cross = this.lastGrab === 3 ? this.grabB : 0, sp2 = this.lastGrab === 2 ? this.grabB : 0;
    // Outside leg long, inside leg short, one ski slightly ahead
    const inL = Math.max(0, -l), inR = Math.max(0, l), tn = Math.tan(l * 0.58) * w * (1 - this.airB), yL = -tn, yR = tn; const hipY = 0.93 - cr * 0.44;
    p.anL.set(w + plow * 0.14, 0.1 + yL + sp2 * 0.1, inL * 0.14 + sp2 * 0.3); p.anR.set(-w - plow * 0.14, 0.1 + yR + sp2 * 0.05, inR * 0.14 - sp2 * 0.3); p.toL.set(p.anL.x, p.anL.y - 0.05, p.anL.z + 0.17); p.toR.set(p.anR.x, p.anR.y - 0.05, p.anR.z + 0.17);
    const lift = this.airB * 0.13 * (0.4 + this.grabB); p.anL.y += lift; p.anR.y += lift; p.toL.y += lift; p.toR.y += lift;
    const b = this.torso(V(l * 0.1, hipY + lift * 0.3, -0.1 - cr * 0.17), 0.3 + cr * 0.62 + r.tuck * 0.3, l * 0.34, -l * 0.3);
    this.ik(p.hiL, p.anL, 0.402, 0.4, V(0.12, 0.1, 1), p.knL); this.ik(p.hiR, p.anR, 0.402, 0.4, V(-0.12, 0.1, 1), p.knR);
    this.headF.copy(b.F).lerp(V(-l * 0.5, -0.05, 1), 0.85).normalize(); p.head.copy(p.neck).add(V(0, 0.26, 0.09 + r.tuck * 0.08)); this.armF.set(0, 0.5, 1).normalize();
    const t = r.tuck, bob = Math.sin(this.t * 7) * 0.02 * sp, sw = Math.sin(this.t * 1.7) * 0.02, base = p.shL.clone().add(p.shR).multiplyScalar(0.5), push = r.speed < 7 && r.mode === 'ground' && !r.brake ? Math.sin(this.t * 6.5) : 0;
    const tl = V(0.36 - t * 0.24 + l * 0.05, -0.3 + t * 0.1 + bob + Math.max(0, l) * 0.1, 0.32 + t * 0.16 + push * 0.2), tr = V(-0.36 + t * 0.24 + l * 0.05, -0.3 + t * 0.1 - bob + Math.max(0, -l) * 0.1, 0.32 + t * 0.16 + push * 0.2 + sw);
    const fl = Math.min(1, Math.abs(r.spinVel) / 5) * this.airB; tl.lerp(V(0.5, 0.05 + Math.sin(this.t * 9) * 0.05, 0.12), this.airB * 0.65 * (1 - fl)); tr.lerp(V(-0.5, 0.05 - Math.sin(this.t * 9) * 0.05, 0.12), this.airB * 0.65 * (1 - fl)); tl.lerp(V(0.12, -0.22, 0.26), fl * 0.8); tr.lerp(V(-0.16, -0.2, 0.24), fl * 0.8);
    tl.add(base); tr.add(base); if (this.grabB > 0.01) { const gR = this.lastGrab === 1 ? p.toR.clone().add(V(-0.09, 0.05, 0.05)) : this.lastGrab === 2 ? p.toL.clone().add(V(0.05, 0.08, 0.1)) : p.anR.clone().add(V(-0.08, 0.02, -0.28)); tr.lerp(gR, this.grabB); if (cross) { p.anL.x -= 0.18 * cross; p.anR.x += 0.18 * cross; } tl.lerp(base.clone().add(V(0.56, 0.34, -0.1)), this.grabB * 0.8); }
    if (crash) this.flail(tl, tr); this.arms(tl, tr, V(0.7, -0.6, -0.55), V(-0.7, -0.6, -0.55));
    const spread = plow * 0.32; [[p.anL, -1], [p.anR, 1]].forEach(([a, s], i) => { const g = this.gear[i], q = a as THREE.Vector3, sg = s as number; g.position.set(q.x, q.y - 0.098, q.z + 0.05); g.rotation.set(-this.airB * 0.14 - cross * 0.1, sg * spread + sg * -cross * 0.42, crash ? sg * 0.35 : 0); });
    this.poles.forEach((g, i) => { const h = i ? this.smooth.haR : this.smooth.haL, dir = V(i ? -0.12 : 0.12, 0.62 - t * 0.5, 0.62 + t * 0.6).normalize(); dir.lerp(V(i ? -0.1 : 0.1, 0.9, 0.2), Math.max(0, push) * 0.6).normalize(); g.position.copy(h); g.quaternion.setFromUnitVectors(tmpA.set(0, 1, 0), dir); });
  }
  private poseBoard(r: Rider, cr: number, sp: number, crash: boolean) {
    // Regular stance: left foot leads, chest opens to the rider's right (-x) and turns towards travel
    const p = this.pose, l = this.lean, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), g = this.grabB, lift = this.airB * (0.1 + g * 0.2), tail = this.lastGrab === 2 ? g : 0, nose = this.lastGrab === 3 ? g : 0, boardP = (tail - nose) * 0.32;
    const fy = (z: number) => 0.1 + lift + Math.sin(boardP) * z; p.anL.set(0.03, fy(0.255), 0.255); p.anR.set(0.03, fy(-0.255), -0.255); p.toL.set(-0.13, p.anL.y - 0.05, 0.31); p.toR.set(-0.13, p.anR.y - 0.05, -0.31);
    const hipY = 0.92 - cr * 0.42, heel = l < 0 ? -l : 0, toe = l > 0 ? l : 0; // leaning right = toe side
    const twist = -Math.PI / 2 + 0.62 + sp * 0.12 - l * 0.2, b = this.torso(V(0.07 + cr * 0.14 + heel * 0.1 - toe * 0.12, hipY + lift * 0.4, -0.02 - boardP * 0.3), 0.24 + cr * 0.55 - toe * 0.2 + heel * 0.12, 0.06, twist);
    p.hiL.set(p.hips.x - 0.01, p.hips.y - 0.04, p.hips.z + 0.1); p.hiR.set(p.hips.x + 0.01, p.hips.y - 0.04, p.hips.z - 0.1);
    this.ik(p.hiL, p.anL, 0.402, 0.4, V(-1, 0.1, 0.35), p.knL); this.ik(p.hiR, p.anR, 0.402, 0.4, V(-1, 0.1, -0.35), p.knR);
    this.headF.set(-0.3 - l * 0.35, -0.06, 1).normalize(); p.head.copy(p.neck).add(V(-0.03, 0.262, 0.06)); this.armF.set(-0.6, 0.6, 0.5).normalize();
    const base = p.neck.clone(), wob = Math.sin(this.t * 5.5) * 0.025, fl = Math.min(1, Math.abs(r.spinVel) / 5) * this.airB, tl = V(-0.12 + l * 0.08, -0.26 + wob + heel * 0.1, 0.46), tr = V(0.0 - l * 0.12, -0.24 - wob + toe * 0.14, -0.46);
    tl.lerp(V(-0.12, 0.02, 0.5), this.airB * 0.6); tr.lerp(V(0.02, 0.1, -0.5), this.airB * 0.6); tl.lerp(V(-0.26, -0.26, 0.14), fl * 0.75); tr.lerp(V(-0.24, -0.24, -0.16), fl * 0.75); tl.lerp(V(-0.3, -0.34, 0.24), r.tuck * 0.7); tr.lerp(V(0.18, -0.3, -0.26), r.tuck * 0.7); tl.add(base); tr.add(base);
    if (g > 0.01) { if (this.lastGrab === 1) { tr.lerp(V(-0.15, p.anR.y - 0.04, 0.02), g); tl.lerp(base.clone().add(V(-0.1, 0.42, 0.36)), g * 0.9); } else if (this.lastGrab === 2) { tr.lerp(V(-0.02, fy(-0.7), -0.7), g); tl.lerp(base.clone().add(V(-0.15, 0.25, 0.45)), g * 0.9); } else { tl.lerp(V(-0.02, fy(0.7), 0.7), g); tr.lerp(base.clone().add(V(0.05, 0.3, -0.42)), g * 0.9); } }
    if (crash) this.flail(tl, tr); this.arms(tl, tr, V(0.35, -0.8, 0.35), V(0.45, -0.8, -0.35));
    const q = this.gear[0]; q.position.set(-0.03, 0.002 + lift, 0); q.rotation.set(-boardP, 0, 0);
  }
  private flail(a: THREE.Vector3, b: THREE.Vector3) { const t = this.t * 11, s = this.pose.neck; a.set(s.x + 0.45, s.y + Math.sin(t) * 0.35, s.z + Math.cos(t * 0.8) * 0.3); b.set(s.x - 0.45, s.y + Math.cos(t * 1.1) * 0.35, s.z + Math.sin(t * 0.9) * 0.3); }
  private ribbon(sd: THREE.Vector3, old: THREE.Vector3, d: THREE.Vector3, side: THREE.Vector3) { if (sd.dot(old) < 0) sd.negate(); sd.addScaledVector(side, 0.3 * (Math.sign(side.dot(old)) || 1)).lerp(old, 0.45).addScaledVector(d, -sd.dot(d)).normalize(); return old.copy(sd); }
  private updateScarf(dt: number, r: Rider) {
    const { p, o } = this.scarf, S = p.length, a = this.smooth.neck.clone().add(new THREE.Vector3(0, 0.03, 0)).addScaledVector(this.bodyF, -0.1).applyMatrix4(this.body.matrixWorld); if (p[0].distanceToSquared(a) > 9) for (let i = 0; i < S; i++) { p[i].copy(a); p[i].y -= i * 0.01; o[i].copy(p[i]); }
    const h = Math.min(dt, 0.033), wind = new THREE.Vector3(-r.vx, -r.vy, -r.vz), side = new THREE.Vector3(Math.cos(r.yaw), 0, -Math.sin(r.yaw)); p[0].copy(a);
    for (let i = 1; i < S; i++) { const vx = p[i].x - o[i].x, vy = p[i].y - o[i].y, vz = p[i].z - o[i].z; o[i].copy(p[i]); const f = 0.9, flap = Math.sin(this.t * 13 - i * 0.62) * (3 + r.speed * 1.7) * (0.35 + i / S), lift = Math.sin(this.t * 9 - i * 0.5 + 1) * r.speed * 1.3 * (0.35 + i / S); p[i].x += vx * f + (wind.x * 0.9 + side.x * flap) * h * h; p[i].y += vy * f + (-9 + wind.y * 0.9 + r.speed * 0.3 + lift) * h * h; p[i].z += vz * f + (wind.z * 0.9 + side.z * flap) * h * h; }
    for (let k = 0; k < 5; k++) for (let i = 1; i < S; i++) { const d = tmpA.subVectors(p[i], p[i - 1]), l = d.length() || 1e-3; p[i].addScaledVector(d, (0.041 - l) / l * (i === 1 ? 1 : 0.6)); if (i > 1) p[i - 1].addScaledVector(d, -(0.041 - l) / l * 0.4); p[0].copy(a); }
    const hd = this.smooth.neck.clone().add(new THREE.Vector3(0, 0.17, 0)).applyMatrix4(this.body.matrixWorld); for (let i = 1; i < S; i++) { const d = tmpA.subVectors(p[i], hd), l = d.length() || 1e-3; if (l < 0.19) p[i].addScaledVector(d, (0.19 - l) / l); }
    // Keep it outside the back, and broad side on from behind
    const nk = this.smooth.neck.clone().applyMatrix4(this.body.matrixWorld), bk = this.bodyF.clone().negate().transformDirection(this.body.matrixWorld); for (let i = 1; i < S; i++) { const d = tmpA.subVectors(p[i], nk), b = d.dot(bk); if (d.y < 0.08 && b < 0.15) p[i].addScaledVector(bk, 0.15 - b); }
    const fwd = new THREE.Vector3(Math.sin(r.yaw), 0, Math.cos(r.yaw)), old = side.clone();
    const at = this.scarfGeo.getAttribute('position') as THREE.BufferAttribute, nr = this.scarfGeo.getAttribute('normal') as THREE.BufferAttribute; for (let i = 0; i < S; i++) { const w = 0.036 * (1 - Math.pow(i / (S - 1), 2.2) * 0.5), d = tmpA.subVectors(p[Math.min(S - 1, i + 1)], p[Math.max(0, i - 1)]), sd = this.ribbon(tmpB.crossVectors(d.normalize(), fwd), old, d, side).clone().multiplyScalar(w), nn = tmpC.crossVectors(d, sd).normalize(); at.setXYZ(i * 2, p[i].x + sd.x, p[i].y + sd.y, p[i].z + sd.z); at.setXYZ(i * 2 + 1, p[i].x - sd.x, p[i].y - sd.y, p[i].z - sd.z); nr.setXYZ(i * 2, nn.x, nn.y, nn.z); nr.setXYZ(i * 2 + 1, nn.x, nn.y, nn.z); } at.needsUpdate = nr.needsUpdate = true;
  }
}
function length2(a: any, b: any) { return a.mul(a).add(b.mul(b)); }
