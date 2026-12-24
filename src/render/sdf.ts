import * as THREE from 'three/webgpu';
export type V3 = [number, number, number];
export type Sdf = (x: number, y: number, z: number) => number;
export const capsule = (a: V3, b: V3, ra: number, rb = ra, sx = 1, sz = 1): Sdf => { const dx = (b[0] - a[0]) / sx, dy = b[1] - a[1], dz = (b[2] - a[2]) / sz, q = dx * dx + dy * dy + dz * dz; return (x, y, z) => { const px = (x - a[0]) / sx, py = y - a[1], pz = (z - a[2]) / sz, t = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / q)); return (Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - ra - (rb - ra) * t) * Math.min(sx, sz, 1); }; };
export const ellipsoid = (c: V3, r: V3): Sdf => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.hypot(a, b, d), g = Math.hypot(a / r[0], b / r[1], d / r[2]); return g ? k * (k - 1) / g : -Math.min(...r); };
export const box = (c: V3, h: V3, r: number): Sdf => (x, y, z) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; };
export const union = (k: number, ...f: Sdf[]): Sdf => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) { const e = f[i](x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; } return d; };
export const subtract = (a: Sdf, b: Sdf, k = 0.01): Sdf => (x, y, z) => { const d = a(x, y, z), e = -b(x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; return Math.max(d, e) + h * h * k * 0.25; };
/** Naive surface nets: smooth, watertight meshes from a distance field. */
export function meshSdf(f: Sdf, min: V3, max: V3, s: number): THREE.BufferGeometry {
  const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / s) + 1), [nx, ny, nz] = n, g = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), P: number[] = [], Nn: number[] = [], I: number[] = [], at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[at(i, j, k)] = f(min[0] + i * s, min[1] + j * s, min[2] + k * s);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0; const v = (a: number, b: number, d: number) => g[at(i + a, j + b, k + d)];
    const e = (a: number, b: number, d: number, a2: number, b2: number, d2: number) => { const p = v(a, b, d), q = v(a2, b2, d2); if ((p < 0) !== (q < 0)) { const t = p / (p - q); x += a + (a2 - a) * t; y += b + (b2 - b) * t; z += d + (d2 - d) * t; c++; } };
    for (const a of [0, 1]) for (const b of [0, 1]) { e(0, a, b, 1, a, b); e(a, 0, b, a, 1, b); e(a, b, 0, a, b, 1); }
    if (!c) continue; const px = min[0] + (i + x / c) * s, py = min[1] + (j + y / c) * s, pz = min[2] + (k + z / c) * s, h = s * 0.6; id[at(i, j, k)] = P.length / 3; P.push(px, py, pz);
    const gx = f(px + h, py, pz) - f(px - h, py, pz), gy = f(px, py + h, pz) - f(px, py - h, pz), gz = f(px, py, pz + h) - f(px, py, pz - h), l = 1 / (Math.hypot(gx, gy, gz) || 1); Nn.push(gx * l, gy * l, gz * l);
  }
  const quad = (a: number, b: number, c: number, d: number, fl: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (fl) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const p = g[at(i, j, k)] < 0;
    if (p !== g[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], p);
    if (p !== g[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], p);
    if (p !== g[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], p); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); G.setIndex(I); return G;
}
