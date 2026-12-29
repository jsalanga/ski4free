import * as THREE from 'three/webgpu';
import { CCOLS, CHUNK, COLS, CROWS, GRADE, HALF_W, Mountain, RELIEF_PERIOD, ROWS, ss, TREE_CAP, type ChunkData } from '../endless/mountain';
import { SHIFT_Y, SHIFT_Z, type Chunk, type EndlessTrees, type EndlessWorld, type Shift } from '../endless/world';
import { env, haze, noise } from './env';
import { buildCourseProps, Kit, propMaterial, snowGeometry } from './props';
import { boulder, rockMaterial } from './rocks';
import { Placed, rockFor, THINGS } from './things';
import { snowSurface } from './terrain';
import { Forest } from './trees';
import { N } from './tsl';
import { code } from './woods';
const { abs, attribute, positionGeometry, vec2, vec3, float, int, ivec2, floor, fract, clamp, mix, smoothstep, textureLoad, texture, positionWorld, cameraPosition, normalize, dot, min, max, varying, uniform, length, Fn, step, mod } = N;

const GRID = 32, LEVELS = 5, MAXP = 1200, DEEP = 40;
/** Copies a block of rows into a texture that is already on the GPU, without sending the rest again. */
function copyRows(renderer: any, src: THREE.DataTexture, dst: THREE.DataTexture, row: number) {
  const at = new THREE.Vector2(0, row); src.needsUpdate = true;
  if (renderer.backend.isWebGPUBackend) { renderer.copyTextureToTexture(src, dst, null, at); return; }
  // In WebGL the public call would upload src and then need float render targets, which some phones lack. The backend sends the rows straight from memory when it doesn't know src
  renderer.initTexture(dst); renderer.backend.copyTextureToTexture(src, dst, null, at);
}

