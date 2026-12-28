// The Blender-made riders: GLB loading, the bone solver and the poses.
// Solver and poses follow tools/character/poses.py. Body space: +z forward, +x the rider's left, y up, angles in degrees.
import * as THREE from 'three/webgpu';
import type { Discipline } from '../core/types';
import type { Rider } from '../game/rider';
type V = THREE.Vector3; type Q = THREE.Quaternion; type T3 = [number, number, number];
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), rad = Math.PI / 180, clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

interface RigData { bones: Record<string, { parent: string | null; head: T3; restMatrix: number[] }>; lengths: Record<string, number>; hands: Record<'L' | 'R', { axis: T3; palm: T3; grip: T3 }>; ankleHeight: number; height?: number; /** Poses are drawn for the first two riders; others scale about the ankles. */ poseScale?: Record<Discipline, number>; palette?: { slots: string[]; ways: { name: string; colors: string[] }[] } }
export interface HeroPart { name: string; geometry: THREE.BufferGeometry }
export interface HeroAsset { rig: RigData; parts: HeroPart[]; joints: string[]; inverse: THREE.Matrix4[] }

const loaded = new Map<string, Promise<HeroAsset>>();
/** One rider's files. Asked for again, the same copy comes back; a failed download can be retried. */
export function loadHero(name: string, low: boolean): Promise<HeroAsset> {
  const k = name + low; let p = loaded.get(k); if (!p) { p = fetchHero(name, low); loaded.set(k, p); p.catch(() => loaded.delete(k)); } return p;
}
let rigFile: Promise<Record<string, RigData>> | null = null;
async function fetchHero(name: string, low: boolean): Promise<HeroAsset> {
  const get = async (f: string) => { const r = await fetch(`./models/${f}`, { signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(`fetch models/${f}: ${r.status}`); return r; };
  rigFile ??= get('rig.json').then(r => r.json()); rigFile.catch(() => { rigFile = null; });
  const [rigs, buf] = await Promise.all([rigFile, get(`${name}${low ? '-low' : ''}.glb`).then(r => r.arrayBuffer())]); return readHero(rigs[name], buf);
}
/** Reads a plain GLB (no textures, no compression) as written by tools/character/geom.py. */
export function readHero(rig: RigData, buf: ArrayBuffer): HeroAsset {
  const n = new DataView(buf).getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, n))), base = 28 + n, size: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, kinds: Record<number, any> = { 5120: Int8Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const read = (i: number) => { const a = j.accessors[i], b = j.bufferViews[a.bufferView], K = kinds[a.componentType], w = size[a.type], step = b.byteStride ?? w * K.BYTES_PER_ELEMENT, at = base + (b.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new K(a.count * w); for (let e = 0; e < a.count; e++) out.set(new K(buf.slice(at + e * step, at + e * step + w * K.BYTES_PER_ELEMENT)), e * w); return { out, w, norm: !!a.normalized }; };
  const skin = j.skins[0], ibm = read(skin.inverseBindMatrices).out;
  const parts = j.meshes[0].primitives.map((p: any) => { const g = new THREE.BufferGeometry(); for (const [k, to] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['_PALETTE', 'pal'], ['JOINTS_0', 'skinIndex'], ['WEIGHTS_0', 'skinWeight']]) { const r = read(p.attributes[k]); g.setAttribute(to, new THREE.BufferAttribute(k === 'JOINTS_0' ? new Uint16Array(r.out) : k === 'NORMAL' ? Float32Array.from(r.out, (v: number) => r.out instanceof Int8Array ? Math.max(-1, v / 127) : v) : k === '_PALETTE' ? Float32Array.from(r.out) : r.out, r.w, k === 'WEIGHTS_0' && r.norm)); } g.setIndex(new THREE.BufferAttribute(read(p.indices).out, 1)); return { name: j.materials[p.material].name as string, geometry: g }; });
  return addHalfJoints({ rig, parts, joints: skin.joints.map((i: number) => j.nodes[i].name), inverse: skin.joints.map((_: number, i: number) => new THREE.Matrix4().fromArray(ibm, i * 16)) });
}
/** Joints that turn half as far as the limb below them. Without them, cloth collapses at a deeply bent hip, knee or elbow. */
const HALF = (['L', 'R'] as const).flatMap(s => [['hip' + s, 'pelvis', 'thigh' + s], ['knee' + s, 'thigh' + s, 'shin' + s], ['elbow' + s, 'upperArm' + s, 'foreArm' + s]]);
function addHalfJoints(a: HeroAsset): HeroAsset {
  const pairs = HALF.map(([n, up, low]) => { const h = a.rig.bones[low].head; a.joints.push(n); a.inverse.push(new THREE.Matrix4().makeTranslation(-h[0], -h[1], -h[2])); return [a.joints.indexOf(up), a.joints.indexOf(low), a.joints.length - 1]; });
  for (const { geometry: g } of a.parts) {
    const J = g.getAttribute('skinIndex'), W0 = g.getAttribute('skinWeight'), W = new Float32Array(W0.count * 4);
    for (let i = 0; i < J.count; i++) {
      const m = new Map<number, number>(), add = (b: number, w: number) => m.set(b, (m.get(b) ?? 0) + w); for (let k = 0; k < 4; k++) add(J.getComponent(i, k), W0.getComponent(i, k));
      // Limbs sharing a parent (both hips) are blended together, so the cloth between them stays smooth
      for (const up of new Set(pairs.map(p => p[0]))) {
        const own = pairs.filter(p => p[0] === up), a0 = m.get(up) ?? 0, lo = own.map(p => m.get(p[1]) ?? 0), sum = lo.reduce((x, y) => x + y, 0), s = a0 + sum; if (a0 < 0.004 || sum < 0.004) continue; const f = sum / s, half = 1 - Math.abs(2 * f - 1);
        m.set(up, s * Math.max(0, 1 - 2 * f)); own.forEach(([, l, h], q) => { m.set(l, s * Math.max(0, 2 * f - 1) * lo[q] / sum); add(h, s * half * lo[q] / sum); });
      }
      const top = [...m].sort((x, y) => y[1] - x[1]).slice(0, 4), total = top.reduce((x, y) => x + y[1], 0), j = [0, 1, 2, 3].map(k => top[k]?.[0] ?? 0), w = [0, 1, 2, 3].map(k => (top[k]?.[1] ?? 0) / total);
      for (let k = 0; k < 4; k++) { J.setComponent(i, k, j[k]); W[i * 4 + k] = w[k]; }
    }
    g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
  }
  return a;
}

