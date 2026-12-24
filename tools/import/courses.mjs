// Course centre lines: trim overlapping OSM segments, bridge gaps along the fall line, smooth, resample at 5 m.
import { clamp } from './lib.mjs';

export const COURSES = [
  ['easy-rider', [87174856]],
  ['broadway', [87096652]],
  ['saddle-main-park', [87217738, 87096654]],
  ['road-runner', [98535561, 87174853, 103098413]],
  ['cornice', [87276346, 87217731, 87096664]],
  ['hangmans', [87276348, 87217731, 87096664]],
  ['climax', [87276350, 87217740]],
  ['south-park', [87217729, 799235066, 87208034]],
];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function resample(pts, step) {
  const out = [pts[0]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = dist(a, b); let s = step - carry;
    for (; s <= d; s += step) out.push([a[0] + (b[0] - a[0]) * s / d, a[1] + (b[1] - a[1]) * s / d]);
    carry = d - (s - step);
  }
  const last = pts.at(-1);
  if (out.length > 1 && dist(out.at(-1), last) < step * 0.5) out.pop();
  out.push(last); return out;
}

/** Gaussian smoothing along arclength of a 1 m-sampled line; endpoints stay fixed (odd reflection). */
function smoothLine(pts, sigma) {
  const n = pts.length, r = Math.min(Math.ceil(sigma * 3), n - 1);
  const at = i => i < 0 ? [2 * pts[0][0] - pts[-i][0], 2 * pts[0][1] - pts[-i][1]]
    : i >= n ? [2 * pts[n - 1][0] - pts[2 * (n - 1) - i][0], 2 * pts[n - 1][1] - pts[2 * (n - 1) - i][1]] : pts[i];
  return pts.map((_, i) => {
    let x = 0, z = 0, s = 0;
    for (let k = -r; k <= r; k++) { const w = Math.exp(-k * k / (2 * sigma * sigma)), p = at(i + k); x += p[0] * w; z += p[1] * w; s += w; }
    return [x / s, z / s];
  });
}

function closestOn(line, p) {
  let best = { d: Infinity };
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1e-9), 0, 1);
    const q = [a[0] + t * dx, a[1] + t * dz], d = dist(p, q);
    if (d < best.d) best = { d, q, i };
  }
  return best;
}

/** Dijkstra on a 4 m grid: cheap downhill, expensive uphill, forest and cliffs. */
function route(a, b, height, obstacle) {
  const S = 4, M = 240;
  const x0 = Math.min(a[0], b[0]) - M, z0 = Math.min(a[1], b[1]) - M;
  const W = Math.ceil((Math.abs(a[0] - b[0]) + 2 * M) / S), H = Math.ceil((Math.abs(a[1] - b[1]) + 2 * M) / S);
  const h = new Float32Array(W * H), ob = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { h[j * W + i] = height(x0 + i * S, z0 + j * S); ob[j * W + i] = obstacle(x0 + i * S, z0 + j * S); }
  const node = p => Math.round((p[1] - z0) / S) * W + Math.round((p[0] - x0) / S);
  const start = node(a), goal = node(b), cost = new Float64Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1);
  const heap = [[0, start]]; cost[start] = 0;
  const push = e => { let i = heap.push(e) - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => {
    const top = heap[0], e = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[i] = heap[c]; i = c; }
      heap[i] = e;
    }
    return top;
  };
  const moves = [[1, 0], [1, 1], [2, 1], [1, 2]].flatMap(([x, y]) => [[x, y], [-y, x], [-x, -y], [y, -x]]);
  while (heap.length) {
    const [c, u] = pop();
    if (u === goal) break;
    if (c > cost[u]) continue;
    const ui = u % W, uj = (u / W) | 0;
    for (const [di, dj] of moves) {
      const i = ui + di, j = uj + dj; if (i < 0 || j < 0 || i >= W || j >= H) continue;
      const v = j * W + i, d = Math.hypot(di, dj) * S, g = (h[u] - h[v]) / d;
      const nc = c + d * (1 + 60 * Math.max(0, 0.02 - g) + 8 * Math.max(0, g - 0.45) + ob[v]);
      if (nc < cost[v]) { cost[v] = nc; prev[v] = u; push([nc, v]); }
    }
  }
  const path = [];
  for (let u = prev[goal]; u >= 0 && u !== start; u = prev[u]) path.push([x0 + (u % W) * S, z0 + ((u / W) | 0) * S]);
  return path.reverse();
}

export function buildCourse(segments, height, obstacle, sigma) {
  let line = segments[0].slice(); const bridges = [];
  for (const raw of segments.slice(1)) {
    let seg = raw.slice();
    const onA = closestOn(line, seg[0]);       // next starts beside the current line: branch off there
    const onB = closestOn(seg, line.at(-1));   // current line ends beside the next: join part way down
    if (onA.d < 30 && onA.i < line.length - 2) line = [...line.slice(0, onA.i + 1), onA.q];
    else if (onB.d < 30 && onB.i > 0) seg = [onB.q, ...seg.slice(onB.i + 1)];
    const a = line.at(-1), b = seg[0], gap = dist(a, b);
    if (gap > 20) { line.push(...route(a, b, height, obstacle)); bridges.push({ length: Math.round(gap), from: a.map(Math.round), to: b.map(Math.round) }); }
    if (gap < 8) seg = seg.slice(1);
    line.push(...seg);
  }
  let fine = resample(line, 1);
  fine = smoothLine(fine, sigma);
  // relax any remaining tight corners
  for (let pass = 0; pass < 60; pass++) {
    fine = resample(fine, 1);
    const bad = new Set();
    for (let i = 5; i < fine.length - 5; i++) if (turn(fine[i - 5], fine[i], fine[i + 5]) > 17) for (let k = -14; k <= 14; k++) bad.add(i + k);
    if (!bad.size) break;
    const s = smoothLine(fine, 6);
    fine = fine.map((p, i) => bad.has(i) ? s[i] : p);
  }
  return { points: resample(fine, 5), bridges };
}
export function turn(a, b, c) {
  let d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180 / Math.PI;
}
