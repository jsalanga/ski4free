import type { Heightfield } from '../core/heightfield';
import { kicker, profile, speedProfile, type Piece, type Profile, type RailKind } from '../game/features';
import { hash, stream } from './rng';

/**
 * The endless mountain as pure functions of (seed, position), in absolute metres: z runs from 0 at the start gate to
 * wherever the rider gets to. Heights are stored as the difference from a plane falling GRADE per metre of z, so they stay
 * small for ever. The run is a graph over z (it always heads south) and wanders less than 160 m either side of x = 0.
 */
export const GRADE = 0.2, CHUNK = 100, COLS = 1000, ROWS = CHUNK / 2, CCOLS = COLS / 2, CROWS = ROWS / 2, HALF_W = 1000, LINE_STEP = 5, LINE_N = CHUNK / LINE_STEP;
/** The wide relief repeats after this many metres of z, so the skyline can be one fixed piece of geometry. */
export const RELIEF_PERIOD = 10000;
/** Most trees one chunk can hold (one per 10 m square, plus those standing in the run), and columns used to find them. */
export const TREE_CAP = 2100, TREE_COLS = 100;
const BLOCK = 400, SHADE = 200, LANE = 3.5;
export type Section = 'open' | 'bowl' | 'narrows' | 'glade' | 'ridge';

export interface Hit { piece: Piece; x: number; z: number; yaw: number; uMax: number; vHalf: number; rail?: { ax: number; ay: number; az: number; bx: number; by: number; bz: number } }
export interface Solid { x: number; z: number; y: number; r: number; kind: 'rock' | 'stump'; size: number }
/** One 100 m stretch. x is world x; every z is metres from the start of the chunk; every y is relative to the plane there. */
export interface ChunkData {
  c: number;
  /** ROWS x COLS heights above the plane, 2 m apart. */ height: Float32Array;
  /** Half floats: normal x, normal z, sun past terrain, sun past terrain and trees. */ surf: Uint16Array;
  /** CROWS x CCOLS: forest, rock, groomed, occlusion. */ cover: Uint8Array;
  /** Half floats: metres across the run, groomed amount. */ groom: Uint16Array;
  /** Lowest and highest snow in each 100 m square, for culling. */ range: Float32Array;
  /** x, y, z, height (negative for small pines), sorted by 20 m column. */ trees: Float32Array; treeStart: Uint16Array;
  /** Centre line every 5 m: x, y, z, half width, lane offset (right of centre). Empty before the start gate. */ line: Float64Array;
  hits: Hit[]; solids: Solid[];
}

export const ss = (a: number, b: number, x: number) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), wrapI = (i: number, n: number) => ((i % n) + n) % n;
const F32 = new Float32Array(1), U32 = new Uint32Array(F32.buffer);
/** Half float bits; values here are always small and finite. */
export function half(v: number): number { F32[0] = v; const b = U32[0], s = (b >>> 16) & 0x8000, e = ((b >>> 23) & 255) - 112, m = b & 0x7fffff; if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (14 - e)) + (((m | 0x800000) >> (13 - e)) & 1)); return Math.min(0x7bff, (e << 10) + (m >> 13) + ((m >> 12) & 1)) | s; }
const SUN = Uint16Array.from({ length: 256 }, (_, i) => half(i / 255)), ONE = half(1);

/** Octaves of the wide relief, shared by the snow and the skyline: cell size, height. Every cell divides RELIEF_PERIOD. */
const WIDE: [number, number][] = [[1250, 70], [500, 38], [200, 13], [100, 5]];
interface Block { type: Section; hits: Hit[]; solids: Solid[]; trees: number[][]; lane: [number, number][] }
interface Spine { x: number; t: number; e: number; hw: number; bank: number; inset: number; cos: number; groomed: number }
const SPINE = 8;

export class Mountain {
  private rows = new Map<number, Float32Array>(); private spines = new Map<number, Float64Array>(); private blocks = new Map<number, Block>(); private woods = new Map<number, number[][]>();
  private lat0 = new Float64Array(64); private sp: Spine = { x: 0, t: 0, e: 0, hw: 20, bank: 0, inset: 0, cos: 1, groomed: 1 }; private sc = NaN; private st: Float64Array | null = null; private p1 = new Float64Array(1);
  constructor(readonly seed: number, readonly sun: { x: number; y: number; z: number } = { x: 0.8, y: 0.5, z: 0.33 }) {}

