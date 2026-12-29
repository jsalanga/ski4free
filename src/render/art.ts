// Realistic models and the pictures they wear: loaded once, drawn many times, simpler the further away.
import * as THREE from 'three/webgpu';
import { env, haze } from './env';
import { LOOK, lit, sunHigh, TICK } from './real';
import { N } from './tsl';
const { min, abs, attribute, varying, positionWorld, normalWorld, cameraPosition, vec2, vec3, float, mix, smoothstep, normalize, cross, dot, max, texture, dFdx, dFdy, faceDirection, uniformArray, int, fract, sin, floor, step, screenCoordinate, If, Discard, Fn, sign } = N;

export interface ArtModel { lods: THREE.BufferGeometry[]; radius: number; mid: THREE.Vector3; /** Repeating pieces of rails and boxes: middle, end and leg. */ parts?: Record<string, ArtModel> }
interface MatRow { index: number; layer: number; tile: number; metalness: number }
const models: Record<string, Promise<ArtModel>> = {}; let sheets: { a: THREE.DataArrayTexture; n: THREE.DataArrayTexture; rows: MatRow[] } | null = null;

/** Reads the model files our own tools write: plain, uncompressed, one mesh for each level of detail. */
export function readModel(buf: ArrayBuffer): ArtModel {
  const v = new DataView(buf), len = v.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len))), at0 = 28 + len, box = new THREE.Box3(), size: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
  const read = (i: number): Float32Array => { const a = j.accessors[i], b = j.bufferViews[a.bufferView], w = size[a.type], bytes = a.componentType === 5126 ? 4 : a.componentType === 5123 || a.componentType === 5122 ? 2 : a.componentType === 5125 ? 4 : 1, st = b.byteStride ?? w * bytes, o = at0 + (b.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new Float32Array(a.count * w);
    for (let q = 0; q < a.count; q++) for (let k = 0; k < w; k++) { const p = o + q * st + k * bytes, x = a.componentType === 5126 ? v.getFloat32(p, true) : a.componentType === 5125 ? v.getUint32(p, true) : a.componentType === 5123 ? v.getUint16(p, true) : a.componentType === 5122 ? v.getInt16(p, true) : a.componentType === 5120 ? v.getInt8(p) : v.getUint8(p); out[q * w + k] = a.normalized ? Math.max(-1, x / ({ 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 } as Record<number, number>)[a.componentType]) : x; } return out; };
  const nodes = j.nodes.filter((n: any) => n.mesh !== undefined).sort((a: any, b: any) => a.name < b.name ? -1 : 1), lods: THREE.BufferGeometry[] = nodes.map((n: any) => { const p = j.meshes[n.mesh].primitives[0], A = p.attributes, g = new THREE.BufferGeometry(), uv = read(A.TEXCOORD_0), m = read(A._MAT), u = new Float32Array(m.length * 3); for (let i = 0; i < m.length; i++) { u[i * 3] = uv[i * 2]; u[i * 3 + 1] = uv[i * 2 + 1]; u[i * 3 + 2] = m[i]; }
    g.setAttribute('position', new THREE.BufferAttribute(read(A.POSITION), 3)); g.setAttribute('normal', new THREE.BufferAttribute(read(A.NORMAL), 3)); g.setAttribute('uvm', new THREE.BufferAttribute(u, 3)); g.setAttribute('tint', new THREE.BufferAttribute(read(A.COLOR_0), 4)); const ix = read(p.indices); g.setIndex(new THREE.BufferAttribute(m.length > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 1)); g.computeBoundingBox(); box.union(g.boundingBox!); return g; });
  const s = box.getBoundingSphere(new THREE.Sphere()); const parts: Record<string, ArtModel> = {}; nodes.forEach((n: any, i: number) => { const [k, l] = n.name.split('.'); if (!l) return; const q = parts[k] ??= { lods: [], radius: 0, mid: new THREE.Vector3() }; q.lods.push(lods[i]); const b = lods[i].boundingSphere ?? (lods[i].computeBoundingSphere(), lods[i].boundingSphere!); if (b.radius > q.radius) { q.radius = b.radius; q.mid.copy(b.center); } });
  return { lods, radius: s.radius, mid: s.center, parts };
}
/* Every download gives up in the end: a stalled one must not hold the loading screen */
export const model = (name: string): Promise<ArtModel> => models[name] ??= fetch(`./art/${name}${LOOK.small ? '-s' : ''}.glb`, { signal: AbortSignal.timeout(90000) }).then(r => { if (!r.ok) throw new Error(`${name} ${r.status}`); return r.arrayBuffer(); }).then(readModel);

