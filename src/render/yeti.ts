// The yeti: loads the files written by tools/character/yeti.py and plays its baked clips.
// Space: metres, +y up, +z forward, +x the yeti's left, origin on the ground between the feet.
import * as THREE from 'three/webgpu';
import { cel, env, haze } from './env';
import { LOOK, worn } from './real';
import { N } from './tsl';
const { attribute, positionLocal, normalLocal, normalWorld, positionWorld, cameraPosition, modelWorldMatrix, modelWorldMatrixInverse, vec3, vec4, uniform, normalize, smoothstep, varying, max, min } = N;

export type YetiClip = 'run' | 'lunge' | 'gobble' | 'giveup';
/** Seconds inside each clip. grab: hands close on the rider; mouth: snack reaches the mouth; spit, stick: the ski leaves the mouth and lands; loop: where a clip repeats from. */
interface ClipInfo { n: number; dur: number; loop?: number; stride?: number; duty?: number; grab?: number; mouth?: number; gulp?: number; spit?: number; stick?: number; q: Int16Array; t: Int16Array }
export interface YetiAsset { geometry: THREE.BufferGeometry; ink: THREE.BufferGeometry; bones: { name: string; parent: number; head: [number, number, number] }[]; mouth: [number, number, number]; clips: Record<YetiClip, ClipInfo>; triangles: number }