/** Snow for the live window. Same shading and B-spline as Terrain, read from textures used as rings along z. */
export class EndlessTerrain {
  readonly group = new THREE.Group(); readonly heightTex: THREE.DataTexture; readonly surfTex: THREE.DataTexture; readonly coverTex: THREE.DataTexture; readonly groomTex: THREE.DataTexture; private strips: THREE.DataTexture[];
  private geo = new THREE.InstancedBufferGeometry(); private inst: THREE.InstancedBufferAttribute; private camU = uniform(new THREE.Vector3()); private span = uniform(new THREE.Vector2(0, 100)); private frustum = new THREE.Frustum(); private box = new THREE.Box3(); private m4 = new THREE.Matrix4(); private far: THREE.Mesh[] = []; private shape: Mountain | null = null; /** The run beyond the built snow, at its back and front end: middle of the valley (x) and how far it lies under the skyline sheet (y). */ private back = uniform(new THREE.Vector2()); private front = uniform(new THREE.Vector2()); private farGeo = new THREE.BufferGeometry(); private featureMat: THREE.MeshBasicNodeMaterial | null = null;
  /** Lowest and highest snow by ring slot and 100 m column, relative to the start of the chunk. */
  private range: Float32Array; sunBaked: (wp: any, withTrees?: boolean) => any;
  constructor(readonly world: EndlessWorld, private shadowNode: any, readonly lodScale: number) {
    const n = world.field.rows, cn = n / 2, make = (data: any, w: number, h: number, f: THREE.PixelFormat, t: THREE.TextureDataType, mips: boolean, smooth = true) => { const x = new THREE.DataTexture(data, w, h, f, t); x.wrapT = THREE.RepeatWrapping; x.magFilter = smooth ? THREE.LinearFilter : THREE.NearestFilter; x.minFilter = mips ? THREE.LinearMipmapLinearFilter : smooth ? THREE.LinearFilter : THREE.NearestFilter; x.generateMipmaps = mips; if (mips) x.anisotropy = 8; return x; };
    const set = (h: any, hr: number, cr: number, big: boolean) => [make(h, COLS, hr, THREE.RedFormat, THREE.FloatType, false, false), make(new Uint16Array(COLS * hr * 4), COLS, hr, THREE.RGBAFormat, THREE.HalfFloatType, big), make(new Uint8Array(CCOLS * cr * 4), CCOLS, cr, THREE.RGBAFormat, THREE.UnsignedByteType, big), make(new Uint16Array(CCOLS * cr * 2), CCOLS, cr, THREE.RGFormat, THREE.HalfFloatType, false)];
    [this.heightTex, this.surfTex, this.coverTex, this.groomTex] = set(world.field.ring, n, cn, true); this.strips = set(new Float32Array(COLS * ROWS), ROWS, CROWS, false); this.range = new Float32Array(world.chunks * 40);
    const uvS = this.uvS, uvC = this.uvC; this.sunBaked = (wp, trees = true) => { const t = texture(this.surfTex, uvS(wp)); return trees ? t.w : t.z; };

    const g = this.geo, v: number[] = [], ix: number[] = []; for (let j = 0; j <= GRID; j++) for (let i = 0; i <= GRID; i++) v.push(i, 0, j);
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const k = j * (GRID + 1) + i, q = k + GRID + 1; if ((i + j) & 1) ix.push(k, q, k + 1, k + 1, q, q + 1); else ix.push(k, q, q + 1, k, q + 1, k + 1); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix); this.inst = new THREE.InstancedBufferAttribute(new Float32Array(MAXP * 3), 3); this.inst.setUsage(THREE.DynamicDrawUsage); g.setAttribute('patch3', this.inst); g.instanceCount = 0;
    const mat = new THREE.MeshBasicNodeMaterial(), p3 = attribute('patch3', 'vec3'), lod = uniform(lodScale), tex = this.heightTex; mat.fog = false;
    const spline = Fn(([xz]: any) => {
      const u = clamp(xz.x.div(2).add(COLS / 2), 1, COLS - 3), w = clamp(xz.y, this.span.x.add(4), this.span.y.sub(6)).div(2), uv = vec2(u, w), b = floor(uv), f = uv.sub(b), i = ivec2(b), f2 = f.mul(f), f3 = f2.mul(f);
      const w0 = float(1).sub(f.mul(3)).add(f2.mul(3)).sub(f3).div(6), w1 = float(4).sub(f2.mul(6)).add(f3.mul(3)).div(6), w2 = float(1).add(f.mul(3)).add(f2.mul(3)).sub(f3.mul(3)).div(6), w3 = f3.div(6);
      const row = (dy: number) => { const y = mod(i.y.add(int(dy + n * 4)), int(n)), o = (dx: number) => textureLoad(tex, ivec2(clamp(i.x.add(int(dx)), int(0), int(COLS - 1)), y)).x; return o(-1).mul(w0.x).add(o(0).mul(w1.x)).add(o(1).mul(w2.x)).add(o(2).mul(w3.x)); };
      return row(-1).mul(w0.y).add(row(0).mul(w1.y)).add(row(1).mul(w2.y)).add(row(2).mul(w3.y)).sub(xz.y.mul(GRADE));
    });
    const cell = p3.z.div(GRID), raw = p3.xy.add(positionGeometry.xz.mul(cell)), dist = length(raw.sub(this.camU.xz)), rng = p3.z.mul(lod), morph = smoothstep(rng.mul(1.35), rng.mul(1.85), dist), odd = fract(positionGeometry.xz.mul(0.5)).mul(2), m = raw.sub(odd.mul(cell).mul(morph));
    // Past the edge of the window the grid folds down into a skirt, so no gap shows against the skyline
    const lo = vec2(-HALF_W + 4, this.span.x.add(4)), hi = vec2(HALF_W - 6, this.span.y.sub(6)), xz = clamp(m, lo, hi), out = step(0.01, length(m.sub(xz)));
    mat.positionNode = vec3(xz.x, spline(xz).sub(out.mul(DEEP)), xz.y);
    { const p = positionWorld, s = texture(this.surfTex, uvS(p)); mat.colorNode = snowSurface(p, s.x, s.y, s.z, s.w, texture(this.coverTex, uvC(p)), shadowNode, texture(this.groomTex, uvC(p))); }
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; this.group.add(mesh); this.buildFar();
  }
  private uvS = (p: any) => vec2(p.x.div(2).add(COLS / 2 + 0.5).div(COLS), p.z.div(2).add(0.5).div(this.world.field.rows));
  private uvC = (p: any) => vec2(p.x.div(4).add(CCOLS / 2 + 0.5).div(CCOLS), p.z.div(4).add(0.5).div(this.world.field.rows / 2));
  featureMaterial(shadowNode: any) {
    if (this.featureMat) return this.featureMat; const m = new THREE.MeshBasicNodeMaterial(), p = positionWorld, s = texture(this.surfTex, this.uvS(p)), g = N.normalWorld;
    m.colorNode = snowSurface(p, g.x, g.z, s.z, s.w, texture(this.coverTex, this.uvC(p)), shadowNode, texture(this.groomTex, this.uvC(p)), true); return this.featureMat = m;
  }
  note(c: Chunk) { this.range.set(c.data.range, c.slot * 40); }
  /** Before the first frame of a mountain: fill the whole textures in memory, to be sent once. */
  fill(c: Chunk) { const d = c.data; (this.surfTex.image.data as any).set(d.surf, c.slot * d.surf.length); (this.coverTex.image.data as any).set(d.cover, c.slot * d.cover.length); (this.groomTex.image.data as any).set(d.groom, c.slot * d.groom.length); }
  sendAll() { for (const t of [this.heightTex, this.surfTex, this.coverTex, this.groomTex]) t.needsUpdate = true; }
  /** One of the four pieces of a chunk's upload. */
  send(renderer: any, c: Chunk, part: number) { const d = c.data, src = this.strips[part], dst = [this.heightTex, this.surfTex, this.coverTex, this.groomTex][part]; (src.image.data as any).set([d.height, d.surf, d.cover, d.groom][part]); copyRows(renderer, src, dst, c.slot * (part < 2 ? ROWS : CROWS)); }
  show(z0: number, z1: number) { if (this.span.value.x !== z0 || this.span.value.y !== z1) { this.valley(this.back.value, z0 + 40); this.valley(this.front.value, z1 - 40); } this.span.value.set(z0, z1); }
  private valley(out: THREE.Vector2, z: number) { const m = this.shape; if (!m) return; const w = z + this.world.origin, x = m.at(w).x; out.set(x, Math.max(0, EndlessTerrain.relief(m, x, w) - m.height(x, w)) + 6); }
  update(cam: THREE.PerspectiveCamera) {
    this.camU.value.copy(cam.position); this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4, cam.coordinateSystem);
    const arr = this.inst.array as Float32Array, px = cam.position.x, pz = cam.position.z, { x: z0, y: z1 } = this.span.value, n = this.world.chunks, R = this.range; let c = 0;
    const visit = (l: number, x: number, z: number) => {
      const size = 32 << l; if (x >= HALF_W || x + size <= -HALF_W || z >= z1 || z + size <= z0) return;
      let lo = 1e9, hi = -1e9; const i0 = Math.max(0, Math.floor((x + HALF_W) / 100)), i1 = Math.min(19, Math.floor((x + size - 1 + HALF_W) / 100)); for (let k = Math.max(Math.round(z0 / CHUNK), Math.floor(z / CHUNK)), e = Math.min(Math.round(z1 / CHUNK) - 1, Math.floor((z + size - 1) / CHUNK)); k <= e; k++) { const o = (((k % n) + n) % n) * 40, y = -GRADE * k * CHUNK; for (let i = i0; i <= i1; i++) { lo = Math.min(lo, R[o + i * 2] + y); hi = Math.max(hi, R[o + i * 2 + 1] + y); } }
      this.box.min.set(x, lo, z); this.box.max.set(x + size, hi, z + size); if (!this.frustum.intersectsBox(this.box)) return;
      const dx = Math.max(x - px, 0, px - x - size), dz = Math.max(z - pz, 0, pz - z - size), d = Math.hypot(dx, dz), h = size / 2;
      if (l > 0 && d < size * this.lodScale * 0.925) { visit(l - 1, x, z); visit(l - 1, x + h, z); visit(l - 1, x, z + h); visit(l - 1, x + h, z + h); return; }
      if (c < MAXP) { arr[c * 3] = x; arr[c * 3 + 1] = z; arr[c * 3 + 2] = size; c++; }
    };
    // Patches sit on a grid fixed to the mountain, not to the moving origin, so a shift never changes which points are drawn
    const root = 32 << LEVELS, off = this.world.origin % root; for (let z = Math.floor((z0 + off) / root) * root - off; z < z1; z += root) for (let x = -root; x < root; x += root) visit(LEVELS, x, z);
    this.geo.instanceCount = c; this.inst.clearUpdateRanges(); this.inst.addUpdateRange(0, c * 3); this.inst.needsUpdate = true;
    const o = this.world.origin, k0 = Math.floor((pz + o) / RELIEF_PERIOD) - 1; this.far.forEach((m, i) => { const z = (k0 + i) * RELIEF_PERIOD - o; m.position.set(0, -GRADE * z, z); m.updateMatrixWorld(); }); return c;
  }
  /** The skyline: one 12 x 10 km piece of the wide relief, which repeats, drawn four times along the valley. */
  private buildFar() {
    const NX = 121, NZ = 101, g = this.farGeo, ix: number[] = []; for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) { const k = j * NX + i; ix.push(k, k + NX, k + 1, k + 1, k + NX, k + NX + 1); }
    g.setIndex(ix); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NX * NZ * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(NX * NZ * 3), 3));
    // Every noise scale here comes back to a whole number over a shift, and heights are taken from the falling plane
    const m = new THREE.MeshBasicNodeMaterial(), p = positionWorld, nn = normalize(varying(attribute('normal', 'vec3'))), big = noise(p.xz.mul(0.0002)), /* these hills are seen almost edge-on, where small patterns smear into streaks: only broad, clean patches */ up = p.y.add(p.z.mul(GRADE));
    const l = dot(nn, env.sunDir), steep = float(1).sub(nn.y), rock = smoothstep(0.3, 0.42, steep).mul(0.4), line = smoothstep(560, 470, up.add(big.x.sub(0.5).mul(260))), open = smoothstep(0.66, 0.7, big.y), forest = line.mul(float(1).sub(open.mul(0.85))).mul(float(1).sub(rock.mul(0.5)));
    const lit = smoothstep(-0.05, 0.12, l).mul(0.5).add(smoothstep(0.25, 0.4, l).mul(0.5)), sn = mix(env.shade.mul(0.82), mix(vec3(1), env.sun, 0.62).mul(env.sunPower).mul(0.965), lit), rk = vec3(0.16, 0.15, 0.2).mul(mix(env.shade, env.sun.mul(1.7), lit)), fo = vec3(0.045, 0.1, 0.12).mul(mix(env.bounce, env.sun.mul(1.8), lit)); m.colorNode = haze(mix(mix(sn, rk, rock.mul(0.85)), mix(fo, env.haze, 0.22), forest.mul(0.86).mul(smoothstep(24, 60, abs(p.x.sub(mix(this.back, this.front, step(this.span.x.add(this.span.y).mul(0.5), p.z)).x))))), p);
    // Sinks under the detailed snow wherever that covers it. The run starts some 140 m below this sheet
    const w = N.modelWorldMatrix.mul(N.vec4(positionGeometry, 1)), end = mix(this.back, this.front, step(this.span.x.add(this.span.y).mul(0.5), w.z)), valley = float(1).sub(smoothstep(60, 470, abs(w.x.sub(end.x)))).mul(end.y), inside = min(min(w.x.add(HALF_W), float(HALF_W).sub(w.x)), min(w.z.sub(this.span.x), this.span.y.sub(w.z))); m.positionNode = positionGeometry.sub(vec3(0, max(clamp(inside.mul(0.6), 0, 420).add(2), valley), 0));
    for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(g, m); f.frustumCulled = false; this.far.push(f); this.group.add(f); }
  }
  /** Reshapes the skyline for a new mountain. */
  reshape(m: Mountain) {
    this.shape = m; this.span.value.set(0, 0);
    const NX = 121, NZ = 101, S = 100, X0 = -6000, pos = this.farGeo.getAttribute('position') as THREE.BufferAttribute, nor = this.farGeo.getAttribute('normal') as THREE.BufferAttribute, rows = Array.from({ length: NZ }, () => new Float64Array(NX)); rows.forEach((r, j) => m.relief(j * S, X0, S, NX, r));
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const r = rows[j], a = rows[j ? j - 1 : NZ - 2], b = rows[j < NZ - 1 ? j + 1 : 1], dx = (r[Math.min(NX - 1, i + 1)] - r[Math.max(0, i - 1)]) / (2 * S), dz = (b[i] - a[i]) / (2 * S) - GRADE, l = 1 / Math.hypot(dx, dz, 1); pos.setXYZ(j * NX + i, X0 + i * S, r[i] - GRADE * j * S, j * S); nor.setXYZ(j * NX + i, -dx * l, l, -dz * l); }
    pos.needsUpdate = nor.needsUpdate = true;
  }
  /** Skyline height, for keeping a free camera above ground outside the window. */
  static relief(m: Mountain, x: number, z: number) { const o = new Float64Array(1); m.relief(z, x, 1, 1, o); return o[0] - GRADE * z; }
}

