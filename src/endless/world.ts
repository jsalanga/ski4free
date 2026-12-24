import { Heightfield, TreeField, type TerrainFeature } from '../core/heightfield';
import type { CourseLine } from '../core/types';
import type { BuiltPiece } from '../game/courses';
import { profile } from '../game/features';
import type { Obstacle, Rail, RideWorld } from '../game/rider';
import { CCOLS, CHUNK, COLS, CROWS, GRADE, HALF_W, LINE_N, ROWS, TREE_CAP, TREE_COLS, type ChunkData, type Hit, type Solid } from './mountain';
import { codeToSeed, seedToCode } from './rng';
import { ChunkSource, type Sun } from './source';

/** The origin moves this far down the mountain at a time. Texture rings and every snow pattern repeat over it, so nothing on screen changes. */
export const SHIFT_Z = 5000, SHIFT_Y = SHIFT_Z * GRADE;
/** Add these to every stored world position (and to nothing else: not to speeds, directions or distances). */
export interface Shift { dx: number; dy: number; dz: number }
export interface WorldOptions { /** Snow kept and shown: 5000 m, or 2500 m for phones. */ length?: 5000 | 2500; /** Metres of it behind the rider. */ behind?: number; worker?: boolean }

const mod = (i: number, n: number) => ((i % n) + n) % n;