/** Raw bytes of a picture whose alpha holds numbers. A 2D canvas would multiply them together, so this goes through WebGL. */
export async function rawPixels(urls: string[], w: number, h = w): Promise<Uint8Array> {
  const c = document.createElement('canvas'), gl = c.getContext('webgl2', { premultipliedAlpha: false })!, out = new Uint8Array(w * h * 4 * urls.length), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const bits = await Promise.all(urls.map(async u => { const r = await fetch(u, { signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(`${u} ${r.status}`); return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }));
  bits.forEach((b, i) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out.subarray(i * w * h * 4, (i + 1) * w * h * 4)); gl.deleteTexture(t); b.close(); });
  gl.deleteFramebuffer(fb); gl.getExtension('WEBGL_lose_context')?.loseContext(); return out;
}
/** Loads the shared materials: steel, timber, stone and so on, one layer each. */
export async function loadSheets(small: boolean): Promise<void> {
  if (sheets) return; const j = await fetch('./art/materials.json', { signal: AbortSignal.timeout(90000) }).then(r => r.json()), size = small ? j.files.phone[2] : j.files.pc[2], [fa, fn] = small ? j.files.phone : j.files.pc, L = Math.max(...j.materials.map((m: MatRow) => m.layer)) + 1, name = (f: string, i: number) => './art/' + f.replace('{layer:02}', String(i).padStart(2, '0'));
  const make = async (f: string, srgb: boolean) => { const t = new THREE.DataArrayTexture(await rawPixels(Array.from({ length: L }, (_, i) => name(f, i)), size) as any, size, size, L); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const [a, n] = await Promise.all([make(fa, true), make(fn, false)]); sheets = { a, n, rows: j.materials };
}
/** One picture whose alpha holds numbers, as a texture. */
export async function rawTex(url: string, w: number, h: number, srgb: boolean): Promise<THREE.DataTexture> { const t = new THREE.DataTexture(await rawPixels([url], w, h) as any, w, h, THREE.RGBAFormat); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; }
/** Tilts a normal by a picture, without stored tangents. */
export const bent = (n: any, p: any, uv: any, t: any) => { const dp1 = dFdx(p), dp2 = dFdy(p), du1 = dFdx(uv), du2 = dFdy(uv), a = cross(dp2, n), b = cross(n, dp1), T = a.mul(du1.x).add(b.mul(du2.x)), B = a.mul(du1.y).add(b.mul(du2.y)), k = max(dot(T, T), dot(B, B)).add(1e-20).inverseSqrt(), s = sign(dot(cross(dp1, dp2), n)); return normalize(n.add(T.mul(k).mul(t.x).add(B.mul(k).mul(t.y.negate())).mul(s))); };
/** 1 while sliding a rail: the rail under your feet stays whole. */
export const GRINDING = N.uniform(0);
/** Dots that dissolve whatever stands between the camera and the rider. */
export const seeThrough = (p: any, k: any = float(1), cloth: any = float(0)) => { const to = p.sub(cameraPosition), chest = env.rider.add(vec3(0, 1, 0)).sub(cameraPosition), rd = chest.length(), dir = chest.div(rd), along = dot(to, dir), ball = to.sub(dir.mul(along)).length(), flat = dir.xz.div(dir.xz.length().max(0.01)), side = mix(ball, min(ball, abs(to.x.mul(flat.y).sub(to.z.mul(flat.x)))), step(0.6, p.y.sub(env.rider.y)).mul(float(1).sub(cloth))), /* tall posts go as a whole, not just their middle */ dots = LOOK.real ? fract(fract(dot(floor(screenCoordinate.xy).add(TICK.mul(5.588238)), vec2(0.06711056, 0.00583715))).mul(52.9829189)) : fract(sin(floor(screenCoordinate.x).mul(12.9898).add(floor(screenCoordinate.y).mul(78.233))).mul(43758.5)); If(smoothstep(0.75, LOOK.real ? 0.7 : 0.62, side).mul(smoothstep(rd.sub(0.5), rd.sub(LOOK.real ? 0.6 : 0.9), along)).mul(step(rd, float(14))).mul(1.02).mul(k).greaterThan(dots), () => { Discard(); }); };

const mats = new Map<string, THREE.Material>();
/** The one material every model wears. Far things use the heights of the shadows in place of the shadow map. */
export function artMaterial(shadowNode: any, key = 'main'): THREE.Material {
  const had = mats.get(key); if (had) return had; const s = sheets!, m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), rows = Array.from({ length: 24 }, (_, i) => s.rows.find(r => r.index === i) ?? s.rows[0]);
  const tile = uniformArray(rows.map(r => 1 / r.tile), 'float'), layer = uniformArray(rows.map(r => r.layer), 'float'), metal = uniformArray(rows.map(r => r.metalness), 'float'), glow = uniformArray(rows.map(r => r.index === 9 ? 1 : 0), 'float'), cloth = uniformArray(rows.map(r => r.index === 8 ? 1 : 0), 'float'), uvm = varying(attribute('uvm', 'vec3')), tint = varying(attribute('tint', 'vec4'));
  m.colorNode = Fn(() => {
    const p = positionWorld, id = int(uvm.z.add(0.5)).toVar(), uv = uvm.xy.mul(tile.element(id)).toVar(), lay = int(layer.element(id).add(0.5)), A = texture(s.a, uv).depth(lay).toVar(), Q = texture(s.n, uv).depth(lay).toVar(), n0 = normalize(normalWorld).mul(LOOK.real ? 1 : 1), n = bent(n0, p, uv, Q.xy.mul(2).sub(1)).toVar(); void faceDirection; void mix; void vec2;
    seeThrough(p, key === 'ridden' || key === 'flag' ? float(0) /* rails are low and flagpoles thin: they never hide the rider */ : float(1).sub(cloth.element(id)) /* a flag you pass stays whole: it is gone in a blink */, cloth.element(id)); const near = smoothstep(95, 70, p.sub(env.rider).length()), vis = sunHigh(p).mul(mix(float(1), shadowNode, near));
    return haze(lit(p, { albedo: A.rgb.mul(tint.rgb), n, rough: key === 'ridden' && LOOK.real ? max(A.a, 0.6) : A.a, metal: key === 'ridden' && LOOK.real ? metal.element(id).mul(0.3) : metal.element(id) /* frosted steel: a clean mirror showed nothing but blue sky */, ao: Q.z.mul(tint.a), vis, thin: cloth.element(id).mul(0.5), glow: A.rgb.mul(tint.rgb).mul(glow.element(id)).mul(0.9) }), p);
  })();
  // A flagpole is thinner than the shadow picture can hold: in there it is drawn thicker, or its shadow breaks up into a smear
  if (key === 'flag' && LOOK.real) m.castShadowPositionNode = N.positionLocal.add(N.normalLocal.mul(0.035));
  mats.set(key, m); return m;
}