/** The normal forest, with its trees kept in one slot per chunk. */
class EndlessForest extends Forest {
  private bySlot = new Map<number, Forest['cells']>();
  constructor(readonly t: EndlessTrees, field: EndlessWorld['field'], sunBaked: any, shadowNode: any) { super({ trees: { count: 0 }, field } as any, sunBaked, shadowNode, t.chunks * 1300); this.packed = new Float32Array(t.x.length * 4); this.cell = CHUNK; }
  /** Trees keep their look over a shift: positions sit on a 1/16 m grid, so this comes out identical to the last bit. */
  protected override key(T: any) { return vec2(T.x, mod(T.z, float(625))); }
  put(c: Chunk) {
    const { x, y, z, h, kind } = this.t, o = c.slot * TREE_CAP, st = c.data.treeStart, cells: Forest['cells'] = []; for (let i = o; i < o + st[100]; i++) { const k = i * 4; this.packed[k] = x[i]; this.packed[k + 1] = y[i]; this.packed[k + 2] = z[i]; this.packed[k + 3] = this.real ? code(h[i], kind[i], x[i], h[i], i & 1023) : kind[i] ? -h[i] : h[i]; }
    for (let q = 0; q < 20; q++) { const a = st[q * 5], n = st[q * 5 + 5] - a; if (!n) continue; let y0 = 1e9, y1 = -1e9; for (let i = o + a; i < o + a + n; i++) { y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i] + h[i]); } cells.push({ x: q * CHUNK - HALF_W, z: c.z0, y0: y0 - 1, y1, start: o + a, count: n }); }
    this.bySlot.set(c.slot, cells); this.cells.push(...cells);
  }
  drop(slot: number) { const l = this.bySlot.get(slot); if (!l) return; this.bySlot.delete(slot); const gone = new Set(l); this.cells = this.cells.filter(c => !gone.has(c)); }
  shift(s: Shift) { for (let i = 0; i < this.packed.length; i += 4) { this.packed[i + 1] += s.dy; this.packed[i + 2] += s.dz; } for (const c of this.cells) { c.z += s.dz; c.y0 += s.dy; c.y1 += s.dy; } }
}

