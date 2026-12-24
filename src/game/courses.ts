import type { MountainAssets, TerrainFeature } from '../core/heightfield';
import type { CourseInfo, MountainInfo, Rating } from '../core/contracts';
import type { CourseLine } from '../core/types';
import type { Obstacle, Rail, RideWorld } from './rider';
import { rockField } from './rocks';

/** Park pieces placed along a course: d = metres from the start, lat = metres right of the centre line. */
export type Piece =
  | { t: 'kicker'; d: number; lat: number; h: number; w: number }
  | { t: 'roller'; d: number; h: number; len: number }
  | { t: 'rail'; d: number; lat: number; len: number }
  | { t: 'lip'; d: number; h: number; w: number }
  | { t: 'pipe'; d: number; lat: number; len: number };
export interface CourseDef { name: string; tagline: string; rating: Rating; ratingNote?: string; conditions: string; preset: string; medals: [number, number, number]; pieces: Piece[]; startSpeed: number }

export const MAMMOTH: Record<string, CourseDef> = {
  'easy-rider': { name: 'Easy Rider', tagline: 'Gentle turns through the pines. The place to find your edges.', rating: 'easiest', conditions: 'Fresh groomers', preset: 'morning', medals: [2500, 7500, 16000], startSpeed: 5, pieces: [{ t: 'roller', d: 210, h: 0.9, len: 16 }, { t: 'kicker', d: 330, lat: 5, h: 1.1, w: 6 }, { t: 'roller', d: 470, h: 1, len: 18 }, { t: 'kicker', d: 610, lat: -4, h: 1.2, w: 6 }] },
  'broadway': { name: 'Broadway', tagline: 'Wide open, freshly combed and very fast. Straight to Main Lodge.', rating: 'slightly-difficult', conditions: 'First chair', preset: 'dawn', medals: [4000, 12000, 26000], startSpeed: 7, pieces: [{ t: 'roller', d: 170, h: 1.3, len: 22 }, { t: 'kicker', d: 320, lat: -7, h: 1.6, w: 7 }, { t: 'roller', d: 480, h: 1.5, len: 24 }, { t: 'kicker', d: 640, lat: 6, h: 1.8, w: 7 }, { t: 'roller', d: 790, h: 1.4, len: 22 }] },
  'saddle-main-park': { name: 'Saddle Bowl to Main Park', tagline: 'An open bowl, then the big jumps, rails and the pipe.', rating: 'difficult', ratingNote: 'Main Park is a terrain park and has no official trail rating', conditions: 'Park day', preset: 'noon', medals: [9000, 28000, 60000], startSpeed: 7, pieces: [{ t: 'roller', d: 260, h: 1.5, len: 24 }, { t: 'roller', d: 330, h: 1.6, len: 26 }, { t: 'kicker', d: 520, lat: 0, h: 1.8, w: 8 }, { t: 'rail', d: 1085, lat: -5, len: 14 }, { t: 'rail', d: 1085, lat: 5, len: 18 }, { t: 'kicker', d: 1160, lat: 0, h: 2.4, w: 9 }, { t: 'kicker', d: 1260, lat: 0, h: 2.7, w: 9 }, { t: 'rail', d: 1350, lat: -6, len: 20 }, { t: 'kicker', d: 1395, lat: 5, h: 2.5, w: 8 }, { t: 'pipe', d: 1500, lat: 0, len: 150 }] },
  'road-runner': { name: 'Road Runner', tagline: 'Three miles from the summit, around the back, all the way home.', rating: 'difficult', ratingNote: 'Lower section is rated Easiest to Slightly Difficult', conditions: 'Golden hour', preset: 'golden', medals: [12000, 34000, 70000], startSpeed: 6, pieces: [...[420, 980, 1500, 2150, 2800, 3380, 3950, 4500].map(d => ({ t: 'roller' as const, d, h: 1.25, len: 20 })), ...[700, 1800, 2500, 3650, 4250].map((d, i) => ({ t: 'kicker' as const, d, lat: i % 2 ? 3 : -3, h: 1.5, w: 6 }))] },
  'cornice': { name: 'Cornice Bowl', tagline: 'Drop the lip, let it run, link World Cup into Terry\'s.', rating: 'very-difficult', ratingNote: 'Finishes on World Cup and Terry\'s Run', conditions: 'Wind buff', preset: 'wind', medals: [8000, 24000, 50000], startSpeed: 6, pieces: [{ t: 'lip', d: 26, h: 1.7, w: 26 }, { t: 'roller', d: 620, h: 1.7, len: 26 }, { t: 'kicker', d: 830, lat: 0, h: 2, w: 8 }, { t: 'roller', d: 1080, h: 1.6, len: 24 }, { t: 'kicker', d: 1330, lat: -4, h: 1.9, w: 7 }, { t: 'roller', d: 1620, h: 1.5, len: 24 }] },
  'hangmans': { name: "Hangman's Hollow", tagline: 'A rocky hourglass off the summit. Commit, thread it, breathe.', rating: 'extremely-difficult', ratingNote: 'Finishes on World Cup and Terry\'s Run', conditions: 'Storm clearing', preset: 'storm', medals: [8000, 23000, 48000], startSpeed: 4, pieces: [{ t: 'roller', d: 640, h: 1.6, len: 26 }, { t: 'kicker', d: 850, lat: 0, h: 2, w: 8 }, { t: 'roller', d: 1100, h: 1.6, len: 24 }, { t: 'kicker', d: 1350, lat: 4, h: 1.9, w: 7 }, { t: 'roller', d: 1640, h: 1.5, len: 24 }] },
  'climax': { name: 'Climax', tagline: 'The highest run on the mountain, straight under the gondola.', rating: 'extremely-difficult', ratingNote: 'Finishes on Dry Creek', conditions: 'Summit wind', preset: 'summit', medals: [7000, 20000, 44000], startSpeed: 5, pieces: [{ t: 'lip', d: 24, h: 1.5, w: 24 }, { t: 'kicker', d: 600, lat: 0, h: 1.9, w: 8 }, { t: 'roller', d: 800, h: 1.5, len: 24 }] },
};
export const COURSE_ORDER = ['easy-rider', 'broadway', 'saddle-main-park', 'road-runner', 'cornice', 'hangmans', 'climax'];

