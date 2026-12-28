// Snow blown off the ridges: soft streamers that stand up from the sharpest crests and drift away with the wind.
import * as THREE from 'three/webgpu';
import type { MountainAssets } from '../core/heightfield';
import { env, haze, noise } from './env';
import { looseBlend, skyLight, sunLight } from './real';
import { N } from './tsl';
const { attribute, positionGeometry, varying, cameraPosition, vec2, vec3, float, mix, smoothstep, fract, sin, max, cross, normalize, length, floor } = N;
/** The way the wind blows, the same as for the flakes. */
const WX = 0.857, WZ = 0.515, PER = 3;

export function buildSpindrift(a: MountainAssets): THREE.Mesh | null {
  const f = a.field, step = 24, R = 1900, P: [number, number, number, number][] = [];
  for (let z = -R; z <= R; z += step) for (let x = -R; x <= R; x += step) { const h = f.base(x, z), drop = h - (f.base(x + WX * 55, z + WZ * 55) + f.base(x - WX * 55, z - WZ * 55)) / 2, lee = h - f.base(x + WX * 80, z + WZ * 80); if (drop > 7 && lee > 9) { const k = (x * 0.37 + z * 0.71) % 1; P.push([x + k * 9, h, z - k * 9, drop + lee * 0.25]); } }
  P.sort((p, q) => q[3] - p[3]); const keep = P.slice(0, 260); if (!keep.length) return null;
  const n = keep.length * PER, at = new Float32Array(n * 4), sd = new Float32Array(n * 2); let s = 77; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const p = keep[i / PER | 0]; at.set([p[0], p[1], p[2], Math.min(1, p[3] / 26)], i * 4); sd[i * 2] = rnd(); sd[i * 2 + 1] = (i % PER) / PER + rnd() * 0.2; }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('seed', new THREE.InstancedBufferAttribute(sd, 2)); g.instanceCount = n;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), A = attribute('at', 'vec4'), S = attribute('seed', 'vec2'), q = positionGeometry, blow = env.wind.mul(0.75).add(0.3), life = fract(env.time.mul(S.x.mul(0.03).add(0.07)).add(S.y)), wind = vec3(WX, 0, WZ);
  const L = S.x.mul(24).add(26).mul(life.mul(1.1).add(0.6)).mul(blow.mul(0.4).add(0.8)), H = S.x.mul(5).add(5).mul(life.mul(1.3).add(0.5)).mul(A.w.mul(0.6).add(0.5)), mid = A.xyz.add(wind.mul(life.mul(62).mul(blow))).add(vec3(0, life.mul(3).sub(1.5), 0)), toC = normalize(cameraPosition.sub(mid)), up = normalize(cross(toC, wind).add(vec3(0, 0.15, 0))), rise = up.mul(N.sign(up.y));
  m.positionNode = mid.add(wind.mul(q.x.mul(L))).add(rise.mul(q.y.mul(H)));
  const uv = varying(vec2(q.x, q.y)), k = varying(sin(life.mul(3.1416)).mul(A.w.mul(0.6).add(0.4)).mul(blow)), id = varying(S.x.mul(31)), d = varying(length(cameraPosition.sub(mid))), side = varying(smoothstep(0.93, 0.6, N.dot(toC, wind).abs())); // end-on, a streamer would shrink to a curtain
  const run = noise(vec2(uv.x.mul(0.1).sub(env.time.mul(0.045)).add(id), uv.y.mul(0.16).add(id))), fine = noise(vec2(uv.x.mul(0.24).sub(env.time.mul(0.11)).add(id), uv.y.mul(0.5).add(id))), body = smoothstep(1, 0.25, uv.x.abs()).mul(smoothstep(0, 0.12, uv.y)).mul(smoothstep(1, 0.15, uv.y));
  m.opacityNode = body.mul(smoothstep(0.25, 0.85, run.x.mul(0.6).add(fine.z.mul(0.5)))).mul(k).mul(0.62).mul(side).mul(smoothstep(70, 220, d)).clamp(0, 0.8);
  const back = max(N.dot(normalize(N.positionWorld.sub(cameraPosition)), env.sunDir), 0); // bright against the sun
  m.colorNode = haze(sunLight().mul(back.pow(6).mul(0.7).add(0.72)).add(skyLight(vec3(0, 1, 0)).mul(0.55)), N.positionWorld); looseBlend(m); void float; void mix; void floor;
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 20; return mesh;
}
