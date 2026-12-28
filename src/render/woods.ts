// Realistic trees: six kinds, near and middle models with needles on every branch, and flat pictures taken from eight sides far away.
import * as THREE from 'three/webgpu';
import { ART, bent, model, rawTex, type ArtModel } from './art';
import { env, haze, noise } from './env';
import { LOOK, lit, sunHigh, TICK } from './real';
import { N } from './tsl';
const { attribute, positionGeometry, varying, positionWorld, cameraPosition, vec2, vec3, vec4, float, abs, floor, fract, sin, cos, mix, smoothstep, step, max, normalize, cross, dot, texture, fwidth, log2, atan, screenCoordinate, If, Discard, Fn, uniformArray, int } = N;

/** In the order of the rows of the far pictures. */
export const KINDS = ['tree-fir-a', 'tree-fir-b', 'tree-pine-a', 'tree-pine-b', 'tree-whitebark', 'tree-aspen'], HALFW = [0.24, 0.21, 0.31, 0.21, 0.781, 0.347], /** Height of each picture's frame, printed by tools/art/impostors.py. */ TOP = [1.018, 1.018, 1.081, 1.041, 1.068, 1.123];
/** Which conifers grow on each mountain, as shares of KINDS 0 to 4. Whitebark only near the tree line. */
const MIX: Record<string, number[]> = { mammoth: [0.42, 0.24, 0.12, 0.22, 0], utah: [0.55, 0.41, 0, 0.04, 0], bear: [0.3, 0.14, 0.4, 0.16, 0] };
let mixNow = MIX.mammoth; export const growOn = (mountain: string) => { mixNow = MIX[mountain === 'park-city' || mountain === 'canyons' ? 'utah' : mountain === 'mammoth' ? 'mammoth' : 'bear']; };
export let far: { a: THREE.Texture; n: THREE.Texture; ta: THREE.Texture; tn: THREE.Texture } | null = null;
export async function loadWoods(small: boolean): Promise<void> {
  if (far) return; const s = small ? '-s' : '', z = small ? 1024 : 2048, k = small ? 2 : 1, [ta, tn, a, n, ...m] = await Promise.all([rawTex(`./art/tree-a${s}.webp`, z, z, true), rawTex(`./art/tree-n${s}.webp`, z, z, false), rawTex(`./art/tree-far-a${s}.webp`, 1024 / k, 1536 / k, true), rawTex(`./art/tree-far-n${s}.webp`, 1024 / k, 1536 / k, false), ...KINDS.map(model)]); KINDS.forEach((q, i) => { ART[q] = m[i] as ArtModel; }); far = { a, n, ta, tn };
}
/** Height and kind of a tree in one number: 64 for each kind, plus the height. Small trees are negative, as before. */
export const code = (h: number, kind: number, x: number, y: number, z: number) => { let r = Math.abs(Math.sin(x * 12.9898 + z * 78.233 + y * 3.7) * 43758.547) % 1, k = 5; if (kind !== 2) { k = 0; if (kind === 1 && mixNow === MIX.mammoth && r < 0.6) k = 4; else while (k < 3 && r >= mixNow[k]) r -= mixNow[k++]; } return (kind === 1 ? -1 : 1) * (Math.min(h, 63.9) + 64 * k); };

