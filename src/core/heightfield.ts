import type { MountainJson } from './types';

export interface TerrainFeature {
  /** World-space bounding circle for quick rejection. */
  cx: number; cz: number; radius: number;
  /** Height added on top of the base terrain at a world position (>= 0). */
  add(x: number, z: number): number;
}

/** Mountain surface. The GPU terrain evaluates the same cubic B-spline, so what you see is what you ride. */
export class Heightfield {
  readonly n: number; readonly s: number; readonly half: number;
  readonly data: Float32Array;
  features: TerrainFeature[] = [];
  private buckets = new Map<number, TerrainFeature[]>();
  constructor(raw: Uint16Array, meta: { size: number; spacing: number; min: number; max: number }) {
    this.n = meta.size; this.s = meta.spacing; this.half = meta.size / 2;
    const k = (meta.max - meta.min) / 65535;
    this.data = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) this.data[i] = meta.min + raw[i] * k;
  }
  setFeatures(f: TerrainFeature[]) {
    this.features = f; this.buckets.clear();
    for (const t of f) {
      const a = Math.floor((t.cx - t.radius) / 32), b = Math.floor((t.cx + t.radius) / 32), c = Math.floor((t.cz - t.radius) / 32), d = Math.floor((t.cz + t.radius) / 32);
      for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const key = i * 4096 + j; const l = this.buckets.get(key); if (l) l.push(t); else this.buckets.set(key, [t]); }
    }
  }
  /** Base terrain without park features. */
  base(x: number, z: number): number {
    const n = this.n, d = this.data;
    let u = x / this.s + this.half, v = z / this.s + this.half;
    u = u < 1 ? 1 : u > n - 3 ? n - 3 : u; v = v < 1 ? 1 : v > n - 3 ? n - 3 : v;
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j;
    const f2 = f * f, f3 = f2 * f, g2 = g * g, g3 = g2 * g;
    const a0 = (1 - 3 * f + 3 * f2 - f3) / 6, a1 = (4 - 6 * f2 + 3 * f3) / 6, a2 = (1 + 3 * f + 3 * f2 - 3 * f3) / 6, a3 = f3 / 6;
    const b0 = (1 - 3 * g + 3 * g2 - g3) / 6, b1 = (4 - 6 * g2 + 3 * g3) / 6, b2 = (1 + 3 * g + 3 * g2 - 3 * g3) / 6, b3 = g3 / 6;
    const r0 = (j - 1) * n + i - 1, r1 = r0 + n, r2 = r1 + n, r3 = r2 + n;
    return b0 * (a0 * d[r0] + a1 * d[r0 + 1] + a2 * d[r0 + 2] + a3 * d[r0 + 3]) + b1 * (a0 * d[r1] + a1 * d[r1 + 1] + a2 * d[r1 + 2] + a3 * d[r1 + 3])
      + b2 * (a0 * d[r2] + a1 * d[r2 + 1] + a2 * d[r2 + 2] + a3 * d[r2 + 3]) + b3 * (a0 * d[r3] + a1 * d[r3 + 1] + a2 * d[r3 + 2] + a3 * d[r3 + 3]);
  }
  featureHeight(x: number, z: number): number {
    if (!this.features.length) return 0;
    const l = this.buckets.get(Math.floor(x / 32) * 4096 + Math.floor(z / 32));
    if (!l) return 0;
    let h = 0;
    for (const f of l) { const a = f.add(x, z); if (a > h) h = a; }
    return h;
  }
  height(x: number, z: number): number { return this.base(x, z) + this.featureHeight(x, z); }
  /** Snow drawn on top of the ground beside the runs, in metres. For looks only: riding never asks for it. */
  lift: Float32Array | null = null;
  liftAt(x: number, z: number): number {
    const l = this.lift, n = this.n; if (!l) return 0;
    const u = Math.max(0, Math.min(n - 1.001, x / this.s + this.half)), v = Math.max(0, Math.min(n - 1.001, z / this.s + this.half)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * n + i;
    return (l[k] * (1 - f) + l[k + 1] * f) * (1 - g) + (l[k + n] * (1 - f) + l[k + n + 1] * f) * g;
  }
  /** Height of the snow as drawn. */
  seen(x: number, z: number): number { return this.height(x, z) + this.liftAt(x, z); }
  /** Unit normal written to out. */
  normal(x: number, z: number, out: { x: number; y: number; z: number }, e = 0.6) {
    const dx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e), dz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    const l = 1 / Math.sqrt(dx * dx + dz * dz + 1);
    out.x = -dx * l; out.y = l; out.z = -dz * l;
    return out;
  }
}

