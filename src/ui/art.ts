/** Inline SVG icons, rating symbols, the elevation profile and the relief map. No external assets. */
import type { CourseInfo, Medal, Rating, UIHost } from '../core/contracts';

const svg = (body: string, box = '0 0 24 24', cls = 'ico') => `<svg class="${cls}" viewBox="${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const stroke = (d: string) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
export const ICON = {
  pause: svg('<path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor"/>'),
  restart: svg(stroke('M5 12a7 7 0 1 0 2.2-5.1M7 2.5v4.8h4.8')),
  back: svg(stroke('M15 5l-7 7 7 7')),
  next: svg(stroke('M9 5l7 7-7 7')),
  flipFront: svg(stroke('M19 12a7 7 0 1 1-2.2-5.1M17 2.5v4.8h-4.8')),
  flipBack: svg(stroke('M5 12a7 7 0 1 0 2.2-5.1M7 2.5v4.8h4.8')),
  close: svg(stroke('M5 5l14 14M19 5L5 19')),
  warn: svg('<path d="M12 2.5 23 21.5H1z" fill="currentColor"/><path d="M11 9h2v6h-2zM11 17h2v2.2h-2z" fill="#fff6ea"/>'),
  ski: svg('<g fill="currentColor"><path d="M15 4c3-3 7-1 6 3l-3-2-12 57H2L15 6z"/><path d="M29 4c3-3 7-1 6 3l-3-2-12 57h-4L29 6z"/></g><path d="M7 33l8 2M21 33l8 2" stroke="#ff4b2e" stroke-width="5"/>', '0 0 40 64', 'gearico'),
  board: svg('<path d="M26 3c8 2 9 9 7 16L24 50c-2 8-6 13-12 11S5 52 7 45L16 14C18 6 20 1.5 26 3z" fill="currentColor"/><path d="M16 22l13 4M11 40l13 4" stroke="#ff4b2e" stroke-width="5"/>', '0 0 40 64', 'gearico'),
  mountain: svg('<path d="M0 60 38 14l10 12L66 2l54 58z" fill="#27c7d8"/><path d="M66 2 84 22l-9-3-7 9-6-10-10 5zM38 14l10 12-8-3-6 6-6-3z" fill="#fff6ea"/>', '0 0 120 60', 'peak'),
};

export const RATINGS: Record<Rating, { label: string; shape: string }> = {
  'easiest': { label: 'Easiest', shape: '<circle cx="12" cy="12" r="9" fill="#14874a"/>' },
  'slightly-difficult': { label: 'Slightly difficult', shape: '<path d="M3.5 3.5h17v17h-17z" fill="#1b62c9"/>' },
  'difficult': { label: 'Difficult', shape: '<path d="M12 0 24 12 12 24 0 12z" fill="#0b0f18"/><path d="M7 7h10v10H7z" fill="#2f7fe8" stroke="#fff" stroke-width="1"/>' },
  'easier': { label: 'Easier', shape: '<circle cx="12" cy="12" r="9" fill="#14874a"/>' },
  'more-difficult': { label: 'More difficult', shape: '<path d="M3.5 3.5h17v17h-17z" fill="#1b62c9"/>' },
  'most-difficult': { label: 'Most difficult', shape: '<path d="M12 1 21 12 12 23 3 12z" fill="#0b0f18"/>' },
  'expert': { label: 'Expert', shape: '<path d="M11 2 20 12 11 22 2 12z" fill="#0b0f18"/><path d="M29 2 38 12 29 22 20 12z" fill="#0b0f18"/>' },
  'very-difficult': { label: 'Very difficult', shape: '<path d="M12 1 21 12 12 23 3 12z" fill="#0b0f18"/>' },
  'extremely-difficult': { label: 'Extremely difficult', shape: '<path d="M11 2 20 12 11 22 2 12z" fill="#0b0f18"/><path d="M29 2 38 12 29 22 20 12z" fill="#0b0f18"/>' },
};
export const ratingIcon = (r: Rating) => {
  const wide = r === 'extremely-difficult' || r === 'expert';
  return `<span class="rate-ico${wide ? ' wide' : ''}">${svg(RATINGS[r].shape, wide ? '0 0 40 24' : '0 0 24 24', 'rate-svg')}</span>`;
};

export const MEDAL_NAME: Record<Medal, string> = { none: 'No medal', bronze: 'Bronze', silver: 'Silver', gold: 'Gold' };
const MEDAL_FILL: Record<Medal, string> = { none: '#8a93a8', bronze: '#c9783c', silver: '#c5d2e2', gold: '#ffc22e' };
export const medalIcon = (m: Medal) => svg(`<path d="M12 2h9l3 13h-7zM36 2h-9l-3 13h7z" fill="#ff4b2e"/><path d="M24 12l15 9v18l-15 9-15-9V21z" fill="${MEDAL_FILL[m]}" stroke="#0d1b3a" stroke-width="2.5"/>${m === 'none' ? '<path d="M16 30h16" stroke="#0d1b3a" stroke-width="4"/>' : `<path d="m24 20 3 6.5 7 .8-5.200 4.800 1.400 7L24 35.600 17.800 39.100l1.400-7L14 27.300l7-.8z" fill="#fff6ea" stroke="#0d1b3a" stroke-width="1.5"/>`}`, '0 0 48 50', 'medal-svg');

function distances(line: CourseInfo['line']) {
  const d = [0];
  for (let i = 1; i < line.length; i++) d.push(d[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]));
  return d;
}

/** Side view of the course. Sections steeper than 22 degrees are drawn in coral. */
export function profileSvg(c: CourseInfo): string {
  const l = c.line; if (l.length < 2) return '';
  const d = distances(l), total = d[d.length - 1] || 1;
  let lo = Infinity, hi = -Infinity;
  for (const p of l) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  const X = (i: number) => (d[i] / total) * 300, Y = (i: number) => 6 + (1 - (l[i][1] - lo) / (hi - lo || 1)) * 62;
  let path = '', steep = '';
  for (let i = 0; i < l.length; i++) path += `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(i).toFixed(1)}`;
  // Measure steepness over a few points so that survey noise does not speckle the chart.
  for (let i = 0; i < l.length - 1; i++) {
    const a = Math.max(0, i - 2), b = Math.min(l.length - 1, i + 3);
    if ((l[a][1] - l[b][1]) / (d[b] - d[a] || 1) > Math.tan(22 * Math.PI / 180)) steep += `M${X(i).toFixed(1)} ${Y(i).toFixed(1)}L${X(i + 1).toFixed(1)} ${Y(i + 1).toFixed(1)}`;
  }
  const line = (p: string, col: string, w: number) => `<path d="${p}" fill="none" stroke="${col}" stroke-width="${w}" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  return `<svg class="profile-svg" viewBox="0 0 300 76" preserveAspectRatio="none" role="img" aria-label="Elevation profile, top to bottom">
<path d="M0 76L${path.slice(1)}L300 76Z" fill="rgba(39,199,216,.25)"/>${line('M0 26H300M0 50H300', 'rgba(255,246,234,.14)', 1)}${line(path, '#27c7d8', 3)}${steep ? line(steep, '#ff4b2e', 3.5) : ''}</svg>`;
}

