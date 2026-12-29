import * as THREE from 'three/webgpu';
import type { MountainAssets } from '../core/heightfield';
import { cel, env, haze, noise } from './env';
import { ART } from './art';
import { LOOK, lit, rough3, sunHigh } from './real';
import { N } from './tsl';
import { code, far, farMaterial, farQuad, KINDS, treeMaterial } from './woods';
const { attribute, positionGeometry, vec3, float, sin, cos, fract, mix, smoothstep, abs, vec2, normalize, positionWorld, cameraPosition, varying, clamp, screenCoordinate, floor, step, max, Discard, If, Fn } = N;

/** Layered conifer. `snow` attribute marks upward surfaces, `tier` drives wind and tone. */
function conifer(tiers: number, seg: number, trunk: boolean, seed: number, squat = 0): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], s: number[] = [], ix: number[] = []; let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, y0 = 0.1 + f * 0.83, top = Math.min(1, y0 + 2.3 / tiers * (1 - f * 0.35) + 0.035), rad = (0.225 + squat * 0.12) * Math.pow(1 - f, 0.85) + 0.022, droop = 0.05 * (1 - f) + 0.012, base = p.length / 3, off = rnd() * 6.28;
    p.push(0, top, 0); n.push(0, 1, 0); s.push(0.9);
    for (let k = 0; k < seg * 2; k++) { const a = off + k / (seg * 2) * Math.PI * 2, tip = k % 2 === 0, q = rad * (tip ? 0.8 + rnd() * 0.26 : 0.66), y = y0 - (tip ? droop * (0.8 + rnd() * 0.5) : -droop * 0.45); p.push(Math.cos(a) * q, y, Math.sin(a) * q); n.push(Math.cos(a) * 0.86, 0.5, Math.sin(a) * 0.86); s.push(tip ? rnd() * 0.34 : 0.28 + rnd() * 0.42); }
    for (let k = 0; k < seg * 2; k++) ix.push(base, base + 1 + (k + 1) % (seg * 2), base + 1 + k);
    if (tiers > 4) { const c = p.length / 3; p.push(0, y0 + droop, 0); n.push(0, -1, 0); s.push(-0.4); for (let k = 0; k < seg * 2; k++) ix.push(c, base + 1 + k, base + 1 + (k + 1) % (seg * 2)); }
  }
  if (trunk) { const b = p.length / 3; for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; for (const y of [-0.06, 0.2]) { p.push(Math.cos(a) * 0.022, y, Math.sin(a) * 0.022); n.push(Math.cos(a), 0, Math.sin(a)); s.push(-1); } } for (let k = 0; k < 6; k++) { const a = b + k * 2, c = b + (k + 1) % 6 * 2; ix.push(a, a + 1, c, c, a + 1, c + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('snow', new THREE.Float32BufferAttribute(s, 1)); g.setIndex(ix); return g;
}
/** Bare winter aspen: a slim pale trunk and fine rising branches. `snow`: -1 trunk, 0 to 1 how far out along a branch. `seg` sides on the trunk, `n` branches, `twigs` on each. */
function aspen(seg: number, n: number, twigs: number, fat: number, seed: number): THREE.BufferGeometry {
  const p: number[] = [], nn: number[] = [], s: number[] = [], ix: number[] = []; let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, UP = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const stick = (from: THREE.Vector3, to: THREE.Vector3, r0: number, r1: number, k: number, s0: number, s1: number) => {
    v.copy(to).sub(from).normalize(); a.crossVectors(v, Math.abs(v.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : UP).normalize(); b.crossVectors(v, a); const o = p.length / 3;
    for (let i = 0; i < k; i++) { const t = i / k * Math.PI * 2, x = Math.cos(t), y = Math.sin(t), d = [a.x * x + b.x * y, a.y * x + b.y * y, a.z * x + b.z * y]; p.push(from.x + d[0] * r0, from.y + d[1] * r0, from.z + d[2] * r0, to.x + d[0] * r1, to.y + d[1] * r1, to.z + d[2] * r1); nn.push(...d, ...d); s.push(s0, s1); }
    for (let i = 0; i < k; i++) { const j = (i + 1) % k; ix.push(o + i * 2, o + i * 2 + 1, o + j * 2, o + j * 2, o + i * 2 + 1, o + j * 2 + 1); }
  };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), bend = [V(0, -0.05, 0), V(0.008, 0.35, 0.004), V(-0.006, 0.68, 0.008), V(0.004, 1, 0)], on = (y: number) => { const i = y < 0.35 ? 0 : y < 0.68 ? 1 : 2; return bend[i].clone().lerp(bend[i + 1], (y - bend[i].y) / (bend[i + 1].y - bend[i].y)); };
  for (let i = 0; i < 3; i++) stick(bend[i], bend[i + 1], 0.0175 * fat * (1 - i * 0.28), 0.0175 * fat * (0.72 - i * 0.28) + 0.0015, seg, -1, -1);
  for (let i = 0; i < n; i++) {
    const y = 0.38 + 0.56 * (i + rnd() * 0.8) / n, t = i * 2.4 + rnd() * 0.7, len = (0.2 + rnd() * 0.07) * Math.pow(1.12 - y, 0.55), from = on(y), to = from.clone().add(V(Math.cos(t) * len * 0.72, len * (0.62 + rnd() * 0.3), Math.sin(t) * len * 0.72)); stick(from, to, 0.0055 * fat, 0.0016 * fat, 3, 0.15, 1);
    for (let k = 0; k < twigs; k++) { const f = 0.35 + 0.55 * (k + rnd() * 0.6) / twigs, q = from.clone().lerp(to, f), u = t + (k % 2 ? 1 : -1) * (0.7 + rnd() * 0.5), l = len * (0.42 - f * 0.18); stick(q, q.clone().add(V(Math.cos(u) * l * 0.7, l * 0.8, Math.sin(u) * l * 0.7)), 0.0021 * fat, 0.0008 * fat, 3, 0.6, 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); g.setAttribute('snow', new THREE.Float32BufferAttribute(s, 1)); g.setIndex(ix); return g;
}
/** The mapped trees, plus knee to head high saplings here and there beside the runs. Only for show: riders never touch them. */
function withYoung(a: MountainAssets): { count: number; x: ArrayLike<number>; z: ArrayLike<number>; h: ArrayLike<number>; kind: ArrayLike<number> } {
  const t = a.trees, P: number[][] = []; let s = 9001; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, open = (x: number, z: number) => { for (const c of a.json.courses) for (const q of c.line) if (Math.abs(q[0] - x) < q[3] + 5 && Math.abs(q[2] - z) < q[3] + 5 && Math.hypot(q[0] - x, q[2] - z) < q[3] + 5) return false; return true; };
  for (const c of a.json.courses) for (let i = 4; i < c.line.length - 8; i += 2) { const p = c.line[i], q = c.line[i + 1], yaw = Math.atan2(q[0] - p[0], q[2] - p[2]), side = rnd() < 0.5 ? -1 : 1, w = p[3] + 6 + rnd() * 16; let around = 0; const x = p[0] + Math.cos(yaw) * side * w, z = p[2] - Math.sin(yaw) * side * w; t.near(x, z, LOOK.real ? 70 : 22, () => { around++; }); if (!around || rnd() > 0.75 || P.length > 3900) continue; for (let k = 0, n = 1 + rnd() * 2.6; k < n; k++) { const u = x + (rnd() - 0.5) * 5, v = z + (rnd() - 0.5) * 5; if (open(u, v)) P.push([u, v, 0.7 + rnd() * rnd() * 2.2]); } }
  const n = t.count + P.length, x = new Float32Array(n), z = new Float32Array(n), h = new Float32Array(n), kind = new Uint8Array(n); x.set(t.x); z.set(t.z); h.set(t.h); kind.set(t.kind); P.forEach((p, i) => { x[t.count + i] = p[0]; z[t.count + i] = p[1]; h[t.count + i] = p[2]; }); return { count: n, x, z, h, kind };
}
interface Cell { x: number; z: number; y0: number; y1: number; start: number; count: number }
export class Forest {
  readonly group = new THREE.Group(); protected cells: Cell[] = []; protected packed: Float32Array; protected cell = 64;
  private lods: { geo: THREE.InstancedBufferGeometry; attr: THREE.InstancedBufferAttribute; max: number; n: number; mesh: THREE.Mesh }[] = [];
  private fr = new THREE.Frustum(); private m = new THREE.Matrix4(); private box = new THREE.Box3();
  /** Realistic trees: near and middle models for each kind, then one set of far pictures. */ protected real = !!far; private woods: { near: Forest['lods']; mid: Forest['lods']; far: Forest['lods'][0]; r0: any; r1: any } | null = null;
  private farR = N.uniform(2100); ranges = [75, 330, 2100];
  constructor(a: Pick<MountainAssets, 'trees' | 'field'>, sunBaked: any, shadowNode: any, room = a.trees.count + 4000, private bare = false) {
    const t = this.real && !bare && (a as Partial<MountainAssets>).json ? withYoung(a as MountainAssets) : a.trees, size = 64, map = new Map<number, number[]>();
    for (let i = 0; i < t.count; i++) { if ((t.kind[i] === 2) !== bare) continue; const k = Math.floor(t.x[i] / size) * 4096 + Math.floor(t.z[i] / size); const c = map.get(k); if (c) c.push(i); else map.set(k, [i]); }
    this.packed = new Float32Array(t.count * 4); let o = 0;
    for (const [k, l] of map) { const start = o, cx = Math.floor((k + 2048) / 4096), cz = k - cx * 4096; let y0 = 1e9, y1 = -1e9; for (const i of l) { const y = a.field.base(t.x[i], t.z[i]) + a.field.liftAt(t.x[i], t.z[i]); this.packed.set([t.x[i], y, t.z[i], this.real ? code(t.h[i], t.kind[i], t.x[i], y, t.z[i]) : t.kind[i] === 1 ? -t.h[i] : t.h[i]], o * 4); y0 = Math.min(y0, y); y1 = Math.max(y1, y + t.h[i]); o++; } this.cells.push({ x: cx * size, z: cz * size, y0: y0 - 1, y1, start, count: l.length }); }
    if (this.real) { this.grow(room, shadowNode); return; }
    const defs: [THREE.BufferGeometry, number][] = bare ? [[aspen(7, 26, 4, 1, 7), 5000], [aspen(4, 16, 1, 1.5, 11), 20000], [aspen(3, 7, 0, 3.2, 5), room]] : [[conifer(17, 13, true, 7), 9000], [conifer(10, 8, true, 11), 30000], [conifer(4, 4, false, 5), room]];
    defs.forEach(([src, mx], l) => {
      const g = new THREE.InstancedBufferGeometry(); g.index = src.index; for (const k of ['position', 'normal', 'snow']) g.setAttribute(k, src.getAttribute(k)); const cap = Math.min(mx, room), at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('tree', at); g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, this.material(l, sunBaked, shadowNode)); mesh.frustumCulled = false; mesh.castShadow = l < 2; this.group.add(mesh); this.lods.push({ geo: g, attr: at, max: cap, n: 0, mesh });
    });
  }
  private grow(room: number, shadowNode: any) {
    const r1 = N.uniform(LOOK.small ? Math.min(75, this.ranges[1]) : LOOK.real ? 320 : 210), r0 = N.uniform(LOOK.small ? r1.value : LOOK.real ? 60 : 45), key = (T: any) => this.key(T), near = treeMaterial(shadowNode, key, r0, LOOK.small ? r1 : r0, true), mid = treeMaterial(shadowNode, key, r0, r1, false), out = farMaterial(key, r1, this.farR);
    const make = (src: THREE.BufferGeometry, mat: THREE.Material, cap: number, shadow: boolean) => { const g = new THREE.InstancedBufferGeometry(); g.index = src.index; for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.getAttribute(k)); const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('tree', at); g.instanceCount = 0; const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.castShadow = shadow; this.group.add(mesh); const l = { geo: g, attr: at, max: cap, n: 0, mesh }; this.lods.push(l); return l; };
    const use = KINDS.map((_, i) => this.bare ? i === 5 : i < 5); this.woods = { r0, r1, near: KINDS.map((k, i) => make(ART[k].lods[0], near, use[i] ? Math.min(1200, room) : 1, true)), mid: KINDS.map((k, i) => make(ART[k].lods[LOOK.small ? 0 : 1], mid, use[i] && !LOOK.small ? Math.min(9000, room) : 1, true)), far: make(farQuad(), out, room, false) };
  }
  /** Fixed point a tree's random look hangs on. */
  protected key(T: any): any { return T.xz; }
  private material(lod: number, sunBaked: any, shadowNode: any) {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), T = attribute('tree', 'vec4'), K = this.key(T), g = positionGeometry, h = abs(T.w), rnd = fract(sin(K.x.mul(12.9898).add(K.y.mul(78.233))).mul(43758.547)), r2 = fract(rnd.mul(97.13)), a = rnd.mul(6.283), ca = cos(a), sa = sin(a);
    const small = step(T.w, 0), wide = mix(float(0.92).add(r2.mul(0.32)), 1.75, small).mul(h), rot = (v: any) => vec3(v.x.mul(ca).sub(v.z.mul(sa)), v.y, v.x.mul(sa).add(v.z.mul(ca)));
    const sway = sin(env.time.mul(1.4).add(K.x.mul(0.13)).add(K.y.mul(0.09))).mul(g.y.mul(g.y)).mul(h).mul(0.012).mul(env.wind.add(0.3)), lp = rot(g);
    const grow = lod === 2 ? smoothstep(this.farR, this.farR.mul(0.78), T.xz.sub(cameraPosition.xz).length()) : lod === 0 ? max(step(env.rider.sub(cameraPosition).length(), 40), smoothstep(8, 15, T.xz.sub(cameraPosition.xz).length())) : float(1); // in menus, where the rider is far off, trees shrink out of the camera's way
    const slim = lod === 0 ? grow : float(1);
    m.positionNode = vec3(T.x.add(lp.x.mul(wide).mul(slim)).add(sway), T.y.add(lp.y.mul(h).mul(grow)).sub(0.15), T.z.add(lp.z.mul(wide).mul(slim)).add(sway.mul(0.5)));
    const nn = varying(rot(attribute('normal', 'vec3'))), sn = varying(attribute('snow', 'float')), ty = varying(g.y), rr = varying(rnd);
    m.colorNode = Fn(() => {
      const p = positionWorld, d = p.sub(cameraPosition).length();
      if (lod === 0) { const toR = p.sub(cameraPosition), rd = env.rider.sub(cameraPosition).length(); const dither = fract(sin(floor(screenCoordinate.x).mul(12.9898).add(floor(screenCoordinate.y).mul(78.233))).mul(43758.5)); const fade = smoothstep(rd.sub(1), rd.mul(0.45), toR.length()); If(fade.mul(1.02).mul(step(rd, 40)).greaterThan(dither), () => { Discard(); }); }
      const vis = lod === 2 ? sunBaked(p.add(vec3(0, 0, 0)), false) : mix(sunBaked(p, false), shadowNode.mul(sunBaked(p, false)), smoothstep(95, 70, p.sub(env.rider).length()));
      if (this.bare) {
        const out = clamp(sn, 0, 1), scar = step(0.8, fract(sin(floor(ty.mul(46)).add(rr.mul(90)).mul(12.9)).mul(4375.5))).mul(step(sn, -0.5)), pale = mix(vec3(0.74, 0.72, 0.62), vec3(0.88, 0.87, 0.78), rr), twig = mix(vec3(0.42, 0.33, 0.28), vec3(0.54, 0.42, 0.33), rr);
        const wood = mix(mix(pale, twig, smoothstep(0.05, 0.6, out)), vec3(0.09, 0.08, 0.09), scar.mul(0.85)), dust = smoothstep(0.35, 0.9, normalize(nn).y).mul(step(-0.5, sn)).mul(0.75), base = mix(wood, vec3(0.1, 0.09, 0.1), smoothstep(0.09, 0.0, ty).mul(0.55));
        if (LOOK.real) return haze(lit(p, { albedo: mix(base.mul(0.8), vec3(0.9, 0.93, 0.97), dust), n: normalize(nn), rough: 0.8, vis: lod === 2 ? sunHigh(p) : vis, ao: smoothstep(0, 0.25, ty).mul(0.4).add(0.6) }), p);
        return haze(cel(mix(base, vec3(0.93, 0.95, 1), dust), normalize(nn), vis, 0.05, 0.12), p);
      }
      const deep = mix(vec3(0.018, 0.075, 0.085), vec3(0.035, 0.125, 0.085), rr), tip = mix(vec3(0.07, 0.21, 0.13), vec3(0.13, 0.25, 0.1), rr), leaf = mix(deep, tip, smoothstep(-0.2, 0.9, ty).mul(0.6).add(smoothstep(0.35, 0.05, sn).mul(0.4)));
      const bark = vec3(0.15, 0.09, 0.075), alb = mix(leaf, bark, step(sn, -0.7)), cap = smoothstep(lod === 2 ? 0.6 : 0.5, lod === 2 ? 0.86 : 0.62, sn.add(rr.sub(0.5).mul(0.24)).add(small.mul(0.06)));
      if (LOOK.real) {
        // Needles are dark and a little see-through; snow lies on them in lumps. The heart of the tree is shaded by its own branches
        const b = rough3(p, normalize(nn), lod === 0 ? 1.7 : 0.6, lod === 0 ? 1.5 : 0.9), fine = lod === 0 ? noise(vec2(p.x.add(p.z).mul(2.3), p.y.mul(3.1))).z : float(0.5), sc = smoothstep(0.34, 0.5, sn.add(rr.sub(0.5).mul(0.2)).add(b.m.z.sub(0.5).mul(1.1)).add(fine.sub(0.5).mul(0.5)));
        const leafC = alb.mul(fine.mul(0.9).add(0.45)).mul(vec3(1.15, 1.12, 0.85)), inner = smoothstep(-0.35, 0.3, sn).mul(0.6).add(0.4), full = lod === 2 ? sunHigh(p) : vis.mul(sunHigh(p).max(0.3));
        return haze(lit(p, { albedo: mix(leafC, vec3(0.88, 0.92, 0.97), sc), n: b.n, rough: mix(float(0.62), 0.75, sc), vis: full, ao: inner.mul(smoothstep(0, 0.3, ty).mul(0.35).add(0.65)), thin: float(1).sub(sc).mul(0.5) }), p);
      }
      const c = cel(mix(alb, vec3(0.93, 0.95, 1), cap), normalize(nn), vis, lod === 0 ? 0.05 : 0.16, 0.07); const under = smoothstep(-0.35, 0.05, sn).mul(0.45).add(0.55);
      return haze(c.mul(under), p);
    })();
    return m;
  }
  /** Behind the loading screen: gives every empty level of detail one tree, so its shader is compiled before a rider first needs it. */
  warm() { for (const l of this.lods) if (!l.n && this.packed.length) { (l.attr.array as Float32Array).set(this.packed.subarray(0, 4), 0); l.geo.instanceCount = 1; l.mesh.visible = true; l.attr.needsUpdate = true; } }
  update(cam: THREE.PerspectiveCamera) {
    this.farR.value = this.ranges[2];
    this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.fr.setFromProjectionMatrix(this.m, cam.coordinateSystem);
    const W = this.woods, R0 = W ? W.r0.value : 0, R1 = W ? W.r1.value : 0, one = (l: Forest['lods'][0], i: number) => { if (l.n < l.max) { const k = i * 4, q = l.n++ * 4, a = l.attr.array; a[q] = this.packed[k]; a[q + 1] = this.packed[k + 1]; a[q + 2] = this.packed[k + 2]; a[q + 3] = this.packed[k + 3]; } };
    const sd = env.sunDir.value as THREE.Vector3, reach = Math.min(90, 20 / Math.max(0.05, sd.y)), sx = -sd.x * reach, sz = -sd.z * reach;
    for (const l of this.lods) l.n = 0; const px = cam.position.x, pz = cam.position.z, S = this.cell;
    for (const c of this.cells) {
      const dx = Math.max(c.x - px, 0, px - c.x - S), dz = Math.max(c.z - pz, 0, pz - c.z - S), d = Math.hypot(dx, dz); if (d > this.ranges[2]) continue;
      if (d > 60) { this.box.min.set(c.x - 4, c.y0, c.z - 4); this.box.max.set(c.x + S + 4, c.y1, c.z + S + 4); if (d < 170) { /* a tree just out of view still throws its shadow into it */ this.box.min.x += Math.min(0, sx); this.box.max.x += Math.max(0, sx); this.box.min.z += Math.min(0, sz); this.box.max.z += Math.max(0, sz); this.box.min.y -= 12; } if (!this.fr.intersectsBox(this.box)) continue; }
      if (W) { if (d < R1) for (let i = c.start; i < c.start + c.count; i++) { const q = Math.hypot(this.packed[i * 4] - px, this.packed[i * 4 + 2] - pz), s = Math.min(5, Math.abs(this.packed[i * 4 + 3]) / 64 | 0); if (q < R0) one(W.near[s], i); if (q > R0 - 8 && q < R1 && !LOOK.small) one(W.mid[s], i); if (q > R1 - 25) one(W.far, i); } else { const l = W.far, n = Math.min(c.count, l.max - l.n); (l.attr.array as Float32Array).set(this.packed.subarray(c.start * 4, (c.start + n) * 4), l.n * 4); l.n += n; } continue; }
      if (d < this.ranges[0]) { // split near cells per tree so the switch is hard to spot
        for (let i = c.start; i < c.start + c.count; i++) { const l = this.lods[Math.hypot(this.packed[i * 4] - px, this.packed[i * 4 + 2] - pz) < this.ranges[0] ? 0 : 1]; if (l.n < l.max) { const k = i * 4, q = l.n * 4, a = l.attr.array; a[q] = this.packed[k]; a[q + 1] = this.packed[k + 1]; a[q + 2] = this.packed[k + 2]; a[q + 3] = this.packed[k + 3]; l.n++; } }
      } else { const l = this.lods[d < this.ranges[1] ? 1 : 2], n = Math.min(c.count, l.max - l.n); (l.attr.array as Float32Array).set(this.packed.subarray(c.start * 4, (c.start + n) * 4), l.n * 4); l.n += n; }
    }
    for (const l of this.lods) { l.geo.instanceCount = l.n; l.mesh.visible = l.n > 0; l.attr.clearUpdateRanges(); l.attr.addUpdateRange(0, l.n * 4); l.attr.needsUpdate = true; }
    if (W) { const sum = (a: Forest['lods']) => a.reduce((s, l) => s + l.n, 0); return [sum(W.near), sum(W.mid), W.far.n]; }
    return this.lods.map(l => l.n);
  }
}
