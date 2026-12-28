import * as THREE from 'three/webgpu';
import type { Heightfield } from '../core/heightfield';
import type { Rider } from '../game/rider';
import { env, haze, noise } from './env';
import { Grooves } from './grooves';
import { LOOK, looseBlend, skyLight, sunLight } from './real';
import { N } from './tsl';
const { min, attribute, positionGeometry, vec2, vec3, vec4, float, varying, smoothstep, mix, dot, normalize, cameraPosition, uniform, step, abs, fract, sin, positionWorld, length, max, pow, cross } = N;

/** Snow spray: soft cel-lit puffs plus glinting crystals. CPU simulated, drawn in one instanced call. */
export class Powder {
  readonly mesh: THREE.Mesh; private n: number; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private vel: Float32Array; private life: Float32Array; private max: Float32Array; private size: Float32Array; private head = 0; private geo: THREE.InstancedBufferGeometry; private camR = uniform(new THREE.Vector3()); private camU = uniform(new THREE.Vector3()); vis = uniform(1);
  constructor(n: number, readonly field: Heightfield) {
    this.n = n; this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n).fill(1); this.size = new Float32Array(n);
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('ps', this.a); g.setAttribute('pd', this.b); g.instanceCount = n;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), ps = attribute('ps', 'vec4'), pd = attribute('pd', 'vec4'), q = positionGeometry.xy, uv = varying(q), dd = varying(pd);
    const far = ps.xyz.sub(cameraPosition).length(), size = mix(min(ps.w, far.mul(0.065)), ps.w, pd.w.min(1)); /* no puff grows past a few percent of the picture */ m.positionNode = ps.xyz.add(this.camR.mul(q.x.mul(size))).add(this.camU.mul(q.y.mul(size)));
    const nz = noise(uv.mul(0.11).add(dd.y)), rag = noise(uv.mul(0.31).add(dd.y.mul(1.7))), r = length(uv).add(nz.z.sub(0.5).mul(0.9)).add(rag.z.sub(0.5).mul(0.75)), puff = smoothstep(0.98, 0.3, r).mul(smoothstep(1.0, 0.5, length(uv))), cry = smoothstep(1, 0.2, length(uv));
    const nl = this.camR.mul(uv.x).add(this.camU.mul(uv.y)).add(normalize(cameraPosition.sub(positionWorld)).mul(0.5)), l = dot(normalize(nl), env.sunDir).add(nz.y.sub(0.5).mul(0.8)), back = pow(max(dot(normalize(positionWorld.sub(cameraPosition)), env.sunDir), 0), 4);
    const soft = LOOK.real ? smoothstep(1, 0.05, r).mul(smoothstep(1, 0.35, length(uv))).mul(0.8) : puff, lit = smoothstep(-0.2, 0.05, l).mul(0.6).add(smoothstep(0.3, 0.42, l).mul(0.4)).mul(this.vis), c = LOOK.real ? sunLight().mul(smoothstep(-0.9, 0.9, l).mul(0.35).add(0.52).add(back.mul(0.9))).mul(this.vis).add(skyLight(vec3(0, 1, 0)).mul(0.72)) : mix(mix(env.bounce, vec3(1), 0.32), mix(vec3(1), env.sun, 0.6).mul(1.0), lit).add(env.sun.mul(back).mul(this.vis).mul(0.3));
    // Kinds: 0 puff, 1 ice crystal, 2 hot spark, 3 wood chip
    const cr = dd.w.min(1), bit = mix(env.sun.mul(2.2), vec3(3.2, 1.35, 0.3).mul(dd.x.mul(0.8).add(0.5)), step(1.5, dd.w)); m.colorNode = haze(mix(c, mix(bit, vec3(0.42, 0.22, 0.1).mul(env.bounce.add(env.sun.mul(this.vis).mul(0.8))), step(2.5, dd.w)), cr)); m.opacityNode = mix(soft.mul(smoothstep(0, 0.7, dd.x)).mul(0.68), mix(cry.mul(dd.x), smoothstep(1, 0.8, length(uv)), step(2.5, dd.w)), cr).mul(smoothstep(mix(float(2), float(1.2), cr), mix(float(5), float(4.2), cr), positionWorld.sub(cameraPosition).length())); looseBlend(m); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, kind: boolean | 2 | 3 = false) { const i = this.head; this.head = (this.head + 1) % this.n; this.a.array.set([x, y, z, size], i * 4); this.b.array.set([0, Math.random() * 9, 0, Number(kind)], i * 4); this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz; this.life[i] = life; this.max[i] = life; this.size[i] = size; }
  update(dt: number, cam: THREE.Camera) {
    const e = cam.matrixWorld.elements; this.camR.value.set(e[0], e[1], e[2]); this.camU.value.set(e[4], e[5], e[6]); const a = this.a.array as Float32Array, b = this.b.array as Float32Array, v = this.vel, w = env.wind.value;
    for (let i = 0; i < this.n; i++) { if (this.life[i] <= 0) { if (a[i * 4 + 3]) { a[i * 4 + 3] = 0; b[i * 4] = 0; } continue; } this.life[i] -= dt; const k = i * 3, q = i * 4, cr = b[q + 3] > 0.5, dr = Math.exp(-(cr ? 0.7 : 2.3) * dt); v[k] = v[k] * dr + w * 1.3 * dt; v[k + 1] = v[k + 1] * dr - (cr ? 7.5 : 2.6) * dt; v[k + 2] = v[k + 2] * dr + w * 0.8 * dt; a[q] += v[k] * dt; a[q + 1] += v[k + 1] * dt; a[q + 2] += v[k + 2] * dt; const t = 1 - this.life[i] / this.max[i]; a[q + 3] = cr ? this.size[i] : this.size[i] * (0.4 + t * 1.05); b[q] = cr ? Math.min(1, (1 - t) * 3) : 1 - t; if ((i & 3) === 0 && v[k + 1] < 0) { const h = this.field.height(a[q], a[q + 2]); if (a[q + 1] < h + 0.03) { a[q + 1] = h + 0.03; v[k + 1] = 0; } } }
    this.a.needsUpdate = this.b.needsUpdate = true;
  }
  clear() { this.life.fill(0); }
  /** The world moved: so does everything in the air. */
  shift(s: { dx: number; dy: number; dz: number }) { const a = this.a.array as Float32Array; for (let i = 0; i < a.length; i += 4) { a[i] += s.dx; a[i + 1] += s.dy; a[i + 2] += s.dz; } this.a.needsUpdate = true; }
}
/** Carved grooves that stay on the mountain for about a kilometre behind you. */
export class Track {
  readonly mesh: THREE.Mesh; private pos: THREE.BufferAttribute; private dat: THREE.BufferAttribute; private head = 0; private last = new THREE.Vector3(0, -1e5, 0); private on = false; private readonly C = 5; private dirX = 0; private dirZ = 1;
  constructor(readonly n: number, readonly width: number, readonly field: Heightfield, sunAt: any) {
    const g = new THREE.BufferGeometry(), C = this.C, ix: number[] = []; this.pos = new THREE.BufferAttribute(new Float32Array(n * C * 3), 3); this.dat = new THREE.BufferAttribute(new Float32Array(n * C * 4), 4); this.pos.setUsage(THREE.DynamicDrawUsage); this.dat.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('tr', this.dat);
    for (let i = 0; i < n; i++) for (let c = 0; c < C - 1; c++) { const a = i * C + c, b = ((i + 1) % n) * C + c; ix.push(a, b, a + 1, a + 1, b, b + 1); } g.setIndex(ix);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), t = varying(attribute('tr', 'vec4')), u = t.x, k = t.y, p = positionWorld, d = p.sub(cameraPosition).length();
    const right = normalize(vec2(t.z, t.w)), sl0 = dot(right, normalize(env.sunDir.xz)), sl = sl0.add(float(1).sub(abs(sl0)).mul(0.4)), groove = smoothstep(0.86, 0.5, abs(u)), wall = u.mul(sl), lit = smoothstep(-0.05, 0.25, wall).mul(sunAt(p)), dark = smoothstep(0.1, -0.35, wall), berm = smoothstep(0.55, 0.78, abs(u)).mul(smoothstep(1, 0.82, abs(u)));
    const c = mix(env.shade.mul(mix(0.92, 0.7, dark)), env.sun.mul(env.sunPower).mul(1.05), lit.mul(0.72).add(berm.mul(0.4).mul(sunAt(p)))); m.colorNode = haze(c, p); m.opacityNode = max(groove.mul(0.47), berm.mul(0.5)).mul(k).mul(smoothstep(420, 120, d)); if (Grooves.now) m.opacityNode = (m.opacityNode as any).mul(smoothstep(19, 23, length(p.xz.sub(env.rider.xz)))); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  private write(x: number, z: number, rx: number, rz: number, a: number, w: number, up = 0.03) { const C = this.C; for (let c = 0; c < C; c++) { const u = c / (C - 1) * 2 - 1, px = x + rx * u * w, pz = z + rz * u * w, i = this.head * C + c; this.pos.setXYZ(i, px, this.field.height(px, pz) + up, pz); this.dat.setXYZW(i, u, a, rx, rz); } this.mark(); }
  private mark() { this.pos.addUpdateRange(this.head * this.C * 3, this.C * 3); this.dat.addUpdateRange(this.head * this.C * 4, this.C * 4); this.pos.needsUpdate = this.dat.needsUpdate = true; }
  push(p: THREE.Vector3, contact: boolean, depth: number, wide = 1) {
    if (!contact) { if (this.on) { this.next(); this.write(this.last.x, this.last.z, this.dirZ, -this.dirX, 0, this.width); this.on = false; } return; }
    const dx = p.x - this.last.x, dz = p.z - this.last.z, d = Math.hypot(dx, dz); if (this.on && d < 0.32) return; if (this.on && d > 6) this.on = false; const l = d || 1; if (d < 6 && d > 0.01) { this.dirX = dx / l; this.dirZ = dz / l; }
    const w = this.width * wide; if (Grooves.now) { const s = Math.max(0, (depth - 0.55) / 0.45), near = this.on; Grooves.now.stamp(near ? this.last.x : p.x, near ? this.last.z : p.z, p.x, p.z, Math.max(0.045, w * 0.8), 0.022 + s * 0.1, (0.012 + s * 0.05) * (0.6 + Math.random() * 0.5) * Math.min(1.6, 0.6 + wide * 0.35)); } this.next(); if (!this.on) { this.write(p.x, p.z, this.dirZ, -this.dirX, 0, w); this.next(); this.on = true; } this.write(p.x, p.z, this.dirZ, -this.dirX, depth, w); this.last.copy(p); const h = this.head; this.next(); this.write(p.x, p.z, this.dirZ, -this.dirX, 0, w); this.next(); this.write(p.x, p.z, this.dirZ, -this.dirX, 0, w); this.head = h;
  }
  shift(s: { dx: number; dy: number; dz: number }) { const a = this.pos.array as Float32Array; for (let i = 0; i < a.length; i += 3) { a[i] += s.dx; a[i + 1] += s.dy; a[i + 2] += s.dz; } this.last.x += s.dx; this.last.y += s.dy; this.last.z += s.dz; this.pos.clearUpdateRanges(); this.pos.needsUpdate = true; }
  private next() { this.head = (this.head + 1) % this.n; }
  clear() { (this.dat.array as Float32Array).fill(0); this.dat.clearUpdateRanges(); this.pos.clearUpdateRanges(); this.dat.needsUpdate = true; this.on = false; this.last.set(0, -1e5, 0); }
}
/** Flakes that wrap around the camera, so the near layer streaks past while the far layer drifts. */
export function buildFlakes(n: number) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = Math.random(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
  const R = uniform(new THREE.Vector3()), U = uniform(new THREE.Vector3()), V = uniform(new THREE.Vector3()), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), sd = attribute('seed', 'vec4'), B = 34, t = env.time, q = positionGeometry.xy;
  const base = sd.xyz.mul(B).add(vec3(t.mul(env.wind.mul(5).add(0.6)), t.mul(sd.w.mul(0.8).add(1.1)).negate(), t.mul(env.wind.mul(3)))).add(sin(t.mul(1.3).add(sd.w.mul(40))).mul(0.4)), rel = fract(base.sub(cameraPosition.add(vec3(0, env.sky.y.mul(-0.2), env.sky.y))).div(B)).sub(0.5).mul(B), c = cameraPosition.add(rel), dist = length(rel);
  const vd = V.sub(vec3(env.wind.mul(5), -1.4, env.wind.mul(3))), sx = dot(vd, R), sy = dot(vd, U), sl = max(length(vec2(sx, sy)), 0.001), ax = vec2(sx, sy).div(sl), str = sl.mul(0.0085).add(1).mul(1), size = sd.w.mul(0.014).add(0.013), long = size.mul(sl.mul(0.32).add(1)); const along = R.mul(ax.x).add(U.mul(ax.y)), side = R.mul(ax.y.negate()).add(U.mul(ax.x)); void str;
  m.positionNode = c.add(along.mul(q.x.mul(long))).add(side.mul(q.y.mul(size))); const uv = varying(q), dv = varying(dist), amt = varying(step(sd.w.mul(0.86), env.snowfall.mul(0.9).add(0.1)));
  m.colorNode = mix(env.bounce, env.sun.mul(1.25), 0.65); m.opacityNode = smoothstep(1, 0.1, length(uv)).mul(smoothstep(0.7, 2.6, dv)).mul(smoothstep(17, 11, dv)).mul(0.75).mul(amt); looseBlend(m); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 22;
  return { mesh, update(cam: THREE.Camera, v: THREE.Vector3) { const e = cam.matrixWorld.elements; R.value.set(e[0], e[1], e[2]); U.value.set(e[4], e[5], e[6]); V.value.copy(v); } };
}
/** Drives spray and tracks from what the rider is doing. */
export class RideEffects {
  tracks: Track[] = []; private acc = 0; private acc2 = 0;
  constructor(readonly powder: Powder, field: Heightfield, readonly board: boolean, sunAt: any, trackLen: number) { this.tracks = board ? [new Track(trackLen, 0.2, field, sunAt)] : [new Track(trackLen, 0.075, field, sunAt), new Track(trackLen, 0.075, field, sunAt)]; }
  /** Snow kicked up by a landing, take-off or crash. `low` keeps it at knee height and behind the rider, so the line ahead stays visible. */
  burst(p: THREE.Vector3, r: Rider, power: number, low = false) { const n = Math.round(16 + power * (low ? 70 : 110)), carry = low ? 0.2 : 0.45, rise = low ? 0.4 : 1, life = low ? 0.55 : 1; for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = (1.5 + Math.random() * 4.5) * (0.5 + power); this.powder.emit(p.x + Math.cos(a) * 0.3, p.y + 0.1, p.z + Math.sin(a) * 0.3, r.vx * carry + Math.cos(a) * s, (1 + Math.random() * 3.6 * (0.4 + power)) * rise, r.vz * carry + Math.sin(a) * s, (0.12 + Math.random() * 0.34) * (low ? 0.7 : 1), (0.45 + Math.random() * 0.75) * life); if (i % 5 === 0) this.powder.emit(p.x, p.y + 0.1, p.z, r.vx * 0.5 + Math.cos(a) * s * 1.2, 2 + Math.random() * 5, r.vz * 0.5 + Math.sin(a) * s * 1.2, 0.018 + Math.random() * 0.02, 0.9, true); } if (r.mode !== 'air' && Grooves.now) for (let i = 0; i < 9; i++) { const v = Math.hypot(r.vx, r.vz) || 1, sx = -r.vz / v, sz = r.vx / v, o = (Math.random() - 0.5) * 0.8, back = Math.random() * 0.6, l = 1.2 + Math.random() * 2.2 * power, x = p.x + sx * o - r.vx / v * back, z = p.z + sz * o - r.vz / v * back; Grooves.now.stamp(x, z, x + r.vx / v * l, z + r.vz / v * l, 0.05 + Math.random() * 0.09, 0.02 + Math.random() * 0.05 * power, 0.008 + Math.random() * 0.014, 1); } }
  update(r: Rider, dt: number, fl: THREE.Vector3, fr: THREE.Vector3, p: THREE.Vector3) {
    const ground = r.mode === 'ground', deep = 0.55 + r.powder * 0.45; if (this.board) this.tracks[0].push(p, ground, deep, 0.45 + Math.min(1, r.slip * 2.2 + r.brake) * 1.6); else { const w = 0.8 + Math.min(1, r.slip * 1.6) * 1.9 + r.brake * 1.2; this.tracks[0].push(fl, ground, deep, w); this.tracks[1].push(fr, ground, deep, w); }
    if (r.mode === 'rail') return this.grind(r, dt, p); if (!ground && r.mode !== 'crash') return; const sp = r.speed, edge = Math.min(1, Math.abs(r.lean) * 0.75 + r.slip * 2.4 + r.brake * 1.1) * Math.min(1, sp / 12), rate = (edge * edge * 480 + (r.powder * 110 + 26) * Math.min(1, sp / 15) + (r.mode === 'crash' ? 130 : 0)) * (sp > 1.5 ? 1 : 0); this.acc += rate * dt;
    if (!this.board && ground && Math.abs(r.lean) > 0.25) p = r.lean > 0 ? fl : fr; /* the outside ski does the cutting */ const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw), rx = -fz, rz = fx, sd = r.brake > 0.5 ? (Math.random() < 0.5 ? -1 : 1) : -Math.sign(r.lean || 0.01);
    while (this.acc > 1) { this.acc--; const s = (1.5 + Math.random() * 4.2) * (0.35 + edge) * Math.min(1.6, sp / 15), back = (Math.random() - 0.65) * (this.board ? 1.3 : 1.5), side = sd * (0.12 + Math.random() * 0.25); const q = Math.random(), big = 0.05 + q * q * 0.16 + edge * 0.06; this.powder.emit(p.x + fx * back - rx * side * -1, p.y + 0.06, p.z + fz * back - rz * side * -1, r.vx * 0.62 + rx * sd * s + (Math.random() - 0.5), 0.6 + Math.random() * 2.6 * (0.35 + edge), r.vz * 0.62 + rz * sd * s + (Math.random() - 0.5), big, 0.3 + Math.random() * 0.6); }
    this.acc2 += edge * 120 * dt; while (this.acc2 > 1) { this.acc2--; this.powder.emit(p.x, p.y + 0.08, p.z, r.vx * 0.6 + rx * sd * (2 + Math.random() * 5), 1.5 + Math.random() * 3.6, r.vz * 0.6 + rz * sd * (2 + Math.random() * 5), 0.012 + Math.random() * 0.016, 0.8, true); }
  }
  /** Sparks off metal, plastic dust off boxes, bark and snow off logs. */
  private grind(r: Rider, dt: number, p: THREE.Vector3) {
    const kind = r.rail?.kind ?? 'rail', sp = Math.min(1, r.speed / 18), R = (k: number) => (Math.random() - 0.5) * k; this.acc += (kind === 'rail' ? 230 : 120) * sp * dt;
    while (this.acc > 1) { this.acc--; const x = p.x + R(0.35), z = p.z + R(0.35), q = Math.random();
      if (kind === 'rail') this.powder.emit(x, p.y + 0.02, z, r.vx * (0.25 + q * 0.4) + R(3.4), 0.6 + q * 3.2, r.vz * (0.25 + q * 0.4) + R(3.4), 0.012 + q * 0.016, 0.22 + Math.random() * 0.4, 2);
      else if (kind === 'log' && q < 0.5) this.powder.emit(x, p.y + 0.05, z, r.vx * 0.4 + R(3), 1 + q * 4, r.vz * 0.4 + R(3), 0.02 + q * 0.04, 0.6 + q, 3);
      else this.powder.emit(x, p.y + 0.03, z, r.vx * 0.35 + R(2.4), 0.4 + q * 1.4, r.vz * 0.35 + R(2.4), 0.05 + q * 0.1, 0.25 + q * 0.35); }
  }
  clear() { this.tracks.forEach(t => t.clear()); this.powder.clear(); }
}
void vec4; void cross; void float;
