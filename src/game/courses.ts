import type { MountainAssets, TerrainFeature } from '../core/heightfield';
import type { CourseInfo, MountainInfo, Rating } from '../core/contracts';
import type { CourseLine } from '../core/types';
import type { Obstacle, Rail, RideWorld } from './rider';
import { kicker, profile, speedProfile, ss, type Piece } from './features';
import { BEAR_MOUNTAIN, SNOW_SUMMIT } from './bigbear';
import { CANYONS, PARK_CITY } from './parkcity';
import { SNOW_VALLEY } from './snowvalley';
import { LAYOUTS } from './layouts';
import { rockField } from './rocks';

export interface CourseDef { name: string; tagline: string; rating: Rating; ratingNote?: string; conditions: string; preset: string; /** Where the sun stands on this run (degrees from north, height), when the weather's own sun would leave it in the shade or light it too evenly. */ sun?: [number, number]; medals: [number, number, number]; startSpeed: number }

export const MAMMOTH: Record<string, CourseDef> = {
  'easy-rider': { name: 'Easy Rider', tagline: 'Gentle turns through the pines. The place to find your edges.', rating: 'easiest', conditions: 'Fresh groomers', preset: 'morning', medals: [4000, 12000, 30000], startSpeed: 5 },
  'broadway': { name: 'Broadway', tagline: 'Wide open, freshly combed and very fast. Straight to Main Lodge.', rating: 'slightly-difficult', conditions: 'Painted sky', preset: 'summer', medals: [9000, 32000, 80000], startSpeed: 7 },
  'saddle-main-park': { name: 'Saddle Bowl to Main Park', tagline: 'An open bowl, then the big jumps, rails and the pipe.', rating: 'difficult', ratingNote: 'Main Park is a terrain park and has no official trail rating', conditions: 'Park day', preset: 'noon', medals: [10000, 35000, 85000], startSpeed: 7 },
  'road-runner': { name: 'Road Runner', tagline: 'Three miles from the summit, around the back, all the way home.', rating: 'difficult', ratingNote: 'Lower section is rated Easiest to Slightly Difficult', conditions: 'Golden hour', preset: 'golden', sun: [330, 13], medals: [11000, 38000, 95000], startSpeed: 6 },
  'cornice': { name: 'Cornice Bowl', tagline: 'Drop the lip, let it run, link World Cup into Terry\'s.', rating: 'very-difficult', ratingNote: 'Finishes on World Cup and Terry\'s Run', conditions: 'Wind buff', preset: 'wind', sun: [285, 18], medals: [13000, 45000, 115000], startSpeed: 6 },
  'hangmans': { name: "Hangman's Hollow", tagline: 'A rocky hourglass off the summit. Commit, thread it, breathe.', rating: 'extremely-difficult', ratingNote: 'Finishes on World Cup and Terry\'s Run', conditions: 'Storm clearing', preset: 'storm', sun: [285, 18], medals: [11000, 38000, 95000], startSpeed: 4 },
  'climax': { name: 'Climax', tagline: 'The highest run on the mountain, straight under the gondola.', rating: 'extremely-difficult', ratingNote: 'Finishes on Dry Creek', conditions: 'Summit wind', preset: 'summit', sun: [315, 31], medals: [5000, 17000, 42000], startSpeed: 5 },
  'south-park': { name: 'South Park', tagline: 'Down Sunset, then the longest park on the mountain. Every hit has a next one.', rating: 'slightly-difficult', ratingNote: 'Starts on Sunset, an advanced run. The park itself has no official trail rating', conditions: 'Spring park laps', preset: 'spring', sun: [75, 16], medals: [8000, 28000, 70000], startSpeed: 6 },
};
/** A mountain to pick. `credit` names the resort for the "not affiliated" line. */
export interface MountainDef { id: string; name: string; region: string; summitFt: number; verticalFt: number; preset: string; /** Where the menu looks down from: a run, and how far along it. */ view: { course: string; at: number }; order: string[]; defs: Record<string, CourseDef> }
export const COURSE_ORDER = ['easy-rider', 'broadway', 'saddle-main-park', 'road-runner', 'cornice', 'hangmans', 'climax', 'south-park'];
export const MOUNTAINS: MountainDef[] = [
  { id: 'mammoth', name: 'Mammoth Mountain', region: 'California', summitFt: 11053, verticalFt: 3100, preset: 'golden', view: { course: 'broadway', at: 0.05 }, order: COURSE_ORDER, defs: MAMMOTH },
  SNOW_SUMMIT, BEAR_MOUNTAIN, SNOW_VALLEY, PARK_CITY, CANYONS,
];
export const courseDef = (id: string): CourseDef | undefined => MOUNTAINS.find(m => m.defs[id])?.defs[id];