/** Height ring: the grid row for z is stored at row (z / 2) modulo the ring length, so moving on only writes new rows. */
export class EndlessField extends Heightfield {
  readonly rows: number; readonly ring: Float32Array; /** First and last z with snow, local metres. */ z0 = 0; z1 = 0; private lists: TerrainFeature[][];
  constructor(readonly chunks: number) { super(new Uint16Array(0), { size: 0, spacing: 2, min: 0, max: 1 }); this.rows = chunks * ROWS; this.ring = new Float32Array(this.rows * COLS); this.lists = Array.from({ length: chunks }, () => []); }
  override base(x: number, z: number): number {
    const d = this.ring, R = this.rows; let u = x / 2 + COLS / 2, v = z < this.z0 + 4 ? this.z0 + 4 : z > this.z1 - 6 ? this.z1 - 6 : z; v /= 2; u = u < 1 ? 1 : u > COLS - 3 ? COLS - 3 : u;
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, f2 = f * f, f3 = f2 * f, g2 = g * g, g3 = g2 * g;
    const a0 = (1 - 3 * f + 3 * f2 - f3) / 6, a1 = (4 - 6 * f2 + 3 * f3) / 6, a2 = (1 + 3 * f + 3 * f2 - 3 * f3) / 6, a3 = f3 / 6, b0 = (1 - 3 * g + 3 * g2 - g3) / 6, b1 = (4 - 6 * g2 + 3 * g3) / 6, b2 = (1 + 3 * g + 3 * g2 - 3 * g3) / 6, b3 = g3 / 6;
    let q = mod(j - 1, R); const r0 = q * COLS + i - 1; if (++q === R) q = 0; const r1 = q * COLS + i - 1; if (++q === R) q = 0; const r2 = q * COLS + i - 1; if (++q === R) q = 0; const r3 = q * COLS + i - 1;
    return b0 * (a0 * d[r0] + a1 * d[r0 + 1] + a2 * d[r0 + 2] + a3 * d[r0 + 3]) + b1 * (a0 * d[r1] + a1 * d[r1 + 1] + a2 * d[r1 + 2] + a3 * d[r1 + 3])
      + b2 * (a0 * d[r2] + a1 * d[r2 + 1] + a2 * d[r2 + 2] + a3 * d[r2 + 3]) + b3 * (a0 * d[r3] + a1 * d[r3 + 1] + a2 * d[r3 + 2] + a3 * d[r3 + 3]) - GRADE * z;
  }
  override setFeatures() { throw new Error('Endless features come with their chunk'); }
  put(slot: number, f: TerrainFeature[]) { this.lists[slot] = f; }
  /** A feature can only reach into the chunk before and after the one it starts in. */
  override featureHeight(x: number, z: number): number {
    const c = Math.floor(z / CHUNK), n = this.chunks; let h = 0;
    for (let k = c - 1; k <= c + 1; k++) for (const f of this.lists[mod(k, n)]) { if (Math.abs(x - f.cx) > f.radius || Math.abs(z - f.cz) > f.radius) continue; const a = f.add(x, z); if (a > h) h = a; }
    return h;
  }
}
/** Trees by chunk. Index = ring slot * TREE_CAP + place in the chunk, so an index is reused only after its chunk is dropped. */
export class EndlessTrees extends TreeField {
  override readonly x: Float32Array; override readonly z: Float32Array; override readonly h: Float32Array; override readonly kind: Uint8Array; /** Ground height, local. */ readonly y: Float32Array;
  private start: (Uint16Array | null)[];
  constructor(readonly chunks: number) { super(new Int16Array(0)); const n = chunks * TREE_CAP; this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n); this.h = new Float32Array(n); this.kind = new Uint8Array(n); this.start = Array.from({ length: chunks }, () => null); }
  size(slot: number) { return this.start[slot]?.[TREE_COLS] ?? 0; }
  clear(slot: number) { this.start[slot] = null; }
  put(slot: number, d: ChunkData, z0: number) { const o = slot * TREE_CAP, t = d.trees, n = Math.min(TREE_CAP, t.length / 4), yo = -GRADE * z0; for (let i = 0; i < n; i++) { this.x[o + i] = t[i * 4]; this.y[o + i] = t[i * 4 + 1] + yo; this.z[o + i] = t[i * 4 + 2] + z0; this.h[o + i] = Math.abs(t[i * 4 + 3]); this.kind[o + i] = t[i * 4 + 3] < 0 ? 1 : 0; } this.start[slot] = d.treeStart; }
  shift(s: Shift) { const { y, z } = this; for (let i = 0; i < z.length; i++) { z[i] += s.dz; y[i] += s.dy; } }
  override near(x: number, z: number, r: number, fn: (i: number, d: number) => void) {
    const a = Math.max(0, Math.floor((x - r + HALF_W) / 20)), b = Math.min(TREE_COLS - 1, Math.floor((x + r + HALF_W) / 20)), c0 = Math.floor((z - r) / CHUNK), c1 = Math.floor((z + r) / CHUNK); if (a > b) return;
    for (let c = c0; c <= c1; c++) { const s = mod(c, this.chunks), st = this.start[s]; if (!st) continue; const o = s * TREE_CAP; for (let i = o + st[a], e = o + st[b + 1]; i < e; i++) { const dx = this.x[i] - x, dz = this.z[i] - z; if (dx < r && dx > -r && dz < r && dz > -r) { const q = Math.hypot(dx, dz); if (q < r) fn(i, q); } } }
  }
}
/** A park piece whose shape follows it when the origin moves. */
class HitFeature implements TerrainFeature {
  cx: number; cz: number; radius: number; private f; private uMax; private vHalf; private sx; private cy;
  constructor(readonly h: { x: number; z: number; yaw: number; uMax: number; vHalf: number; piece: Hit['piece'] }) { const p = profile(h.piece)!; this.f = p.f; this.uMax = h.uMax; this.vHalf = h.vHalf; this.sx = Math.sin(h.yaw); this.cy = Math.cos(h.yaw); this.radius = Math.hypot(h.uMax / 2, h.vHalf) + 1; this.cx = h.x + this.sx * h.uMax / 2; this.cz = h.z + this.cy * h.uMax / 2; }
  add(x: number, z: number) { const dx = x - this.h.x, dz = z - this.h.z, u = dx * this.sx + dz * this.cy, v = -dx * this.cy + dz * this.sx; return u < 0 || u > this.uMax || Math.abs(v) > this.vHalf ? 0 : this.f(u, v); }
}
/** One live chunk. z0 is its start in local metres and moves with the origin. */
export interface Chunk { c: number; slot: number; z0: number; data: ChunkData; pieces: BuiltPiece[]; rails: Rail[]; solids: (Obstacle & Solid)[] }
export interface WorldEvents { chunk?(c: Chunk): void; drop?(c: Chunk): void; shift?(s: Shift): void; reset?(): void }

/**
 * The part of the endless mountain around the rider, as a RideWorld. One object lasts the whole session: start() begins a
 * new mountain in place, so anything holding `field`, `trees` or `course` stays valid.
 */