const RES = 256;
interface Relief { base: HTMLCanvasElement; cx: number; cz: number; span: number }
let relief: { host: UIHost; data: Relief } | null = null;

/** Hillshaded relief around all the courses, north (-z) up. Sampled once. */
function buildRelief(host: UIHost): Relief {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const c of host.mountain.courses) for (const p of c.line) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); }
  if (!(x1 >= x0)) { x0 = z0 = -2048; x1 = z1 = 2048; }
  const span = Math.min(4096, Math.max(x1 - x0, z1 - z0) * 1.14 + 100);
  const clamp = (v: number) => Math.max(-2048 + span / 2, Math.min(2048 - span / 2, v));
  const cx = clamp((x0 + x1) / 2), cz = clamp((z0 + z1) / 2), step = span / RES;
  const h = new Float32Array(RES * RES);
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const v = host.heightAt(cx - span / 2 + (i + 0.5) * step, cz - span / 2 + (j + 0.5) * step);
    h[j * RES + i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  const base = document.createElement('canvas'); base.width = base.height = RES;
  const ctx = base.getContext('2d')!, img = ctx.createImageData(RES, RES);
  const at = (i: number, j: number) => h[Math.max(0, Math.min(RES - 1, j)) * RES + Math.max(0, Math.min(RES - 1, i))];
  const shadow = [52, 68, 128], mid = [132, 164, 212], lit = [255, 246, 234];
  for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
    const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * step), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * step);
    // Light from the north-west; three soft bands give the cel-shaded look.
    const s = Math.max(0, Math.min(1, (gx * 0.6 + gz * 0.6 + 0.62) / Math.sqrt(1 + gx * gx + gz * gz)));
    const e = (at(i, j) - lo) / (hi - lo || 1), t = Math.max(0, Math.min(1, s * 0.85 + e * 0.22 - 0.04));
    const banded = (Math.floor(t * 6) + Math.min(1, ((t * 6) % 1) * 3)) / 6;
    const [a, b, k] = banded < 0.5 ? [shadow, mid, banded * 2] : [mid, lit, banded * 2 - 1];
    const contour = Math.floor(at(i, j) / 60) !== Math.floor(at(i + 1, j) / 60) || Math.floor(at(i, j) / 60) !== Math.floor(at(i, j + 1) / 60);
    const o = (j * RES + i) * 4;
    for (let n = 0; n < 3; n++) { const v = a[n] + (b[n] - a[n]) * k; img.data[o + n] = contour ? v * 0.82 + [20, 150, 170][n] * 0.18 : v; }
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return { base, cx, cz, span };
}