/** Joins parts into one mesh, each vertex keeping its colour slot. `rim` is how strongly the part catches rim light. */
export function joinParts(a: HeroAsset, names: string[], rim: (part: string) => number): THREE.BufferGeometry {
  const ps = names.map(n => { const p = a.parts.find(q => q.name === n); if (!p) throw new Error(`rider part missing: ${n}`); return p; }), n = ps.reduce((s, p) => s + p.geometry.getAttribute('position').count, 0), out = new THREE.BufferGeometry(), ix: number[] = [], rims = new Float32Array(n);
  for (const [k, w, T] of [['position', 3, Float32Array], ['normal', 3, Float32Array], ['pal', 1, Float32Array], ['skinIndex', 4, Uint16Array], ['skinWeight', 4, Float32Array]] as const) { const d = new T(n * w); let o = 0; for (const p of ps) { const q = p.geometry.getAttribute(k); d.set(q.array as any, o); o += q.count * w; } out.setAttribute(k, new THREE.BufferAttribute(d, w)); }
  let o = 0; for (const p of ps) { const c = p.geometry.getAttribute('position').count, i = p.geometry.getIndex()!; for (let k = 0; k < i.count; k++) ix.push(i.getX(k) + o); rims.fill(rim(p.name), o, o + c); o += c; } out.setIndex(ix); out.setAttribute('rim', new THREE.BufferAttribute(rims, 1)); return out;
}

// ---------------------------------------------------------------- maths
const eul = (e: T3 | V): Q => { const [y, p, r] = Array.isArray(e) ? e : [e.x, e.y, e.z]; return new THREE.Quaternion().setFromEuler(new THREE.Euler(p * rad, y * rad, r * rad, 'YXZ')); };
const M = new THREE.Matrix4(), frame = (axis: V, ref: V): Q => { const y = axis.clone().normalize(), z = ref.clone().addScaledVector(y, -ref.dot(y)).normalize(), x = new THREE.Vector3().crossVectors(y, z); return new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(x, y, z)); };
/** Rotation with +y along a limb and +x along its hinge. */
const onHinge = (axis: V, x: V): Q => { const y = axis.clone().normalize(), z = new THREE.Vector3().crossVectors(x, y).normalize(); return new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z)); };
const spin = (a: V, t: number): Q => new THREE.Quaternion().setFromAxisAngle(a, t), rot = (v: V, q: Q) => v.clone().applyQuaternion(q), mul = (...q: Q[]) => q.reduce((a, b) => a.clone().multiply(b));

// ---------------------------------------------------------------- pose description
interface Hand { at: V; pole: V; palm: V; axis: V }
interface Foot { at: V; q: Q; knee: V | null }
/** What the solver needs: pelvis, spine angles (yaw, pitch, roll), hand and foot targets, and the gear. */
interface Pose { pelvis: V; rot: V; spine: V; chest: V; head: V; hand: Record<'L' | 'R', Hand>; foot: Record<'L' | 'R', Foot>; board: Q; boardY: number; stick: V; tilt: Q; tiltUp?: Q }
type H4 = [T3, T3, T3, T3];
const hand = ([at, pole, palm, axis]: H4): Hand => ({ at: V3(...at), pole: V3(...pole), palm: V3(...palm), axis: V3(...axis) });
const copy = (p: Pose): Pose => ({ pelvis: p.pelvis.clone(), rot: p.rot.clone(), spine: p.spine.clone(), chest: p.chest.clone(), head: p.head.clone(), hand: { L: cHand(p.hand.L), R: cHand(p.hand.R) }, foot: { L: cFoot(p.foot.L), R: cFoot(p.foot.R) }, board: p.board.clone(), boardY: p.boardY, stick: p.stick.clone(), tilt: p.tilt.clone() });
const cHand = (h: Hand): Hand => ({ at: h.at.clone(), pole: h.pole.clone(), palm: h.palm.clone(), axis: h.axis.clone() }), cFoot = (f: Foot): Foot => ({ at: f.at.clone(), q: f.q.clone(), knee: f.knee?.clone() ?? null });
const lerpHand = (a: Hand, b: Hand, w: number) => { a.at.lerp(b.at, w); a.pole.lerp(b.pole, w); a.palm.lerp(b.palm, w); a.axis.lerp(b.axis, w); };
function mixIn(a: Pose, b: Pose, w: number, feet = true) {
  if (w < 1e-3) return; for (const k of ['pelvis', 'rot', 'spine', 'chest', 'head', 'stick'] as const) a[k].lerp(b[k], w); a.tilt.slerp(b.tilt, w);
  for (const s of ['L', 'R'] as const) { lerpHand(a.hand[s], b.hand[s], w); if (feet) { a.foot[s].at.lerp(b.foot[s].at, w); a.foot[s].q.slerp(b.foot[s].q, w); if (a.foot[s].knee && b.foot[s].knee) a.foot[s].knee!.lerp(b.foot[s].knee!, w); } }
  if (feet) { a.board.slerp(b.board, w); a.boardY += (b.boardY - a.boardY) * w; }
}
/** Swaps left and right. */
function mirror(p: Pose): Pose {
  const q = copy(p), x = (v: V) => { v.x = -v.x; return v; }, e = (v: V) => { v.x = -v.x; v.z = -v.z; return v; }, r = (k: Q) => { k.y = -k.y; k.z = -k.z; return k; };
  x(q.pelvis); for (const k of ['rot', 'spine', 'chest', 'head'] as const) e(q[k]); r(q.tilt); q.hand = { L: q.hand.R, R: q.hand.L }; q.foot = { L: q.foot.R, R: q.foot.L };
  for (const s of ['L', 'R'] as const) { const h = q.hand[s], f = q.foot[s]; x(h.at); x(h.pole); x(h.palm); x(h.axis); x(f.at); r(f.q); if (f.knee) x(f.knee); } return q;
}
const flipHand = ([a, b, c, d]: H4): H4 => [a, b, c, d].map(v => [-v[0], v[1], v[2]]) as H4;
interface Spec { pelvis: T3; rot: T3; spine?: T3; chest?: T3; head?: T3; L: H4; R: H4; tilt?: T3; stick?: T3 }
const build = (s: Spec, foot: Record<'L' | 'R', Foot>, board = new THREE.Quaternion(), boardY = 0): Pose => ({ pelvis: V3(...s.pelvis), rot: V3(...s.rot), spine: V3(...(s.spine ?? [0, 0, 0])), chest: V3(...(s.chest ?? [0, 0, 0])), head: V3(...(s.head ?? [0, 0, 0])), hand: { L: hand(s.L), R: hand(s.R) }, foot, board, boardY, stick: V3(...(s.stick ?? [0.22, -0.62, -0.75])), tilt: eul(s.tilt ?? [0, 0, 0]) });