export class EndlessWorld implements RideWorld {
  readonly field: EndlessField; readonly trees: EndlessTrees; readonly rails: Rail[] = []; readonly obstacles: Obstacle[] = [];
  readonly course: CourseLine = { id: 'endless', osmIds: [], line: [], length: 0, drop: 0, avgDeg: 10, maxDeg: 17 };
  /** Distance from the start gate to each point of course.line, and how many points have been trimmed off the front so far. */
  readonly cum: number[] = []; trimmed = 0; readonly lane: number[] = [];
  readonly live: Chunk[] = []; readonly source: ChunkSource; readonly behind: number; seed = 0; /** Metres of z the origin has moved. */ origin = 0;
  private cover: Uint8Array; private subs = new Set<WorldEvents>(); private riders = new Set<WorldEvents>(); private last: [number, number] | null = null; private next = 0; private rz = 0;
  /** Chunks built on the main thread because the background fell behind. Should stay 0. */ forced = 0;
  constructor(o: WorldOptions = {}) { const n = (o.length ?? 5000) / CHUNK; this.behind = o.behind ?? (n > 25 ? 500 : 400); this.field = new EndlessField(n); this.trees = new EndlessTrees(n); this.cover = new Uint8Array(n * CROWS * CCOLS); this.source = new ChunkSource(o.worker ?? true); }
  get chunks() { return this.field.chunks; }
  get code() { return seedToCode(this.seed); }
  on(e: WorldEvents) { this.subs.add(e); return () => this.subs.delete(e); }
  /** Riders are told about shifts first and forgotten when a new mountain starts. */
  join(e: WorldEvents) { this.riders.add(e); }
  leave(e: WorldEvents) { this.riders.delete(e); }

  /** Begins the mountain for a seed or code. Resolves once `ahead` metres are ready; the rest arrives while riding. */
  async start(seed: number | string, sun: Sun, ahead = 1500, onProgress?: (f: number) => void) {
    this.begin(seed, sun); const need = this.enough(ahead), first = this.next, id = this.seed, job = ++this.starts;
    while (this.next < need) {
      this.ask(); if (this.source.inWorker && !this.source.ready.has(this.next)) await new Promise<void>(r => { this.source.onReady = r; }); else { this.source.pump(12); await new Promise<void>(r => setTimeout(r, 0)); }
      if (this.starts !== job || this.seed !== id) return false; while (this.next < need && this.adopt()) { /* take all that are ready */ } onProgress?.((this.next - first) / (need - first));
    }
    return true;
  }
  private starts = 0;
  /** The same, all at once on this thread. For tests and tools. */
  startNow(seed: number | string, sun: Sun = { x: 0.8, y: 0.5, z: 0.33 }, ahead = 1500) { this.starts++; this.begin(seed, sun); const need = this.enough(ahead); while (this.next < need) this.force(); }
  private enough(ahead: number) { return Math.min(-Math.ceil(this.behind / CHUNK) + this.chunks - 1, Math.ceil(ahead / CHUNK)); }
  private begin(seed: number | string, sun: Sun) {
    this.source.onReady(); // lets a start() that is being replaced return false
    const s = typeof seed === 'string' ? codeToSeed(seed) : seed; if (s === null) throw new Error(`Not a mountain code: ${seed}`);
    while (this.live.length) this.drop(); this.riders.clear(); this.seed = s; this.origin = 0; this.rz = 0; this.course.line.length = this.cum.length = this.lane.length = this.rails.length = this.obstacles.length = 0; this.trimmed = 0; this.last = null; this.forced = 0; this.course.length = 0;
    this.next = -Math.ceil(this.behind / CHUNK); this.source.start(s, sun); for (const e of this.subs) e.reset?.();
  }
  /** Call once a frame. Asks for what's coming, takes in at most one finished chunk and drops at most one behind. */
  update(ms = 1.5) { this.ask(); this.source.pump(ms); const c = this.live[0]; if (c && c.z0 + CHUNK < this.rz - this.behind) this.drop(); if (this.live.length < this.chunks - 1) this.adopt(); }
  /** Call with the rider's z before every physics step (EndlessRider does). Moves the origin and never lets the snow run out. */
  track(z: number) { this.rz = z; if (z > SHIFT_Z / 2) this.shift(); while (this.field.z1 - this.rz < 300) { if (this.live.length >= this.chunks - 1) this.drop(); this.forced++; this.force(); } }
  private ask() { const o = this.origin / CHUNK, end = Math.min((this.live[0]?.c ?? this.next) + this.chunks - 1, Math.floor((this.rz - this.behind) / CHUNK) + o + this.chunks - 1); for (let c = this.next; c < end && this.source.pending < 4; c++) this.source.request(c); }
  private adopt() { const d = this.source.take(this.next); if (!d) return false; this.add(d); return true; }
  private force() { this.add(this.source.force(this.next)); }