export function drawMap(canvas: HTMLCanvasElement, host: UIHost, selected: string) {
  if (relief?.host !== host) relief = { host, data: buildRelief(host) };
  const { base, cx, cz, span } = relief.data, S = canvas.width, g = canvas.getContext('2d')!;
  g.imageSmoothingEnabled = true; g.drawImage(base, 0, 0, S, S);
  const px = (x: number) => ((x - cx) / span + 0.5) * S, pz = (z: number) => ((z - cz) / span + 0.5) * S;
  const path = (c: CourseInfo) => { g.beginPath(); c.line.forEach((p, i) => i ? g.lineTo(px(p[0]), pz(p[2])) : g.moveTo(px(p[0]), pz(p[2]))); };
  g.lineJoin = g.lineCap = 'round';
  const stroke = (c: CourseInfo, col: string, w: number) => { path(c); g.strokeStyle = col; g.lineWidth = w * S / 512; g.stroke(); };
  for (const c of host.mountain.courses) if (c.id !== selected) { stroke(c, 'rgba(255,246,234,.85)', 7); stroke(c, '#0d1b3a', 3); }
  const sel = host.mountain.courses.find(c => c.id === selected);
  if (!sel || !sel.line.length) return;
  stroke(sel, '#0d1b3a', 17); stroke(sel, '#fff6ea', 12); stroke(sel, '#ff4b2e', 8);
  const r = S / 512, a = sel.line[0], b = sel.line[sel.line.length - 1];
  g.lineWidth = 4 * r; g.strokeStyle = '#0d1b3a';
  g.fillStyle = '#ffc22e'; g.beginPath(); g.arc(px(a[0]), pz(a[2]), 13 * r, 0, 7); g.fill(); g.stroke();
  // Finish: a small chequered flag.
  const fx = px(b[0]), fz = pz(b[2]), q = 9 * r;
  g.fillStyle = '#fff6ea'; g.fillRect(fx - q, fz - q, q * 2, q * 2); g.strokeRect(fx - q, fz - q, q * 2, q * 2);
  g.fillStyle = '#0d1b3a'; g.fillRect(fx - q, fz - q, q, q); g.fillRect(fx, fz, q, q);
}
