import type { Heightfield } from '../core/heightfield';
import { TUNING as T } from './tuning';

/** Park and natural features. d = metres from the start, lat = metres right of the centre line. */
export type RailKind = 'rail' | 'box' | 'log';
export type Piece = { d: number; lat: number } & (
  | { t: 'kicker'; h: number; L: number; table: number; land: number; w: number; side: number; size: string }
  | { t: 'roller'; h: number; L: number; back: number; w: number }
  | { t: 'whoops'; h: number; s: number; n: number; w: number }
  | { t: 'step'; h: number; L: number; w: number; rock: boolean }
  | { t: 'wall'; h: number; len: number; dir: 1 | -1 }
  | { t: 'lip'; h: number; w: number }
  | { t: 'pipe'; len: number }
  | { t: 'rail'; len: number; kind: RailKind; shape?: 'long' | 'kink' | 'bend' | 'down' | 'duo' });
export interface Profile { f: (u: number, v: number) => number; uMax: number; vHalf: number }

export const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const POW = 1.75, BACK = 0.58;

/** Height added over the slope, u metres along the feature and v metres to the right. */
export function profile(p: Piece): Profile | null {
  if (p.t === 'kicker') { const { h, L, table, land, side } = p, w = p.w / 2; return { uMax: L + table + land, vHalf: w + side, f: (u, v) => (u < L ? h * Math.pow(u / L, POW) : u < L + 0.7 ? h * (1 - (1 - BACK) * (u - L) / 0.7) : u < L + table ? h * BACK : h * BACK * (1 - ss(0, land, u - L - table))) * (1 - ss(w, w + side, Math.abs(v))) }; }
  if (p.t === 'roller') { const w = p.w / 2; return { uMax: p.L + p.back, vHalf: w + 6, f: (u, v) => p.h * (u < p.L ? Math.pow(u / p.L, 1.5) : 1 - ss(0, p.back, u - p.L)) * (1 - ss(w, w + 6, Math.abs(v))) }; }
  if (p.t === 'whoops') { const w = p.w / 2, up = p.s * 0.62; return { uMax: p.s * p.n, vHalf: w + 4, f: (u, v) => { const q = u % p.s; return p.h * (q < up ? Math.pow(q / up, 1.6) : 1 - ss(0, p.s - up, q - up)) * (1 - ss(w, w + 4, Math.abs(v))); } }; }
  if (p.t === 'step') { const w = p.w / 2; return { uMax: p.L + 1.3, vHalf: w + 3, f: (u, v) => { const wob = p.rock ? 1 + 0.1 * Math.sin(v * 0.9 + p.d) + 0.06 * Math.sin(v * 2.3) : 1; return p.h * wob * (u < p.L ? Math.pow(u / p.L, 1.35) : 1 - (u - p.L) / 1.3) * (1 - ss(w, w + 3, Math.abs(v))); } }; }
  if (p.t === 'wall') return { uMax: p.len, vHalf: 16, f: (u, v) => { const a = v * p.dir, taper = ss(0, 9, u) * (1 - ss(p.len - 9, p.len, u)), t = a < 0 ? 0 : a < 6.5 ? Math.pow(a / 6.5, 2) : a < 8.5 ? 1 : 1 - ss(8.5, 16, a); return p.h * t * taper; } };
  if (p.t === 'lip') return { uMax: 17, vHalf: p.w / 2 + 6, f: (u, v) => { const s = 1 - ss(p.w / 2, p.w / 2 + 6, Math.abs(v)), wob = 1 + 0.12 * Math.sin(v * 0.6) + 0.08 * Math.sin(v * 1.7 + 1); return p.h * wob * s * (u < 12 ? Math.pow(u / 12, 1.5) : u < 13.4 ? 1 - 0.85 * (u - 12) / 1.4 : 0.15 * (1 - (u - 13.4) / 3.6)); } };
  if (p.t === 'pipe') return { uMax: p.len, vHalf: 19.5, f: (u, v) => { const a = Math.abs(v), taper = ss(0, 16, u) * (1 - ss(p.len - 12, p.len, u)), H = 4.4, h = a < 4.6 ? 0 : a < 9.2 ? H * Math.pow((a - 4.6) / 4.6, 2.1) : a < 12 ? H : H * (1 - ss(12, 19.5, a)); return h * taper; } };
  return null;
}

/** Speed a relaxed rider reaches at every point of a line: gravity against snow drag and air. */
export function speedProfile(field: Heightfield, line: [number, number, number, number][], start: number): number[] {
  const n = line.length, y = line.map(p => field.base(p[0], p[2])), out = [start]; let v = start;
  for (let i = 1; i < n; i++) {
    const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4); let l = 0; for (let k = a; k < b; k++) l += Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][2] - line[k][2]);
    const s = Math.sin(Math.atan2(y[a] - y[b], l || 1)), ds = Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]); let acc = T.gravity * (s - T.frictionGroomed) - 0.0038 * v * v;
    if (s < 0.11 && v < T.flatAssistMaxSpeed) acc += (0.11 - Math.max(s, -0.03)) * 13; if (v < T.pushMaxSpeed) acc += T.pushAccel * 0.55;
    v = Math.max(4, Math.min(30, Math.sqrt(Math.max(9, v * v + 2 * acc * ds)))); out.push(v);
  }
  return out;
}

const SIZES: Record<string, [angleDeg: number, ramp: number, width: number]> = { S: [13, 8, 7], M: [18, 10, 9], L: [23, 12, 11], X: [27, 14, 12] };
/** Distance and time flown from a lip back down to a given height over the slope. */
export function flight(v: number, ang: number, h: number, to: number, slope: number) {
  const vl = Math.sqrt(Math.max(9, v * v - 2 * T.gravity * h * 0.8)), gy = T.airGravity * Math.cos(slope), gx = T.airGravity * Math.sin(slope), vy = vl * Math.sin(ang), t = (vy + Math.sqrt(vy * vy + 2 * gy * (h - to))) / gy;
  return { t, x: vl * Math.cos(ang) * t + 0.5 * gx * t * t };
}
/** A jump whose table ends where this arrival speed comes down, so a normal run lands on the downslope. */
export function kicker(size: string, v: number, slope: number, d: number, lat: number, hip = false): Piece {
  const [deg, L, w] = SIZES[size], a = deg * Math.PI / 180, h = L * Math.tan(a) / POW, near = flight(v * 0.88, a, h, h * BACK, slope).x, far = flight(v * 1.22, a, h, h * 0.2, slope).x;
  return { t: 'kicker', d, lat, h, L, w: hip ? w + 2 : w, table: Math.max(4, near * 0.94), land: Math.max(10, far - near + 5), side: hip ? 8 : 3.6, size };
}
