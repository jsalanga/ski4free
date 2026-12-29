import * as THREE from 'three/webgpu';
import type { Discipline } from '../core/types';
import type { Heightfield } from '../core/heightfield';
import type { Rider } from '../game/rider';
import { cel, env, haze, noise } from './env';
import { RIDERS } from '../core/riders';
import { HeroPose, joinParts, type HeroAsset } from './hero';
import { feelOf, LOOK, surroundings, worn } from './real';
import { settle } from './settle';
import { N } from './tsl';
const { attribute, positionLocal, normalLocal, normalWorld, positionWorld, cameraPosition, vec3, mix, smoothstep, step, abs, uniform, normalize, dot, reflect, varying, sin } = N;

// Body points the ribbon and the tracks follow
const J: Record<string, [number, number, number]> = { neck: [0, 1.46, 0], haL: [0.64, 0.945, 0], haR: [-0.64, 0.945, 0], anL: [0.12, 0.1, 0], anR: [-0.12, 0.1, 0] };
/** Steepest lean shown in a turn, radians. */
const BANK = 0.8;
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();

const SLOTS = 48;
/** Meshes shared by everyone wearing the same rider. */
const cut = new WeakMap<HeroAsset, Record<string, THREE.BufferGeometry>>();
function pieces(a: HeroAsset, d: Discipline) {
  let c = cut.get(a); if (!c) cut.set(a, c = {}); const get = (k: string, names: string[]) => c![k] ??= joinParts(a, names, n => n === 'skin' || n === 'face' ? 0.25 : 0.55), body = ['jacket', 'trousers', 'skin', 'hair', a.parts.some(q => q.name === 'hat') ? 'hat' : 'helmet', 'gloves', d === 'ski' ? 'bootsSki' : 'bootsBoard'];
  return { body: get('body' + d, body), face: get('face', ['face']), goggles: get('goggles', ['goggles']), gogglesUp: get('gogglesUp', ['gogglesUp']), lens: get('lens', ['lens']), lensUp: get('lensUp', ['lensUp']) };
}
type Pose = Record<string, THREE.Vector3>;