  // ---- the run ----
  /** 0 at the start gate, levelling off near 1 after about 7 km. */
  difficulty(z: number) { return 1 - Math.exp(-Math.max(0, z) / 2500); }
  private n1(z: number, cell: number, k: number) { const u = z / cell, i = Math.floor(u), f = fade(u - i), a = hash(i, k, this.seed) / 2147483648 - 1, b = hash(i + 1, k, this.seed) / 2147483648 - 1; return a + (b - a) * f; }
  private centre(z: number) { return ss(0, 320, z) * (this.n1(z, 700, 11) * 110 + this.n1(z, 260, 12) * 38 * (0.45 + 0.55 * this.difficulty(z))); }
  /** Height of the run above the plane. The slopes of these terms add up to well under GRADE, so the run never climbs. */
  private fall(z: number) { const d = 0.35 + 0.65 * this.difficulty(z); return -144 * Math.exp(-z / 1800) + d * (this.n1(z, 400, 13) * 5 + this.n1(z, 150, 14) * 1.6); }
  section(b: number): Section {
    if (b <= 0) return 'open'; const pick = (k: number): Section => { const r = hash(k, 21, this.seed) / 4294967296, d = this.difficulty(k * BLOCK); return r < 0.3 ? 'open' : r < 0.5 ? 'bowl' : r < 0.62 + 0.08 * d ? 'narrows' : r < 0.86 ? 'glade' : 'ridge'; };
    const t = pick(b); return t === 'narrows' && b > 1 && pick(b - 1) === 'narrows' ? 'open' : t; // a breather between narrows
  }
  private shape(b: number) {
    const r = hash(b, 22, this.seed) / 4294967296, k = 1.12 - 0.22 * this.difficulty(b * BLOCK), t = this.section(b);
    const [w, dw, bank, inset, groomed] = t === 'open' ? [22, 6, 0.16, 0, 1] : t === 'bowl' ? [26, 6, 0.38, 9, 1] : t === 'narrows' ? [12.4, 1.8, 0.5, 0, 1] : t === 'glade' ? [24, 5, 0.15, 0, 0.45] : [18, 4, 0.03, 0, 1];
    return [Math.max(11.5, (w + dw * r) * k), bank, inset, groomed];
  }
  private table(c: number): Float64Array {
    let t = this.spines.get(c); if (t) return t; t = new Float64Array((CHUNK + 1) * SPINE);
    for (let i = 0; i <= CHUNK; i++) {
      const z = c * CHUNK + i, b = Math.floor(z / BLOCK), f = ss(0, 80, z - b * BLOCK), p = this.shape(b - 1), q = this.shape(b), m = (k: number) => p[k] + (q[k] - p[k]) * f, dx = this.centre(z + 0.5) - this.centre(z - 0.5);
      t.set([this.centre(z), dx, this.fall(z), m(0), m(1), m(2), 1 / Math.sqrt(1 + dx * dx), m(3)], i * SPINE);
    }
    this.keep(this.spines, c, t, 80); return t;
  }
  /** Small caches: dropping an entry only costs time, since anything can be worked out again. */
  private keep<T>(m: Map<number, T>, k: number, v: T, max: number) { m.set(k, v); if (m.size > max) for (const q of m.keys()) { m.delete(q); if (m.size <= max * 0.8) break; } }
  private spine(z: number): Spine {
    const c = Math.floor(z / CHUNK); if (c !== this.sc) { this.st = this.table(c); this.sc = c; } const t = this.st!, u = z - c * CHUNK, i = Math.min(CHUNK - 1, Math.floor(u)), f = u - i, k = i * SPINE, s = this.sp, at = (j: number) => t[k + j] + (t[k + j + SPINE] - t[k + j]) * f;
    s.x = at(0); s.t = at(1); s.e = at(2); s.hw = at(3); s.bank = at(4); s.inset = at(5); s.cos = at(6); s.groomed = at(7); return s;
  }
  /** Where a position is beside the run: s = nearest z on the centre line (good near the run), d = metres east of the centre line. */
  private beside(x: number, z: number) { const a = this.spine(z), u = x - a.x, near = u / Math.sqrt(1 + u * u / 3600), zp = z + near * a.t / (1 + a.t * a.t), s = this.spine(zp); return { zp, d: (x - s.x) * s.cos, hw: s.hw, groomed: s.groomed }; }
  /** Centre line at z. */
  at(z: number) { const s = this.spine(z); return { x: s.x, z, yaw: Math.atan2(s.t, 1), hw: s.hw }; }