export interface BuiltPiece { piece: Piece; x: number; z: number; yaw: number; uMin: number; uMax: number; vHalf: number; feature: TerrainFeature | null; rail?: Rail }
export interface CourseBuild { id: string; def: CourseDef; line: CourseLine; pieces: BuiltPiece[]; world: RideWorld }

const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function profile(p: Piece): { f: (u: number, v: number) => number; uMin: number; uMax: number; vHalf: number } | null {
  if (p.t === 'kicker') { const L = 5.2 + p.h * 3.1, table = 3 + p.h * 3.2, land = 8 + p.h * 5, w = p.w / 2; return { uMin: 0, uMax: L + table + land, vHalf: w + 2.2, f: (u, v) => { if (u < 0) return 0; const side = 1 - ss(w, w + 2, Math.abs(v)); const h = u < L ? p.h * Math.pow(u / L, 1.75) : u < L + 0.7 ? p.h * (1 - 0.42 * (u - L) / 0.7) : u < L + table ? p.h * 0.58 : p.h * 0.58 * (1 - ss(0, land, u - L - table)); return h * side; } }; }
  if (p.t === 'roller') return { uMin: 0, uMax: p.len, vHalf: 17, f: (u, v) => u < 0 || u > p.len ? 0 : p.h * Math.sin(Math.PI * u / p.len) ** 2 * (1 - ss(11, 17, Math.abs(v))) };
  if (p.t === 'lip') return { uMin: 0, uMax: 17, vHalf: p.w / 2 + 6, f: (u, v) => { if (u < 0 || u > 17) return 0; const s = 1 - ss(p.w / 2, p.w / 2 + 6, Math.abs(v)), wob = 1 + 0.12 * Math.sin(v * 0.6) + 0.08 * Math.sin(v * 1.7 + 1); return p.h * wob * s * (u < 12 ? Math.pow(u / 12, 1.5) : u < 13.4 ? 1 - 0.85 * (u - 12) / 1.4 : 0.15 * (1 - (u - 13.4) / 3.6)); } };
  if (p.t === 'pipe') return { uMin: 0, uMax: p.len, vHalf: 19.5, f: (u, v) => { const a = Math.abs(v), taper = ss(0, 16, u) * (1 - ss(p.len - 12, p.len, u)), H = 4.4; const h = a < 4.6 ? 0 : a < 9.2 ? H * Math.pow((a - 4.6) / 4.6, 2.1) : a < 12 ? H : H * (1 - ss(12, 19.5, a)); return h * taper; } };
  return null;
}
export function buildCourse(a: MountainAssets, id: string, defs = MAMMOTH): CourseBuild {
  const line = a.json.courses.find(c => c.id === id), def = defs[id]; if (!line || !def) throw new Error(`Unknown course ${id}`);
  const cum = [0]; for (let i = 1; i < line.line.length; i++) cum.push(cum[i - 1] + Math.hypot(line.line[i][0] - line.line[i - 1][0], line.line[i][2] - line.line[i - 1][2]));
  const at = (d: number) => { let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++; const p = line.line[i], q = line.line[i + 1], f = (d - cum[i]) / (cum[i + 1] - cum[i] || 1), i0 = Math.max(0, i - 1), i1 = Math.min(line.line.length - 1, i + 2); return { x: p[0] + (q[0] - p[0]) * f, z: p[2] + (q[2] - p[2]) * f, yaw: Math.atan2(line.line[i1][0] - line.line[i0][0], line.line[i1][2] - line.line[i0][2]) }; };
  const pieces: BuiltPiece[] = [], rails: Rail[] = [];
  const add = (piece: Piece, d: number, lat: number) => {
    const p = at(d), sx = Math.sin(p.yaw), cz = Math.cos(p.yaw), x = p.x - cz * lat, z = p.z + sx * lat, pr = profile(piece); let feature: TerrainFeature | null = null;
    if (pr) { const R = Math.hypot(pr.uMax, pr.vHalf); feature = { cx: x + sx * pr.uMax / 2, cz: z + cz * pr.uMax / 2, radius: R / 1.6 + 2, add: (wx, wz) => { const dx = wx - x, dz = wz - z, u = dx * sx + dz * cz, v = -dx * cz + dz * sx; return u < pr.uMin || u > pr.uMax || Math.abs(v) > pr.vHalf ? 0 : pr.f(u, v); } }; }
    const b: BuiltPiece = { piece, x, z, yaw: p.yaw, uMin: pr?.uMin ?? 0, uMax: pr?.uMax ?? 0, vHalf: pr?.vHalf ?? 0, feature }; pieces.push(b); return b;
  };
  for (const p of def.pieces) {
    if (p.t === 'rail') { const ramp = add({ t: 'kicker', d: p.d - 9, lat: p.lat, h: 0.85, w: 2.4 }, p.d - 9, p.lat); void ramp; const s = at(p.d), sx = Math.sin(s.yaw), cz = Math.cos(s.yaw), ax = s.x - cz * p.lat, az = s.z + sx * p.lat, bx = ax + sx * p.len, bz = az + cz * p.len; const r: Rail = { ax, az, ay: a.field.base(ax, az) + 0.8, bx, bz, by: a.field.base(bx, bz) + 0.8 }; rails.push(r); pieces.push({ piece: p, x: ax, z: az, yaw: s.yaw, uMin: 0, uMax: p.len, vHalf: 0.4, feature: null, rail: r }); }
    else add(p, p.d, 'lat' in p ? p.lat : 0);
  }
  a.field.setFeatures(pieces.filter(p => p.feature).map(p => p.feature!));
  const size = a.json.cover.size, cs = a.json.cover.spacing, cov = a.cover;
  const groomed = (x: number, z: number) => { const i = Math.max(0, Math.min(size - 1, Math.round(x / cs + size / 2))), j = Math.max(0, Math.min(size - 1, Math.round(z / cs + size / 2))); return cov[(j * size + i) * 4 + 2] / 255; };
  return { id, def, line, pieces, world: { field: a.field, trees: a.trees, course: line, rails, obstacles: courseObstacles(a, line), groomed } };
}
/** Towers and boulders close enough to a course to matter. */
function courseObstacles(a: MountainAssets, line: CourseLine): Obstacle[] {
  const r = rockField(a), all: Obstacle[] = [...liftTowers(a)]; for (let i = 0; i < r.count; i++) if (r.s[i] > 0.7) all.push({ x: r.x[i], z: r.z[i], r: r.s[i] * 0.72 });
  return all.filter(o => { for (let i = 0; i < line.line.length; i += 3) if (Math.abs(line.line[i][0] - o.x) < 95 && Math.abs(line.line[i][2] - o.z) < 95) return true; return false; });
}
let towerCache: { key: unknown; t: Obstacle[] } | null = null;
/** Lift towers every ~110 m, nudged out of course centre lines. */
export function liftTowers(a: MountainAssets): Obstacle[] {
  if (towerCache?.key === a) return towerCache.t; const out: Obstacle[] = [];
  for (const l of a.json.lifts) { if (!/chair|gondola/.test(l.type)) continue; const pts = l.points; let tot = 0; const c = [0]; for (let i = 1; i < pts.length; i++) c.push(tot += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const n = Math.max(2, Math.round(tot / 110));
    for (let k = 0; k <= n; k++) { const d = tot * k / n; let i = 0; while (i < c.length - 2 && c[i + 1] < d) i++; const f = (d - c[i]) / (c[i + 1] - c[i] || 1), x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f; if (Math.abs(x) > 2000 || Math.abs(z) > 2000) continue; let near = 1e9; for (const co of a.json.courses) for (const p of co.line) near = Math.min(near, Math.hypot(p[0] - x, p[2] - z)); if (near > 5) out.push({ x, z, r: 0.55 }); } }
  towerCache = { key: a, t: out }; return out;
}
export function mountainInfo(a: MountainAssets): MountainInfo {
  const courses: CourseInfo[] = COURSE_ORDER.filter(id => a.json.courses.some(c => c.id === id)).map(id => { const c = a.json.courses.find(k => k.id === id)!, d = MAMMOTH[id]; return { id, name: d.name, tagline: d.tagline, rating: d.rating, ratingNote: d.ratingNote, conditions: d.conditions, length: c.length, drop: c.drop, avgDeg: c.avgDeg, maxDeg: c.maxDeg, line: c.line, medals: { bronze: d.medals[0], silver: d.medals[1], gold: d.medals[2] } }; });
  return { id: a.json.id, name: a.json.name, region: a.json.region, summitFt: 11053, verticalFt: 3100, attribution: a.json.attribution, courses };
}
