// Real shapes in the snow beside the runs: ploughed edges, wind drifts with a steep sheltered side, and broad rolls.
// Wide runs get gentle rolls out at the sides too, clear of the middle, the jumps and the rails.
// For looks only. The ground you ride on does not change: everything that is drawn is lifted by the same amount.
import type { MountainAssets } from '../core/heightfield';
import { buildCourse } from '../game/courses';

const mixN = (x: number, y: number) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967295; };
const wave = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), a = mixN(i, j), b = mixN(i + 1, j), c = mixN(i, j + 1), d = mixN(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const ease = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** One drift from its windward foot (0) to its sheltered foot (1): a long rise, a rounded lip, a short drop. */
const drift = (t: number) => t < 0.72 ? ease(0, 0.72, t) : 1 - ease(0.72, 1, t);

/** Metres of extra snow at every point of the height map, none of it on the middle 18 m of any run or near a jump or rail (`clear`: x, z, radius).
 *  With it, bands of bare rock for the big walls well away from the runs, on the 4 m map. */
export function snowDrifts(a: Pick<MountainAssets, 'field' | 'json'>, clear: [number, number, number][] = []): { lift: Float32Array; rock: Uint8Array } {
  const { n, s, data } = a.field, out = new Float32Array(n * n), m = n >> 1, FAR = 160, edge = new Float32Array(m * m).fill(FAR), mid = new Float32Array(m * m).fill(FAR), free = new Float32Array(m * m).fill(1), rock = new Uint8Array(m * m), W = (v: number) => Math.max(0, Math.min(m - 1, Math.round(v / (2 * s) + m / 2)));
  // How far each point is from the edge of the nearest run, 4 m apart
  for (const c of a.json.courses) for (let q = 0; q < c.line.length - 1; q++) {
    const [ax, , az, wa] = c.line[q], [bx, , bz, wb] = c.line[q + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, R = FAR + Math.max(wa, wb);
    for (let j = W(Math.min(az, bz) - R), je = W(Math.max(az, bz) + R); j <= je; j++) for (let i = W(Math.min(ax, bx) - R), ie = W(Math.max(ax, bx) + R); i <= ie; i++) { const x = (i - m / 2) * 2 * s, z = (j - m / 2) * 2 * s, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), ex = x - ax - dx * t, ez = z - az - dz * t, c0 = Math.sqrt(ex * ex + ez * ez), d = c0 - wa - (wb - wa) * t, k = j * m + i; if (d < edge[k]) edge[k] = d; if (c0 < mid[k]) mid[k] = c0; }
  }
  for (const [x0, z0, r] of clear) for (let j = W(z0 - r - 10), je = W(z0 + r + 10); j <= je; j++) for (let i = W(x0 - r - 10), ie = W(x0 + r + 10); i <= ie; i++) { const k = j * m + i; free[k] = Math.min(free[k], ease(r, r + 10, Math.hypot((i - m / 2) * 2 * s - x0, (j - m / 2) * 2 * s - z0))); }
  for (let j = 1; j < m - 1; j++) for (let i = 1; i < m - 1; i++) { const k = j * m + i; if (edge[k] < 48) continue; const q = j * 2 * n + i * 2, g = Math.hypot(data[q + 2] - data[q - 2], data[q + 2 * n] - data[q - 2 * n]) / (4 * s); if (g < 0.45) continue; const x = (i - m / 2) * 2 * s, z = (j - m / 2) * 2 * s, y = data[q]; rock[k] = 255 * ease(0.45, 0.72, g) * ease(48, 70, edge[k]) * ease(0.56, 0.72, wave(x * 0.011 + z * 0.007, y * 0.05 + wave(x * 0.03, z * 0.03) * 1.2) * 0.75 + wave(x * 0.05 + 11, z * 0.05) * 0.35); }
  for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
    const u = Math.min(m - 1.001, i / 2), v = Math.min(m - 1.001, j / 2), iu = u | 0, iv = v | 0, fu = u - iu, fv = v - iv, p = iv * m + iu, at = (q: Float32Array) => (q[p] * (1 - fu) + q[p + 1] * fu) * (1 - fv) + (q[p + m] * (1 - fu) + q[p + m + 1] * fu) * fv, e = at(edge);
    const inner = e > 14 ? 0 : ease(9, 18, at(mid)) * at(free) * (1 - ease(-3, 14, e)); if (e < 3 && inner <= 0.01) continue; const k = j * n + i, gx = (data[k + 1] - data[k - 1]) / (2 * s), gz = (data[k + n] - data[k - n]) / (2 * s), hold = 1 - ease(0.65, 1.1, Math.sqrt(gx * gx + gz * gz)); if (hold <= 0) continue; /* nothing stays on a cliff */
    const x = (i - n / 2) * s, z = (j - n / 2) * s, along = x * 0.82 + z * 0.57, across = z * 0.82 - x * 0.57, bend = wave(across * 0.021, along * 0.009) * 2.2, T1 = along / 33 + bend, T2 = along / 14 + wave(across * 0.05 + 9, along * 0.02) * 1.7, away = ease(8, 45, e);
    const big = drift(T1 - Math.floor(T1)) * ease(0.3, 0.62, wave(across * 0.03 + 40, Math.floor(T1) * 0.73)) * (0.6 + 1.1 * away), little = drift(T2 - Math.floor(T2)) * ease(0.35, 0.7, wave(across * 0.06 + 70, Math.floor(T2) * 0.61)) * 0.36, roll = wave(x * 0.017 + 5, z * 0.017) * 2.6 * Math.max(away, 0.42 * inner);
    const bank = e < 0 ? 0 : Math.exp(-((e - 5.5) ** 2) / 4.5) * (0.12 + 0.42 * ease(0.3, 0.7, wave(x * 0.07, z * 0.07 + 30)));
    out[k] = hold * (bank + Math.max(ease(5, 13, e), 0.6 * inner) * (big + little + roll));
  }
  return { lift: out, rock };
}
/** Everything built on the runs of a mountain, and both ends of each run, as circles to keep flat. */
export function builtOn(a: MountainAssets): [number, number, number][] {
  const out: [number, number, number][] = []; for (const c of a.json.courses) { for (const p of [c.line[0], c.line[c.line.length - 1]]) out.push([p[0], p[2], p[3] + 25]); for (const b of buildCourse(a, c.id).pieces) for (let u = -18; u <= b.uMax + 26; u += 9) out.push([b.x + Math.sin(b.yaw) * u, b.z + Math.cos(b.yaw) * u, b.vHalf + 6]); }
  a.field.setFeatures([]); return out;
}