  // ---- snow ----
  private noiseRow(z: number, x0: number, dx: number, n: number, cell: number, amp: number, key: number, period: number, out: Float64Array, w?: Float64Array) {
    const v = z / cell, j = Math.floor(v), g = fade(v - j), s = this.seed ^ Math.imul(key, 0x9e3779b1), j0 = period ? wrapI(j, period / cell) : j, j1 = period ? wrapI(j + 1, period / cell) : j + 1; let ci = NaN, a = 0, b = 0;
    for (let i = 0; i < n; i++) { const u = (x0 + i * dx) / cell, q = Math.floor(u); if (q !== ci) { ci = q; const l = (k: number) => { const p = hash(k, j0, s), r = hash(k, j1, s); return (p + (r - p) * g) / 2147483648 - 1; }; a = l(q); b = l(q + 1); } const f = u - q; out[i] += (a + (b - a) * f * f * f * (f * (f * 6 - 15) + 10)) * amp * (w ? w[i] : 1); }
  }
  private wide = new Float64Array(COLS); private small = new Float64Array(COLS); private roll = new Float64Array(COLS); private grow = new Float64Array(COLS);
  /** Mountains either side of the valley the run sits in, above the plane. Repeats every RELIEF_PERIOD metres. */
  relief(z: number, x0: number, dx: number, n: number, out: Float64Array) {
    if (this.grow.length < n) this.grow = new Float64Array(n); const g = this.grow; for (let i = 0; i < n; i++) { const a = Math.abs(x0 + i * dx); g[i] = 0.12 + 0.88 * ss(120, 900, a) + 2.6 * ss(1200, 5000, a); out[i] = 150 * ss(180, 1400, a) + 420 * ss(1300, 6000, a); }
    for (let o = 0; o < WIDE.length; o++) this.noiseRow(z, x0, dx, n, WIDE[o][0], WIDE[o][1], 31 + o, RELIEF_PERIOD, out, g);
  }
  /** Heights above the plane along one line of constant z. */
  private fill(z: number, x0: number, dx: number, n: number, out: Float32Array | Float64Array) {
    const W = this.wide, S = this.small, R = this.roll; this.relief(z, x0, dx, n, W); for (let i = 0; i < n; i++) S[i] = R[i] = 0;
    this.noiseRow(z, x0, dx, n, 48, 3, 41, 0, S); this.noiseRow(z, x0, dx, n, 20, 0.55, 42, 0, S); this.noiseRow(z, x0, dx, n, 40, 0.3, 43, 0, R);
    const c = this.spine(z), cx = c.x, ct = c.t / (1 + c.t * c.t);
    for (let i = 0; i < n; i++) {
      const u = x0 + i * dx - cx; if (u > 520 || u < -520) { out[i] = W[i] + S[i]; continue; }
      const s = this.spine(z + u / Math.sqrt(1 + u * u / 3600) * ct), ad = Math.abs((x0 + i * dx - s.x) * s.cos), a = ad - s.hw + s.inset, w = ss(60, 430, ad), off = ss(0, 28, ad - s.hw);
      const bank = a > 0 ? s.bank * (Math.sqrt(a * a + 400) - 20) : 0; out[i] = (s.e + bank) * (1 - w) + W[i] * w + R[i] * (1 - off) + S[i] * off;
    }
  }
  /** One row of the 2 m grid, at z = r * 2. */
  row(r: number): Float32Array { let v = this.rows.get(r); if (!v) { v = new Float32Array(COLS); this.fill(r * 2, -HALF_W, 2, COLS, v); this.keep(this.rows, r, v, 520); } return v; }
  /** Height above the plane exactly as the ridden and drawn surface has it (cubic B-spline over the 2 m grid). */
  surface(x: number, z: number): number {
    const u = Math.max(1, Math.min(COLS - 3, x / 2 + COLS / 2)), v = z / 2, i = Math.floor(u), j = Math.floor(v), W = (f: number) => { const a = f * f, b = a * f; return [(1 - 3 * f + 3 * a - b) / 6, (4 - 6 * a + 3 * b) / 6, (1 + 3 * f + 3 * a - 3 * b) / 6, b / 6]; }, a = W(u - i), b = W(v - j); let h = 0;
    for (let q = 0; q < 4; q++) { const r = this.row(j + q - 1); h += b[q] * (a[0] * r[i - 1] + a[1] * r[i] + a[2] * r[i + 1] + a[3] * r[i + 2]); } return h;
  }
  /** Absolute height, straight from the formula: for slopes and speeds, where a centimetre doesn't matter. */
  height(x: number, z: number) { this.fill(z, x, 1, 1, this.p1); return this.p1[0] - GRADE * z; }