function skierPoses(ah: number) {
  const ft = (at: T3, r: T3 = [0, 0, 0]): Foot => ({ at: V3(...at), q: eul(r), knee: null }), flat = (x: number, y = ah, z = 0) => ({ L: ft([x, y, z]), R: ft([-x, y, z]) }), both = (h: H4) => ({ L: h, R: flipHand(h) });
  return {
    ride: build({ pelvis: [0, 0.8, -0.16], rot: [0, 24, 0], spine: [0, 8, 0], chest: [0, 10, 0], head: [0, 6, 0], ...both([[0.37, 0.94, 0.26], [0.55, -0.55, -0.55], [-0.75, -0.35, -0.1], [-0.25, -0.05, 1]]) }, flat(0.135)),
    tuck: build({ pelvis: [0, 0.565, -0.27], rot: [0, 26, 0], spine: [0, 27, 0], chest: [0, 23, 0], head: [0, 2, 0], ...both([[0.08, 0.7, 0.47], [0.75, -0.7, 0.1], [-1, -0.1, 0], [-0.1, 0.1, 1]]), stick: [0.3, -0.1, -1] }, flat(0.14)),
    // Right turn, in the frame that tips with the skis: hips well inside, outside leg long, chest bent back towards upright and facing out of the turn
    lean: build({ pelvis: [-0.05, 0.63, -0.17], rot: [12, 26, -13], spine: [5, 10, -10], chest: [6, 9, -9], head: [-6, 6, -36], L: [[0.41, 0.6, 0.27], [0.5, -0.4, -0.65], [-0.7, -0.5, 0], [0.15, -0.15, 1]], R: [[-0.24, 1.16, 0.3], [-0.6, 0.2, -0.75], [0.7, -0.6, 0], [-0.1, 0.05, 1]], stick: [0.35, -0.3, -0.9] }, { L: ft([0.15, ah, -0.05]), R: ft([-0.13, ah, 0.11]) }),
    land: build({ pelvis: [0, 0.53, -0.26], rot: [0, 20, 0], spine: [0, 20, 0], chest: [0, 20, 0], head: [0, 8, 0], ...both([[0.47, 0.78, 0.3], [0.6, -0.3, -0.7], [-0.4, -0.9, 0], [-0.05, 0.1, 1]]), stick: [0.45, -0.45, -0.8] }, flat(0.17)),
    // Sideways on a rail: wide, low and level, arms out for balance
    grind: build({ pelvis: [0, 0.56, -0.2], rot: [0, 18, 0], spine: [0, 14, 0], chest: [0, 14, 0], head: [0, 6, 0], ...both([[0.6, 0.92, 0.18], [0.35, -0.75, -0.5], [-0.3, -0.95, 0], [0.55, 0.1, 0.8]]), stick: [0.55, -0.1, -0.85] }, flat(0.27)),
    air: build({ pelvis: [0, 0.72, -0.18], rot: [0, 26, 0], spine: [0, 10, 0], chest: [0, 10, 0], head: [0, 8, 0], ...both([[0.52, 0.98, 0.2], [0.5, -0.6, -0.5], [-0.35, -0.95, 0], [0.35, 0.05, 1]]), stick: [0.4, -0.4, -0.85] }, { L: ft([0.13, 0.21, 0.06], [0, -8, 0]), R: ft([-0.13, 0.21, 0.02], [0, -8, 0]) }),
    flip: build({ pelvis: [0, 0.56, -0.1], rot: [0, 26, 0], spine: [0, 20, 0], chest: [0, 22, 0], head: [0, 30, 0], ...both([[0.27, 0.66, 0.36], [0.8, -0.1, -0.6], [-0.9, -0.3, 0], [-0.1, -0.5, 1]]), stick: [0.25, 0.1, -1] }, { L: ft([0.13, 0.28, 0.16], [0, 8, 0]), R: ft([-0.13, 0.28, 0.16], [0, 8, 0]) }),
    stand: build({ pelvis: [0, 0.86, -0.05], rot: [0, 5, 0], spine: [0, 1, 0], chest: [0, 0, 0], head: [0, 0, 0], ...both([[0.4, 0.93, 0.14], [0.6, -0.5, -0.6], [-0.75, -0.35, -0.1], [-0.05, 0, 1]]), stick: [0.14, -0.97, 0.12] }, flat(0.13)),
    cheer: build({ pelvis: [0, 0.86, -0.06], rot: [0, 4, 0], spine: [0, 0, 0], chest: [0, -4, 0], head: [0, -6, 0], ...both([[0.36, 1.68, 0.04], [1, 0, -0.2], [-1, 0, 0], [0.1, 1, 0.1]]), stick: [0.5, 0.75, 0.2] }, flat(0.14)),
    grabs: [
      build({ pelvis: [0.02, 0.5, -0.16], rot: [0, 22, 6], spine: [-6, 26, 10], chest: [-10, 24, 14], head: [6, 4, 0], R: [[-0.215, 0.215, 0.05], [-0.95, 0.3, -0.5], [0.8, -0.5, 0], [0.2, -1, 0.1]], L: [[0.54, 1, 0.1], [0.5, -0.8, -0.3], [-0.3, -1, 0], [0.8, 0.5, 0.2]], tilt: [18, -4, -8], stick: [0.25, -0.1, -0.95] }, { L: ft([0.14, 0.2, 0.12], [4, -12, 0]), R: ft([-0.13, 0.26, 0.05], [-4, -12, 0]) }),
      build({ pelvis: [0, 0.6, -0.18], rot: [4, 20, 0], spine: [8, 24, 0], chest: [16, 22, 0], head: [4, 6, 0], R: [[0.1, 0.235, 0.4], [-0.5, 0.15, 0.9], [-0.2, -0.9, -0.3], [0.7, -0.55, 0.25]], L: [[0.6, 0.98, -0.12], [0.3, -0.8, -0.5], [-0.2, -1, 0], [0.9, 0.25, 0.1]], tilt: [-14, -8, -10], stick: [0.95, 0.3, -0.1] }, { L: ft([0.11, 0.2, 0.14], [-13, -18, 6]), R: ft([-0.1, 0.17, 0.1], [13, -14, -6]) }),
      // Japan: heels pulled up behind, reaching back past the knee
      build({ pelvis: [0, 0.57, -0.04], rot: [6, 28, 4], spine: [-6, 14, 10], chest: [-12, 14, 12], head: [8, -4, 0], R: [[-0.2, 0.275, -0.15], [-0.95, 0.3, -0.5], [0.7, -0.6, 0], [0.25, -1, 0]], L: [[0.52, 1.12, 0.14], [0.5, -0.8, -0.3], [-0.3, -1, 0], [0.75, 0.6, 0.2]], tilt: [14, 6, -12], stick: [0.3, -0.1, -0.95] }, { L: ft([0.1, 0.28, -0.12], [-8, 22, 0]), R: ft([-0.12, 0.31, -0.18], [6, 24, 0]) }),
    ],
  };
}
/** Boots strapped to the board: nose +z, toe edge -x, left foot in front. */
function onBoard(ah: number, pitch = 0, y = 0) {
  const B = eul([0, pitch, 0]), f = (z: number, a: number): Foot => { const q = mul(B, eul([-90 + a, 0, 0])); return { at: rot(V3(0.02, ah, z), B).add(V3(0, y, 0)), q, knee: rot(V3(0, 0, 1), q).add(rot(V3(0, 0.25, 0.22 * Math.sign(z)), B)) }; };
  return { foot: { L: f(0.255, 15), R: f(-0.255, -8) }, B, y };
}
function boarderPoses(ah: number) {
  const mk = (s: Spec, pitch = 0, y = 0) => { const o = onBoard(ah, pitch, y); return build(s, o.foot, o.B, o.y); };
  const tail: H4[] = [[[0.02, 0.415, -0.7], [0.8, 0.3, -0.3], [0, -0.45, 0.9], [-0.1, -0.9, -0.45]], [[-0.12, 1.16, 0.42], [0.3, -0.8, 0.1], [-0.2, -1, 0], [0, 0.55, 1]]], fz = (h: H4) => h.map(v => [v[0], v[1], -v[2]]) as H4;
  return {
    ride: mk({ pelvis: [0.06, 0.725, -0.015], rot: [-80, 8, 0], spine: [8, 2, 0], chest: [14, 4, 0], head: [-12, 4, 0], L: [[-0.1, 0.84, 0.5], [0.35, -0.75, 0.1], [0.1, -1, -0.1], [-0.12, -0.18, 1]], R: [[-0.17, 0.8, -0.36], [0.65, -0.45, -0.65], [0.25, -0.7, 0.6], [-0.55, -0.45, -0.35]] }),
    // Toe side: hips and knees push out over the toes, chest up. Heel side: sit back over the heels, folded at the hip
    toe: mk({ pelvis: [0.03, 0.8, -0.01], rot: [-78, -11, 0], spine: [8, -10, 0], chest: [12, -10, 0], head: [-14, 4, -34], L: [[-0.02, 0.99, 0.5], [0.6, -0.6, 0.1], [-0.1, -1, 0], [-0.2, -0.1, 1]], R: [[0.13, 1.01, -0.48], [0.75, -0.6, -0.2], [-0.1, -1, -0.1], [0, 0.05, -1]] }),
    heel: mk({ pelvis: [0.13, 0.6, -0.02], rot: [-74, 25, 0], spine: [10, 17, 0], chest: [16, 13, 0], head: [-8, 2, 32], L: [[-0.31, 0.7, 0.5], [0.3, -0.8, 0.1], [0, -1, 0], [-0.3, 0, 1]], R: [[-0.28, 0.74, -0.45], [0.45, -0.6, -0.5], [0.1, -1, 0.1], [-0.4, 0.1, -0.9]] }),
    tuck: mk({ pelvis: [0.12, 0.46, -0.05], rot: [-66, 24, 0], spine: [12, 23, 0], chest: [18, 22, 0], head: [-4, 10, 0], L: [[-0.16, 0.56, 0.42], [0.3, -0.7, 0.4], [0.2, -1, 0], [-0.1, 0.05, 1]], R: [[-0.3, 0.52, 0.04], [0.6, -0.35, -0.75], [0.5, -0.8, 0], [-0.35, -0.1, 1]] }),
    land: mk({ pelvis: [0.17, 0.4, -0.02], rot: [-80, 18, 0], spine: [8, 18, 0], chest: [12, 16, 0], head: [-10, 4, 0], L: [[-0.18, 0.68, 0.54], [0.45, -0.5, 0.2], [0, -1, 0], [-0.2, 0.15, 1]], R: [[-0.2, 0.7, -0.54], [0.45, -0.5, -0.3], [0, -1, 0], [-0.3, 0.15, -1]] }),
    grind: mk({ pelvis: [0.14, 0.5, -0.01], rot: [-80, 16, 0], spine: [6, 14, 0], chest: [10, 12, 0], head: [-10, 4, 0], L: [[-0.14, 0.92, 0.62], [0.35, -0.75, 0.2], [0, -1, 0], [-0.15, 0.2, 1]], R: [[-0.12, 0.98, -0.6], [0.45, -0.6, -0.3], [0, -1, 0], [-0.2, 0.25, -1]] }),
    air: mk({ pelvis: [0.12, 0.6, -0.02], rot: [-80, 24, 0], spine: [8, 10, 0], chest: [12, 10, 0], head: [-12, 4, 0], L: [[-0.14, 0.96, 0.5], [0.35, -0.75, 0.1], [0, -1, 0], [-0.15, 0.15, 1]], R: [[-0.1, 0.98, -0.5], [0.45, -0.6, -0.3], [0, -1, 0], [-0.2, 0.15, -1]] }, 0, 0.1),
    stand: mk({ pelvis: [0.02, 0.79, 0], rot: [-84, 3, 0], spine: [2, 0, 0], chest: [2, 0, 0], head: [-78, 0, 0], L: [[-0.08, 0.8, 0.36], [0.5, -0.6, 0.5], [0.1, -0.2, -1], [-0.2, -1, 0.05]], R: [[-0.08, 0.8, -0.36], [0.5, -0.6, -0.5], [0.1, -0.2, 1], [-0.2, -1, -0.05]] }),
    cheer: mk({ pelvis: [0.03, 0.76, 0], rot: [-78, 4, 0], spine: [6, 0, 0], chest: [10, -4, 0], head: [-14, -4, 0], L: [[-0.02, 1.58, 0.34], [0.2, 0, 1], [-1, 0, -0.2], [0, 1, 0.1]], R: [[0, 1.58, -0.34], [0.2, 0, -1], [-1, 0, 0.2], [0, 1, -0.1]] }),
    grabs: [
      mk({ pelvis: [0.1, 0.52, -0.03], rot: [-86, 24, 0], spine: [4, 24, 0], chest: [6, 24, 0], head: [-14, 2, 0], R: [[-0.215, 0.165, -0.02], [-0.5, 0.3, -0.9], [0.7, -0.7, 0], [0.3, -1, 0]], L: [[-0.05, 1.1, 0.56], [0.3, -0.8, 0.1], [-0.2, -1, 0], [0, 0.5, 1]], tilt: [14, -14, -16] }, 0, 0.1),
      mk({ pelvis: [0.1, 0.61, -0.13], rot: [-78, 18, 14], spine: [2, 14, 12], chest: [4, 14, 14], head: [-14, 6, 0], R: [[0.02, 0.465, -0.7], ...tail[0].slice(1)] as unknown as H4, L: tail[1], tilt: [8, -6, -6] }, 22, 0.1),
      mk({ pelvis: [0.1, 0.61, 0.13], rot: [-102, 18, -14], spine: [-2, 14, -12], chest: [-4, 14, -14], head: [-20, 8, 0], L: fz([[0.02, 0.465, -0.7], ...tail[0].slice(1)] as unknown as H4), R: fz(tail[1]), tilt: [-8, 6, -6] }, -22, 0.1),
    ],
  };
}

