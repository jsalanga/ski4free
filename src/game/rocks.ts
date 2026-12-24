import type { MountainAssets } from '../core/heightfield';
export interface RockField { count: number; x: Float32Array; z: Float32Array; s: Float32Array }
let cache: { key: unknown; r: RockField } | null = null;
/** Deterministic boulders scattered through the steep rocky terrain, kept off every course. */
export function rockField(a: MountainAssets, max = 7000): RockField {
  if (cache?.key === a) return cache.r; let seed = 4242; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, n = 1024, c = a.cover, keep = new Uint8Array(n * n), P: number[][] = [];
  for (const co of a.json.courses) for (const [x, , z, hw] of co.line) { const r = Math.ceil((hw + 4) / 4), u = Math.round(x / 4 + 512), v = Math.round(z / 4 + 512); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 1 && u + i >= 0 && v + j >= 0 && u + i < n && v + j < n) keep[(v + j) * n + u + i] = 1; }
  const cand: number[] = []; for (let k = 0; k < n * n; k++) if (c[k * 4 + 1] > 110 && c[k * 4 + 2] < 90 && !keep[k]) cand.push(k); const pr = Math.min(1, max / (cand.length || 1));
  for (const k of cand) { if (rnd() > pr) continue; const x = ((k % n) - 512 + rnd() - 0.5) * 4, z = ((k / n | 0) - 512 + rnd() - 0.5) * 4, t = rnd(); P.push([x, z, 0.5 + t * t * t * 3.4 + rnd() * 0.5]); }
  for (let i = P.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [P[i], P[j]] = [P[j], P[i]]; }
  const r = { count: P.length, x: new Float32Array(P.map(p => p[0])), z: new Float32Array(P.map(p => p[1])), s: new Float32Array(P.map(p => p[2])) }; cache = { key: a, r }; return r;
}
