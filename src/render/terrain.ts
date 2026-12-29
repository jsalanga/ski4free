import * as THREE from 'three/webgpu';
import type { MountainAssets } from '../core/heightfield';
import { env, haze, noise } from './env';
import { LOOK, SHADE, skyLight, snowReal, sunLight } from './real';
import { N } from './tsl';
const { attribute, positionGeometry, vec2, vec3, vec4, float, int, ivec2, floor, fract, clamp, mix, smoothstep, textureLoad, texture, positionWorld, cameraPosition, normalize, dot, max, min, pow, abs, sin, cos, varying, uniform, length, Fn, If, reflect, step } = N;

const GRID = 32, HALF = 2048;
export class Terrain {
  readonly group = new THREE.Group();
  readonly surfTex: THREE.DataTexture; readonly heightTex: THREE.DataTexture; readonly coverTex: THREE.DataTexture;
  private mesh: THREE.Mesh; private inst: THREE.InstancedBufferAttribute; private geo: THREE.InstancedBufferGeometry;
  private camU = uniform(new THREE.Vector3()); private minmax: Float32Array[] = []; private frustum = new THREE.Frustum(); private box = new THREE.Box3(); private m4 = new THREE.Matrix4();
  private surf: Uint16Array; private groomTex: THREE.DataTexture; private groom = new Uint16Array(1024 * 1024 * 4);
  /** Heights as drawn: the ground plus the drifts. */ private shown!: Float32Array;
  lodScale = 2.7;
  /** Fraction 0..1 of sunlight reaching a world position; shared with trees and props. */
  sunBaked: (wp: any, withTrees?: boolean) => any;
  dispose() { for (const t of [this.heightTex, this.surfTex, this.coverTex, this.groomTex, this.farMap]) t?.dispose(); }
  constructor(readonly a: MountainAssets, shadowNode: any, rock?: Uint8Array) {
    // Ground trees with soft occlusion in the 4 m cover map
    { const c = a.cover, t = a.trees; for (let i = 0; i < t.count; i++) { const u = t.x[i] / 4 + 512, v = t.z[i] / 4 + 512, iu = Math.floor(u), iv = Math.floor(v); for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const x = iu + p, y = iv + q; if (x < 0 || y < 0 || x > 1023 || y > 1023) continue; const w = (1 - Math.abs(u - x)) * (1 - Math.abs(v - y)), k = (y * 1024 + x) * 4 + 3; c[k] = Math.max(70, c[k] * (1 - 0.42 * w)); } } }
    const f = a.field, n = f.n; this.shown = f.data; if (f.lift) { this.shown = new Float32Array(f.data); for (let i = 0; i < f.lift.length; i++) this.shown[i] += f.lift[i]; }
    this.heightTex = new THREE.DataTexture(this.shown as any, n, n, THREE.RedFormat, THREE.FloatType); this.heightTex.magFilter = this.heightTex.minFilter = THREE.NearestFilter; this.heightTex.needsUpdate = true;
    this.surf = new Uint16Array(n * n * 4); this.bakeNormals();
    this.surfTex = new THREE.DataTexture(this.surf as any, n, n, THREE.RGBAFormat, THREE.HalfFloatType); this.surfTex.magFilter = THREE.LinearFilter; this.surfTex.minFilter = THREE.LinearMipmapLinearFilter; this.surfTex.generateMipmaps = true; this.surfTex.anisotropy = 8;
    let cover = a.cover; if (rock) { cover = new Uint8Array(a.cover); for (let i = 0; i < rock.length; i++) if (rock[i] > cover[i * 4 + 1]) cover[i * 4 + 1] = rock[i]; } /* a copy: what you ride on keeps its own map */
    this.coverTex = new THREE.DataTexture(cover as any, a.json.cover.size, a.json.cover.size, THREE.RGBAFormat); this.coverTex.magFilter = THREE.LinearFilter; this.coverTex.minFilter = THREE.LinearMipmapLinearFilter; this.coverTex.generateMipmaps = true; this.coverTex.needsUpdate = true;
    const uvS = (p: any) => p.xz.div(2).add(n / 2 + 0.5).div(n), uvC = (p: any) => p.xz.div(4).add(512.5).div(1024);
    this.sunBaked = (wp, trees = true) => { const t = texture(this.surfTex, uvS(wp)); return trees ? t.w : t.z; };
    this.buildMinMax(); this.groomTex = new THREE.DataTexture(this.groom as any, 1024, 1024, THREE.RGBAFormat, THREE.HalfFloatType); this.groomTex.magFilter = this.groomTex.minFilter = THREE.LinearFilter; this.groomTex.needsUpdate = true;