export class RiderModel {
  readonly root = new THREE.Group(); private body = new THREE.Group(); private bones: THREE.Bone[] = []; private smooth: Pose = {};
  private gear: THREE.Object3D[] = []; private poles: THREE.Object3D[] = []; private vis = uniform(1); private outlineW = uniform(0.009); private ink: any;
  private q = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0); private crouch = 0.3; private land = 0; private lean = 0; private flipQ = new THREE.Quaternion(); private wasSwitch = false; private stanceYaw = 0; private airB = 0; private t = 0; private grabB = 0;
  private scarf: { p: THREE.Vector3[]; o: THREE.Vector3[] } = { p: [], o: [] }; private scarfGeo!: THREE.BufferGeometry; readonly scarfMesh: THREE.Mesh;
  readonly footL = new THREE.Vector3(); readonly footR = new THREE.Vector3();
  private colours = Array.from({ length: SLOTS }, () => new THREE.Vector3(1, 0, 1)); private dye = N.uniformArray(this.colours, 'vec3'); private feels = Array.from({ length: SLOTS }, () => new THREE.Vector4(0.6, 0.5, 0.4, 0)); private feel = N.uniformArray(this.feels, 'vec4'); /** Snow stuck to the clothes, 0 to 1. */ private caked = uniform(0); private fit = { gear: uniform(new THREE.Color()), gear2: uniform(new THREE.Color()), accent: uniform(new THREE.Color()), panel: uniform(new THREE.Color()), lens: uniform(new THREE.Color()), lens2: uniform(new THREE.Color()) };
  private up1: THREE.Object3D[] = []; private down1: THREE.Object3D[] = []; readonly scarfed: boolean; /** Body height against the first rider's. */ readonly size: number;
  /** Puts on one of the rider's colour choices. */
  dress(way: number) {
    const p = this.asset.rig.palette!, c = p.ways[way]?.colors ?? p.ways[0].colors, q = new THREE.Color(); c.forEach((h, i) => { q.set(h); this.colours[i].set(q.r, q.g, q.b); this.feels[i].set(...feelOf(p.slots[i] ?? '')); }); const at = (s: string, or: string) => { const i = p.slots.indexOf(s); return i < 0 ? or : c[i]; }, main = at('main', '#ff4b2e'), trim = at('trim', '#ffc22e');
    this.fit.gear.value.set(trim); this.fit.gear2.value.set(main); this.fit.accent.value.set(trim); this.fit.panel.value.set(at('top', '#fff1dc')); this.fit.lens.value.set(at('lens3', '#ff5fb0')); this.fit.lens2.value.set(at('lens', '#37d5ff'));
  }
  /** Goggles on the forehead in menus, over the eyes on the snow. */
  goggles(up: boolean) { for (const o of this.up1) o.visible = up; for (const o of this.down1) o.visible = !up; }
  /** Shows or hides the rider with everything that trails behind. */
  show(on: boolean) { this.root.visible = on; this.scarfMesh.visible = on && this.scarfed; }
  constructor(readonly rider: string, readonly disc: Discipline, shadowNode: any, private asset: HeroAsset, way = 0) {
    this.scarfed = !!RIDERS.find(r => r.id === rider)?.scarf; this.ankle = asset.rig.ankleHeight; this.size = (asset.rig.height ?? 1.795) / 1.795; const hero = asset;
    const inkM = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }), camD = positionWorld.sub(cameraPosition).length();
    this.ink = inkM; inkM.positionNode = positionLocal.add(normalLocal.mul(this.outlineW.mul(LOOK.real ? 0.6 : 1)).mul(smoothstep(0, 14, camD).mul(1.6).add(0.55))); inkM.colorNode = haze(vec3(0.028, 0.022, 0.06));
    this.buildHero(hero, shadowNode); this.buildContact();
    for (const k in J) this.smooth[k] = new THREE.Vector3(...J[k]);
    this.buildGear(shadowNode); this.root.add(this.body); this.scarfMesh = this.buildScarf(shadowNode); this.dress(way); this.goggles(false); this.show(false);
  }
  private hero!: HeroPose;
  /** Blender-made riders: colours are baked per vertex; shading, outline and gear are the game's own. */
  private buildHero(a: HeroAsset, sh: any) {
    this.hero = new HeroPose(a, this.disc); this.outlineW.value = 0.0065; for (let i = 0; i < a.joints.length; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = false; this.bones.push(b); this.body.add(b); } const skel = new THREE.Skeleton(this.bones, a.inverse);
    // Deep bends stretch the cloth, and its skinned normals lag behind the real surface: rim light only where the two agree
    const eye = normalize(cameraPosition.sub(positionWorld)), face = normalize(N.cross(N.dFdx(positionWorld), N.dFdy(positionWorld))), edge = smoothstep(0.55, 0.9, dot(normalize(normalWorld), face.mul(N.sign(dot(face, eye)))));
    const g = pieces(a, this.disc), tint = varying(this.dye.element(attribute('pal', 'float').add(0.5).toInt())), cloth = new THREE.MeshBasicNodeMaterial(); cloth.colorNode = LOOK.real ? haze(worn(positionWorld, normalize(normalWorld), varying(N.positionGeometry), tint, varying(this.feel.element(attribute('pal', 'float').add(0.5).toInt())), this.vis.mul(sh), edge.mul(varying(attribute('rim', 'float'))), this.caked)) : this.shade(tint, sh, edge.mul(varying(attribute('rim', 'float'))));
    const put = (q: THREE.BufferGeometry, m: THREE.Material, ink = true) => { const o = [new THREE.SkinnedMesh(q, m), ...(ink ? [new THREE.SkinnedMesh(q, this.ink)] : [])]; o[0].castShadow = true; for (const x of o) { x.bind(skel, new THREE.Matrix4()); x.frustumCulled = false; this.body.add(x); } return o; };
    const glass = (q: THREE.BufferGeometry) => { if (!q.getAttribute('rest')) { q.computeBoundingBox(); const c = q.boundingBox!.getCenter(new THREE.Vector3()), r = q.getAttribute('position').clone(); for (let i = 0; i < r.count; i++) r.setY(i, r.getY(i) - c.y + 1.64); q.setAttribute('rest', r); } return q; }, lens = this.lens(sh);
    put(g.body, cloth); put(g.face, cloth, false); this.down1 = [...put(g.goggles, cloth), ...put(glass(g.lens), lens, false)]; this.up1 = [...put(g.gogglesUp, cloth), ...put(glass(g.lensUp), lens, false)];
  }
  /** Middle of the head in the rider's own space, wherever the pose has put it. */
  headAt(out: THREE.Vector3) { this.body.updateMatrix(); const n = this.smooth.neck; out.copy(n); return out.setLength(out.length() + 0.14).applyMatrix4(this.body.matrix); }
  private level = 0;
  /** Skis and boards are stiff: on curved snow, tip them up and lift the rider so neither end goes under. */
  private settleGear(field: Heightfield) {
    const half = this.disc === 'board' ? 0.62 : 0.74; let lift = 0; const sink = (g: THREE.Object3D, z: number) => { const q = tmpA.set(0, 0, z).applyMatrix4(g.matrixWorld); return Math.max(0, field.seen(q.x, q.z) + 0.012 - q.y); };
    for (const g of this.gear) { const a = sink(g, half), b = sink(g, -half), m = sink(g, 0); g.rotateX(-Math.max(-0.2, Math.min(0.2, (a - b) / (2 * half)))); lift = Math.max(lift, m, Math.min(a, b), (a + b) / 2); }
    if (lift > 0.001) this.body.position.y += Math.min(0.18, lift); this.root.updateMatrixWorld(true);
  }
  private contact: THREE.Mesh | null = null; private contactA = uniform(0);
  /** Soft dark patch under the gear, so the rider sits on the snow even in shade. */
  private buildContact() {
    const board = this.disc === 'board', g = new THREE.PlaneGeometry(board ? 0.75 : 0.85, board ? 1.95 : 2.05).rotateX(-Math.PI / 2), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, }), q = N.uv().mul(2).sub(1).abs();
    m.colorNode = haze(env.shade.mul(0.35)); m.opacityNode = smoothstep(1, 0.25, q.x).mul(smoothstep(1, 0.6, q.y)).mul(this.contactA); this.contact = new THREE.Mesh(g, m); this.contact.position.y = 0.014; this.contact.renderOrder = 6; this.contact.frustumCulled = false; this.root.add(this.contact);
  }
  /** Pose the body, then hang the gear and poles off its feet and hands. */
  private driveHero(r: Rider, dt: number, roll: number) {
    const board = this.disc === 'board', th = board ? 0.026 : 0.024, h = this.hero.update(r, dt, this.t, this.land, this.lean, roll, th, this.bones, this.level), s = this.smooth, y = tmpA.set(0, 1, 0).clone(); s.neck.copy(h.neck); this.bodyF.copy(h.back).negate(); s.anL.copy(h.ankle.L); s.anR.copy(h.ankle.R); s.haL.copy(h.hand.L); s.haR.copy(h.hand.R);
    if (board) { const g = this.gear[0]; g.quaternion.copy(h.board); g.position.copy(h.boardAt).add(new THREE.Vector3(0, -th + 0.002, 0).applyQuaternion(h.board)); }
    else (['L', 'R'] as const).forEach((S, i) => { const g = this.gear[i]; g.quaternion.copy(h.sole[S]); g.position.copy(h.ankle[S]).add(new THREE.Vector3(0, -this.ankle - th + 0.002, 0.045).applyQuaternion(h.sole[S])); const p = this.poles[i]; p.position.copy(h.hand[S]); p.quaternion.setFromUnitVectors(y, h.stick[S].clone().negate()); });
  }
  private ankle: number;
  private shade(alb: any, sh: any, rim = 0.55) { const n = normalize(normalWorld); if (LOOK.real) return haze(worn(positionWorld, n, varying(N.positionGeometry), alb, N.vec4(0.24, 0, 0.1, 0), this.vis.mul(sh), N.float(1), this.caked.mul(0.8))); return haze(cel(alb, n, this.vis.mul(sh), rim, 0.03)); }
  private lens(sh: any) {
    const m = new THREE.MeshBasicNodeMaterial(), o = this.fit, r = varying(attribute('rest', 'vec3')), c = (s: any) => s, band = (x: any, a: number, b: number) => step(a, x).mul(step(x, b));
    const n = normalize(normalWorld), vw = normalize(positionWorld.sub(cameraPosition)), rf = reflect(vw, n), sk = mix(c(o.lens), c(o.lens2), smoothstep(-0.35, 0.75, rf.y.add(r.x.mul(1.5)))); const gl = step(0.965, dot(rf, env.sunDir)).mul(1.6), streak = band(r.x.add(r.y.sub(1.64).mul(0.7)), 0.018, 0.034).add(band(r.x.add(r.y.sub(1.64).mul(0.7)), 0.042, 0.048)).mul(0.55); m.colorNode = LOOK.real ? haze(sk.mul(0.42).mul(this.vis.mul(0.3).add(0.7)).add(surroundings(rf, N.float(0.04)).mul(mix(vec3(1), sk.add(0.2), 0.55)).mul(0.75)).add(env.sun.mul(smoothstep(0.985, 0.998, dot(rf, env.sunDir))).mul(this.vis).mul(9)).add(streak.mul(0.25))) : haze(sk.mul(this.vis.mul(0.35).add(0.75)).add(gl).add(streak)); return m;
  }
  private buildGear(sh: any) {
    const plank = (len: number, w: number, waist: number, tip: number, th: number) => { const L = 30, W = 6, p: number[] = [], ix: number[] = []; for (const t of [1, 0]) for (let i = 0; i <= L; i++) for (let j = 0; j <= W; j++) { const u = i / L * 2 - 1, au = Math.abs(u), end = au > 0.86 ? Math.sqrt(Math.max(0, 1 - ((au - 0.86) / 0.14) ** 2)) : 1, hw = (waist + (w - waist) * au * au) * end * 0.5 + 0.002, x = (j / W * 2 - 1) * hw, y = Math.max(0, au - 0.78) ** 2 * tip * 20 + t * th; p.push(x, y, u * len / 2); } const S = (L + 1) * (W + 1); for (let i = 0; i < L; i++) for (let j = 0; j < W; j++) { const a = i * (W + 1) + j, b = a + W + 1; ix.push(a, b, a + 1, a + 1, b, b + 1, S + a, S + a + 1, S + b, S + a + 1, S + b + 1, S + b); } for (let i = 0; i < L; i++) for (const j of [0, W]) { const a = i * (W + 1) + j, b = a + W + 1; if (j) ix.push(a, b, S + a, b, S + b, S + a); else ix.push(a, S + a, b, b, S + a, S + b); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
    const c = (s: any) => s, o = this.fit, P = varying(N.positionGeometry), m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), d = P.z.add(abs(P.x).mul(this.disc === 'ski' ? 2.4 : 0.9));
    let a = mix(c(o.gear), c(o.gear2), step(0.5, sin(d.mul(this.disc === 'ski' ? 9 : 11)).mul(0.5).add(0.5))); a = mix(a, vec3(0.96, 0.95, 0.92), step(abs(P.z), this.disc === 'ski' ? 0.17 : 0.07)); a = mix(a, vec3(0.05, 0.05, 0.09), step(P.y, 0.004)); if (LOOK.real) { const w = N.vec2(P.x.mul(5.3), P.z.mul(0.6)), scr = noise(w).z; a = mix(a, a.mul(0.55).add(0.3), smoothstep(0.62, 0.74, scr).mul(0.4)); } /* scuffs */ m.colorNode = this.shade(a, sh, 0.4); m.castShadowPositionNode = N.positionGeometry.add(N.normalGeometry.mul(0.025)); /* thinner than the grid of the shadow map, a ski cast a chequered shadow */ { const v = N.modelViewMatrix.mul(N.vec4(N.positionGeometry, 1)).xyz, l = v.length(); m.vertexNode = N.cameraProjectionMatrix.mul(N.vec4(v.mul(N.float(1).sub(N.float(0.07).div(l.max(1)))), 1)); } /* drawn a hand's width nearer than it is, in the same place on the picture: an edge that cuts into the snow never cuts the ski in two */
    const mk = (g: THREE.BufferGeometry) => { const grp = new THREE.Group(), q = new THREE.Mesh(g, m), i = new THREE.Mesh(g, this.ink); q.castShadow = true; q.frustumCulled = i.frustumCulled = false; grp.add(q, i); this.body.add(grp); this.gear.push(grp); return grp; };
    const bind = new THREE.MeshBasicNodeMaterial(); bind.colorNode = this.shade(vec3(0.1, 0.1, 0.17), sh, 0.5); const back = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); back.colorNode = bind.colorNode;
    if (this.disc === 'ski') { for (let i = 0; i < 2; i++) { const s = mk(plank(1.72, 0.125, 0.092, 0.09, 0.022)); for (const z of [0.15, -0.14]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.05, 0.08), bind); b.position.set(0, 0.045, z); b.castShadow = true; s.add(b); } }
      const pm = new THREE.MeshBasicNodeMaterial(); pm.castShadowPositionNode = N.positionGeometry.add(N.normalGeometry.mul(0.014)); pm.colorNode = this.shade(mix(c(o.gear), vec3(0.06, 0.06, 0.1), step(0.25, P.y.add(0.5))), sh, 0.4); for (let i = 0; i < 2; i++) { const g = new THREE.Group(), s = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.011, 1.12, 7), pm), k = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 10), bind), h = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), bind); s.position.y = -0.48; k.position.y = -0.97; s.castShadow = true; g.add(s, k, h); this.body.add(g); this.poles.push(g); } }
    else { const s = mk(plank(1.56, 0.3, 0.25, 0.1, 0.024)); for (const z of [0.255, -0.255]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.13), bind); b.position.set(0, 0.045, z); b.castShadow = true; s.add(b); const hb = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.07, 0.17, 10, 1, true, Math.PI / 2 - 0.95, 1.9), back); hb.position.set(0.036, 0.135, z); hb.rotation.set(0, z > 0 ? 0.26 : -0.14, 0.2); hb.castShadow = true; s.add(hb); } }
  }
  private buildScarf(sh: any) {
    const S = 10; for (let i = 0; i < S; i++) { this.scarf.p.push(new THREE.Vector3(0, -999, 0)); this.scarf.o.push(new THREE.Vector3()); }
    const g = this.scarfGeo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(S * 6), 3)); const uv = new Float32Array(S * 4), ix: number[] = []; for (let i = 0; i < S; i++) { uv.set([0, i / (S - 1), 1, i / (S - 1)], i * 4); if (i < S - 1) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(S * 6), 3)); g.setIndex(ix);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), q = (s: any) => s, u = N.uv(); let a = mix(q(this.fit.accent), q(this.fit.panel), step(0.74, u.y).mul(step(u.y, 0.86))); const e = step(abs(u.x.sub(0.5)), 0.42).mul(step(u.y, 0.97)); a = mix(vec3(0.03, 0.02, 0.06), a, e); const l = smoothstep(-0.1, 0.15, dot(normalize(normalWorld), env.sunDir).abs()); m.colorNode = haze(a.mul(mix(env.shade.mul(0.95), env.sun.mul(1.15), l.mul(this.vis))));
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.castShadow = true; return mesh;
  }
  private flipShow = 0;
  /** Back to a neutral stance, so nothing from the last run shows in the next one. */
  reset() {
    for (const k in J) this.smooth[k].set(...J[k]); this.up.set(0, 1, 0); this.crouch = 0.3; this.land = this.lean = this.airB = this.grabB = this.flipShow = this.stanceYaw = 0; this.wasSwitch = false; this.caked.value = 0; this.hero.reset();
    for (const p of this.scarf.p) p.set(0, -999, 0);
  }
  onLand(impact: number) { this.land = Math.min(1, 0.25 + impact / 16); }
  setLight(v: number) { this.vis.value = v; }
  shift(s: { dx: number; dy: number; dz: number }) { for (const v of [...this.scarf.p, ...this.scarf.o]) { v.x += s.dx; v.y += s.dy; v.z += s.dz; } }
  setOutline(w: number) { this.outlineW.value = w; }
  /** Pose from the rider state. Everything here is presentation only. */
  update(r: Rider, field: Heightfield, dt: number, pos: THREE.Vector3, yaw: number) {
    this.t += dt; const K = (s: number) => 1 - Math.exp(-s * dt), air = r.mode === 'air' ? 1 : 0, crash = r.mode === 'crash', board = this.disc === 'board', sp = Math.min(1, r.speed / 28);
    this.airB += (air - this.airB) * K(9); this.land *= Math.exp(-5 * dt); { const c = this.caked, base = Math.min(0.3, (env.snowfall.value as number) * 0.3); c.value += crash ? (0.95 - c.value) * K(3) : (base - c.value) * K(0.03 + r.speed * 0.0025); } /* a fall cakes the clothes; wind brushes them clean */ // How far a body must tip to balance this turn, as a share of the most we show; skidding needs less than carving
    const bank = r.mode === 'ground' ? Math.atan(-r.yawRate * r.speed / 22) / BANK * (1 - 0.35 * r.brake) * (1 - 0.3 * r.slip) : r.lean * 0.6; this.lean += (Math.max(-1, Math.min(1, bank * 0.9 + r.lean * 0.1)) - this.lean) * K(8); this.grabB += ((r.grab && air ? 1 : 0) - this.grabB) * K(11);
    const want = 0.26 + sp * 0.12 + r.tuck * 0.42 + r.charge * 0.42 + this.land * 0.55 + r.brake * 0.12 + Math.abs(this.lean) * 0.16 + this.airB * (0.16 + 0.34 * this.grabB) + (Math.abs(r.flipVel) > 2 ? 0.35 : 0); this.crouch += (Math.min(want, 0.95) - this.crouch) * K(12);
    // Root orientation: follow the slope, bank into the turn
    const n = r.mode === 'ground' || r.mode === 'rail' ? tmpA.set(r.normal.x, r.normal.y, r.normal.z) : tmpA.set(r.normal.x * 0.3, 1, r.normal.z * 0.3).normalize(); this.up.lerp(n, K(air ? 2.5 : 16)).normalize();
    if (r.switchStance !== this.wasSwitch) { this.wasSwitch = r.switchStance; this.stanceYaw = Math.PI * (r.switchStance ? 1 : 0); }
    this.flipShow = crash ? r.crashSpin : air ? r.airFlip : settle(this.flipShow, dt);
    const m = new THREE.Matrix4(), f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), x = new THREE.Vector3().crossVectors(this.up, f).normalize(), z = new THREE.Vector3().crossVectors(x, this.up); m.makeBasis(x, this.up, z); this.root.quaternion.setFromRotationMatrix(m); this.root.position.copy(pos);
    const roll = this.lean * (board ? BANK * 0.86 : BANK) * (1 - this.airB * 0.6), slide = r.mode === 'ground' ? r.brake * (board ? 1.25 : 0.0) : 0, pivot = 0.85;
    this.q.setFromAxisAngle(tmpA.set(0, 0, 1), roll); this.flipQ.setFromAxisAngle(tmpA.set(1, 0, 0), this.flipShow); const yq = new THREE.Quaternion().setFromAxisAngle(tmpA.set(0, 1, 0), this.stanceYaw + slide); this.body.quaternion.copy(this.q).multiply(this.flipQ).multiply(yq);
    const lift = new THREE.Vector3(0, pivot, 0).applyQuaternion(this.flipQ); this.body.position.set(0, pivot - lift.y + 0.0, -lift.z); if (Math.abs(roll) > 0.01 && r.mode === 'ground') this.body.position.y += Math.abs(Math.sin(roll)) * (board ? 0.1 : 0.05);
    if (this.contact) { this.contactA.value = r.mode === 'ground' ? 0.34 * (1 - this.airB) : 0; this.contact.rotation.y = slide; }
    const w = tmpA.set(0, 1, 0).applyQuaternion(this.root.quaternion.clone().multiply(this.body.quaternion).invert()); this.level = Math.max(-0.4, Math.min(0.4, -Math.atan2(w.x, w.y))) * 0.85; this.driveHero(r, dt, roll); this.root.updateMatrixWorld(true); if (r.mode === 'ground') this.settleGear(field); this.footL.copy(this.smooth.anL).applyMatrix4(this.body.matrixWorld); this.footR.copy(this.smooth.anR).applyMatrix4(this.body.matrixWorld); this.updateScarf(dt, r);
  }
  private bodyF = new THREE.Vector3(0, 0, 1);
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
