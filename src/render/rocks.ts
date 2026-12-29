import * as THREE from 'three/webgpu';
import type { MountainAssets } from '../core/heightfield';
import type { RockField } from '../game/rocks';
import { env, haze, noise } from './env';
import { LOOK, lit as real, rough3 } from './real';
import { Placed, rockFor, THINGS } from './things';
import { N } from './tsl';
const { normalWorld, normalize, positionWorld, positionLocal, vec2, vec3, float, mix, smoothstep, dot, max, step, varying } = N;
export function boulder(seed: number, detail: number) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position'); let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const planes = Array.from({ length: 9 }, () => { const a = rnd() * 6.283, y = rnd() * 1.7 - 0.7, r = Math.sqrt(Math.max(0, 1 - y * y)); return [Math.cos(a) * r, y, Math.sin(a) * r, 0.55 + rnd() * 0.3]; });
  // Chop a sphere with random planes for a faceted, chiselled look
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); for (const [a, b, c, d] of planes) { const q = x * a + y * b + z * c; if (q > d) { x -= a * (q - d); y -= b * (q - d); z -= c * (q - d); } } p.setXYZ(i, x, y * 0.85, z); } g.computeVertexNormals(); return g;
}
export function rockMaterial(sunBaked: any, shadowNode: any) {
  const m = new THREE.MeshBasicNodeMaterial(), n = normalize(normalWorld), p = positionWorld, sunC = env.sun.mul(env.sunPower), near = smoothstep(95, 70, p.sub(env.rider).length()), vis = mix(sunBaked(p, false), sunBaked(p, false).mul(shadowNode), near);
  const st = noise(vec2(p.x.add(p.z).mul(0.07), p.y.mul(0.32))), nz = noise(p.xz.mul(0.21)), l = dot(n, env.sunDir), lit = smoothstep(0, 0.06, l).mul(0.55).add(smoothstep(0.42, 0.5, l).mul(0.45)).mul(vis);
  const rc = mix(vec3(0.12, 0.105, 0.125), vec3(0.38, 0.3, 0.265), st.x.mul(0.7).add(nz.x.mul(0.3))), rock = rc.mul(mix(env.shade.mul(0.95), sunC.mul(1.5), lit)), snow = mix(env.shade.mul(0.95), mix(vec3(1), env.sun, 0.62).mul(env.sunPower), lit.mul(0.75).add(vis.mul(0.25))), cap = smoothstep(0.62, 0.7, n.y.add(nz.z.sub(0.5).mul(0.45)));
  if (LOOK.real) {
    const b = rough3(p, n, 0.55, 1.3), f = rough3(p, b.n, 2.6, 1.0), crack = smoothstep(0.3, 0.46, b.m.z).mul(0.6).add(0.4), al = mix(vec3(0.07, 0.066, 0.068), vec3(0.23, 0.2, 0.18), st.x.mul(0.6).add(f.m.z.mul(0.5))).mul(crack), top = smoothstep(0.5, 0.66, b.n.y.add(nz.z.sub(0.5).mul(0.5)).add(f.m.z.sub(0.5).mul(0.3)));
    m.colorNode = haze(real(p, { albedo: mix(al, vec3(0.9, 0.93, 0.97), top), n: normalize(mix(f.n, n, top.mul(0.7))), rough: mix(float(0.78), 0.65, top), vis, ao: crack.mul(0.4).add(0.6) }), p); return m;
  }
  m.colorNode = haze(mix(rock, snow, cap), p); void positionLocal; void float; void max; void step; void varying; return m;
}
/** Small stones just breaking through the snow, in loose groups on bare slopes beside the runs. For looks only: like all small stones, you can't hit them. */
function peeking(a: MountainAssets, p: Placed) {
  let seed = 977; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, n = 1024, c = a.cover, nn = { x: 0, y: 1, z: 0 }, bare = (x: number, z: number) => { const u = Math.round(x / 4 + 512), v = Math.round(z / 4 + 512); if (u < 6 || v < 6 || u > n - 7 || v > n - 7) return false; if (onRun.has(v * n + u)) return false; for (const [i, j] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) if (c[((v + j) * n + u + i) * 4 + 2] > 25) return false; return c[(v * n + u) * 4] < 70; };
  const onRun = new Set<number>(); /* the whole width of every run, groomed or not, and a little more */ for (const co of a.json.courses) co.line.forEach(([x, , z, hw], q) => { const [x2, , z2] = co.line[Math.min(q + 1, co.line.length - 1)], r = Math.ceil((hw + 8) / 4), m = Math.max(1, Math.ceil(Math.hypot(x2 - x, z2 - z) / 6)); for (let s = 0; s < m; s++) { const u = Math.round((x + (x2 - x) * s / m) / 4 + 512), v = Math.round((z + (z2 - z) * s / m) / 4 + 512); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 1) onRun.add((v + j) * n + u + i); } });
  const near = new Set<number>(); for (const co of a.json.courses) for (const [x, , z] of co.line) for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) near.add((Math.round(z / 60) + j) * 1000 + Math.round(x / 60) + i); const cells = [...near];
  for (let g = 0, t = 0; g < 800 && t < 16000; t++) { const k = cells[Math.floor(rnd() * cells.length)], cz = Math.round(k / 1000), cx = k - cz * 1000, x0 = (cx + rnd() - 0.5) * 60, z0 = (cz + rnd() - 0.5) * 60; if (!bare(x0, z0)) continue; a.field.normal(x0, z0, nn, 3); if (nn.y > 0.975) continue; g++;
    for (let i = 0, m = 2 + Math.floor(rnd() * 5); i < m; i++) { const r = rnd() * rnd() * 9, q = rnd() * 6.283, x = x0 + Math.cos(q) * r, z = z0 + Math.sin(q) * r, s = 0.22 + rnd() * rnd() * 0.45; if (!bare(x, z)) continue; p.put(`rock-${'abcd'[Math.floor(rnd() * 4)]}`, x, a.field.seen(x, z) - s * (0.3 + rnd() * 0.25), z, rnd() * 6.283, s * 1.3, s, s); } }
}
/** Boulders along the bands of bare rock on the big walls, far from the runs. */
function ledges(a: MountainAssets, p: Placed, bands: Uint8Array) {
  let seed = 5501; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, at: number[] = [], n = { x: 0, y: 1, z: 0 }; for (let k = 0; k < bands.length; k++) if (bands[k] > 150) at.push(k);
  const share = Math.min(0.3, 1100 / (at.length || 1)); for (const k of at) { if (rnd() > share) continue; const x = ((k % 1024) - 512 + rnd() - 0.5) * 4, z = ((k >> 10) - 512 + rnd() - 0.5) * 4, t = rnd(), [name, s] = rockFor(k, 0.8 + t * t * 3); a.field.normal(x, z, n, 1.5); p.put(name, x, a.field.seen(x, z) - s * (0.2 + 0.35 * (1 - n.y)), z, name === 'rock-e' ? Math.atan2(n.x, n.z) + rnd() * 0.8 - 0.4 : rnd() * 6.283, s, s * (0.75 + rnd() * 0.5), s); }
}
export function buildRocks(a: MountainAssets, rocks: RockField, sunBaked: any, shadowNode: any, frac: number, bands?: Uint8Array): THREE.Group {
  if (THINGS.rocks) { const p = new Placed(), n = { x: 0, y: 1, z: 0 }; for (let i = 0; i < rocks.count; i++) { if (i >= rocks.count * frac && rocks.s[i] <= 0.7) continue; /* lighter settings leave out only the stones you can't hit */ const [k, s] = rockFor(i, rocks.s[i]), x = rocks.x[i], z = rocks.z[i]; a.field.normal(x, z, n, 1.5); p.put(k, x, a.field.seen(x, z) - s * (0.08 + 0.3 * (1 - n.y)), z, k === 'rock-e' ? Math.atan2(n.x, n.z) + (i * 0.37) % 0.8 - 0.4 : i * 2.4, s, s * (0.8 + (i * 0.13) % 0.5), s); } if (LOOK.real) peeking(a, p); if (bands) ledges(a, p, bands); THINGS.add(p); const g = new THREE.Group(); g.add(p); return g; }
  const g = new THREE.Group(), m = rockMaterial(sunBaked, shadowNode);
  const kinds = [boulder(11, 2), boulder(97, 2), boulder(523, 2)], M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), cnt = Math.floor(rocks.count * frac);
  kinds.forEach((geo, k) => { const ids: number[] = []; for (let i = k; i < cnt; i += 3) ids.push(i); const im = new THREE.InstancedMesh(geo, m, Math.max(1, ids.length)); ids.forEach((i, j) => { const s = rocks.s[i], y = a.field.base(rocks.x[i], rocks.z[i]); e.set((i * 0.37) % 0.5 - 0.25, i * 2.4, (i * 0.71) % 0.5 - 0.25); im.setMatrixAt(j, M.compose(new THREE.Vector3(rocks.x[i], y - s * 0.12, rocks.z[i]), q.setFromEuler(e), new THREE.Vector3(s, s * (0.65 + (i * 0.13) % 0.75), s * (0.8 + (i * 0.29) % 0.4)))); }); im.count = ids.length; im.frustumCulled = false; im.castShadow = true; g.add(im); });
  return g;
}