/** Header length, JSON header, then plain arrays: see pack() in yeti.py. */
function unpack(buf: ArrayBuffer) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), kinds: Record<string, any> = { u1: Uint8Array, i1: Int8Array, u2: Uint16Array, i2: Int16Array };
  return { head, get: (k: string) => { const [at, count, kind] = head.data[k]; return new kinds[kind](buf, 4 + n + at, count); } };
}
/** Builds the asset from the two files. Separate from the fetch so tests can read them from disk. */
export function parseYeti(mesh: ArrayBuffer, motion: ArrayBuffer): YetiAsset {
  const m = unpack(mesh), c = unpack(motion), { verts, min: lo, size } = m.head, pos = new Float32Array(verts * 3), nor = new Float32Array(verts * 3), tint = new Float32Array(verts * 3), wt = new Float32Array(verts * 4), p = m.get('pos'), nn = m.get('nor'), col = m.get('col'), w = m.get('weight');
  for (let i = 0; i < verts * 3; i++) { const s = col[i] / 255; pos[i] = lo[i % 3] + p[i] / 65535 * size[i % 3]; nor[i] = nn[i] / 127; tint[i] = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; } for (let i = 0; i < verts * 4; i++) wt[i] = w[i] / 255;
  const g = new THREE.BufferGeometry(), ink = new THREE.BufferGeometry(), at = (a: any, k: number) => new THREE.BufferAttribute(a, k); g.setAttribute('position', at(pos, 3)); g.setAttribute('normal', at(nor, 3)); g.setAttribute('tint', at(tint, 3)); g.setAttribute('skinIndex', at(new Uint16Array(m.get('joint')), 4)); g.setAttribute('skinWeight', at(wt, 4)); g.setIndex(at(new Uint16Array(m.get('index')), 1));
  // Fur is shaded with softened normals; the outline needs the true ones to grow evenly around each lock
  for (const k of ['position', 'skinIndex', 'skinWeight']) ink.setAttribute(k, g.getAttribute(k)); ink.setIndex(g.index); ink.computeVertexNormals();
  const clips = c.head.clips; for (const k in clips) { clips[k].q = c.get(k + 'Q'); clips[k].t = c.get(k + 'T'); }
  return { geometry: g, ink, bones: c.head.bones, mouth: c.head.mouth, clips, triangles: m.head.tris };
}
export async function loadYeti(mobile: boolean): Promise<YetiAsset> {
  const get = async (f: string) => { const r = await fetch(`./models/${f}`, { signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(`fetch models/${f}: ${r.status}`); return r.arrayBuffer(); };
  const [m, c] = await Promise.all([get(`yeti${mobile ? '-low' : ''}.bin`), get('yeti-clips.bin')]); return parseYeti(m, c);
}

const QS = 1 / 32767, TS = 1 / 4096, TN = 10; // clip units; per frame: pelvis xyz, belly offset xyz, ski xyz, ski size
const mat = new THREE.Matrix4(), quat = new THREE.Quaternion(), quat2 = new THREE.Quaternion(), vec = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
export class YetiModel {
  readonly root = new THREE.Group(); private bones: THREE.Bone[] = []; private vis = uniform(1); private outlineW = uniform(0.018); private contactA = uniform(0);
  private q: Float32Array; private t = new Float32Array(TN); private q0: Float32Array; private t0 = new Float32Array(TN); private clip: YetiClip = 'run'; private clock = 0; private cycle = 0; private fade = 0; private fadeLen = 0;
  private offset: THREE.Vector3[]; private iHead: number; private iBelly: number; private iSki: number; private iHand: number; private mouthAt: THREE.Vector3;
  /** Strides per second the legs never exceed. Above maxCadence * stride (24 m/s) the feet slide a little instead of blurring. */
  maxCadence = 4.5;
  /** Hide the ski in `gobble`, for instance when the game shows its own gear. */
  showSki = true; private wide = 1;
  /** What is left over from the meal: a ski, or a snowboard in the rider's colours. */
  setGear(board: boolean) {
    const w = board ? 3.1 : 1; if (w === this.wide) return; this.wide = w; const g = this.asset.geometry, c = g.getAttribute('tint') as THREE.BufferAttribute, j = g.getAttribute('skinIndex'), k = g.getAttribute('skinWeight');
    for (let i = 0; i < c.count; i++) if (j.getX(i) === this.iSki && k.getX(i) > 0.5) c.setXYZ(i, c.getZ(i), c.getY(i), c.getX(i)); /* red and yellow trade places with blue and teal */ c.needsUpdate = true;
  }
  constructor(readonly asset: YetiAsset, shadowNode: any) {
    const { bones: B, geometry, ink } = asset, find = (n: string) => B.findIndex(b => b.name === n), rest = B.map(b => new THREE.Vector3(...b.head));
    this.iHead = find('head'); this.iBelly = find('belly'); this.iSki = find('ski'); this.iHand = find('handR'); this.offset = B.map((b, i) => b.parent < 0 ? new THREE.Vector3() : rest[i].clone().sub(rest[b.parent])); this.mouthAt = new THREE.Vector3(...asset.mouth).sub(rest[this.iHead]);
    this.q = new Float32Array(B.length * 4); this.q0 = new Float32Array(B.length * 4);
    for (let i = 0; i < B.length; i++) { const b = new THREE.Bone(); b.name = B[i].name; b.matrixAutoUpdate = false; this.bones.push(b); this.root.add(b); }
    const skel = new THREE.Skeleton(this.bones, rest.map(r => new THREE.Matrix4().makeTranslation(-r.x, -r.y, -r.z)));
    const fill = new THREE.MeshBasicNodeMaterial(); fill.colorNode = LOOK.real ? haze(worn(N.positionWorld, normalize(normalWorld), varying(N.positionGeometry), varying(attribute('tint', 'vec3')), vec4(0.85, 1, 1, 0), this.vis.mul(shadowNode), N.float(1), N.float(0.42))) : haze(cel(varying(attribute('tint', 'vec3')), normalize(normalWorld), this.vis.mul(shadowNode), 0.35, 0.03));
    // Ink: grows with distance, so the line keeps its width on screen, and sits a little behind the coat, so far away only the silhouette and limbs are lined and not every lock
    const line = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }), away = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz.sub(cameraPosition), d = away.length(), dir = modelWorldMatrixInverse.mul(vec4(away.div(max(d, 0.01)), 0)).xyz;
    line.positionNode = positionLocal.add(normalLocal.mul(this.outlineW).mul(max(min(d.div(8), 9), 0.6))).add(dir.mul(min(d.mul(0.012), 0.3).add(0.02))); line.colorNode = haze(vec3(0.028, 0.022, 0.06));
    for (const [g, m] of [[geometry, fill], [ink, line]] as const) { const s = new THREE.SkinnedMesh(g, m); s.bind(skel, new THREE.Matrix4()); s.frustumCulled = false; s.castShadow = m === fill; this.root.add(s); }
    // Soft dark patch on the snow, as under the riders
    const cm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), c = N.uv().mul(2).sub(1).length(); cm.colorNode = haze(env.shade.mul(0.35)); cm.opacityNode = smoothstep(1, 0.35, c).mul(this.contactA); const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2).rotateX(-Math.PI / 2), cm); blob.position.y = 0.02; blob.renderOrder = 6; blob.frustumCulled = false; this.root.add(blob);
    this.sample(); this.pose();
  }
  /** Start a clip from its beginning, blending from the current pose over `fade` seconds. Asking for the run while running changes nothing. */
  play(name: YetiClip, fade = 0.15) {
    if (name === 'run' && this.clip === 'run') return;
    this.q0.set(this.q); this.t0.set(this.t); this.fade = this.fadeLen = 0; this.clip = name; this.clock = 0; if (name === 'run') this.cycle = 0; this.sample();
    // Keep the difference to the new clip's first frame and let it die away. Unlike mixing two poses, no limb can flip to the other way round halfway
    if (fade > 0) { const a = this.q0, b = this.q; for (let i = 0; i < a.length; i += 4) { quat.fromArray(b, i).conjugate(); quat2.fromArray(a, i).multiply(quat).normalize(); if (quat2.w < 0) quat2.set(-quat2.x, -quat2.y, -quat2.z, -quat2.w); quat2.toArray(a, i); } for (let j = 0; j < 6; j++) this.t0[j] -= this.t[j]; this.fade = this.fadeLen = fade; this.sample(); }
    this.pose();
  }
  /** Seconds since the clip began. It keeps counting while the run or the final huff loops. */
  get time() { return this.clock; }
  /** True once a one-shot has finished (`giveup`: once it starts to huff). Never true for the run. */
  get done() { const c = this.asset.clips[this.clip]; return this.clip !== 'run' && this.clock >= (c.loop || c.dur); }
  get current(): YetiClip { return this.clip; }
  /** Run cycle 0..1. The left foot lands at 0, the right at 0.5. */
  get phase() { return this.cycle; }
  setLight(v: number) { this.vis.value = v; }
  /** Outline width in metres as seen from 8 m; it widens with distance beyond that. */
  setOutline(w: number) { this.outlineW.value = w; }
  update(dt: number, speed: number) {
    this.clock += dt; this.fade = Math.max(0, this.fade - dt);
    if (this.clip === 'run') this.cycle = (this.cycle + dt * Math.min(this.maxCadence, Math.max(0, speed) / this.asset.clips.run.stride!)) % 1;
    this.sample(); this.pose();
  }
  /** World position between the teeth. */
  mouth(out: THREE.Vector3): THREE.Vector3 { return this.toWorld(out.copy(this.mouthAt), this.iHead); }
  /** World position of the right hand, which holds the snack. */
  hand(out: THREE.Vector3): THREE.Vector3 { return this.toWorld(out.set(0, -0.3, 0.02), this.iHand); }
  private toWorld(v: THREE.Vector3, bone: number) { this.root.updateWorldMatrix(true, false); return v.applyMatrix4(this.bones[bone].matrix).applyMatrix4(this.root.matrixWorld); }

  /** Read the clip at the current time into q and t, plus what is left of the pose it started from. */
  private sample() {
    const c = this.asset.clips[this.clip], run = this.clip === 'run', n = c.n; let f: number;
    if (run) f = this.cycle * n; else { let s = this.clock; if (s > c.dur) s = c.loop ? c.loop + (s - c.loop) % (c.dur - c.loop) : c.dur; f = s / c.dur * (n - 1); }
    const a = Math.min(Math.floor(f), n - 1), b = run ? (a + 1) % n : Math.min(a + 1, n - 1), k = f - a, q = this.q, t = this.t, B = this.bones.length, qa = a * B * 4, qb = b * B * 4, w = this.fadeLen > 0 ? this.fade / this.fadeLen : 0, e = w * w * (3 - 2 * w);
    for (let i = 0; i < B * 4; i += 4) {
      const s = c.q[qa + i] * c.q[qb + i] + c.q[qa + i + 1] * c.q[qb + i + 1] + c.q[qa + i + 2] * c.q[qb + i + 2] + c.q[qa + i + 3] * c.q[qb + i + 3] < 0 ? -1 : 1; for (let j = i; j < i + 4; j++) q[j] = (c.q[qa + j] * (1 - k) + c.q[qb + j] * k * s) * QS; this.unit(q, i);
      if (e > 0) { const o = this.q0; quat2.set(o[i] * e, o[i + 1] * e, o[i + 2] * e, o[i + 3] * e + 1 - e).normalize().multiply(quat.fromArray(q, i)).toArray(q, i); }
    }
    for (let j = 0; j < TN; j++) { t[j] = (c.t[a * TN + j] * (1 - k) + c.t[b * TN + j] * k) * TS; if (e > 0 && j < 6) t[j] += this.t0[j] * e; }
  }
  private unit(q: Float32Array, i: number) { const l = 1 / (Math.hypot(q[i], q[i + 1], q[i + 2], q[i + 3]) || 1); q[i] *= l; q[i + 1] *= l; q[i + 2] *= l; q[i + 3] *= l; }
  /** Bones are flat children of the root, so each matrix is already in the yeti's space. */
  private pose() {
    const B = this.asset.bones, t = this.t;
    for (let i = 0; i < B.length; i++) {
      const m = this.bones[i].matrix, p = B[i].parent; quat.fromArray(this.q, i * 4); one.setScalar(1);
      if (p >= 0) { vec.copy(this.offset[i]); if (i === this.iBelly) { vec.x += t[3]; vec.y += t[4]; vec.z += t[5]; } } else if (i === this.iSki) { vec.set(t[6], t[7], t[8]); { const s = this.showSki ? Math.max(t[9], 1e-4) : 1e-4; one.set(s * this.wide, s, this.wide > 1 ? s * 0.86 : s); } } else vec.set(t[0], t[1], t[2]);
      if (p < 0) m.compose(vec, quat, one); else m.multiplyMatrices(this.bones[p].matrix, mat.compose(vec, quat, one)); this.bones[i].matrixWorldNeedsUpdate = true;
    }
    this.contactA.value = 0.38 * Math.max(0.35, 1 - Math.max(0, t[1] - 1.05) * 2);
  }
}