export interface HeroSolution { hand: Record<'L' | 'R', V>; ankle: Record<'L' | 'R', V>; sole: Record<'L' | 'R', Q>; stick: Record<'L' | 'R', V>; board: Q; boardAt: V; neck: V; back: V }
/** Turns the ride state into bone matrices for one of the new riders. */
export class HeroPose {
  private H: Record<string, V> = {}; private R0: Record<string, Q> = {}; private inv: Record<string, Q> = {}; private L: Record<string, number>; private ah: number; private ski: ReturnType<typeof skierPoses> | null = null; private brd: ReturnType<typeof boarderPoses> | null = null; private cur: Pose | null = null;
  private w = { lean: 0, tuck: 0, land: 0, air: 0, grab: 0, spin: 0, flip: 0, cheer: 0, back: 0, brake: 0, rail: 0 }; private way = 0; private last = 1; private edge = 0; private rise = 0;
  constructor(private a: HeroAsset, private disc: Discipline) {
    for (const [k, b] of Object.entries(a.rig.bones)) { this.H[k] = V3(...b.head); this.R0[k] = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().fromArray(b.restMatrix)); this.inv[k] = this.R0[k].clone().invert(); }
    this.L = a.rig.lengths; this.ah = a.rig.ankleHeight; if (disc === 'ski') this.ski = skierPoses(this.ah); else this.brd = boarderPoses(this.ah);
  }
  reset() { this.cur = null; this.hinges = {}; for (const k in this.w) this.w[k as 'lean'] = 0; this.last = 1; this.edge = this.rise = 0; }
  /** `lift`: height of the soles above the snow, on top of the skis or board. */
  update(r: Rider, dt: number, t: number, land: number, lean: number, roll: number, lift: number, bones: THREE.Bone[], level = 0): HeroSolution {
    this.dt = dt; const w = this.w, K = (s: number) => 1 - Math.exp(-s * dt), to = (k: keyof typeof w, x: number, s: number) => { w[k] += (x - w[k]) * K(s); }, air = r.mode === 'air' ? 1 : 0, crash = r.mode === 'crash', sp = Math.min(1, r.speed / 28);
    if (r.grab) this.last = r.grab; w.lean = lean; w.land = land; const al = Math.abs(lean); this.rise += ((air || crash ? 0 : clamp((this.edge - al) / Math.max(dt, 1e-4) * 0.45, 0, 1) * (1 - 0.6 * al)) - this.rise) * K(7); this.edge = al; to('air', air, 9); to('tuck', air ? 0 : r.tuck, 9); to('grab', r.grab && air ? 1 : 0, 11); to('spin', air * Math.min(1, Math.abs(r.spinVel) / 5), 9); to('flip', air && Math.abs(r.flipVel) > 2 ? 1 : 0, 10); to('cheer', r.finished && r.mode === 'ground' ? 1 : 0, 4); const rail = r.mode === 'rail'; to('rail', rail ? 1 : 0, 11); if (rail) { this.way = Math.atan2(r.vx, r.vz) - r.yaw - (r.switchStance ? Math.PI : 0); this.way = Math.atan2(Math.sin(this.way), Math.cos(this.way)); } to('back', rail ? Math.max(0, -Math.cos(this.way)) : r.switchStance && !crash ? 1 : 0, rail ? 14 : 8); to('brake', r.mode === 'ground' ? r.brake : 0, 9);
    const P = this.ski ? this.skier(r, sp, t, roll) : r.idle ? this.breathe(copy(this.brd!.stand), t) : this.boarder(sp, t, r.charge); if (crash) this.flail(P, t); if (w.cheer > 0.01 && level) this.upright(P, level * w.cheer);
    if (!this.cur) this.cur = P; else { const k = K(crash ? 14 : 22), c = this.cur; mixIn(c, P, k); c.tiltUp = P.tiltUp; } return this.solve(this.cur, lift, bones);
  }
  private breathe(p: Pose, t: number) { const b = Math.sin(t * 1.7); p.pelvis.y += b * 0.005; p.chest.y += b * 1.2; p.head.x += Math.sin(t * 0.6) * 5; for (const k of ['L', 'R'] as const) p.hand[k].at.y += b * 0.008; return p; }
  private skier(r: Rider, sp: number, t: number, roll: number): Pose {
    if (r.idle) return this.breathe(copy(this.ski!.stand), t); const S = this.ski!, w = this.w, g = 1 - w.air, p = copy(S.ride), l = clamp(Math.abs(w.lean), 0, 1) * g; const side = w.lean > 0 ? S.lean : (this.leanL ??= mirror(S.lean)); mixIn(p, side, l * 0.9); mixIn(p, S.tuck, w.tuck * (1 - l * 0.35) * (1 - 0.4 * w.back)); /* riding switch, a full tuck would fold the body away */ mixIn(p, S.land, clamp(w.land * 1.1 + r.charge * 0.75 + w.brake * 0.25, 0, 1)); mixIn(p, S.air, w.air); mixIn(p, S.cheer, w.cheer);
    if (w.spin) for (const s of ['L', 'R'] as const) lerpHand(p.hand[s], S.flip.hand[s], w.spin * 0.7 * (1 - w.grab)); mixIn(p, S.flip, w.flip * (1 - w.grab * 0.6)); mixIn(p, S.grabs[this.last - 1], w.grab);
    if (w.rail > 0.01) { mixIn(p, S.grind, w.rail); const s = Math.sin(this.way) * w.rail, q = spin(V3(0, 1, 0), s * 0.7); p.rot.x += 20 * s; p.spine.x += 22 * s; p.chest.x += 24 * s; p.head.x += 86 * s; for (const k of ['L', 'R'] as const) for (const v of [p.hand[k].at, p.hand[k].pole, p.hand[k].palm, p.hand[k].axis]) v.applyQuaternion(q); }
    // Both skis on the snow while the body leans, and a wedge when braking
    const tn = Math.tan(roll) * 0.135 * g, b = w.brake * g * (1 - w.cheer * 0.85); p.foot.L.at.y -= tn; p.foot.R.at.y += tn; for (const [s, k] of [['L', 1], ['R', -1]] as const) { const f = p.foot[s]; f.at.x += k * 0.13 * b; f.q.premultiply(eul([-k * 13 * b, 0, k * 7 * b])); }
    this.unweight(p, 0.075); const bob = Math.sin(t * 7) * 0.012 * sp * g; p.pelvis.y += bob; p.hand.L.at.y += bob * 1.5; p.hand.R.at.y -= bob; const push = r.speed < 7 && r.mode === 'ground' && !r.brake && !r.finished ? Math.sin(t * 6.5) : 0; for (const s of ['L', 'R'] as const) { p.hand[s].at.z += push * 0.16; p.hand[s].at.y -= push * 0.05; }
    // Riding switch: hips and shoulders open, and the head looks downhill over the shoulder the spin came round on
    if (w.back < 0.05 && Math.abs(r.spinVel) > 0.5) this.over = Math.sign(r.spinVel); const o = this.over * w.back, ease = 1 - 0.33 * w.tuck; p.rot.x += 14 * o; p.spine.x += 20 * o * ease; p.chest.x += 28 * o * ease; p.hand.L.at.x += 0.13 * w.back * w.tuck; p.hand.R.at.x -= 0.13 * w.back * w.tuck; p.head.x += (152 - this.over * p.head.x) * o; p.head.y -= 4 * w.back; return p;
  }
  private leanL?: Pose; private over = -1;
  private boarder(sp: number, t: number, charge: number): Pose {
    const S = this.brd!, w = this.w, g = 1 - w.air, p = copy(S.ride), l = clamp(Math.abs(w.lean), 0, 1) * g; mixIn(p, w.lean > 0 ? S.toe : S.heel, l * 0.9); mixIn(p, S.tuck, w.tuck * (1 - l * 0.35)); mixIn(p, S.land, clamp(w.land * 1.1 + charge * 0.75 + w.brake * 0.35, 0, 1)); mixIn(p, S.air, w.air); mixIn(p, S.cheer, w.cheer);
    if (w.spin) for (const s of ['L', 'R'] as const) lerpHand(p.hand[s], S.tuck.hand[s], w.spin * 0.45 * (1 - w.grab)); mixIn(p, S.tuck, w.flip * 0.8 * (1 - w.grab * 0.6), false); mixIn(p, S.grabs[this.last - 1], w.grab);
    this.unweight(p, 0.085); const wob = Math.sin(t * 5.5) * 0.016 * sp; p.hand.L.at.y += wob; p.hand.R.at.y -= wob; p.pelvis.y += Math.sin(t * 6.3) * 0.006 * sp;
    // Along a rail or across it, the eyes stay on where it leads
    if (w.rail > 0.01) { mixIn(p, S.grind, w.rail); const s = Math.sin(this.way) * w.rail; if (s > 0) { p.rot.x += 26 * s; p.spine.x += 14 * s; p.chest.x += 16 * s; p.head.x += 86 * s; } else { p.head.x += 76 * s; p.chest.x += 14 * s; } }
    // Riding switch, the tail leads: look over the other shoulder
    p.head.x -= 150 * w.back; p.chest.x -= 26 * w.back; p.spine.x -= 12 * w.back; return p;
  }
  /** Rising between turns, before sinking into the next one. */
  private unweight(p: Pose, h: number) { const u = this.rise * (1 - this.w.tuck * 0.7); p.pelvis.y += h * u; p.spine.y -= 5 * u; p.chest.y -= 4 * u; for (const s of ['L', 'R'] as const) p.hand[s].at.y += h * 1.15 * u; }
  /** Turns everything above the hips by `a` radians, to stand straight on a side slope. */
  private upright(p: Pose, a: number) { const q = spin(V3(0, 0, 1), a), c = p.pelvis; p.tiltUp = q; for (const s of ['L', 'R'] as const) { const h = p.hand[s]; h.at.sub(c).applyQuaternion(q).add(c); for (const v of [h.pole, h.palm, h.axis]) v.applyQuaternion(q); } }
  private flail(p: Pose, t: number) { const a = t * 11, y = p.pelvis.y + 0.5, b = this.disc === 'board'; const set = (s: 'L' | 'R', k: number, u: number, f: number) => { const h = p.hand[s]; h.at.set(b ? f * 0.25 - 0.15 : k * 0.45, y + u * 0.3, b ? k * 0.45 : f * 0.25 + 0.1); h.axis.copy(h.at).sub(V3(0, y - 0.05, 0)).normalize(); h.palm.set(0, -1, 0); h.pole.set(b ? 0.5 : k * 0.3, -0.7, b ? k * 0.3 : -0.5); }; set('L', 1, Math.sin(a), Math.cos(a * 0.8)); set('R', -1, Math.cos(a * 1.1), Math.sin(a * 0.9)); }
  private ik(a: V, c: V, l1: number, l2: number, pole: V): [V, V] { const d = c.clone().sub(a), L = clamp(d.length(), Math.abs(l1 - l2) + 1e-3, (l1 + l2) * 0.9985); d.normalize(); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), p = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); return [a.clone().addScaledVector(d, x).addScaledVector(p, Math.sqrt(Math.max(l1 * l1 - x * x, 0))), a.clone().addScaledVector(d, L)]; }
  private hinges: Record<string, V> = {}; private dt = 0;
  /** Axis an elbow or knee turns about, from the side it should bend to. Both limb parts share it, so neither can flip over, and it swings at a limited speed. */
  private hinge(limb: string, pole: V, a: V, c: V): V {
    const d = c.clone().sub(a).normalize(), want = new THREE.Vector3().crossVectors(d, pole).normalize(), old = this.hinges[limb]; if (!old) return this.hinges[limb] = want;
    const from = old.clone().addScaledVector(d, -old.dot(d)).normalize(), ang = Math.atan2(new THREE.Vector3().crossVectors(from, want).dot(d), from.dot(want)), max = 14 * this.dt; return this.hinges[limb] = from.applyAxisAngle(d, clamp(ang, -max, max));
  }
  private solve(p: Pose, lift: number, bones: THREE.Bone[]): HeroSolution {
    const { H, R0, inv, L } = this, W: Record<string, { q: Q; p: V }> = {}, off = (c: string, b: string) => rot(rot(H[c].clone().sub(H[b]), inv[b]), W[b].q).add(W[b].p), rel = (b: string, par: string, m: Q) => { W[b] = { q: mul(W[par].q, inv[par], m, R0[b]), p: off(b, par) }; };
    const size = this.a.rig.poseScale?.[this.disc] ?? 1, fit = (v: V) => V3(v.x * size, this.ah + (v.y - this.ah) * size, v.z * size), up = p.tiltUp ?? new THREE.Quaternion(), P = mul(up, eul(p.rot)); W.pelvis = { q: mul(P, R0.pelvis), p: fit(p.pelvis) }; rel('spine', 'pelvis', eul(p.spine)); rel('chest', 'spine', eul(p.chest)); const CH = mul(W.chest.q, inv.chest), hd = mul(up, eul(p.head));
    W.neck = { q: mul(CH.clone().slerp(hd, 0.45), R0.neck), p: off('neck', 'chest') }; W.head = { q: mul(hd, R0.head), p: off('head', 'neck') };
    const out: HeroSolution = { hand: {} as any, ankle: {} as any, sole: {} as any, stick: {} as any, board: p.board.clone(), boardAt: V3(0, p.boardY, 0), neck: W.neck.p, back: rot(V3(0, 0, -1), CH) }, chInv = CH.clone().invert();
    for (const [S, k] of [['L', 1], ['R', -1]] as const) {
      const A = { ...p.hand[S], at: fit(p.hand[S].at) }, c0 = H['clavicle' + S], s0 = H['upperArm' + S], cp = off('clavicle' + S, 'chest'), d = rot(A.at.clone().sub(rot(s0.clone().sub(c0), CH).add(cp)), chInv).normalize(), up = clamp(28 * Math.max(0, d.y + 0.35), 0, 34) * rad, fw = clamp(24 * d.z * (1 - 0.4 * Math.abs(d.y)) - 14 * d.x * k + 4, -14, 26) * rad;
      W['clavicle' + S] = { q: mul(CH, spin(V3(0, 1, 0), -k * fw), spin(V3(0, 0, 1), k * up), R0['clavicle' + S]), p: cp }; const sh = off('upperArm' + S, 'clavicle' + S), turnA = this.hinge('arm' + S, A.pole, sh, A.at), [E, Wr] = this.ik(sh, A.at, L.upperArm, L.foreArm, turnA.clone().cross(A.at.clone().sub(sh))), bendA = turnA.clone().negate();
      W['upperArm' + S] = { q: onHinge(E.clone().sub(sh), bendA), p: sh }; const F = onHinge(Wr.clone().sub(E), bendA); W['foreArm' + S] = { q: F, p: E }; const DF = mul(F, inv['foreArm' + S]), h = this.a.rig.hands[S], a0 = V3(...h.axis).normalize();
      const pm = A.palm.clone().normalize(), DH = mul(frame(A.axis, pm), frame(a0, V3(...h.palm)).invert()), q = mul(DF.clone().invert(), DH); if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); const tw = 2 * Math.atan2(q.x * a0.x + q.y * a0.y + q.z * a0.z, q.w);
      W['foreArmTwist' + S] = { q: mul(DF, spin(a0, tw * 0.6), R0['foreArmTwist' + S]), p: E.clone().add(Wr).multiplyScalar(0.5) }; W['hand' + S] = { q: mul(DH, R0['hand' + S]), p: Wr }; out.hand[S] = rot(V3(...h.grip), DH).add(Wr); out.stick[S] = p.stick.clone().multiply(V3(k, 1, 1)).normalize();
      const B = p.foot[S], hip = off('thigh' + S, 'pelvis'), knee = B.knee ?? rot(V3(k * 0.12, 0, 0.9), B.q).add(rot(V3(0, 0, 0.25), P)), bendK = this.hinge('leg' + S, knee, hip, B.at), [Kn, An] = this.ik(hip, B.at, L.thigh, L.shin, bendK.clone().cross(B.at.clone().sub(hip)));
      W['thigh' + S] = { q: onHinge(Kn.clone().sub(hip), bendK), p: hip }; W['shin' + S] = { q: onHinge(An.clone().sub(Kn), bendK), p: Kn }; W['foot' + S] = { q: mul(B.q, R0['foot' + S]), p: An }; out.ankle[S] = An; out.sole[S] = B.q.clone();
    }
    for (const [n, up, low] of HALF) {
      const u = mul(W[up].q, inv[up]), d = mul(W[low].q, inv[low]), q = u.clone().slerp(d, 0.5), bend = u.angleTo(d); W[n] = { q, p: W[low].p.clone() };
      // Flesh and cloth press in a little behind a folded hip
      if (up === 'pelvis') W[n].p.addScaledVector(rot(V3(0, -Math.sin(bend / 4), -1).normalize(), q), (this.disc === 'board' ? -0.065 : -0.045) * Math.sin(bend / 2));
    }
    // Style tilt on grabs, then stand on the gear
    const piv = V3(0, 0.6, 0), fin = (v: V) => { v.sub(piv).applyQuaternion(p.tilt).add(piv); v.y += lift; return v; }, one = V3(1, 1, 1);
    this.a.joints.forEach((n, i) => { const b = W[n]; bones[i].matrix.compose(fin(b.p.clone()), mul(p.tilt, b.q), one); });
    for (const S of ['L', 'R'] as const) { fin(out.hand[S]); out.ankle[S] = fin(out.ankle[S].clone()); out.sole[S].premultiply(p.tilt); out.stick[S].applyQuaternion(p.tilt); } out.board.premultiply(p.tilt); fin(out.boardAt); out.neck = fin(out.neck.clone()); return out;
  }
}