  // ---- what there is to hit ----
  /** Everything placed on one 400 m stretch, kept inside it so stretches never depend on each other. */
  *blockSteps(b: number): Generator<void, Block> {
    const old = this.blocks.get(b); if (old) return old;
    const out: Block = { type: this.section(b), hits: [], solids: [], trees: [], lane: [[b * BLOCK, 0]] }, z0 = b * BLOCK, rnd = stream(hash(b, 23, this.seed)), D = this.difficulty(z0 + BLOCK / 2), between = (a: number, c: number) => a + (c - a) * rnd();
    if (b >= 0) {
      // Speed of a relaxed rider, settled over the 300 m before this stretch
      const from = Math.max(0, z0 - 300), line: [number, number, number, number][] = []; for (let z = from; z <= z0 + BLOCK; z += 5) { const p = this.at(z); line.push([p.x, 0, z, p.hw]); } yield;
      const v = speedProfile({ base: (x: number, z: number) => this.height(x, z) } as Heightfield, line, from ? 15 : 6), speed = (z: number) => v[Math.max(0, Math.min(v.length - 1, Math.round((z - from) / 5)))]; yield;
      const zones: { h: Hit; pad: number; run: number }[] = []; let z = z0 + (b ? between(62, 85) : 95), miss = 0; const last = z0 + BLOCK - 40;
      while (z < last - 25 && miss < 9) {
        const s = speed(z), hw = this.at(z).hw, toks = [this.pick(rnd, s, hw, D, out.type)], sides = rnd() < 0.5 ? [-1, 1] : [1, -1]; if (hw > 22.5 && toks[0] !== 'rol' && rnd() < 0.3) toks.push(rnd() < 0.5 ? 'kS' : 'box');
        const slope = this.slope(z), set: Hit[] = []; let zones1: typeof zones = [];
        toks.forEach((t, i) => { for (const h of this.build(t, z, s, slope, hw, sides[i] * (toks.length > 1 ? hw * 0.52 : hw * between(0.3, 0.55)), rnd)) { set.push(h); const p = h.piece; zones1.push({ h, pad: this.halfOf(p), run: h.uMax + (p.t === 'roller' || p.t === 'whoops' ? 14 : 1.3 * s + 8) }); } });
        const end = Math.max(...set.map(h => z + h.uMax * Math.cos(h.yaw))), lane = this.lane(z, end, zones1.filter(q => q.h.piece.t !== 'roller'), out.lane[out.lane.length - 1], last + 40); yield;
        if (end > last || lane === null || !zones1.every(q => this.fits(q.h, Math.min(q.run, 1.3 * s + q.h.uMax), q.pad))) { z += 6; miss++; continue; }
        out.hits.push(...set); zones.push(...zones1); out.lane.push([z - 10, lane], [end + 8, lane]); miss = 0; z = end + s * between(2, 3.6 - 1.1 * D) + 10;
      }
      out.lane.push([z0 + BLOCK, 0]); this.scatter(out, zones, z0, D, rnd); yield;
    } else out.lane.push([z0 + BLOCK, 0]);
    this.keep(this.blocks, b, out, 24); return out;
  }
  block(b: number): Block { return run(this.blockSteps(b)); }
  /** Fall of the run just after z, in radians. */
  private slope(z: number) { const a = this.at(z - 5), b = this.at(z + 25); return Math.atan2(this.height(a.x, a.z) - this.height(b.x, b.z), Math.hypot(b.x - a.x, 30)); }
  private pick(rnd: () => number, v: number, hw: number, D: number, type: Section): string {
    const w: [string, number][] = [['kS', 3 - D], ['kM', v > 11 ? 3 : 0], ['kL', v > 14 && hw > 14 ? 0.6 + 2.4 * D : 0], ['kX', v > 16.5 && D > 0.55 && hw > 17 ? 1.6 : 0], ['hip', v > 12 && hw > 15 ? 1.2 : 0], ['rol', 1.8], ['who', hw > 15 ? 1.4 : 0], ['step', hw > 16 && v > 11 ? 0.7 + D : 0], ['lip', type === 'bowl' || type === 'ridge' ? 2 : 0], ['rail', 1 + D * 0.5], ['box', 1.4 - D * 0.6], ['log', type === 'glade' ? 3 : 1]];
    let r = rnd() * w.reduce((a, b) => a + b[1], 0); for (const [k, q] of w) if ((r -= q) <= 0) return k; return 'kS';
  }
  private halfOf(p: Piece) { return p.t === 'rail' ? 1.4 : p.t === 'kicker' ? p.w / 2 + p.side * 0.6 : 'w' in p ? p.w / 2 + 2 : 3; }
  private build(tok: string, z: number, v: number, slope: number, hw: number, lat: number, rnd: () => number): Hit[] {
    const put = (piece: Piece): Hit => { const p = this.at(z), q = this.at(z + 18), yaw = Math.atan2(q.x - p.x, 18), pr = profile(piece); return { piece, x: p.x - Math.cos(yaw) * piece.lat, z: z + Math.sin(yaw) * piece.lat, yaw, uMax: pr?.uMax ?? 0, vHalf: pr?.vHalf ?? 0.6 }; }, edge = (h: number) => Math.sign(lat) * Math.max(0, Math.min(Math.abs(lat), hw - 1.5 - h)), at = (h: number) => ({ d: z, lat: edge(h) });
    if (tok[0] === 'k') { const p = kicker(tok[1], v, slope, z, 0) as Piece & { t: 'kicker' }; p.lat = edge(p.w / 2); if (tok === 'kM' && rnd() < 0.35) p.size = 'R'; return [put(p)]; } // R: a rainbow ramp, for old times' sake
    if (tok === 'hip') { const p = kicker('M', v, slope, z, 0, true) as Piece & { t: 'kicker' }; p.lat = edge(p.w / 2); return [put(p)]; }
    if (tok === 'rol') return [put({ t: 'roller', d: z, lat: 0, h: 1.7, L: 13, back: 12, w: Math.min(24, hw * 1.3) })];
    if (tok === 'who') { const s = Math.max(9, Math.min(19, v * 0.68)), w = Math.min(13, hw * 0.62); return [put({ t: 'whoops', ...at(w / 2), h: s * 0.62 * 0.24 / 1.6, s, n: 3, w })]; }
    if (tok === 'step') { const w = Math.min(14, hw * 0.7); return [put({ t: 'step', ...at(w / 2), h: 2.4, L: 17, w, rock: rnd() < 0.3 })]; }
    if (tok === 'lip') { const w = Math.min(16, hw * 0.75); return [put({ t: 'lip', ...at(w / 2), h: 1.8, w })]; }
    // Rails get a small ramp up to them, sized as on the real courses
    const len = Math.max(10, Math.min(22, v * 0.85)), lead = put({ t: 'kicker', ...at(2), h: 0.85, L: 7, table: 0.8, land: 1.4, w: 2.4, side: 1, size: 'rail' }), sx = Math.sin(lead.yaw), cz = Math.cos(lead.yaw), px = (u: number) => lead.x + sx * u, pz = (u: number) => lead.z + cz * u, y = (u: number) => this.surface(px(u), pz(u)) - GRADE * pz(u), u0 = 8.6, u1 = u0 + len, ya = y(u0), yb = y(u1); let raise = 0.75;
    for (let k = 1; k < 8; k++) raise = Math.max(raise, y(u0 + len * k / 8) - ya - (yb - ya) * k / 8 + 0.45);
    const r = { ax: px(u0), ay: ya + raise, az: pz(u0), bx: px(u1), by: yb + raise, bz: pz(u1) };
    return [lead, { piece: { t: 'rail', d: z, lat: lead.piece.lat, len, kind: tok as RailKind }, x: r.ax, z: r.az, yaw: lead.yaw, uMax: len, vHalf: 0.4, rail: r }];
  }
  /** A straight run-in, take-off and landing that stay on the run. */
  private fits(h: Hit, run: number, pad: number) {
    const sx = Math.sin(h.yaw), cz = Math.cos(h.yaw), lat = h.piece.lat;
    for (let u = -14; u <= run; u += 7) { const q = this.beside(h.x + sx * u, h.z + cz * u), l = -q.d; if (Math.abs(l) > Math.max(4, q.hw - Math.min(pad, 6) * 0.5) || Math.abs(l - lat) > 7) return false; } return true;
  }
  /** Middle of a 7 m wide way past these hits, as close as possible to where the lane already is. Null when there isn't one. */
  private lane(z: number, end: number, zones: { h: Hit; pad: number }[], from: [number, number], back: number): number | null {
    let hw = 99; const taken: [number, number][] = []; for (let q = z - 10; q <= end + 8; q += 6) hw = Math.min(hw, this.at(q).hw); const lim = hw - 1 - LANE; if (lim < 0) return null;
    for (const { h, pad } of zones) { let lo = 99, hi = -99; for (let u = 0; u <= h.uMax; u += 4) { const l = -this.beside(h.x + Math.sin(h.yaw) * u, h.z + Math.cos(h.yaw) * u).d; lo = Math.min(lo, l); hi = Math.max(hi, l); } taken.push([lo - pad - LANE, hi + pad + LANE]); }
    let best: number | null = null; for (const c of [from[1], 0, ...taken.flat()]) { if (Math.abs(c) > lim || taken.some(([a, b]) => c > a + 1e-6 && c < b - 1e-6)) continue; if (best === null || Math.abs(c - from[1]) + Math.abs(c) * 0.5 < Math.abs(best - from[1]) + Math.abs(best) * 0.5) best = c; }
    // Never ask for a swerve sharper than about 20 degrees, now or on the way back to the middle
    return best !== null && Math.abs(best - from[1]) <= Math.max(0, z - 10 - from[0]) * 0.36 && Math.abs(best) <= (back - end - 8) * 0.5 ? best : null;
  }
  private laneIn(b: Block, z: number) { const l = b.lane; let i = 0; while (i < l.length - 2 && l[i + 1][0] <= z) i++; const [a, p] = l[i], [c, q] = l[i + 1]; return p + (q - p) * ss(a, c, z); }
  /** Offset of the clear way through, metres right of the centre line. */
  laneAt(z: number) { return this.laneIn(this.block(Math.floor(z / BLOCK)), z); }
  /** Stumps, rocks and small trees on the run, never in the lane, on a run-in or where a jump comes down. */
  private scatter(b: Block, zones: { h: Hit; pad: number; run: number }[], z0: number, D: number, rnd: () => number) {
    const n = Math.round((b.type === 'glade' ? 16 + 12 * D : b.type === 'narrows' ? 1 + 2 * D : 2 + 9 * D) * (0.8 + rnd() * 0.4)), got: number[][] = [];
    for (let k = 0; k < n * 3 && got.length < n; k++) {
      const z = z0 + rnd() * (BLOCK - 6) + 3, p = this.at(z), l = (rnd() * 2 - 1) * (p.hw - 1), what = rnd(), size = 0.55 + rnd() * 0.7, tall = 2.2 + rnd() * 2.6, x = p.x - Math.cos(p.yaw) * l, zz = z + Math.sin(p.yaw) * l; if (z < 170) continue;
      const q = this.beside(x, zz); if (Math.abs(-q.d - this.laneIn(b, Math.max(z0, Math.min(z0 + BLOCK, q.zp)))) < LANE + 1.5) continue;
      if (Math.floor(zz / BLOCK) !== b.lane[0][0] / BLOCK) continue;
      if (got.some(g => Math.hypot(g[0] - x, g[1] - zz) < 6)) continue;
      if (zones.some(({ h, pad, run }) => { const dx = x - h.x, dz = zz - h.z, sx = Math.sin(h.yaw), cz = Math.cos(h.yaw), u = dx * sx + dz * cz, v = Math.abs(-dx * cz + dz * sx); return u > -32 && u < run && v < pad + 2.5 + Math.max(0, u) * 0.03; })) continue;
      got.push([x, zz]); if (b.type === 'glade' ? what < 0.75 : what < 0.3) b.trees.push([snap(x), snap(zz), -tall]); else if (what < 0.72) b.solids.push({ x, z: zz, y: 0, r: 0.4, kind: 'stump', size: 0.38 + size * 0.1 }); else b.solids.push({ x, z: zz, y: 0, r: size * 0.72, kind: 'rock', size });
    }
  }
  /** Trees of one chunk as [x, z, height (negative = small)], with z absolute. */
  private forest(c: number): number[][] {
    let l = this.woods.get(c); if (l) return l; l = []; const s = this.seed ^ 0x51ed270b, dens = new Float64Array(COLS / 5), n = dens.length;
    for (let j = 0; j < CHUNK / 10; j++) {
      const gz = c * 10 + j; dens.fill(0); this.noiseRow(gz * 10 + 5, -HALF_W + 5, 10, n, 85, 0.5, 51, 0, dens); this.noiseRow(gz * 10 + 5, -HALF_W + 5, 10, n, 340, 0.4, 52, 0, dens);
      for (let i = 0; i < n; i++) {
        const h = hash(i, gz, s), p = 0.05 + 0.6 * ss(-0.35, 0.4, dens[i]); if ((h & 0xffff) / 65536 > p) continue; const g = hash(gz, i, s ^ 0x3c6ef372), x = snap(-HALF_W + (i + (g & 0xffff) / 65536) * 10), z = snap((gz + (g >>> 16) / 65536) * 10);
        if (x < -990 || x > 990 || z >= (c + 1) * CHUNK) continue; const q = Math.abs(x) < 420 ? this.beside(x, z) : null, out = q ? Math.abs(q.d) - q.hw : 99; if (out < 2.2) continue;
        const r = this.row(Math.round(z / 2)), k = Math.round(x / 2 + COLS / 2), k0 = Math.max(1, Math.min(COLS - 2, k)), gx = (r[k0 + 1] - r[k0 - 1]) / 4; if (Math.abs(gx) > 0.85) continue;
        const t = (h >>> 16) / 65536; l.push([x, z, t < 0.14 || out < 5 && t < 0.4 ? -(2.4 + t * 9) : 7 + t * 12]);
      }
    }
    for (const t of this.block(Math.floor(c * CHUNK / BLOCK)).trees) if (Math.floor(t[1] / CHUNK) === c) l.push(t);
    this.keep(this.woods, c, l, 24); return l;
  }