/** Ordered dots that move every frame, so half-faded trees blend smoothly once the frames are joined. */
const dots = () => fract(fract(dot(floor(screenCoordinate.xy).add((LOOK.real ? TICK.mul(5.588238) : 0)), vec2(0.06711056, 0.00583715))).mul(52.9829189));
/** Leaf edges: a plain cut where frames are joined, otherwise shared out over the samples of each pixel. */
const soft = (m: any, a: any, at: number, cut: any) => { if (LOOK.real) { m.maskNode = cut; return; } m.maskShadowNode = cut; m.alphaToCoverage = true; m.opacityNode = a.sub(at).div(max(fwidth(a), 0.02)).add(0.5).clamp(0, 1); m.alphaTestNode = float(0.02); };
const JOIN = 3; // metres over which one model of a tree turns into the next: short, or stray branches of both show
const parts = (key: (T: any) => any) => { const T = attribute('tree', 'vec4'), w = abs(T.w), kind = floor(w.div(64)), K = key(T), rnd = fract(sin(K.x.mul(12.9898).add(K.y.mul(78.233))).mul(43758.547)), h = w.sub(kind.mul(64)).mul(fract(rnd.mul(31.31)).mul(0.42).add(0.72)), a = rnd.mul(6.283); return { T, kind, h, rnd, ca: cos(a), sa: sin(a), a, K, wide: float(0.88).add(fract(rnd.mul(97.13)).mul(fract(rnd.mul(41.7))).mul(0.72)) }; };
/** Close and middle trees. They fade in from `from` and out by `to`. */
export function treeMaterial(shadowNode: any, key: (T: any) => any, from: any, to: any, near: boolean): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), t = parts(key), g = positionGeometry, rot = (v: any) => vec3(v.x.mul(t.ca).sub(v.z.mul(t.sa)), v.y, v.x.mul(t.sa).add(v.z.mul(t.ca))), lp = rot(g), k = t.wide.mul(t.h);
  const gone = near ? max(step(env.rider.sub(cameraPosition).length(), 40), smoothstep(8, 15, t.T.xz.sub(cameraPosition.xz).length())) : float(1), gust = sin(env.time.mul(1.4).add(t.K.x.mul(0.13)).add(t.K.y.mul(0.09))), sway = gust.mul(g.y.mul(g.y)).mul(t.h).mul(0.01).mul(env.wind.add(0.3)), reach = lp.xz.length(), nod = sin(env.time.mul(2.3).add(g.x.mul(17)).add(g.y.mul(23)).add(t.a)).mul(reach).mul(t.h).mul(0.02).mul(env.wind.add(0.15));
  m.positionNode = vec3(t.T.x.add(lp.x.mul(k).mul(gone)).add(sway), t.T.y.add(g.y.mul(t.h).mul(gone)).add(near ? nod : 0).sub(0.12), t.T.z.add(lp.z.mul(k).mul(gone)).add(sway.mul(0.5)));
  const uvm = varying(attribute('uvm', 'vec3')), tint = varying(attribute('tint', 'vec4')), nn = varying(rot(attribute('normal', 'vec3'))), rr = varying(t.rnd), at = varying(t.T.xz), uv = uvm.xy, A = texture(far!.ta, uv), mip = max(log2(max(fwidth(uv.x), fwidth(uv.y)).mul(LOOK.small ? 1024 : 2048)), 0), cut = A.a.mul(mip.mul(0.28).add(1)).greaterThan(0.45); soft(m, A.a.mul(mip.mul(0.28).add(1)), 0.45, cut);
  m.colorNode = Fn(() => {
    const p = positionWorld, d = at.sub(cameraPosition.xz).length(), dither = dots(), f = near ? smoothstep(to, to.sub(JOIN), d) : smoothstep(from.sub(JOIN), from, d).mul(smoothstep(to, to.sub(25), d)); If(near ? f.lessThan(dither) : (smoothstep(from.sub(JOIN), from, d).lessThanEqual(float(1).sub(dither)) as any).or(smoothstep(to, to.sub(25), d).lessThan(dither)), () => { Discard(); });
    if (near) { const rd = env.rider.sub(cameraPosition).length(), toR = p.sub(cameraPosition).length(); If(smoothstep(rd.sub(1), rd.mul(0.45), toR).mul(0.92).mul(step(rd, 40)).greaterThan(dither), () => { Discard(); }); }
    const Q = texture(far!.tn, uv), snow = smoothstep(0.35, 0.65, Q.z), n = near ? bent(normalize(nn), p, uv, Q.xy.mul(2).sub(1).mul(0.8)) : normalize(nn), leaf = A.rgb.mul(tint.rgb).mul(mix(vec3(0.86, 0.95, 0.9), vec3(1.16, 1.08, 0.88), rr)), vis = sunHigh(p).mul(mix(float(1), shadowNode, smoothstep(95, 70, p.sub(env.rider).length())));
    return haze(lit(p, { albedo: leaf, n, rough: mix(float(0.6), 0.78, snow), ao: tint.a, vis, thin: Q.w.mul(float(1).sub(snow)).mul(0.6).mul(tint.a) }), p);
  })(); return m;
}
/** Far trees: one upright picture each, turned to the camera, lit like the real thing. */
export function farMaterial(key: (T: any) => any, from: any, end: any): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), t = parts(key), half = uniformArray(HALFW, 'float'), tall = uniformArray(TOP, 'float'), to = cameraPosition.xz.sub(t.T.xz), dir = to.div(max(to.length(), 0.01)), right = vec3(dir.y, 0, dir.x.negate()), g = positionGeometry, grow = smoothstep(end, end.mul(0.8), to.length()), wd = half.element(int(t.kind)).mul(t.wide).mul(t.h);
  m.positionNode = t.T.xyz.add(right.mul(g.x.mul(wd))).add(vec3(0, g.y.mul(tall.element(int(t.kind)).add(0.02)).sub(0.02).mul(t.h).mul(grow).sub(0.12), 0));
  const lx = dir.x.mul(t.ca).add(dir.y.mul(t.sa)), lz = dir.y.mul(t.ca).sub(dir.x.mul(t.sa)), ang = varying(atan(lx, lz).div(6.28318).add(1).mul(8)), q = varying(vec2(g.x.mul(0.5).add(0.5), g.y)), row = varying(t.kind), rr = varying(t.rnd), at = varying(t.T.xz), r3 = varying(right), f3 = varying(vec3(dir.x, 0, dir.y));
  // Two neighbouring views are mixed in dots, so trees turn smoothly as they pass
  const view = floor(ang.add(dots())).mod(8), tier = fract(q.y.mul(rr.mul(3).add(6.5)).add(rr.mul(7)).add(step(0.5, q.x).mul(0.5))), fir = step(row, 1.5).add(step(2.5, row).mul(step(row, 3.5))), ragged = mix(float(1), tier.mul(0.42).add(0.94).mul(mix(float(1), q.y.mul(0.75).add(0.68), fir)), LOOK.real ? smoothstep(150, 420, varying(to.length())).mul(smoothstep(1, 0.9, q.y)) : float(0)), /* far off a tree is only its outline: give it the steps of its branches back */ inset = clampUv(vec2(q.x.sub(0.5).mul(ragged).add(0.5), q.y)), uv = vec2(view.add(inset.x).div(8), row.add(float(1).sub(inset.y)).div(6)), gx = q.x.div(8), lod = max(log2(max(fwidth(gx).mul(LOOK.small ? 512 : 1024), fwidth(q.y).mul(LOOK.small ? 128 : 256))).sub(LOOK.real ? 1.1 : 0.6), 0).min(LOOK.small ? 3 : 5), A = texture(far!.a, uv).level(lod); soft(m, A.a.mul(lod.mul(0.06).add(1)), 0.36, A.a.mul(lod.mul(0.06).add(1)).greaterThan(mix(float(0.52), 0.34, dots())));
  m.colorNode = Fn(() => {
    const p = positionWorld, d = at.sub(cameraPosition.xz).length(); const stands = noise(at.mul(0.0052)), stand = mix(vec3(0.7, 0.88, 0.95), vec3(1.3, 1.1, 0.8), smoothstep(0.32, 0.68, stands.z)); /* whole stands share a colour, as they share soil and age */ If(smoothstep(to0(from), from, d).lessThanEqual(float(1).sub(dots())), () => { Discard(); });
    const Q = texture(far!.n, uv).level(lod), nx = Q.x.mul(2).sub(1), ny = Q.y.mul(2).sub(1), nz = max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0.02).sqrt(), side = q.x.sub(0.5).mul(2.2).clamp(-1, 1), n = normalize(r3.mul(nx.add(side.mul(0.9))).add(vec3(0, 1, 0).mul(ny.add(0.1))).add(f3.mul(nz.mul(0.7)))), tufts = noise(vec2(q.x.mul(0.9).add(rr.mul(9)), q.y.mul(2.6).add(rr.mul(5)))).z, ledge = LOOK.real ? smoothstep(0.55, 0.1, tier).sub(0.4).mul(smoothstep(60, 160, d)).mul(0.5) : float(0), snow = smoothstep(0.24, 0.62, Q.z.add(tufts.sub(0.42).mul(0.9)).add(ledge)), foot = smoothstep(0, 0.55, q.y).mul(0.45).add(0.55); // round trees: a sunny side, a shaded side, a dark foot and snow in clumps
    return haze(lit(p, { albedo: mix(A.rgb.mul(LOOK.real ? 0.54 : 0.85), vec3(0.8, 0.84, 0.9), snow.mul(LOOK.real ? 0.5 : 0.42)).mul(mix(vec3(0.86, 0.95, 0.9), vec3(1.16, 1.08, 0.88), rr)).mul(LOOK.real ? stand : vec3(1)), n, rough: float(0.75), ao: Q.w.mul(foot), vis: sunHigh(p), thin: float(1).sub(snow).mul(0.2) }), p);
  })(); void vec4; void cross; return m;
}
const clampUv = (q: any) => q.mul(0.984).add(0.008), to0 = (r: any) => r.sub(25);
export const farQuad = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