export interface ViewConfig { lod: number; trees: [number, number, number]; /** Metres ahead that ramps, rails, rocks and markers are drawn. */ props?: number }
/** Everything drawn for the endless mountain. Follows an EndlessWorld and spreads the work of each new chunk over frames. */
export class EndlessView {
  readonly group = new THREE.Group(); readonly terrain: EndlessTerrain; readonly forest: EndlessForest; readonly propMat: THREE.Material; private props = new THREE.Group(); private built = new Map<number, THREE.Group>(); private jobs: (() => boolean | void)[] = []; private fresh = true; private shown = 0; private rocks: THREE.InstancedMesh[]; private stumps: THREE.InstancedMesh; private solidsFor = ''; private reach: number; private off: () => void; private valley = 0; private snap = true;
  /** Longest and latest main-thread time spent on streaming in one frame, ms. */ readonly cost = { last: 0, worst: 0 };
  constructor(readonly world: EndlessWorld, readonly renderer: THREE.WebGPURenderer, readonly shadowNode: any, cfg: ViewConfig) {
    this.terrain = new EndlessTerrain(world, shadowNode, cfg.lod); const sun = this.terrain.sunBaked; this.forest = new EndlessForest(world.trees, world.field, sun, shadowNode); this.forest.ranges = [...cfg.trees]; this.propMat = propMaterial(sun, shadowNode); this.reach = cfg.props ?? 900;
    const rm = rockMaterial(sun, shadowNode), inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number) => { const i = new THREE.InstancedMesh(g, m, n); i.count = 0; i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); i.frustumCulled = false; i.castShadow = true; return i; };
    this.rocks = [11, 97, 523].map(s => inst(boulder(s, 2), rm, 400)); const k = new Kit(); k.cyl(0.8, 1.1, 2.2, 0, 0.35, 0, '#6b4128', 10); k.cyl(0.82, 0.82, 0.05, 0, 1.46, 0, '#e0b27a', 10); k.cyl(0.62, 0.8, 0.28, 0.08, 1.58, 0, '#f3f7ff', 10); this.stumps = inst(k.build(), this.propMat, 400);
    this.group.add(this.terrain.group, this.forest.group, this.props, ...this.rocks, this.stumps); this.off = world.on({ chunk: c => this.onChunk(c), drop: c => this.onDrop(c), shift: s => this.onShift(s), reset: () => this.reset() }); for (const c of world.live) this.onChunk(c);
  }
  private onChunk(c: Chunk) {
    this.terrain.note(c); if (this.fresh) { this.terrain.fill(c); this.forest.put(c); return; }
    const live = (f: () => void) => () => { if (this.world.live.includes(c)) f(); }; for (let i = 0; i < 4; i++) this.jobs.push(live(() => this.terrain.send(this.renderer, c, i))); this.jobs.push(live(() => this.forest.put(c)), live(() => { this.shown = c.c + 1; }));
  }
  private onDrop(c: Chunk) { this.forest.drop(c.slot); this.unbuild(c.c); }
  private unbuild(c: number) { const g = this.built.get(c); if (!g) return; this.built.delete(c); this.props.remove(g); g.traverse(o => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).geometry.dispose(); (o as any).dispatchEvent({ type: 'dispose' }); } }); }
  private reset() { this.jobs = []; this.fresh = this.snap = true; for (const c of [...this.built.keys()]) this.unbuild(c); this.solidsFor = ''; env.ripple.value = 0; env.broad.value.set(0, 0); env.sky.value.set(0, 0); }
  private onShift(s: Shift) {
    this.forest.shift(s); for (const g of this.built.values()) { g.position.y += s.dy; g.position.z += s.dz; g.updateMatrixWorld(true); } this.valley += s.dy; this.solidsFor = '';
    // Hold the few snow patterns that don't repeat over a shift, and the clouds, where they were
    const k = this.world.origin / SHIFT_Z; env.ripple.value = (k * SHIFT_Z * 0.57 * 2.3) % (Math.PI * 2); env.broad.value.set(0, (k % 2) * 0.5); env.sky.value.set(0, k * SHIFT_Z);
  }
  /** Shows the endless mountain. Hide the resort's terrain, forest, lifts, rocks and props yourself. */
  enter() { this.group.visible = true; this.snap = true; this.onShift({ dx: 0, dy: 0, dz: 0 }); }
  /** Sends one chunk again behind the loading screen, so the first new snow doesn't cost a hitch on phones. */
  warm() { const c = this.world.live[0]; if (c) for (let i = 0; i < 4; i++) this.terrain.send(this.renderer, c, i); this.cost.worst = 0; }
  /** Hides it and puts the shared shading values back as the resort needs them. */
  leave() { this.group.visible = false; env.valleyY.value = 250; env.ripple.value = 0; env.broad.value.set(0, 0); env.sky.value.set(0, 0); }
  /** Call once a frame after moving the camera, in place of terrain.update and forest.update. `ms` caps the streaming work. */
  update(cam: THREE.PerspectiveCamera, rider: { y: number; z: number }, ms = 0.8) {
    const t = performance.now(), w = this.world, L = w.live; if (!L.length) return { patches: 0, trees: [0, 0, 0] };
    if (this.fresh) { this.fresh = false; this.terrain.sendAll(); this.terrain.reshape(new Mountain(w.seed)); this.shown = L[L.length - 1].c + 1; this.queueProps(rider.z); while (this.work()); } else { this.queueProps(rider.z); while (this.work() && performance.now() - t < ms); }
    this.terrain.show(L[0].z0, Math.min(this.shown, L[L.length - 1].c + 1) * CHUNK - w.origin); this.placeSolids(rider.z); this.cost.last = performance.now() - t; if (!this.snap) this.cost.worst = Math.max(this.cost.worst, this.cost.last);
    const want = rider.y - 200; this.valley = this.snap ? want : this.valley + (want - this.valley) * 0.02; this.snap = false; env.valleyY.value = this.valley;
    return { patches: this.terrain.update(cam), trees: this.forest.update(cam) };
  }
  /** Does one bit of the first job; a job stays at the front while it returns true. */
  private work() { const j = this.jobs[0]; if (!j) return false; if (!j()) this.jobs.shift(); return this.jobs.length > 0; }
  /** Ramps, rails and markers of the chunks near the rider, one piece per job. */
  private queueProps(z: number) {
    for (let i = 0; i < this.world.live.length - 1; i++) {
      const c = this.world.live[i]; if (c.c < 0 || c.z0 + CHUNK < z - 300) { this.unbuild(c.c); continue; } if (c.z0 > z + this.reach) break; if (this.built.has(c.c)) continue;
      const g = new THREE.Group(), at = this.world.origin; this.built.set(c.c, g); this.props.add(g);
      // The group may have moved with the origin since: whatever is built now uses today's positions
      const add = (o: THREE.Object3D, then: number) => { const dz = then - at; o.position.set(0, -GRADE * dz, dz); g.add(o); g.updateMatrixWorld(true); }, gone = () => this.built.get(c.c) !== g;
      const job = (f: () => { pieces: Chunk['pieces']; line: [number, number, number, number][] }, ends: 'start' | 'none') => this.jobs.push(() => { if (gone()) return; const q = f(); add(buildCourseProps(this.world, { pieces: q.pieces, line: { ...this.world.course, line: q.line } }, this.terrain, this.propMat, this.shadowNode, ends, false), this.world.origin); });
      for (const b of c.pieces) if (b.feature) { let it: ReturnType<typeof snowGeometry> | null = null, from = 0; this.jobs.push(() => { if (gone()) return; if (!it || from !== this.world.origin) { it = snowGeometry(this.world.field, b); from = this.world.origin; } for (let i = 0; i < 4; i++) { const r = it.next(); if (r.done) { add(new THREE.Mesh(r.value, this.terrain.featureMaterial(this.shadowNode)), from); return; } } return true; }); }
      for (const b of c.pieces) job(() => ({ pieces: [b], line: [] }), 'none');
      job(() => { const l = this.world.course.line, k = l.findIndex(p => p[2] >= c.z0 - 0.5); return { pieces: [], line: k < 0 ? [] : l.slice(k, k + 29) }; }, c.c === 0 ? 'start' : 'none');
    }
  }
  private M = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3();
  private stones = new Placed();
  private placeSolids(z: number) {
    const near = this.world.live.filter(c => c.z0 + CHUNK > z - 300 && c.z0 < z + this.reach), key = near.map(c => c.c).join(); if (key === this.solidsFor) return; this.solidsFor = key; const real = !!THINGS.rocks; this.stones.list.length = 0; const n = [0, 0, 0]; let st = 0;
    for (const c of near) c.solids.forEach((o, i) => {
      const k = c.c * 53 + i, s = o.size; if (o.kind === 'stump') { if (st < 400) this.stumps.setMatrixAt(st++, this.M.compose(this.v.set(o.x, o.y, o.z), this.q.setFromEuler(this.e.set(0, k, 0)), this.s.setScalar(s))); return; }
      if (real) { const [name, u] = rockFor(Math.abs(k), s); this.stones.put(name, o.x, o.y - s * 0.12, o.z, k * 2.4, u, u * (0.8 + Math.abs(k * 0.13) % 0.5), u); return; }
      const j = ((k % 3) + 3) % 3; if (n[j] < 400) this.rocks[j].setMatrixAt(n[j]++, this.M.compose(this.v.set(o.x, o.y - s * 0.12, o.z), this.q.setFromEuler(this.e.set((k * 0.37) % 0.5 - 0.25, k * 2.4, (k * 0.71) % 0.5 - 0.25)), this.s.set(s, s * (0.65 + (k * 0.13) % 0.6), s * (0.8 + (k * 0.29) % 0.4))));
    });
    if (real) { if (!this.stones.parent) this.group.add(this.stones); THINGS.add(this.stones); }
    this.rocks.forEach((m, i) => { m.count = n[i]; m.instanceMatrix.needsUpdate = true; }); this.stumps.count = st; this.stumps.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.off(); this.reset(); }
}
void SHIFT_Y; void ss; void max; void Array<ChunkData>;
