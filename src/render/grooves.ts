// Real dents in the snow around the rider: a map of depths that follows along, pressed by skis, boards, landings and falls.
import * as THREE from 'three/webgpu';
import { env } from './env';
import { N } from './tsl';
const { attribute, varying, vec2, vec3, vec4, float, smoothstep, texture, uniform, max, abs, length, normalize, clamp } = N;

const SPAN = 48, HALF = SPAN / 2, PX = 3072, MAX = 192;
export class Grooves {
  /** The one in use, or null when this look is off. */ static now: Grooves | null = null;
  private rt = new THREE.RenderTarget(PX, PX, { type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: false }); private at0 = uniform(new THREE.Vector2(1e6, 1e6)); private off = uniform(new THREE.Vector2());
  private press: THREE.Mesh; private wipe: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private cx = 1e6; private cz = 1e6; private n = 0; private w = 0; private next = 0; /** Middle of each waiting press. */ private mid = new Float32Array(MAX * 2); private node: any;
  constructor(readonly r: THREE.WebGPURenderer) {
    const t = this.rt.texture; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; this.node = texture(t);
    const make = (n: number) => { const g = new THREE.BufferGeometry(), ix: number[] = []; for (let i = 0; i < n; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); g.setIndex(ix); for (const [k, s] of [['position', 3], ['q', 4], ['s', 2]] as const) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 4 * s), s).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute); g.setDrawRange(0, 0); return g; };
    const P = attribute('position', 'vec3'), clip = vec4(P.x.div(SPAN).mul(2).sub(1), float(1).sub(P.y.div(SPAN).mul(2)), 0, 1), mat = () => { const m = new THREE.NodeMaterial(); m.vertexNode = clip; m.depthTest = m.depthWrite = false; m.side = THREE.DoubleSide; m.transparent = true; return m; };
    // q: across and along in widths, length in widths, depth in metres. s: berm height, soft ends
    const q = varying(attribute('q', 'vec4')), s = varying(attribute('s', 'vec2')), over = max(max(q.y.negate(), q.y.sub(q.z)), 0), d = length(vec2(q.x, over)), ease = N.mix(float(1), smoothstep(0, 0.5, q.y.div(q.z.max(0.001))).mul(smoothstep(1, 0.5, q.y.div(q.z.max(0.001)))), s.y), a = mat(); a.fragmentNode = vec4(smoothstep(1.3, 0.5, d).mul(q.w).mul(ease), smoothstep(0.85, 1.25, d).mul(smoothstep(2.3, 1.35, d)).mul(s.x).mul(ease), 0, 1); a.blending = THREE.CustomBlending; a.blendEquation = THREE.MaxEquation; a.blendSrc = a.blendDst = THREE.OneFactor;
    const z = mat(); z.fragmentNode = vec4(0, 0, 0, 1); z.blending = THREE.NoBlending; this.press = new THREE.Mesh(make(MAX), a); this.wipe = new THREE.Mesh(make(32), z); this.wipe.renderOrder = 0; this.press.renderOrder = 1; for (const m of [this.wipe, this.press]) { m.frustumCulled = false; this.scene.add(m); }
  }
  private quad(m: THREE.Mesh, i: number, c: number[], q: number[][], s: number, e = 0) { const g = m.geometry, p = g.getAttribute('position'), a = g.getAttribute('q'), b = g.getAttribute('s'); for (let k = 0; k < 4; k++) { p.setXYZ(i * 4 + k, c[k * 2], c[k * 2 + 1], 0); a.setXYZW(i * 4 + k, q[k][0], q[k][1], q[k][2], q[k][3]); b.setXY(i * 4 + k, s, e); } }
  /** Draws a shape in every copy of the tile it touches. */
  private put(kind: 'press' | 'wipe', c: number[], q: number[][], s: number, e = 0) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k < 4; k++) { x0 = Math.min(x0, c[k * 2]); x1 = Math.max(x1, c[k * 2]); z0 = Math.min(z0, c[k * 2 + 1]); z1 = Math.max(z1, c[k * 2 + 1]); }
    for (let tx = Math.floor(x0 / SPAN); tx <= Math.floor(x1 / SPAN); tx++) for (let tz = Math.floor(z0 / SPAN); tz <= Math.floor(z1 / SPAN); tz++) { const l = c.map((v, k) => v - (k % 2 ? tz : tx) * SPAN); if (kind === 'press') { /* after a long hitch the newest marks matter, not the oldest */ const i = this.next; this.next = (i + 1) % MAX; this.n = Math.min(MAX, this.n + 1); this.mid[i * 2] = (x0 + x1) / 2; this.mid[i * 2 + 1] = (z0 + z1) / 2; this.quad(this.press, i, l, q, s, e); } else if (this.w < 32) this.quad(this.wipe, this.w++, l, q, s); }
  }
  /** Presses a line from a to b: half width, depth and height of the pushed-up edge, in metres. `fade` 1 lets both ends run out. */
  stamp(ax: number, az: number, bx: number, bz: number, w: number, depth: number, berm: number, fade = 0) {
    const o = this.off.value as THREE.Vector2; ax += o.x; bx += o.x; az += o.y; bz += o.y; const L = Math.hypot(bx - ax, bz - az), dx = L > 1e-4 ? (bx - ax) / L : 1, dz = L > 1e-4 ? (bz - az) / L : 0, R = 2.4, e = w * R, n = L / w, X = (u: number, end: number) => [(end ? bx : ax) + dx * (end ? e : -e) - dz * u * e, (end ? bz : az) + dz * (end ? e : -e) + dx * u * e];
    this.put('press', [...X(-1, 0), ...X(1, 0), ...X(1, 1), ...X(-1, 1)], [[-R, -R, n, depth], [R, -R, n, depth], [R, n + R, n, depth], [-R, n + R, n, depth]], berm, fade);
  }
  /** Follows the rider, wiping the strip of map that comes round again. */
  update(x: number, z: number) {
    const o = this.off.value as THREE.Vector2, nx = Math.round(x + o.x), nz = Math.round(z + o.y), box = (x0: number, z0: number, x1: number, z1: number) => { if (x1 > x0 && z1 > z0) this.put('wipe', [x0, z0, x1, z0, x1, z1, x0, z1], [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], 0); };
    if (Math.abs(nx - this.cx) >= SPAN || Math.abs(nz - this.cz) >= SPAN) { box(nx - HALF, nz - HALF, nx + HALF, nz + HALF); } else { if (nx > this.cx) box(this.cx + HALF, nz - HALF, nx + HALF, nz + HALF); else box(nx - HALF, nz - HALF, this.cx - HALF, nz + HALF); if (nz > this.cz) box(nx - HALF, this.cz + HALF, nx + HALF, nz + HALF); else box(nx - HALF, nz - HALF, nx + HALF, this.cz - HALF); }
    this.cx = nx; this.cz = nz; (this.at0.value as THREE.Vector2).set(nx - o.x, nz - o.y); if (!this.n && !this.w) return;
    // Marks from outside the map would land in the wrong place, as it repeats
    const at = this.press.geometry.getAttribute('position'); for (let i = 0; i < this.n; i++) if (Math.abs(this.mid[i * 2] - nx) > HALF || Math.abs(this.mid[i * 2 + 1] - nz) > HALF) for (let k = 0; k < 4; k++) at.setXYZ(i * 4 + k, 0, 0, 0);
    for (const [m, c] of [[this.press, this.n], [this.wipe, this.w]] as const) { m.visible = c > 0; m.geometry.setDrawRange(0, c * 6); for (const k of ['position', 'q', 's']) m.geometry.getAttribute(k).needsUpdate = true; } this.n = this.w = this.next = 0;
    const r = this.r as any, was = r.getRenderTarget(), auto = r.autoClear; r.setRenderTarget(this.rt); r.autoClear = false; r.render(this.scene, this.cam); r.autoClear = auto; r.setRenderTarget(was);
  }
  /** Where skis last left the snow: tracks run out softly there. */
  private lifts = [0, 1, 2, 3, 4, 5, 6, 7].map(() => uniform(new THREE.Vector3(1e6, 1e6, 0.01))); private li = 0;
  /** The mark fades out around where a ski left the snow, over `r` metres: grown as the ski flies on, so nothing changes at once. */
  lift(x: number, z: number, r = 3.2, slot = -1) { const i = slot < 0 ? this.li++ % 8 : slot; (this.lifts[i].value as THREE.Vector3).set(x, z, Math.min(3.2, Math.max(0.01, r))); return i; }
  clear() { for (const l of this.lifts) (l.value as THREE.Vector3).set(1e6, 1e6, 0.01); this.cx = this.cz = 1e6; this.n = this.w = this.next = 0; }
  /** The endless mountain moved its origin. */
  shift(dx: number, dz: number) { const o = this.off.value as THREE.Vector2; o.x -= dx; o.y -= dz; this.at0.value.x += dx; this.at0.value.y += dz; for (const l of this.lifts) { l.value.x += dx; l.value.y += dz; } }
  /** Depth, pushed-up edge, wall slope and a little shadow at a world position. */
  at(p: any) {
    const u = p.xz.add(this.off).div(SPAN), e = 1.4 / PX, S = (x: any, y: any) => { const t = this.node.sample(u.add(vec2(x, y))); return t; }, H = (t: any) => t.y.mul(clamp(float(1).sub(t.x.mul(40)), 0, 1)).sub(t.x), c = S(0, 0), l = p.xz.sub(this.at0), soft = this.lifts.reduce((k: any, q: any) => k.mul(smoothstep(q.z.mul(0.1), q.z, length(p.xz.sub(q.xy)))), float(1)), inside = smoothstep(HALF - 0.6, HALF - 3, max(abs(l.x), abs(l.y))).mul(soft), sd = normalize(env.sunDir.xz), tan = env.sunDir.y.div(length(env.sunDir.xz).max(0.05));
    const hx = H(S(e, 0)).sub(H(S(-e, 0))), hz = H(S(0, e)).sub(H(S(0, -e))), k = SPAN * e * 2; let block: any = float(0); for (const m of [0.05, 0.11, 0.2]) block = max(block, H(S(sd.x.mul(m / SPAN), sd.y.mul(m / SPAN))).sub(H(c)).sub(tan.mul(m)));
    return { depth: c.x.mul(inside), berm: c.y.mul(inside), slope: vec2(hx, hz).div(-k).mul(inside).clamp(-1.6, 1.6), shade: smoothstep(0, 0.045, block).mul(inside) };
  }
}
void vec3;