/** Many copies of one model. Each frame, the ones in view are handed to the right level of detail. */
export class Crowd {
  readonly group = new THREE.Group(); private meshes: THREE.InstancedMesh[]; private n: number[]; private ball = new THREE.Sphere(); static fr = new THREE.Frustum(); static eye = new THREE.Vector3(); private static m = new THREE.Matrix4();
  constructor(readonly art: ArtModel, mat: THREE.Material, readonly max: number, readonly far: [number, number, number], shadow = true) {
    this.meshes = art.lods.map((g, l) => { const m = new THREE.InstancedMesh(g, mat, Math.max(1, max)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = shadow && l < Math.max(1, art.lods.length - 1); m.count = 0; this.group.add(m); return m; }); this.n = art.lods.map(() => 0);
  }
  static look(cam: THREE.PerspectiveCamera) { Crowd.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); Crowd.fr.setFromProjectionMatrix(Crowd.m, cam.coordinateSystem); Crowd.eye.copy(cam.position); }
  begin() { this.n.fill(0); }
  add(m: THREE.Matrix4) { const c = this.ball.center.copy(this.art.mid).applyMatrix4(m), d = c.distanceTo(Crowd.eye); if (d > this.far[2]) return; this.ball.radius = this.art.radius * m.getMaxScaleOnAxis(); if (d > 90 && !Crowd.fr.intersectsSphere(this.ball)) return; const l = Math.max(0, (d < this.far[0] ? 0 : d < this.far[1] ? 1 : 2) + this.meshes.length - 3); /* phones have no closest level */ if (this.n[l] >= this.max) return; m.toArray(this.meshes[l].instanceMatrix.array as Float32Array, this.n[l]++ * 16); }
  end() { this.meshes.forEach((m, l) => { m.count = this.n[l]; m.visible = m.count > 0; if (m.visible) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; } }); }
  /** Behind the loading screen: one copy of each level, so its shader is ready. */
  warm() { for (const m of this.meshes) { m.count = 1; m.visible = true; } }
}
/** Models loaded so far, by name. */
export const ART: Record<string, ArtModel> = {};
export async function loadArt(small: boolean): Promise<void> {
  const names = ['lift-tower', 'lift-station', 'lift-chair', 'lift-cabin']; const [, ...got] = await Promise.all([loadSheets(small), ...names.map(model)]); names.forEach((n, i) => { ART[n] = got[i] as ArtModel; });
}