  private add(d: ChunkData) {
    const c = d.c, slot = mod(c, this.chunks), z0 = c * CHUNK - this.origin, y0 = -GRADE * z0, f = this.field; this.next = c + 1;
    f.ring.set(d.height, slot * ROWS * COLS); const cov = this.cover, co = slot * CROWS * CCOLS; for (let i = 0; i < CROWS * CCOLS; i++) cov[co + i] = d.cover[i * 4 + 2]; this.trees.put(slot, d, z0);
    const pieces: BuiltPiece[] = [], rails: Rail[] = [];
    for (const h of d.hits) { const r = h.rail && { ax: h.rail.ax, ay: h.rail.ay + y0, az: h.rail.az + z0, bx: h.rail.bx, by: h.rail.by + y0, bz: h.rail.bz + z0 }, b: BuiltPiece = { piece: h.piece, x: h.x, z: h.z + z0, yaw: h.yaw, uMin: 0, uMax: h.uMax, vHalf: h.vHalf, feature: null, rail: r }; if (r) rails.push(r); else b.feature = new HitFeature(b); pieces.push(b); }
    const solids = d.solids.map(s => ({ ...s, y: s.y + y0, z: s.z + z0 })), ch: Chunk = { c, slot, z0, data: d, pieces, rails, solids };
    f.put(slot, pieces.filter(p => p.feature).map(p => p.feature!)); if (!this.live.length) f.z0 = z0; f.z1 = z0 + CHUNK; this.live.push(ch); this.rails.push(...rails); this.obstacles.push(...solids);
    for (let i = 0; i < d.line.length; i += 5) {
      const x = d.line[i], zr = d.line[i + 2], z = z0 + zr, q = this.last; this.course.line.push([x, d.line[i + 1] + y0, z, d.line[i + 3]]); this.lane.push(d.line[i + 4]);
      this.cum.push(q ? this.cum[this.cum.length - 1] + Math.hypot(x - q[0], 5) : 0); this.last = [x, z];
    }
    this.course.length = this.cum[this.cum.length - 1] ?? 0; for (const e of this.subs) e.chunk?.(ch);
  }
  private drop() {
    const ch = this.live.shift(); if (!ch) return; this.field.put(ch.slot, []); this.trees.clear(ch.slot); this.field.z0 = this.live[0]?.z0 ?? ch.z0 + CHUNK; this.rails.splice(0, ch.rails.length); this.obstacles.splice(0, ch.solids.length);
    const n = ch.data.line.length / 5; if (n) { this.course.line.splice(0, n); this.cum.splice(0, n); this.lane.splice(0, n); this.trimmed += n; } for (const e of [...this.riders, ...this.subs]) e.drop?.(ch);
  }
  private shift() {
    const s: Shift = { dx: 0, dy: SHIFT_Y, dz: -SHIFT_Z }; this.origin += SHIFT_Z; this.rz += s.dz; this.field.z0 += s.dz; this.field.z1 += s.dz; this.trees.shift(s); if (this.last) this.last[1] += s.dz;
    for (const p of this.course.line) { p[1] += s.dy; p[2] += s.dz; }
    for (const c of this.live) { c.z0 += s.dz; for (const p of c.pieces) { p.z += s.dz; if (p.feature) p.feature.cz += s.dz; } for (const r of c.rails) { r.ay += s.dy; r.by += s.dy; r.az += s.dz; r.bz += s.dz; } for (const o of c.solids) { o.y += s.dy; o.z += s.dz; } }
    for (const e of [...this.riders, ...this.subs]) e.shift?.(s);
  }
  groomed(x: number, z: number) { const i = Math.max(0, Math.min(CCOLS - 1, Math.round(x / 4 + CCOLS / 2))), j = mod(Math.round(z / 4), this.chunks * CROWS); return this.cover[j * CCOLS + i] / 255; }
  /** The clear way through at a distance from the start: at least 6 m wide, free of trees, stumps, rocks, rails and ramps (it may cross rollers). */
  laneAt(dist: number): { x: number; z: number; yaw: number } {
    const c = this.cum, p = this.course.line; let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= dist) lo = m; else hi = m; }
    const f = Math.max(0, Math.min(1, (dist - c[lo]) / (c[hi] - c[lo] || 1))), a = p[lo], b = p[hi], yaw = Math.atan2(b[0] - a[0], b[2] - a[2]), l = this.lane[lo] + (this.lane[hi] - this.lane[lo]) * f; return { x: a[0] + (b[0] - a[0]) * f - Math.cos(yaw) * l, z: a[2] + (b[2] - a[2]) * f + Math.sin(yaw) * l, yaw };
  }
}
void LINE_N;