/** Trees stored as Int16x4 (dm, dm, dm, kind), bucketed in 16 m cells for collision queries. */
export class TreeField {
  readonly count: number; readonly x: Float32Array; readonly z: Float32Array; readonly h: Float32Array; readonly kind: Uint8Array;
  private cells = new Map<number, number[]>();
  constructor(raw: Int16Array) {
    const n = this.count = raw.length >> 2;
    this.x = new Float32Array(n); this.z = new Float32Array(n); this.h = new Float32Array(n); this.kind = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      this.x[i] = raw[i * 4] / 10; this.z[i] = raw[i * 4 + 1] / 10; this.h[i] = raw[i * 4 + 2] / 10; this.kind[i] = raw[i * 4 + 3];
      const k = Math.floor(this.x[i] / 16) * 4096 + Math.floor(this.z[i] / 16);
      const c = this.cells.get(k); if (c) c.push(i); else this.cells.set(k, [i]);
    }
  }
  /** Calls fn for each tree within roughly r metres. */
  near(x: number, z: number, r: number, fn: (i: number, d: number) => void) {
    const a = Math.floor((x - r) / 16), b = Math.floor((x + r) / 16), c = Math.floor((z - r) / 16), d = Math.floor((z + r) / 16);
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) {
      const l = this.cells.get(i * 4096 + j); if (!l) continue;
      for (const t of l) { const q = Math.hypot(this.x[t] - x, this.z[t] - z); if (q < r) fn(t, q); }
    }
  }
}

export interface MountainAssets { json: MountainJson; field: Heightfield; trees: TreeField; far: Float32Array; cover: Uint8Array }

/** Downloads a file whole. When nothing arrives for a while, the connection is dropped and tried afresh: a stalled download otherwise holds the loading screen for minutes. */
export async function steadyFetch(url: string, quiet = 12000, tries = 4): Promise<Response> {
  for (let n = 1; ; n++) {
    const stop = new AbortController(); let timer = setTimeout(() => stop.abort(), quiet); const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), quiet); };
    try {
      const r = await fetch(url, { signal: stop.signal }); alive(); if (!r.ok) throw Object.assign(new Error(`Could not load ${url} (${r.status})`), { final: r.status < 500 });
      if (!r.body) return new Response(await r.arrayBuffer()); const parts: Uint8Array<ArrayBuffer>[] = [], from = r.body.getReader();
      for (;;) { const { done, value } = await from.read(); if (done) break; alive(); parts.push(value); } return new Response(new Blob(parts));
    } catch (e) { if (n >= tries || (e as { final?: boolean }).final) throw e; await new Promise(k => setTimeout(k, 400 * n)); } finally { clearTimeout(timer); }
  }
}
export async function loadMountain(id: string, onProgress?: (f: number) => void): Promise<MountainAssets> {
  const base = `${import.meta.env.BASE_URL}mountains/${id}/`;
  let done = 0; const total = 5;
  const get = async <T>(f: string, read: (r: Response) => Promise<T>) => { const v = await read(await steadyFetch(base + f)); onProgress?.(++done / total); return v; };
  const buf = (r: Response) => r.arrayBuffer();
  const [json, h, far, cover, trees] = await Promise.all([get('mountain.json', r => r.json() as Promise<MountainJson>), get('height.bin', buf), get('far.bin', buf), get('cover.bin', buf), get('trees.bin', buf)]);
  return assemble(json, h, far, cover, trees);
}
/** Some runs were mapped straight through a lift station. Those stations move to the edge of the run, and their cables with them. */
function clearStations(json: MountainJson) {
  for (let pass = 0; pass < 3; pass++) for (const l of json.lifts) { if (!/chair|gondola/.test(l.type)) continue; for (const e of [l.points[0], l.points[l.points.length - 1]]) for (const c of json.courses) {
    let b = 1e9, k = 0; for (let i = 0; i < c.line.length; i++) { const d = Math.hypot(c.line[i][0] - e[0], c.line[i][2] - e[1]); if (d < b) { b = d; k = i; } }
    if (k < c.line.length * 0.03 || k > c.line.length * 0.97 || b > (pass ? c.line[k][3] + 3 : 12)) continue;
    if (pass && !moved.has(e)) continue; const p = c.line[k], q = c.line[k + 1] ?? p, o = c.line[k - 1] ?? p, L = Math.hypot(q[0] - o[0], q[2] - o[2]) || 1, nx = -(q[2] - o[2]) / L, nz = (q[0] - o[0]) / L, side = (e[0] - p[0]) * nx + (e[1] - p[2]) * nz >= 0 ? 1 : -1, w = p[3] + 5; e[0] = p[0] + nx * side * w; e[1] = p[2] + nz * side * w; moved.add(e);
  } }
}
const moved = new WeakSet<object>();
export function assemble(json: MountainJson, h: ArrayBuffer, farBuf: ArrayBuffer, cover: ArrayBuffer, trees: ArrayBuffer): MountainAssets {
  clearStations(json);
  const fr = new Uint16Array(farBuf), far = new Float32Array(fr.length), k = (json.far.max - json.far.min) / 65535;
  for (let i = 0; i < fr.length; i++) far[i] = json.far.min + fr[i] * k;
  return { json, field: new Heightfield(new Uint16Array(h), json.height), trees: new TreeField(new Int16Array(trees)), far, cover: new Uint8Array(cover) };
}