    // Quadtree patches: one grid, instanced, morphing between detail levels
    const g = new THREE.InstancedBufferGeometry(), v: number[] = [], ix: number[] = [];
    for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) v.push(i, 0, j);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const k = j * (GRID + 1) + i, q = k + GRID + 1; if ((i + j) & 1) ix.push(k, q, k + 1, k + 1, q, q + 1); else ix.push(k, q, q + 1, k, q + 1, k + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix);
    this.inst = new THREE.InstancedBufferAttribute(new Float32Array(1200 * 3), 3); this.inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('patch3', this.inst); g.instanceCount = 0; this.geo = g;

    const mat = new THREE.MeshBasicNodeMaterial(); mat.fog = false;
    const p3 = attribute('patch3', 'vec3'), lod = uniform(this.lodScale), heightTex = this.heightTex;
    const loadH = (i: any) => textureLoad(heightTex, clamp(i, ivec2(0, 0), ivec2(n - 1, n - 1))).x;
    const spline = Fn(([xz]: any) => {
      const uv = clamp(xz.div(2).add(n / 2), vec2(1), vec2(n - 3)), b = floor(uv), f = uv.sub(b), i = ivec2(b), f2 = f.mul(f), f3 = f2.mul(f);
      const w0 = float(1).sub(f.mul(3)).add(f2.mul(3)).sub(f3).div(6), w1 = float(4).sub(f2.mul(6)).add(f3.mul(3)).div(6), w2 = float(1).add(f.mul(3)).add(f2.mul(3)).sub(f3.mul(3)).div(6), w3 = f3.div(6);
      const row = (dy: number) => { const o = (dx: number) => loadH(i.add(ivec2(dx, dy))); return o(-1).mul(w0.x).add(o(0).mul(w1.x)).add(o(1).mul(w2.x)).add(o(2).mul(w3.x)); };
      return row(-1).mul(w0.y).add(row(0).mul(w1.y)).add(row(1).mul(w2.y)).add(row(2).mul(w3.y));
    });
    const cell = p3.z.div(GRID), raw = p3.xy.add(positionGeometry.xz.mul(cell)), dist = length(raw.sub(this.camU.xz)), rng = p3.z.mul(lod);
    const morph = smoothstep(rng.mul(1.35), rng.mul(1.85), dist), odd = fract(positionGeometry.xz.mul(0.5)).mul(2), xz = raw.sub(odd.mul(cell).mul(morph));
    mat.positionNode = vec3(xz.x, spline(xz), xz.y);
    mat.colorNode = this.snowShader(uvS, uvC, shadowNode);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.group.add(this.mesh);
    this.group.add(this.buildFar());
    if (LOOK.real && this.farColor) { // the last stretch of detailed ground takes on the colours of the far mountains, so no straight edge shows between them
      const near = mat.colorNode as any, far = this.farColor, p = positionWorld, edge = smoothstep(1560, 1990, max(abs(p.x), abs(p.z)).add(noise(p.xz.mul(0.0061)).x.sub(0.5).mul(170))).mul(smoothstep(130, 380, p.sub(cameraPosition).length())); // never on snow close by: some runs lie near the border
      mat.colorNode = Fn(() => { const c = vec3(near.xyz).toVar(), e = edge.toVar(); If(e.greaterThan(0.002), () => { c.assign(mix(c, vec3(far.xyz), e)); }); return c; })();
    }
  }
  /** The groomer's map read as one smooth curve: joined up straight from point to point, grooves would kink every four metres in a bend. */
  private groomAt(uv: any) {
    if (!LOOK.real) return texture(this.groomTex, uv);
    // Blended here and not by the graphics card, which only knows 256 steps between two points: 1.6 cm, seen as stairs along every groove
    const st = uv.mul(1024).sub(0.5), b = floor(st), i = ivec2(b), f = st.sub(b).toVar(), f2 = f.mul(f), f3 = f2.mul(f), w = [float(1).sub(f.mul(3)).add(f2.mul(3)).sub(f3).div(6).toVar(), float(4).sub(f2.mul(6)).add(f3.mul(3)).div(6).toVar(), float(1).add(f.mul(3)).add(f2.mul(3)).sub(f3.mul(3)).div(6).toVar(), f3.div(6).toVar()];
    let sum: any = vec4(0); for (let y = 0; y < 4; y++) { let row: any = vec4(0); for (let x = 0; x < 4; x++) row = row.add(textureLoad(this.groomTex, clamp(i.add(ivec2(x - 1, y - 1)), ivec2(0, 0), ivec2(1023, 1023))).mul(w[x].x)); sum = sum.add(row.mul(w[y].y)); }
    return sum.toVar();
  }
  private snowShader(uvS: any, uvC: any, shadowNode: any) {
    const p = positionWorld, s = texture(this.surfTex, uvS(p)), c = texture(this.coverTex, uvC(p));
    const gr = this.groomAt(uvC(p)); return snowSurface(p, s.x, s.y, s.z, s.w, c, shadowNode, gr);
  }
  /** Same snow as the terrain for park features, using the feature's own geometric normal. */
  private featureMat: THREE.MeshBasicNodeMaterial | null = null;
  featureMaterial(shadowNode: any) {
    if (this.featureMat) return this.featureMat;
    const m = new THREE.MeshBasicNodeMaterial(), n = this.a.field.n, p = positionWorld, uv = p.xz.div(2).add(n / 2 + 0.5).div(n), s = texture(this.surfTex, uv), g = N.normalWorld, uc = p.xz.div(4).add(512.5).div(1024);
    m.colorNode = snowSurface(p, g.x, g.z, s.z, s.w, texture(this.coverTex, uc), shadowNode, this.groomAt(uc), true); return this.featureMat = m;
  }
  /** Stores metres across the active course so corduroy follows the run. R = lateral distance, G = groomed amount, BA = place along the run as a turn of 96 m (for old ski tracks). */
  setCourse(line: [number, number, number, number][]) {
    const g = this.groom, best = new Float32Array(1024 * 1024).fill(1e9), H = THREE.DataUtils.toHalfFloat; g.fill(0); let gone = 0;
    for (let i = 0; i < line.length - 1; i++) { const [ax, , az, hw] = line[i], [bx, , bz] = line[i + 1], dx = bx - ax, dz = bz - az, q = dx * dx + dz * dz || 1, ql = Math.sqrt(q), ci = Math.round(ax / 4 + 512), cj = Math.round(az / 4 + 512);
      for (let b = -14; b <= 14; b++) for (let a = -14; a <= 14; a++) { const u = ci + a, v = cj + b; if (u < 0 || v < 0 || u > 1023 || v > 1023) continue; const x = (u - 512) * 4 - ax, z = (v - 512) * 4 - az, t = Math.max(0, Math.min(1, (x * dx + z * dz) / q)), ex = x - dx * t, ez = z - dz * t, d = ex * ex + ez * ez, k = v * 1024 + u; if (d < best[k]) { best[k] = d; const s = (z * dx - x * dz) / ql, e = Math.max(0, Math.min(1, (hw + 3 - Math.sqrt(d)) / (LOOK.real ? Math.max(5, (hw - 5) * 0.95) : 5))); /* wide runs are freshly groomed down the middle and skied out towards the sides */ g[k * 4] = H(s); g[k * 4 + 1] = H(e); const w = (gone + t * ql) / 96 * Math.PI * 2; g[k * 4 + 2] = H(Math.sin(w)); g[k * 4 + 3] = H(Math.cos(w)); } } gone += ql; }
    this.groomTex.needsUpdate = true;
  }
  private bakeNormals() {
    const { n, s } = this.a.field, data = this.shown, o = this.surf, H = THREE.DataUtils.toHalfFloat, one = H(1);
    for (let j = 0; j < n; j++) { const u = Math.max(j - 1, 0) * n, d = Math.min(j + 1, n - 1) * n, r = j * n; for (let i = 0; i < n; i++) { const dx = (data[r + Math.min(i + 1, n - 1)] - data[r + Math.max(i - 1, 0)]) / (2 * s), dz = (data[d + i] - data[u + i]) / (2 * s), l = 1 / Math.sqrt(dx * dx + dz * dz + 1), k = (r + i) * 4; o[k] = H(-dx * l); o[k + 1] = H(-dz * l); o[k + 2] = one; o[k + 3] = one; } }
  }
  /** The mountains around, 64 m apart: slope (x, z), sun past the other ridges, and hollow or crest. */
  private farMap: THREE.DataTexture | null = null;
  private farTexture() {
    if (this.farMap) return this.farMap; const n = this.a.json.far.size, t = this.farMap = new THREE.DataTexture(new Uint16Array(n * n * 4) as any, n, n, THREE.RGBAFormat, THREE.HalfFloatType), o = t.image.data as unknown as Uint16Array, d = this.a.far, s = this.a.json.far.spacing, H = THREE.DataUtils.toHalfFloat, one = H(1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i, l = i ? k - 1 : k, r = i < n - 1 ? k + 1 : k, u = j ? k - n : k, v = j < n - 1 ? k + n : k, L = i > 2 ? k - 3 : k, R = i < n - 3 ? k + 3 : k, U = j > 2 ? k - 3 * n : k, V = j < n - 3 ? k + 3 * n : k; o[k * 4] = H((d[l] - d[r]) / (2 * s)); o[k * 4 + 1] = H((d[u] - d[v]) / (2 * s)); o[k * 4 + 2] = one; o[k * 4 + 3] = H(Math.max(-1, Math.min(1, (d[k] - (d[L] + d[R] + d[U] + d[V]) / 4) / 45))); }
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
  }
  private bakeFarSun(sun: THREE.Vector3) {
    if (!this.farMap) return; const d = this.a.far, n = this.a.json.far.size, o = this.farMap.image.data as unknown as Uint16Array, H = THREE.DataUtils.toHalfFloat, major = Math.abs(sun.z) >= Math.abs(sun.x), md = major ? sun.z : sun.x, mi = (major ? sun.x : sun.z) / Math.abs(md), up = md > 0, drop = sun.y / Math.hypot(sun.x, sun.z) * this.a.json.far.spacing * Math.hypot(1, mi);
    let prev = new Float32Array(n).fill(-1e6), cur = new Float32Array(n);
    for (let a = 0; a < n; a++) { const row = up ? n - 1 - a : a; for (let b = 0; b < n; b++) { const q = Math.max(0, Math.min(n - 1.001, b + mi)), i = q | 0, f = q - i, from = prev[i] * (1 - f) + prev[i + 1] * f - drop, k = major ? row * n + b : b * n + row; o[k * 4 + 2] = H(1 - Math.min(1, Math.max(0, (from - d[k] + 6) / 30))); cur[b] = Math.max(from, d[k]); } [prev, cur] = [cur, prev]; }
    this.farMap.needsUpdate = true;
  }
  /** Sweeps the sun across the heightfield once per preset: long terrain and tree shadows for free at run time. */
  bakeSun(sun: THREE.Vector3) {
    const { n, s } = this.a.field, data = this.shown, tr = this.a.trees, occ = new Float32Array(data), H = THREE.DataUtils.toHalfFloat, one = H(1), lut = new Uint16Array(256); for (let i = 0; i < 256; i++) lut[i] = H(i / 255);
    for (let t = 0; t < tr.count; t++) { const i = Math.round(tr.x[t] / s + n / 2), j = Math.round(tr.z[t] / s + n / 2); if (i > 0 && j > 0 && i < n && j < n) { const k = j * n + i, y = data[k] + tr.h[t] * 0.8; if (y > occ[k]) occ[k] = y; } }
    const hx = sun.x, hz = sun.z, major = Math.abs(hz) >= Math.abs(hx), md = major ? hz : hx, mi = (major ? hx : hz) / Math.abs(md), dir = md > 0 ? 1 : -1;
    const drop = sun.y / Math.hypot(hx, hz) * s * Math.hypot(1, mi);
    const tops = LOOK.models ? [new Float32Array(n * n), new Float32Array(n * n)] : null; const run = (src: Float32Array, ch: number) => {
      let prev = new Float32Array(n).fill(-1e6), cur = new Float32Array(n);
      for (let a = 0; a < n; a++) { const row = dir > 0 ? n - 1 - a : a;
        for (let b = 0; b < n; b++) { const q = b + mi, qi = Math.floor(q), f = q - qi, p0 = qi >= 0 && qi < n ? prev[qi] : -1e6, p1 = qi + 1 >= 0 && qi + 1 < n ? prev[qi + 1] : -1e6;
          const from = (p0 < -1e5 || p1 < -1e5 ? -1e6 : p0 * (1 - f) + p1 * f) - drop, k = major ? row * n + b : b * n + row, lit = 1 - Math.min(1, Math.max(0, (from - data[k] - 0.15) / 1.6));
          this.surf[k * 4 + ch] = lut[(lit * 255) | 0]; cur[b] = Math.max(from, src[k]); if (tops) tops[ch - 2][k] = Math.max(from, data[k] - 60); }
        const t = prev; prev = cur; cur = t; }
    };
    this.bakeFarSun(sun); run(data, 2); run(occ, 3); this.surfTex.needsUpdate = true;
    if (tops) { const t = SHADE.own(), o = t.image.data as unknown as Uint16Array, m = n / 2;
      // The ridges' shadow is a little uneven from line to line, which fog would show as curtains: smooth it
      let ridge = new Float32Array(m * m), tmp = new Float32Array(m * m); for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const k = j * 2 * n + i * 2, T = tops[0]; ridge[j * m + i] = (T[k] + T[k + 1] + T[k + n] + T[k + n + 1]) / 4; }
      for (let pass = 0; pass < 4; pass++) { const st = pass % 2 ? m : 1, R = pass < 2 ? 2 : 4; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const c = pass % 2 ? j : i, a = Math.max(-R, -c), b = Math.min(R, m - 1 - c), k = j * m + i; let s = 0; for (let u = a; u <= b; u++) s += ridge[k + u * st]; tmp[k] = s / (b - a + 1); } [ridge, tmp] = [tmp, ridge]; }
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const k = (j * 2 * n + i * 2), q = (j * m + i) * 4, av = (a: Float32Array) => H((a[k] + a[k + 1] + a[k + n] + a[k + n + 1]) / 4); o[q] = av(data as Float32Array); o[q + 1] = H(ridge[j * m + i]); o[q + 2] = av(tops[1]); o[q + 3] = one; } t.needsUpdate = true; SHADE.on.value = 1; }
  }
  private buildMinMax() {
    // min/max heights per 32 m leaf, then reduced upwards for culling
    const { n } = this.a.field, data = this.shown, q = 128, leaf = new Float32Array(q * q * 2);
    for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { let a = 1e9, b = -1e9; for (let y = j * 16; y <= Math.min(j * 16 + 16, n - 1); y += 2) for (let x = i * 16; x <= Math.min(i * 16 + 16, n - 1); x += 2) { const v = data[y * n + x]; if (v < a) a = v; if (v > b) b = v; } leaf[(j * q + i) * 2] = a - 1; leaf[(j * q + i) * 2 + 1] = b + 1; }
    this.minmax[0] = leaf; for (let l = 1, s = q; s > 1; l++) { const p = this.minmax[l - 1], h = s / 2, o = new Float32Array(h * h * 2); for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) { let a = 1e9, b = -1e9; for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = ((j * 2 + y) * s + i * 2 + x) * 2; a = Math.min(a, p[k]); b = Math.max(b, p[k + 1]); } o[(j * h + i) * 2] = a; o[(j * h + i) * 2 + 1] = b; } this.minmax[l] = o; s = h; }
  }
  update(cam: THREE.PerspectiveCamera) {
    this.camU.value.copy(cam.position); this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4, cam.coordinateSystem);
    let c = 0; const arr = this.inst.array as Float32Array, px = cam.position.x, pz = cam.position.z;
    const visit = (l: number, i: number, j: number) => {
      const size = 32 << l, x = i * size - HALF, z = j * size - HALF, q = 128 >> l, k = (j * q + i) * 2, mm = this.minmax[l];
      this.box.min.set(x, mm[k], z); this.box.max.set(x + size, mm[k + 1], z + size); if (!this.frustum.intersectsBox(this.box)) return;
      const dx = Math.max(x - px, 0, px - x - size), dz = Math.max(z - pz, 0, pz - z - size), d = Math.hypot(dx, dz);
      if (l > 0 && d < size * this.lodScale * 0.925) { visit(l - 1, i * 2, j * 2); visit(l - 1, i * 2 + 1, j * 2); visit(l - 1, i * 2, j * 2 + 1); visit(l - 1, i * 2 + 1, j * 2 + 1); return; }
      if (c < 1200) { arr[c * 3] = x; arr[c * 3 + 1] = z; arr[c * 3 + 2] = size; c++; }
    };
    visit(7, 0, 0); this.geo.instanceCount = c; this.inst.needsUpdate = true; return c;
  }
  /** Big Bear Lake's surface in the survey, metres above sea level. It lies outside the detailed map, so only the skyline draws it. */
  private static LAKES: Record<string, number> = { 'snow-summit': 2051.3, 'bear-mountain': 2051.3 };
  /** Sierra skyline: rings stretching from the edge of the detailed map out to 32 km. */
  private buildFar() {
    const { far, json, field } = this.a, fn = json.far.size, fs = json.far.spacing, A = 720, R = 110, pos = new Float32Array(A * R * 3), nor = new Float32Array(A * R * 3), wet = new Float32Array(A * R), ix: number[] = [], lake = (Terrain.LAKES[json.id] ?? 1e6) - json.baseElevation;
    const F = (x: number, z: number) => { const u = Math.min(fn - 1.001, Math.max(0, x / fs + fn / 2)), v = Math.min(fn - 1.001, Math.max(0, z / fs + fn / 2)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * fn + i; return (far[k] * (1 - a) + far[k + 1] * a) * (1 - b) + (far[k + fn] * (1 - a) + far[k + fn + 1] * a) * b; };
    for (let r = 0; r < R; r++) for (let a = 0; a < A; a++) {
      const th = a / A * Math.PI * 2, c = Math.cos(th), s = Math.sin(th), sq = 1 / Math.max(Math.abs(c), Math.abs(s)), t = r / (R - 1), rad = 2040 * Math.pow(15.4, t), w = Math.min(1, t * 6), m = rad * (sq * (1 - w) + w), x = c * m, z = s * m, k = (r * A + a) * 3;
      let y = F(x, z); if (Math.abs(x) < 2042 && Math.abs(z) < 2042) y = field.base(Math.max(-2042, Math.min(2042, x)), Math.max(-2042, Math.min(2042, z))) - (r ? 0 : 0.5); if (rad > 28000) y -= (rad - 28000) * 0.1;
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; const e = Math.max(50, rad * 0.008), dx = (F(x + e, z) - F(x - e, z)) / (2 * e), dz = (F(x, z + e) - F(x, z - e)) / (2 * e), l = 1 / Math.hypot(dx, dz, 1); nor[k] = -dx * l; nor[k + 1] = l; nor[k + 2] = -dz * l; if (rad < 14000 && lake < 1e5) { let w = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (Math.abs(F(x + u * 32, z + v * 32) - lake) < 0.8) w++; wet[r * A + a] = w / 25; } /* averaged, so the shore is a smooth line and not the survey's 64 m steps */
    }
    for (let r = 0; r < R - 1; r++) for (let a = 0; a < A; a++) { const p = r * A + a, q = r * A + (a + 1) % A, u = p + A, v = q + A; ix.push(p, q, u, q, v, u); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('wet', new THREE.BufferAttribute(wet, 1)); g.setIndex(ix);
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), p = positionWorld, real = LOOK.real, fuv0 = p.xz.div(fs).add(fn / 2 + 0.5), fuvF = fract(fuv0.sub(0.5)), fuv = floor(fuv0.sub(0.5)).add(fuvF.mul(fuvF).mul(float(3).sub(fuvF.mul(2)))).add(0.5).div(fn), M = real ? mix(texture(this.farTexture(), fuv), texture(this.farTexture(), fuv0.div(fn)), 0.5) : vec4(0, 0, 1, 0), nn = real ? normalize(vec3(M.x, 1, M.y)) : normalize(varying(attribute('normal', 'vec3'))), nz = noise(p.xz.mul(0.0011)), rotP = vec2(p.x.mul(0.8).add(p.z.mul(0.6)), p.z.mul(0.8).sub(p.x.mul(0.6))), nf = mix(noise(p.xz.mul(0.0019)), noise(rotP.mul(0.0031)), 0.5);
    const l = dot(nn, env.sunDir), steep = float(1).sub(nn.y), rock = smoothstep(0.12, 0.26, steep.add(nf.z.sub(0.5).mul(0.08))), treeLine = smoothstep(820, 420, p.y.add(nz.z.sub(0.5).mul(420))), forest = treeLine.mul(smoothstep(0.06, 0.48, nz.x.mul(0.35).add(nz.z.mul(0.35)).add(nf.z.mul(0.3))).mul(0.8).add(0.2)).mul(mix(float(1), smoothstep(0.25, 0.6, mix(noise(p.xz.mul(0.0057)).z, noise(rotP.mul(0.0087)).z, 0.5)).mul(json.id === 'mammoth' ? 0.45 : 0.2).add(json.id === 'mammoth' ? 0.55 : 0.72), smoothstep(5200, 2200, p.sub(cameraPosition).length()))).mul(float(1).sub(rock.mul(0.75)));
    const away = p.sub(cameraPosition).length(), b1 = noise(p.xz.mul(0.00037)), b2 = noise(rotP.mul(0.00131)), patch = smoothstep(0.45, 0.55, b1.x.mul(0.55).add(b2.z.mul(0.45))), fall2 = normalize(M.xy.add(vec2(1e-4, 0))), side2 = vec2(fall2.y.negate(), fall2.x), /* gullies that run down the real slope: waves across it, shared between neighbouring cells so they never tear */
      gullies = (size: number, wave: number, seed: number) => { const q = p.xz.div(size), id = floor(q); let sum: any = float(0), all: any = float(0); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const c = id.add(vec2(i, j)), r = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3))).add(seed)).mul(43758.5453)), e = q.sub(c).sub(0.5).sub(r.sub(0.5).mul(0.7)), w = max(float(1.35).sub(dot(e, e)), 0).pow(3); sum = sum.add(sin(dot(e, side2).mul(size * 6.2832 / wave).add(r.x.mul(6.2832))).mul(w)); all = all.add(w); } return sum.div(all.max(0.05)); },
      cut = real ? side2.mul(gullies(420, 330, 1).mul(0.27).add(gullies(170, 120, 5).mul(smoothstep(8000, 3000, away)).mul(0.34)).add(gullies(74, 52, 9).mul(smoothstep(4500, 1800, away)).mul(0.24)).add(gullies(27, 17, 13).mul(smoothstep(1900, 700, away)).mul(0.2)).add(noise(p.xz.mul(0.045)).z.sub(0.5).mul(smoothstep(1500, 500, away)).mul(0.55)).mul(smoothstep(0, 0.13, steep).mul(0.9).add(0.03)).mul(smoothstep(20000, 6000, away))) : vec2(0),
      bn = real ? normalize(vec3(M.x.mul(1.25).add(cut.x), 1, M.y.mul(1.25).add(cut.y))) : nn, bl = real ? smoothstep(0, 1, dot(bn, env.sunDir).div(max(env.sunDir.y, 0.22)).max(0).mul(0.72)).mul(M.z) : l, glow = (k: number) => sunLight().mul(bl).mul(k).add(skyLight(bn));
    const lit = smoothstep(-0.05, 0.12, l).mul(0.5).add(smoothstep(0.25, 0.4, l).mul(0.5)), sn = mix(env.shade.mul(0.82), mix(vec3(1), env.sun, 0.62).mul(env.sunPower).mul(0.965), lit), rk = vec3(0.16, 0.15, 0.2).mul(mix(env.shade, env.sun.mul(1.7), lit)), fo = vec3(0.045, 0.1, 0.12).mul(mix(env.bounce, env.sun.mul(1.8), lit));
    // The Wasatch in winter: open snow in the valleys and on sunny sides, forest mostly on the shaded north faces
    const utah = json.id === 'park-city' || json.id === 'canyons', woods = utah ? forest.mul(smoothstep(-300, -60, p.y.add(nz.x.sub(0.5).mul(260)))).mul(smoothstep(0.1, -0.16, nn.z.add(nf.z.sub(0.5).mul(0.22))).mul(0.8).add(0.12)) : forest;
    // Seen from near, Utah's steep banks are snow with a few outcrops, not one grey smear
    const crags = mix(float(0.55), smoothstep(0.56, 0.64, noise(rotP.mul(0.019)).z.mul(0.55).add(noise(p.xz.mul(0.057)).z.mul(0.45))).mul(smoothstep(0.42, 0.62, noise(rotP.mul(0.0043)).x)).mul(0.42), smoothstep(4200, 1800, away));
    // In the shade, gullies and wind-packed snow still turn towards or away from the bright side of the sky
    const relief = float(1).add(dot(cut, normalize(env.sunDir.xz.add(vec2(1e-4, 0)))).mul(1.5).add(noise(p.xz.mul(0.0131)).z.sub(0.5).mul(0.3)).add(noise(vec2(p.x.mul(0.82).add(p.z.mul(0.57)).mul(0.03), p.z.mul(0.82).sub(p.x.mul(0.57)).mul(0.011))).x.sub(0.5).mul(0.34).mul(smoothstep(2600, 900, away))).mul(smoothstep(0.5, 0.05, bl)).mul(smoothstep(6000, 2500, away))).clamp(0.74, 1.2);
    const col = real ? mix(mix(vec3(0.9, 0.93, 0.97), vec3(0.17, 0.15, 0.145), real ? smoothstep(0.1, 0.24, float(1).sub(bn.y).add(M.w.mul(0.05)).add(nf.z.sub(0.5).mul(0.1))).mul(utah ? crags : 0.85) : rock), vec3(0.035, 0.062, 0.06).mul(nf.z.add(0.5)), woods.mul(mix(float(0.7), smoothstep(0.3, 0.62, mix(noise(rotP.mul(0.031)).z, noise(p.xz.mul(0.017)).x, 0.5)).mul(0.5).add(0.45), smoothstep(3400, 1500, away)).mul(patch.mul(0.85).add(0.2).add(M.w.negate().mul(0.5)).clamp(0, 1)))).mul(glow(0.8)).mul(relief) : mix(mix(sn, rk, rock.mul(utah ? 0.5 : 0.85)), fo, woods.mul(0.92));
    this.farColor = haze(col, p);
    if (wet.some(v => v > 0)) { // open water: dark blue, the sky towards the far shore, and a path of light under the sun
      const near = varying(attribute('wet', 'float')), w = smoothstep(0.44, 0.56, near.add(nf.z.sub(0.5).mul(0.12))), shore = smoothstep(0.12, 0.4, near), v = normalize(cameraPosition.sub(p)), rp = noise(p.xz.mul(0.006)), h = normalize(v.add(env.sunDir).add(vec3(rp.x.sub(0.5).mul(0.09), 0, rp.y.sub(0.5).mul(0.09)))), water = mix(vec3(0.015, 0.075, 0.17).mul(env.bounce.add(0.35)), env.skyMid.mul(0.62), pow(float(1).sub(max(v.y, 0)), 5).mul(0.75)).mul(rp.z.sub(0.5).mul(0.3).add(1.12)).add(env.sun.mul(pow(max(h.y, 0), 260).mul(1.1)));
      m.colorNode = mix(mix(haze(col, p), haze(sn.mul(0.98), p), shore.mul(0.8)), mix(water, haze(water, p), 0.5), w); return this.skyline(g, m);
    }
    m.colorNode = haze(col, p); return this.skyline(g, m);
  }
  private farColor: any = null;
  private skyline(g: THREE.BufferGeometry, m: THREE.Material) {
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
  }
}