  // ---- one chunk ----
  /** Builds a chunk in small steps (well under a millisecond or two each), so it can also run between frames. */
  *steps(c: number): Generator<void, ChunkData> {
    const r0 = c * ROWS, z0 = c * CHUNK, north = this.sun.z <= 0, m0 = north ? r0 - SHADE : r0, R = ROWS + SHADE; // rows the sun has to cross to get here
    for (let r = Math.min(m0, r0 - 2); r < Math.max(m0 + R, r0 + ROWS + 3); r++) if (!this.rows.has(r)) { this.row(r); yield; }
    const bl = yield* this.blockSteps(Math.floor(z0 / BLOCK)), sc = SHADE / ROWS, near = new Map<number, number[][]>(); for (let k = c - (north ? sc : 1); k <= c + (north ? 1 : sc); k++) { yield* this.blockSteps(Math.floor(k * CHUNK / BLOCK)); near.set(k, this.forest(k)); yield; }
    const height = new Float32Array(ROWS * COLS), surf = new Uint16Array(ROWS * COLS * 4), range = new Float32Array(20 * 2);
    for (let i = 0; i < 20; i++) { range[i * 2] = 1e9; range[i * 2 + 1] = -1e9; }
    for (let j = 0; j < ROWS; j++) {
      const a = this.row(r0 + j - 1), b = this.row(r0 + j), d = this.row(r0 + j + 1); height.set(b, j * COLS);
      for (let i = 0; i < COLS; i++) { const dx = (b[i < COLS - 1 ? i + 1 : i] - b[i ? i - 1 : 0]) / 4, dz = (d[i] - a[i]) / 4 - GRADE, l = 1 / Math.sqrt(dx * dx + dz * dz + 1), k = (j * COLS + i) * 4, y = b[i] - GRADE * j * 2, q = (i / 50 | 0) * 2; surf[k] = half(-dx * l); surf[k + 1] = half(-dz * l); surf[k + 2] = surf[k + 3] = ONE; if (y < range[q]) range[q] = y; if (y > range[q + 1]) range[q + 1] = y; } if (j % 10 === 9) yield;
    }
    for (let i = 0; i < 20; i++) { range[i * 2] -= 1.5; range[i * 2 + 1] += 1.5; }
    // Long shadows. Terrain and tree tops are swept along the sun over this chunk and the 400 m it looks through
    const lit = new Float32Array(R * COLS), top = new Float32Array(R * COLS); for (let j = 0; j < R; j++) { const v = this.row(m0 + j), y = GRADE * (m0 + j - r0) * 2; for (let i = 0; i < COLS; i++) lit[j * COLS + i] = v[i] - y; } top.set(lit); yield;
    for (const l of near.values()) for (const [x, z, h] of l) { const i = Math.round(x / 2 + COLS / 2), j = Math.round(z / 2) - m0; if (i < 0 || j < 0 || i >= COLS || j >= R) continue; const k = j * COLS + i, y = lit[k] + Math.abs(h) * 0.8; if (y > top[k]) top[k] = y; }
    yield; yield* this.shade(lit, lit, R, r0 - m0, surf, 2); yield* this.shade(top, lit, R, r0 - m0, surf, 3);
    // 4 m maps: forest, rock, groomed, occlusion, and metres across the run for the corduroy
    const cover = new Uint8Array(CROWS * CCOLS * 4), groom = new Uint16Array(CROWS * CCOLS * 2), dens = new Float64Array(CCOLS);
    for (let j = 0; j < CROWS; j++) {
      const z = z0 + j * 4, a = this.row(r0 + j * 2 - 1), b = this.row(r0 + j * 2), d = this.row(r0 + j * 2 + 1); dens.fill(0); this.noiseRow(z, -HALF_W, 4, CCOLS, 85, 0.5, 51, 0, dens); this.noiseRow(z, -HALF_W, 4, CCOLS, 340, 0.4, 52, 0, dens);
      for (let i = 0; i < CCOLS; i++) {
        const x = -HALF_W + i * 4, k = j * CCOLS + i, q = Math.abs(x) < 420 ? this.beside(x, z) : null, ad = q ? Math.abs(q.d) : 999, g = q ? Math.max(0, Math.min(1, (q.hw + 3 - ad) / 5)) : 0, u = Math.max(1, Math.min(COLS - 2, i * 2)), steep = Math.hypot((b[u + 1] - b[u - 1]) / 4, (d[u] - a[u]) / 4 - GRADE);
        cover[k * 4] = q && ad < q.hw + 4 ? 0 : 255 * ss(-0.35, 0.4, dens[i]); cover[k * 4 + 1] = 255 * ss(0.62, 1.15, steep) * (1 - g); cover[k * 4 + 2] = 255 * g * (q ? q.groomed : 0); cover[k * 4 + 3] = 255; groom[k * 2] = half(q ? Math.max(-400, Math.min(400, q.d)) : 400); groom[k * 2 + 1] = half(g * (q ? q.groomed : 0));
      }
      if (j % 5 === 4) yield;
    }
    for (const l of near.values()) for (const [x, z] of l) { const u = x / 4 + CCOLS / 2, v = (z - z0) / 4, iu = Math.floor(u), iv = Math.floor(v); if (iv < -1 || iv >= CROWS) continue; for (let p = 0; p < 2; p++) for (let q = 0; q < 2; q++) { const i = iu + p, j = iv + q; if (i < 0 || j < 0 || i >= CCOLS || j >= CROWS) continue; const w = (1 - Math.abs(u - i)) * (1 - Math.abs(v - j)), k = (j * CCOLS + i) * 4 + 3; cover[k] = Math.max(70, cover[k] * (1 - 0.42 * w)); } }
    yield;
    const mine = near.get(c)!.map(t => [Math.floor((t[0] + HALF_W) / 20), ...t]).sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]), trees = new Float32Array(mine.length * 4), treeStart = new Uint16Array(TREE_COLS + 1); let at = 0;
    mine.forEach(([q, x, z, h], i) => { while (at <= q) treeStart[at++] = i; trees[i * 4] = x; trees[i * 4 + 1] = this.surface(x, z) - GRADE * (z - z0); trees[i * 4 + 2] = z - z0; trees[i * 4 + 3] = h; }); while (at <= TREE_COLS) treeStart[at++] = mine.length; yield;
    const line = new Float64Array(c < 0 ? 0 : LINE_N * 5); if (c >= 0) for (let i = 0; i < LINE_N; i++) { const z = z0 + i * LINE_STEP, p = this.at(z); line.set([p.x, this.surface(p.x, z) - GRADE * i * LINE_STEP, i * LINE_STEP, p.hw, this.laneIn(bl, z)], i * 5); }
    const mineZ = (z: number) => Math.floor(z / CHUNK) === c, yr = GRADE * z0, hits = bl.hits.filter(h => mineZ(h.piece.d)).map(h => ({ ...h, z: h.z - z0, rail: h.rail && { ...h.rail, ay: h.rail.ay + yr, by: h.rail.by + yr, az: h.rail.az - z0, bz: h.rail.bz - z0 } }));
    const solids = [...bl.solids.filter(s => mineZ(s.z)), ...this.boulders(c)].map(s => ({ ...s, z: s.z - z0, y: this.surface(s.x, s.z) - GRADE * (s.z - z0) }));
    return { c, height, surf, cover, groom, range, trees, treeStart, line, hits, solids };
  }
  chunk(c: number): ChunkData { return run(this.steps(c)); }
  /** Boulders beside the run and on steep ground. */
  private boulders(c: number): Solid[] {
    const out: Solid[] = [], rnd = stream(hash(c, 61, this.seed)); for (let k = 0; k < 110 && out.length < 40; k++) {
      const x = (rnd() * 2 - 1) * 700, z = (c + rnd()) * CHUNK, t = rnd(), keep = rnd(), q = this.beside(x, z), o = Math.abs(q.d) - q.hw; if (Math.abs(x) < 420 && o < 3) continue; const r = this.row(Math.floor(z / 2)), i = Math.round(x / 2 + COLS / 2), st = Math.abs(r[i + 1] - r[i - 1]) / 4; if (keep > 0.1 + ss(0.45, 0.9, st)) continue; const size = 0.6 + t * t * t * 2.6; out.push({ x, z, y: 0, r: size * 0.72, kind: 'rock', size });
    } return out;
  }
  /**
   * Sweeps the sun over a strip of rows. Each occluder forgets itself after SHADE rows and fades towards that, so
   * neighbouring chunks agree on every shadow that crosses between them.
   */
  private *shade(src: Float32Array, ground: Float32Array, R: number, skip: number, out: Uint16Array, ch: number): Generator<void> {
    const { x: hx, y: hy, z: hz } = this.sun, major = Math.abs(hz) >= Math.abs(hx), md = major ? hz : hx, mi = (major ? hx : hz) / Math.abs(md), up = md > 0, A = major ? R : COLS, B = major ? COLS : R, drop = hy / Math.hypot(hx, hz) * 2 * Math.hypot(1, mi);
    let prev = new Float32Array(B).fill(-1e6), cur = new Float32Array(B), age = new Uint16Array(B), next = new Uint16Array(B);
    for (let a = 0; a < A; a++) {
      const row = up ? A - 1 - a : a; for (let b = 0; b < B; b++) {
        const q = b + mi, i = Math.floor(q), f = q - i, p0 = i >= 0 && i < B ? prev[i] : -1e6, p1 = i + 1 >= 0 && i + 1 < B ? prev[i + 1] : -1e6, old = i >= 0 && i < B ? age[i] + 1 : 0, gone = p0 < -1e5 || p1 < -1e5 || old >= SHADE, from = gone ? -1e6 : p0 * (1 - f) + p1 * f - drop - old * 0.0012;
        const j = major ? row : b, k = major ? row * COLS + b : b * COLS + row; if (j >= skip && j < skip + ROWS) { const lit = 1 - Math.min(1, Math.max(0, (from - ground[k] - 0.15) / 1.6)); out[((j - skip) * COLS + (major ? b : row)) * 4 + ch] = SUN[(lit * 255) | 0]; }
        if (from > src[k]) { cur[b] = from; next[b] = old; } else { cur[b] = src[k]; next[b] = 0; }
      }
      let t: any = prev; prev = cur; cur = t; t = age; age = next; next = t; if (a % 40 === 39) yield;
    }
  }
}
/** Tree positions sit on a 1/8 m grid (offset by 1/16), which survives shifts of the origin exactly in 32-bit floats. */
const snap = (v: number) => Math.floor(v * 8) / 8 + 0.0625;
export function run<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }
export type { Profile };