export interface BuiltPiece { piece: Piece; x: number; z: number; yaw: number; uMin: number; uMax: number; vHalf: number; feature: TerrainFeature | null; rail?: Rail }
export interface CourseBuild { id: string; def: CourseDef; line: CourseLine; pieces: BuiltPiece[]; world: RideWorld }

export function buildCourse(a: MountainAssets, id: string): CourseBuild {
  const line = a.json.courses.find(c => c.id === id), def = courseDef(id); if (!line || !def) throw new Error(`Unknown course ${id}`);
  const cum = [0]; for (let i = 1; i < line.line.length; i++) cum.push(cum[i - 1] + Math.hypot(line.line[i][0] - line.line[i - 1][0], line.line[i][2] - line.line[i - 1][2]));
  const at = (d: number) => { let i = 0; while (i < cum.length - 2 && cum[i + 1] < d) i++; const p = line.line[i], q = line.line[i + 1], f = (d - cum[i]) / (cum[i + 1] - cum[i] || 1), i0 = Math.max(0, i - 1), i1 = Math.min(line.line.length - 1, i + 2); return { x: p[0] + (q[0] - p[0]) * f, z: p[2] + (q[2] - p[2]) * f, yaw: Math.atan2(line.line[i1][0] - line.line[i0][0], line.line[i1][2] - line.line[i0][2]) }; };
  const pieces: BuiltPiece[] = [], rails: Rail[] = [], total = cum[cum.length - 1], f = a.field, obstacles = courseObstacles(a, line);
  const place = (piece: Piece): BuiltPiece => {
    const p = at(piece.d), sx = Math.sin(p.yaw), cz = Math.cos(p.yaw), x = p.x - cz * piece.lat, z = p.z + sx * piece.lat, pr = profile(piece); let feature: TerrainFeature | null = null;
    if (pr) feature = { cx: x + sx * pr.uMax / 2, cz: z + cz * pr.uMax / 2, radius: Math.hypot(pr.uMax / 2, pr.vHalf) + 1, add: (wx, wz) => { const dx = wx - x, dz = wz - z, u = dx * sx + dz * cz, v = -dx * cz + dz * sx; return u < 0 || u > pr.uMax || Math.abs(v) > pr.vHalf ? 0 : pr.f(u, v); } };
    return { piece, x, z, yaw: p.yaw, uMin: 0, uMax: pr?.uMax ?? (piece.t === 'rail' ? piece.len : 0), vHalf: pr?.vHalf ?? 0.6, feature };
  };
  const v = speedProfile(f, line.line, def.startSpeed), idx = (d: number) => Math.max(0, Math.min(v.length - 1, Math.round(d / total * (v.length - 1))));
  const hwAt = (d: number) => line.line[idx(d)][3], slopeAt = (d: number) => { const p = at(d - 12), q = at(d + 25); return Math.atan2(f.base(p.x, p.z) - f.base(q.x, q.z), Math.hypot(q.x - p.x, q.z - p.z) || 1); };
  /** Straight enough, wide enough and clear of trees and towers. */
  const fits = (b: BuiltPiece): boolean => {
    const { d, lat } = b.piece, run = b.uMax + (b.piece.t === 'step' || b.piece.t === 'lip' ? 22 : 8), sx = Math.sin(b.yaw), cz = Math.cos(b.yaw); if (d + run > total - 45) return false;
    for (let u = -14; u <= run; u += 7) { const c = at(d + u), x = b.x + sx * u, z = b.z + cz * u, l = -(x - c.x) * Math.cos(c.yaw) + (z - c.z) * Math.sin(c.yaw); if (Math.abs(l) > Math.max(5, hwAt(d + u) - 1) || Math.abs(l - lat) > 7.5) return false; let clear = true; a.trees.near(x, z, 3.6, () => { clear = false; }); if (!clear || obstacles.some(o => Math.hypot(o.x - x, o.z - z) < o.r + 3.6)) return false; }
    return true;
  };
  const make = (tok: string, d: number, pos: number): Piece | null => {
    const m = /^([a-zA-Z]+?)(<<|>>|<|>)?$/.exec(tok); if (!m) throw new Error(`Bad feature "${tok}"`); const hw = hwAt(d), s = m[2] ?? (pos < 0 ? '<' : pos > 0 ? '>' : ''), lat = s === '<<' ? 8 - hw : s === '>>' ? hw - 8 : s === '<' ? -Math.min(hw * 0.36, 8) : s === '>' ? Math.min(hw * 0.36, 8) : 0, sp = v[idx(d)], sl = slopeAt(d), n = m[1], w = Math.min(24, hw * 1.3), at0 = { d, lat };
    if (/^k[SMLX]$/.test(n)) return kicker(n[1], sp, sl, d, lat); if (n === 'hip') return kicker('M', sp, sl, d, lat, true);
    if (n === 'rol') return { t: 'roller', ...at0, h: 1.9, L: 13, back: 12, w }; if (n === 'who') { const q = Math.max(9, Math.min(19, sp * 0.68)); return { t: 'whoops', ...at0, h: q * 0.62 * 0.24 / 1.6, s: q, n: 3, w: Math.min(16, w) }; }
    if (n === 'step') return { t: 'step', ...at0, h: 2.6, L: 17, w: Math.min(16, w), rock: false }; if (n === 'rock') return { t: 'step', ...at0, h: 3.6, L: 20, w: Math.min(15, w), rock: true };
    if (n === 'wall') return { t: 'wall', ...at0, h: 3.4, len: 44, dir: lat < 0 ? -1 : 1 }; if (n === 'lip') return { t: 'lip', ...at0, h: 1.9, w: Math.min(26, w) }; if (n === 'pipe') return { t: 'pipe', ...at0, len: 150 };
    if (n === 'rail' || n === 'box' || n === 'log') return { t: 'rail', ...at0, len: Math.max(12, Math.min(22, sp * 0.95)), kind: n };
    if (n === 'long' || n === 'kink' || n === 'bend' || n === 'down' || n === 'duo') return { t: 'rail', ...at0, len: Math.max(20, Math.min(38, sp * (n === 'down' ? 1.2 : 1.9))), kind: 'rail', shape: n }; throw new Error(`Unknown feature "${n}"`);
  };
  /** Heights and sideways bends along a rail, then the ramp that leads onto it. */
  const addRail = (p: Piece & { t: 'rail' }) => {
    const c = at(p.d), sx = Math.sin(c.yaw), cz = Math.cos(c.yaw), u0 = 8.6, sh = p.shape, toC = -Math.sign(p.lat || Math.sin(p.d)), pt = (u: number, v: number) => { const l = p.lat + v; return { x: c.x - cz * l + sx * u, z: c.z + sx * l + cz * u }; };
    const run = (from: number, len: number, up: (k: number) => number, bend: number): Rail[] => {
      const n = Math.max(1, Math.round(len / (bend ? 4 : 10))), P = Array.from({ length: n + 1 }, (_, i) => { const k = i / n, q = pt(from + len * k, bend * ss(0, 1, k)); return { ...q, y: f.base(q.x, q.z) + up(k) }; }); let lift = 0;
      for (let i = 0; i < n; i++) for (let k = 0; k <= 4; k++) { const w = k / 4, A = P[i], B = P[i + 1]; lift = Math.max(lift, f.base(A.x + (B.x - A.x) * w, A.z + (B.z - A.z) * w) + 0.42 - A.y - (B.y - A.y) * w); }
      const R: Rail[] = P.slice(1).map((B, i) => ({ ax: P[i].x, ay: P[i].y + lift, az: P[i].z, bx: B.x, by: B.y + lift, bz: B.z, kind: p.kind, on: i > 0 })); R.forEach((r, i) => { r.next = R[i + 1]; }); return R;
    };
    const clear = (v: number) => { for (let u = 0; u <= p.len; u += 3) { const q = pt(u0 + u, v * ss(0, 1, u / p.len)); let ok = true; a.trees.near(q.x, q.z, 2.4, () => { ok = false; }); if (!ok || obstacles.some(o => Math.hypot(o.x - q.x, o.z - q.z) < o.r + 2)) return false; } return true; };
    const bend = sh === 'bend' && clear(toC * 3.4) ? toC * 3.4 : 0, half = (p.len - 5) / 2;
    const sets = sh === 'duo' ? [run(u0, half, () => 0.85, 0), run(u0 + half + 5, half, () => 0.6, 0)] : [run(u0, p.len, sh === 'kink' ? k => 0.75 + 0.7 * ss(0, 0.45, k) * (1 - ss(0.55, 1, k)) : sh === 'down' ? k => 1.45 - 0.9 * k : () => 0.75, bend)];
    const r0 = sets[0][0]; pieces.push(place({ t: 'kicker', d: p.d, lat: p.lat, h: Math.min(1.9, r0.ay - f.base(r0.ax, r0.az) + 0.1), L: 7, table: 0.8, land: 1.4, w: 2.4, side: 1, size: 'rail' }));
    for (const R of sets) { rails.push(...R); pieces.push({ piece: p, x: R[0].ax, z: R[0].az, yaw: c.yaw, uMin: 0, uMax: p.len, vHalf: 0.4, feature: null, rail: R[0] }); }
  };
  const GROUP_GAP = 1.9, REST_GAP = 4, sections = LAYOUTS[id] ?? [];
  sections.forEach((sec, si) => {
    const end = sections[si + 1]?.from ?? total - 50, seq = sec.seq.split(/\s+/).filter(Boolean); let d = sec.from, k = 0, miss = 0;
    while (d < end && k < 400) {
      const tok = seq[k++ % seq.length]; if (tok === '|') { d += v[idx(d)] * (REST_GAP - GROUP_GAP); continue; }
      const parts = tok.split('+'); let done = 0;
      for (let shift = 0; shift <= 30 && !done; shift += 5) { const set = parts.map((q, i) => make(q, d + shift, parts.length > 1 ? i * 2 - 1 : 0)!), built = set.map(q => place(q.t === 'rail' ? { ...q, t: 'kicker', h: 0.8, L: 7, table: 1, land: q.len + 4, w: 2.4, side: 1, size: 'rail' } as Piece : q)); if (d + shift + Math.max(...built.map(b => b.uMax)) > end + 25 || !built.every(fits)) continue;
        set.forEach((q, i) => q.t === 'rail' ? addRail(q) : pieces.push(built[i])); done = d + shift + Math.max(...built.map((b, i) => set[i].t === 'step' || set[i].t === 'lip' ? b.uMax + v[idx(d)] * 0.8 : b.uMax)); }
      if (done) { d = done + v[idx(done)] * GROUP_GAP; miss = 0; } else if (++miss > 3) { d += 15; miss = 0; }
    }
  });
  a.field.setFeatures(pieces.filter(p => p.feature).map(p => p.feature!));
  const size = a.json.cover.size, cs = a.json.cover.spacing, cov = a.cover;
  const groomed = (x: number, z: number) => { const i = Math.max(0, Math.min(size - 1, Math.round(x / cs + size / 2))), j = Math.max(0, Math.min(size - 1, Math.round(z / cs + size / 2))); return cov[(j * size + i) * 4 + 2] / 255; };
  return { id, def, line, pieces, world: { field: a.field, trees: a.trees, course: line, rails, obstacles, groomed, all: allObstacles(a) } };
}
let obsCache: { key: unknown; o: Obstacle[] } | null = null;
function allObstacles(a: MountainAssets): Obstacle[] {
  if (obsCache?.key === a) return obsCache.o; const r = rockField(a), all: Obstacle[] = [...liftTowers(a)]; for (let i = 0; i < r.count; i++) if (r.s[i] > 0.7) all.push({ x: r.x[i], z: r.z[i], r: r.s[i] * 0.72 });
  obsCache = { key: a, o: all }; return all;
}
/** Towers and boulders close enough to a course to matter. */
function courseObstacles(a: MountainAssets, line: CourseLine): Obstacle[] {
  return allObstacles(a).filter(o => { for (let i = 0; i < line.line.length; i += 3) if (Math.abs(line.line[i][0] - o.x) < 95 && Math.abs(line.line[i][2] - o.z) < 95) return true; return false; });
}
export interface LiftLine { gondola: boolean; /** a support every ~110 m; `tower` is false where one would stand in the middle of a run */ at: { x: number; z: number; yaw: number; tower: boolean }[] }
let liftCache: { key: unknown; lines: LiftLine[]; t: Obstacle[] } | null = null;
/** Every lift, as it is drawn and as it is hit: one list, so a tower is solid exactly where you see it. */
export function liftLines(a: MountainAssets): LiftLine[] {
  if (liftCache?.key === a) return liftCache.lines; const lines: LiftLine[] = [];
  for (const l of a.json.lifts) {
    if (!/chair|gondola/.test(l.type) || /village/i.test(l.name ?? '')) continue; const pts = l.points.filter(p => Math.abs(p[0]) < 2010 && Math.abs(p[1]) < 2010); if (pts.length < 2) continue;
    const c = [0]; for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const tot = c[c.length - 1], n = Math.max(2, Math.round(tot / 110)), at: LiftLine['at'] = [];
    for (let k = 0; k <= n; k++) { const d = tot * k / n; let i = 0; while (i < c.length - 2 && c[i + 1] < d) i++; const f = (d - c[i]) / (c[i + 1] - c[i] || 1), dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], x = pts[i][0] + dx * f, z = pts[i][1] + dz * f; let near = 1e9; for (const co of a.json.courses) for (const p of co.line) near = Math.min(near, Math.hypot(p[0] - x, p[2] - z)); at.push({ x, z, yaw: Math.atan2(dx, dz), tower: near > 9 }); }
    lines.push({ gondola: /gondola/.test(l.type), at });
  }
  liftCache = { key: a, lines, t: lines.flatMap(l => l.at.filter(p => p.tower).map(p => ({ x: p.x, z: p.z, r: 0.55 }))) }; return lines;
}
export function liftTowers(a: MountainAssets): Obstacle[] { liftLines(a); return liftCache!.t; }
export function mountainInfo(a: MountainAssets): MountainInfo {
  const m = MOUNTAINS.find(q => q.id === a.json.id) ?? MOUNTAINS[0], courses: CourseInfo[] = m.order.filter(id => a.json.courses.some(c => c.id === id)).map(id => { const c = a.json.courses.find(k => k.id === id)!, d = m.defs[id]; return { id, name: d.name, tagline: d.tagline, rating: d.rating, ratingNote: d.ratingNote, conditions: d.conditions, length: c.length, drop: c.drop, avgDeg: c.avgDeg, maxDeg: c.maxDeg, line: c.line, medals: { bronze: d.medals[0], silver: d.medals[1], gold: d.medals[2] } }; });
  return { id: m.id, name: m.name, region: m.region, summitFt: m.summitFt, verticalFt: m.verticalFt, attribution: a.json.attribution, courses };
}