/** The signature snow: cel-toned light over realistic micro detail, corduroy, wind ripples, rock and sparkle. */
export function snowSurface(p: any, nx: any, nz: any, sunTerrain: any, sunTrees: any, cover: any, shadowNode: any, gr: any, built = false) {
  if (LOOK.real) return snowReal(p, nx, nz, sunTerrain, sunTrees, cover, shadowNode, gr, built);
  const v = cameraPosition.sub(p), d = v.length(), view = v.div(d), near = smoothstep(70, 8, d), mid = smoothstep(420, 60, d);
  const macro = normalize(vec3(nx, max(float(1).sub(nx.mul(nx)).sub(nz.mul(nz)), 0.01).sqrt(), nz));
  const n1 = noise(p.xz.mul(0.021)), n2 = noise(p.xz.mul(0.13)), n3 = noise(p.xz.add(vec2(p.y.mul(0.6), p.y.mul(-0.5))).mul(0.9)), nBig = noise(p.xz.mul(0.0043).add(env.broad));
  const run = max(smoothstep(0.35, 0.7, cover.z), gr.y), off = float(1).sub(run);
  // Groomer corduroy runs down the fall line, in wavering passes
  const fall = normalize(vec2(nx, nz).add(vec2(0.0001, 0))), across = gr.x.add(n1.x.sub(0.5).mul(0.15)), gm = gr.y, cord = sin(across.mul(30)).mul(smoothstep(1.5, 0.5, N.fwidth(across.mul(30)))).mul(smoothstep(55, 14, d)).mul(gm).mul(0.14), pass_ = smoothstep(0.97, 1, abs(sin(across.mul(0.55)))).mul(gm).mul(smoothstep(230, 40, d));
  // Wind ripples and soft pillows off-piste
  const wdir = p.x.mul(0.82).add(p.z.mul(0.57)), rip = sin(wdir.mul(2.3).add(n2.x.mul(9)).add(n1.y.mul(14)).add(env.ripple)), ripple = rip.mul(off).mul(mid).mul(0.07).mul(smoothstep(0.35, 0.7, n1.z));
  const bump = vec2(n2.x.sub(0.5), n2.y.sub(0.5)).mul(mix(0.06, 0.2, off)).mul(mid).add(vec2(n3.x.sub(0.5), n3.y.sub(0.5)).mul(0.13).mul(near)).add(vec2(n1.x.sub(0.5), n1.y.sub(0.5)).mul(0.22).mul(off).mul(mid.mul(0.7).add(0.3)));
  const N1 = normalize(macro.add(vec3(bump.x.add(ripple.mul(0.82)).add(cord.mul(fall.y)), 0, bump.y.add(ripple.mul(0.57)).sub(cord.mul(fall.x)))));
  // Low suns are rescaled so flat snow sits safely inside a lit tone instead of flickering across an edge
  const l = dot(N1, env.sunDir).mul(float(0.5).div(max(env.sunDir.y, 0.2))), dyn = smoothstep(95, 70, length(p.sub(env.rider))), vis = mix(sunTrees, min(sunTerrain, shadowNode), dyn);
  // Soft cel tones that still read the shape of every roll
  const relief = noise(p.xz.mul(0.0125).add(env.broad)).z.sub(0.5).mul(0.5).add(n2.z.sub(0.5).mul(0.16).mul(mid)), ll = l.add(relief.mul(0.85)), tone = smoothstep(-0.1, 0.16, l).mul(0.42).add(smoothstep(0.24, 0.36, ll).mul(0.2)).add(smoothstep(0.52, 0.64, ll).mul(0.16)).add(smoothstep(0.55, 1.5, ll).mul(0.22)), lit = tone.mul(vis), fillL = dot(N1, normalize(vec3(env.sunDir.x.mul(-0.55), 0.75, env.sunDir.z.mul(-0.55)))), fill = mix(0.74, 1.14, smoothstep(0.5, 0.98, fillL));
  const ao = mix(0.62, 1, cover.w), skyAmt = N1.y.mul(0.5).add(0.5), shadeC = mix(env.shade, env.bounce, smoothstep(0.75, 1, skyAmt).mul(0.55).add(nBig.z.mul(0.18))).mul(ao).mul(fill);
  const sunC = mix(vec3(1), env.sun, 0.62).mul(env.sunPower).mul(0.965), away = smoothstep(0.03, -0.16, dot(macro.xz, normalize(env.sunDir.xz)));
  let col = mix(shadeC.mul(0.86), sunC.mul(vec3(1, 0.995, 0.985)), lit);
  col = col.mul(mix(vec3(1), vec3(0.83, 0.885, 0.965), away.mul(vis).mul(0.85))); // ground tilting away from the sun is a shade bluer, so rolls read at noon
  // Warm bleed along shadow edges, the painted-light trick
  const edge = smoothstep(0.02, 0.35, vis).mul(smoothstep(0.98, 0.6, vis)); col = col.add(env.hazeSun.mul(vec3(1, 0.55, 0.42)).mul(edge).mul(0.07));
  // Painted skies: soft cloud shadows drift over the open slopes, and sunlit snow picks up a little colour
  const cl = noise(p.xz.mul(0.0019).add(vec2(env.time.mul(0.0011), env.time.mul(0.0006)))).z.add(n1.z.sub(0.5).mul(0.12)), cs = smoothstep(0.53, 0.6, cl).mul(env.painted); col = mix(col, shadeC.mul(1.02), cs.mul(vis).mul(0.42)); col = mix(col, col.mul(mix(vec3(0.86, 0.93, 1.03), vec3(1.02, 0.995, 0.95), smoothstep(0.35, 0.65, nBig.x.mul(0.6).add(n1.x.mul(0.4))))), env.painted.mul(vis).mul(0.7));
  // Sun glaze and grooming lines
  const h = normalize(view.add(env.sunDir)), gl = pow(max(dot(N1, h), 0), 42).mul(0.16).mul(vis); col = col.add(sunC.mul(gl)); col = col.mul(float(1).sub(pass_.mul(0.1)));
  // Sky reflection at grazing angles keeps distant slopes from washing out
  const fres = pow(float(1).sub(max(dot(N1, view), 0)), 4); col = mix(col, env.skyMid.mul(1.05), fres.mul(0.3));
  // Sparkle
  const sp = p.xz.mul(1.7), spk = noise(sp).w, view2 = noise(sp.add(view.xz.mul(1.3))).w; col = col.add(sunC.mul(step(0.93, spk).mul(step(0.8, view2)).mul(near).mul(vis).mul(smoothstep(0, 0.3, l)).mul(env.painted.mul(1.4).add(1.5))));
  // Rock on steep faces, with snow caught on ledges
  const sq = p.xz.add(vec2(p.y.mul(0.9), p.y.mul(-0.7))), rg0 = noise(sq.mul(0.33)), strata = noise(vec2(p.x.add(p.z).mul(0.035), p.y.mul(0.11))), rn = noise(p.xz.mul(0.07)), rockAmt = smoothstep(0.38, 0.6, cover.y.add(rn.z.sub(0.5).mul(0.75)).add(strata.z.sub(0.5).mul(0.4)).add(rg0.z.sub(0.5).mul(0.5).mul(near)).sub(run.mul(0.6)));
  const rcc = mix(mix(vec3(0.13, 0.115, 0.135), vec3(0.4, 0.315, 0.275), strata.x), vec3(0.32, 0.31, 0.38), rn.y.mul(0.7)), rf = noise(vec2(p.x.add(p.z).mul(0.31), p.y.mul(0.62))), rg = noise(sq.mul(0.47)), rl = dot(normalize(macro.add(vec3(rn.x.sub(0.5), strata.y.sub(0.5).mul(0.6), rn.y.sub(0.5)).mul(1.5)).add(vec3(rf.x.sub(0.5), rf.z.sub(0.5), rg.y.sub(0.5)).mul(near.mul(1.3).add(0.3)))), env.sunDir).mul(1.25);
  const rc = rcc.mul(smoothstep(0.3, 0.42, rf.z).mul(0.45).add(0.6)); const rockC = rc.mul(mix(env.shade.mul(0.85), sunC.mul(1.5), smoothstep(0.02, 0.1, rl).mul(0.55).add(smoothstep(0.4, 0.5, rl).mul(0.45)).mul(vis))); col = mix(col, rockC, rockAmt);
  // Distant forest where individual trees are no longer drawn
  const ft = noise(p.xz.mul(0.045)), forest = smoothstep(0.25, 0.6, cover.x.add(ft.z.sub(0.5).mul(0.7))).mul(smoothstep(1300, 1900, d)); col = mix(col, vec3(0.05, 0.11, 0.12).mul(mix(env.bounce, env.sun.mul(1.8), lit)), forest.mul(0.9));
  return haze(col, p);
}
