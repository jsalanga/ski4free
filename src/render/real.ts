// The realistic look: physically based light on snow, metal, wood, stone and needles. Used by the Cinematic setting.
import * as THREE from 'three/webgpu';
import { env, haze, noise, skyColor } from './env';
import { Grooves } from './grooves';
import { N } from './tsl';
const { vec2, vec3, vec4, float, mix, smoothstep, exp, exp2, log2, max, min, dot, normalize, pow, clamp, cameraPosition, texture, sin, cos, fract, floor, abs, step, length, reflect, select, sign } = N;

/** Set once by the engine, before any material is built. */
export const LOOK = { real: false, /** Realistic models of trees, rocks, lifts and lodges: on every setting, unless they failed to load. */ models: true, /** Phones: lighter copies of models and pictures. */ small: false };

/** Counts drawn frames, so half-faded things use other dots each time and blend smoothly even while the game is paused. */
export const TICK = N.uniform(0);
/** Frames the camera has stood still in photo mode; 0 in play. */
export const STILL = N.uniform(0);
const pics: Record<string, THREE.Texture> = {};
/** A picture that holds numbers, not colours. A flat stand-in is drawn until it has loaded. */
export function dataTex(url: string, blank: [number, number, number, number] = [128, 128, 255, 255]): THREE.Texture {
  if (pics[url]) return pics[url];
  const t = new THREE.Texture(); const c = new ImageData(new Uint8ClampedArray(blank), 1, 1); t.image = c as any; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; return pics[url] = t;
}
/** Loads every picture asked for so far. Called behind the loading screen. */
export async function loadPics(): Promise<void> {
  await Promise.all(Object.entries(pics).map(async ([url, t]) => { if (t.userData.ok) return; try { const r = await fetch(url, { signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(String(r.status)); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.dispose(); t.image = b as any; t.userData.ok = true; t.needsUpdate = true; } catch (e) { console.warn(`Picture ${url} skipped`, e); } }));
}

/** Heights over the map, 4 m apart: the ground (x), and how high the shadow of the ridges (y) and of the trees (z) reaches. Lets fog and tall things be lit exactly. */
export const SHADE = {
  tex: null as THREE.DataTexture | null, on: N.uniform(0), blank: null as THREE.DataTexture | null,
  node: null as any,
  at(xz: any): any { this.node ??= texture(this.own()); return mix(vec4(-1e4, -1e4, -1e4, 0), this.node.sample(xz.div(4).add(512.5).div(1024)), this.on.mul(step(max(abs(xz.x), abs(xz.y)), 2040))); },
  own(): THREE.DataTexture { if (!this.tex) { const t = this.tex = new THREE.DataTexture(new Uint16Array(1024 * 1024 * 4) as any, 1024, 1024, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; } return this.tex; },
};
const lum = (c: any) => dot(c, vec3(0.2126, 0.7152, 0.0722));
/** Light arriving from the sky for a normal: blue overhead, paler at the horizon, warm bounce from sunlit snow below. */
export const skyLight = (n: any) => {
  const up = n.y.mul(0.5).add(0.5), s = env.shade.mul(0.62).add(env.bounce.mul(0.3)), sky = mix(vec3(lum(s)), s, 0.66).mul(vec3(0.84, 1.07, 1.02)), ground = mix(vec3(lum(env.sun)), env.sun, 0.8).mul(0.3).add(sky.mul(0.35));
  const toSun = dot(normalize(env.sunDir.xz), n.xz).mul(0.5).add(0.5); // the bright half of the sky
  return mix(ground, sky.add(env.hazeSun.mul(pow(toSun.max(0), 3).mul(0.07))), smoothstep(0.1, 0.75, up));
};
export const sunLight = () => mix(vec3(lum(env.sun)), env.sun, 1).mul(vec3(1.045, 1, 0.94)).mul(env.sunPower);
/** GGX highlight. */
export const ggx = (n: any, v: any, l: any, rough: any) => {
  const h = normalize(v.add(l)), a = rough.mul(rough), a2 = a.mul(a), nh = max(dot(n, h), 0), nl = max(dot(n, l), 0), nv = max(dot(n, v), 0.02), d = nh.mul(nh).mul(a2.sub(1)).add(1), k = a.mul(0.5).add(0.0001);
  return a2.div(d.mul(d).mul(3.14159)).mul(float(0.25).div(nl.mul(float(1).sub(k)).add(k).mul(nv.mul(float(1).sub(k)).add(k)))).mul(nl).min(24);
};
export const fresnel = (f0: any, c: any, rough: any = 0) => f0.add(max(vec3(float(1).sub(rough)), f0).sub(f0).mul(pow(clamp(float(1).sub(c), 0, 1), 5)));
/** What a mirror would show: the painted sky above, sunlit snow below, softened by roughness. */
export const surroundings = (r: any, rough: any) => {
  const snow = sunLight().mul(0.52).add(env.bounce.mul(0.2)), s0 = skyColor(normalize(vec3(r.x, max(r.y, 0.02), r.z))), hazy = mix(vec3(lum(env.skyLow)), env.skyLow, 0.35).mul(0.85), s = mix(s0, hazy, smoothstep(0.05, 0.55, rough).mul(0.8)) /* rough things see the whole bright sky at once, clouds and all */, k = rough.mul(0.5).add(0.03); return mix(snow, s, smoothstep(k.negate(), k, r.y));
};
export interface Surf { albedo: any; n: any; rough: any; metal?: any; ao?: any; vis: any; /** Light through thin things: 0 none, 1 a leaf. */ thin?: any; glow?: any }
/** Physically based surface. Sunlit white comes out near 1, so exposure matches the snow. */
export const lit = (p: any, s: Surf) => {
  const v = normalize(cameraPosition.sub(p)), n = s.n, L = env.sunDir, nl = dot(n, L), metal = float(s.metal ?? 0), ao = float(s.ao ?? 1), rough = max(float(s.rough), 0.05), f0 = mix(vec3(0.04), s.albedo, metal), dif = s.albedo.mul(float(1).sub(metal)), sun = sunLight();
  const nv = max(dot(n, v), 0.02), F = fresnel(f0, nv, rough), h = normalize(v.add(L));
  let c = dif.mul(sun.mul(max(nl, 0)).mul(s.vis).mul(1.28).add(skyLight(n).mul(ao)));
  if (s.thin !== undefined) c = c.add(s.albedo.mul(vec3(1.25, 1.2, 0.6)).mul(sun).mul(s.vis).mul(max(nl.negate(), 0).mul(0.6).add(pow(max(dot(v.negate(), L), 0), 4).mul(1.1))).mul(s.thin));
  c = c.add(fresnel(f0, max(dot(h, v), 0)).mul(ggx(n, v, L, rough)).mul(sun).mul(s.vis).mul(1.28));
  c = c.add(F.mul(surroundings(reflect(v.negate(), n), rough)).mul(ao.mul(0.8).add(0.2)).mul(mix(float(1), 0.35, rough.mul(float(1).sub(metal)))));
  return s.glow !== undefined ? c.add(s.glow) : c;
};

/** Sun reaching a point up in the air: above the ridge's shadow, and mostly above the trees' too. */
export const sunHigh = (p: any) => { const s = SHADE.at(p.xz); return smoothstep(-2, 2.5, p.y.sub(s.y)).mul(mix(float(0.3), 1, smoothstep(-5, 2, p.y.sub(s.z)))); };
/** Bumps a normal with the shared noise, from the side things are seen from. Size in bumps per metre. */
export const rough3 = (p: any, n: any, size: number, k: any) => { const w = abs(n), a = noise(p.zy.mul(size)), b = noise(p.xz.mul(size)), c = noise(p.xy.mul(size)), m = a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z)).div(w.x.add(w.y).add(w.z)); return { n: normalize(n.add(vec3(m.x.sub(0.5), m.z.sub(0.5), m.y.sub(0.5)).mul(k))), m }; };

const hash2 = (q: any) => { const a = fract(sin(dot(q, vec2(127.1, 311.7))).mul(43758.5453)), b = fract(sin(dot(q, vec2(269.5, 183.3))).mul(43758.5453)); return vec2(a, b); };
/** Ice crystals that flash one at a time as the view moves. Cells grow with distance, so a glint is always about a pixel or two. */
export const glitter = (p: any, n: any, view: any, d: any, density: any) => {
  const want = log2(max(d.mul(0.0026), 0.007)), lv = floor(want), f = want.sub(lv), H = normalize(view.add(env.sunDir)); let out: any = float(0);
  for (const k of [0, 1]) {
    const s = exp2(lv.add(k)), q = p.xz.div(s), id = floor(q), r = hash2(id.add(k * 17)), r2 = hash2(id.yx.add(3.7)), c = fract(q).sub(vec2(0.5).add(r.sub(0.5).mul(0.5))), dotS = smoothstep(0.24, 0.1, length(c));
    // Each crystal has its own tilt; it flashes when that tilt halves the angle between eye and sun
    const tilt = normalize(n.add(vec3(r2.x.sub(0.5), 0, r2.y.sub(0.5)).mul(2.3))), hit = pow(max(dot(tilt, H), 0), 70);
    out = out.add(dotS.mul(hit).mul(step(float(1).sub(density), fract(r.x.mul(91.7).add(r.y.mul(13.1))))).mul(k ? f : float(1).sub(f)));
  }
  return out;
};

/** What a thing worn or ridden feels like: roughness, weave, sheen, metal. */
export type Feel = [number, number, number, number];
export const feelOf = (slot: string): Feel => /^(skin|lip|blush|tongue|mouth)/.test(slot) ? [0.52, 0, 0.25, 0] : /^(iris|glint|shine|lash|brow|white)/.test(slot) ? [0.25, 0, 0, 0] : /^(hair|beard)/.test(slot) ? [0.42, 0.25, 0.5, 0] : /^(metal|buckle|zip|silver)/.test(slot) ? [0.28, 0, 0, 1] : /^(boot|sole|strap|frame|glove2|lens)/.test(slot) ? [0.36, 0.1, 0.1, 0] : /^(fur|pom|warm|hat|hood|tie|cord)/.test(slot) ? [0.92, 1, 0.9, 0] : /^glove/.test(slot) ? [0.55, 0.5, 0.3, 0] : [0.62, 0.7, 0.55, 0];
/** Clothes, skin and gear: drawn colours and a crisp edge to the light, with real cloth folds, sheen, shine and snow stuck on. `q` is the place on the unposed body, `snow` 0 to 1. */
export const worn = (p: any, n0: any, q: any, alb0: any, feel: any, vis: any, edge: any, snow: any) => {
  const f1 = noise(vec2(q.x.add(q.z.mul(0.7)).mul(3.1), q.y.mul(4.3))), f2 = noise(vec2(q.z.sub(q.x.mul(0.6)).mul(8.7), q.y.mul(9.9))), thread = q.y.mul(1500).add(q.x.mul(1500)), fine = smoothstep(1.6, 0.4, N.fwidth(thread)), weave = sin(thread).mul(sin(q.x.sub(q.z).mul(1500))).mul(fine);
  const cake = smoothstep(0.62, 0.74, snow.mul(0.4).add(f2.z.mul(0.55)).add(f1.z.sub(0.5).mul(0.5)).add(n0.y.mul(0.17))).mul(step(0.02, snow)), lumps = vec3(f2.x.sub(0.5), f2.z.sub(0.5), f2.y.sub(0.5));
  const n = normalize(n0.add(vec3(f1.x.sub(0.5), f1.z.sub(0.5), f1.y.sub(0.5)).mul(feel.y.mul(0.34))).add(lumps.mul(feel.y.mul(0.16).add(cake.mul(0.7))))), v = normalize(cameraPosition.sub(p)), nv = max(dot(n, v), 0.02), nl = dot(n, env.sunDir), sun = sunLight(), sky = skyLight(n);
  const alb = mix(alb0.mul(weave.mul(0.1).mul(feel.y).add(1)), vec3(0.9, 0.93, 0.97), cake), rough = mix(feel.x, 0.8, cake), metal = feel.w.mul(float(1).sub(cake)), f0 = mix(vec3(0.04), alb, metal);
  const soft = clamp(nl.add(0.18).div(1.18), 0, 1), crisp = smoothstep(-0.03, 0.09, nl).mul(0.62).add(smoothstep(0.38, 0.52, nl).mul(0.38)), day = mix(soft, crisp, 0.45).mul(vis);
  let c: any = alb.mul(float(1).sub(metal.mul(0.8))).mul(sun.mul(day).mul(1.22).add(sky.mul(1.1)));
  const rim = pow(float(1).sub(nv), 3).mul(edge); c = c.add(mix(sky, sun, vis.mul(0.6)).mul(rim).mul(feel.z.mul(0.75).add(0.12)).mul(mix(vec3(1), alb.add(0.25), 0.5)));
  c = c.add(fresnel(f0, max(dot(normalize(v.add(env.sunDir)), v), 0)).mul(ggx(n, v, env.sunDir, max(rough, 0.12))).mul(sun).mul(vis).mul(1.2));
  return c.add(fresnel(f0, nv, rough).mul(surroundings(reflect(v.negate(), n), rough)).mul(mix(float(1), 0.3, smoothstep(0.3, 0.8, rough))).mul(edge.mul(0.7).add(0.3)));
};
/** Lets the picture builder tell a rider's pixels from the ground's. */
export function markRider(o: THREE.Object3D) { if (LOOK.real) o.traverse(q => { const m = (q as THREE.Mesh).material as THREE.NodeMaterial; if (m && !Array.isArray(m) && !m.transparent && !m.outputNode) { m.outputNode = vec4(N.output.rgb, 8); m.needsUpdate = true; } }); }
/** See-through things add to alpha, which tells the picture builder they move on their own. */
export function looseBlend(m: THREE.Material) { if (LOOK.real) { m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = m.blendDstAlpha = THREE.OneFactor; } }
/** Wind-packed drifts beside the runs, in metres: long lips across the wind, steep on the sheltered side. */
const driftHeight = (q: any) => { const a = q.x.mul(0.82).add(q.y.mul(0.57)), b = q.y.mul(0.82).sub(q.x.mul(0.57)), w = noise(vec2(a.mul(0.0071), b.mul(0.0053))), u = noise(vec2(a.mul(0.0127).add(w.x.mul(0.09)), b.mul(0.0047).add(w.y.mul(0.05)))).z, s = noise(vec2(a.mul(0.041).add(w.z.mul(0.11)), b.mul(0.0173))).x, lip = float(1).sub(abs(u.sub(0.5).mul(2))); return noise(q.mul(0.0029)).z.mul(9).add(lip.mul(lip).mul(1.25)).add(u.mul(1.1)).add(s.mul(0.2)); };
const driftSlope = (q: any) => { const e = 1.1, h = driftHeight(q); return vec2(driftHeight(q.add(vec2(e, 0))).sub(h), driftHeight(q.add(vec2(0, e))).sub(h)).div(-e).clamp(-0.7, 0.7); };
export function snowReal(p: any, nx: any, nz: any, sunTerrain: any, sunTrees: any, cover: any, shadowNode: any, gr: any, built = false) {
  const v = cameraPosition.sub(p), d = v.length(), view = v.div(d), near = smoothstep(60, 6, d), mid = smoothstep(420, 60, d), tx = dataTex('./art/snow-n.webp', [128, 128, 128, 128]);
  const macro = normalize(vec3(nx, max(float(1).sub(nx.mul(nx)).sub(nz.mul(nz)), 0.01).sqrt(), nz));
  const n1 = noise(p.xz.mul(0.021)), n2 = noise(p.xz.mul(0.13)), nBig = noise(p.xz.mul(0.0043).add(env.broad)), run = max(smoothstep(0.35, 0.7, cover.z), smoothstep(0, 0.2, gr.y)), off = float(1).sub(run), side = max(off, float(1).sub(gr.y).mul(0.55)); /* side: also other groomed slopes, away from the run you are on */
  // Grain and wind crust from scanned snow, at three sizes turned against each other so nothing repeats
  const close = smoothstep(16, 2.5, d), g0 = texture(tx, vec2(p.x.mul(0.31).sub(p.z.mul(0.95)), p.x.mul(0.95).add(p.z.mul(0.31))).div(0.47)), b0 = vec2(g0.x.sub(0.5), g0.y.sub(0.5).negate()), g1 = texture(tx, p.xz.div(1.9)), g2 = texture(tx, vec2(p.x.mul(0.8).add(p.z.mul(0.6)), p.z.mul(0.8).sub(p.x.mul(0.6))).div(7.3)), cr = texture(tx, vec2(p.x.mul(0.57).sub(p.z.mul(0.82)), p.x.mul(0.82).add(p.z.mul(0.57))).div(vec2(9.5, 5.2)));
  const b1 = vec2(g1.x.sub(0.5), g1.y.sub(0.5).negate()), b2 = vec2(g2.x.sub(0.5), g2.y.sub(0.5).negate()), b3 = vec2(cr.z.sub(0.5), cr.w.sub(0.5).negate());
  const crust = smoothstep(0.45, 0.62, n1.z.add(n2.x.sub(0.5).mul(0.3))).mul(off), powder = float(1).sub(crust).mul(off);
  // Groomer corduroy: rounded ridges with sharp valleys, broken by grain, and a loose seam between passes
  // The flanks of a ramp are steep across the run: no groomer drives there, they are shovelled and packed by the wind
  let flank: any = float(0); if (built) { const ax = N.dFdx(gr.x), ay = N.dFdy(gr.x), px = N.dFdx(p), py = N.dFdy(p), g = vec2(ax.mul(py.z).sub(ay.mul(px.z)), ay.mul(px.x).sub(ax.mul(py.x))); flank = smoothstep(0.68, 0.82, abs(dot(g, macro.xz)).div(g.length().max(1e-9))); }
  const dig = noise(p.xz.mul(0.31).add(n2.xy.mul(0.07))), dig2 = noise(p.xz.mul(0.83).add(dig.xy.mul(0.08)));
  // Where many have turned, the comb is gone: patches of loose, lumpy snow a few turns wide, with ragged edges, laid on the ground rather than along the run so they never end in a straight line, running on over ramps and landings
  const churn = smoothstep(0.53, 0.7, noise(p.xz.mul(0.0127).add(n1.yx.mul(0.05))).x.add(n2.z.sub(0.5).mul(0.24)).add(dig.z.sub(0.5).mul(0.16)).add(dig2.z.sub(0.5).mul(0.08))).mul(smoothstep(0.3, 0.9, gr.y)).mul(flank.oneMinus());
  // Which way the grooves really run, read from the groomer's map. Straight downhill will not do: where a ramp tilts back it would turn round, and every groove would swap its lit side
  const ex = N.dFdx(gr.x), ey = N.dFdy(gr.x), qx = N.dFdx(p), qy = N.dFdy(p), det = qx.x.mul(qy.z).sub(qx.z.mul(qy.x)), gX = vec2(ex.mul(qy.z).sub(ey.mul(qx.z)), ey.mul(qx.x).sub(ex.mul(qy.x))).mul(sign(det)), gL = gX.length();
  const wild = max(off, flank), fall = normalize(vec2(nx, nz).add(vec2(0.0001, 0))), way = select(gr.y.greaterThan(0.004).and(gL.greaterThan(1e-9)), vec2(gX.y, gX.x.negate()).div(gL.max(1e-9)), fall), across = gr.x.add(n1.x.sub(0.5).mul(0.15)), gm = gr.y.mul(smoothstep(0.08, 0.62, n2.z.add(n1.y.mul(0.35)))), worn_ = noise(vec2(across.mul(0.062).add(n2.y.mul(0.035)), p.x.add(p.z).mul(0.02).add(n1.x.mul(0.03)) /* a place on the ground, not along the slope: that would jump with every small bump */)), scrape = smoothstep(0.42, 0.66, worn_.z.add(n2.x.sub(0.5).mul(0.22))), ph = across.mul(64), pass_ = fract(sin(floor(across.div(5.7).add(0.5)).mul(12.99)).mul(4375.85)) /* some passes bite deeper than others */, cw = smoothstep(2.4, 0.9, N.fwidth(ph)).mul(pass_.mul(0.5).add(0.68)).mul(gm).mul(n1.x.mul(0.95).add(n2.z.mul(0.55)).add(0.22)).mul(float(1).sub(scrape.mul(0.68))).mul(flank.mul(0.9).max(churn.mul(0.85)).oneMinus()).mul(built ? float(1).sub(smoothstep(3.6, 1.7, d).mul(0.75)) : float(1)); /* right in front of the camera the ridges of a ramp would only blur */
  const phB = ph.div(5), cwB = smoothstep(3, 1, N.fwidth(phB)).mul(smoothstep(0.75, 1.8, N.fwidth(ph))).mul(gm).mul(n2.z.mul(0.7).add(0.5)).mul(flank.mul(0.9).max(churn.mul(0.85)).oneMinus()), far = cos(phB).mul(cwB).mul(0.13); /* from the air single ridges are too fine to see, but every pass of the comb still is */
  const along = float(1).sub(smoothstep(0.25, 0.75, abs(dot(normalize(env.sunDir.xz.add(vec2(0.0001, 0))), vec2(way.y, way.x.negate()))))); /* 1 where the sun shines along the grooves and casts no shadow in them: there the valleys themselves are drawn darker */
  const cord = cos(ph).mul(abs(cos(ph)).mul(0.4).add(0.6)).mul(cw).mul(0.2), valley = pow(sin(ph).mul(0.5).add(0.5), 3).mul(cw), seamT = fract(across.div(5.7)).sub(0.5).mul(5.7), seam = exp(seamT.mul(seamT).mul(-14)).mul(gr.y).mul(flank.oneMinus()).mul(mid).mul(smoothstep(0.3, 0.75, noise(vec2(floor(across.div(5.7)).mul(0.37), p.x.add(p.z).mul(0.0045))).z).mul(0.8).add(0.12)), seamB = seamT.mul(seam).mul(2.6);
  // Wind slab: thin plates of packed snow with crisp edges, on open slopes: never on ramps, pipe walls or skied snow, where it would look like see-through patches

  const slabN = noise(vec2(p.x.mul(0.82).add(p.z.mul(0.57)).mul(0.034).add(n1.y.mul(0.22)), p.z.mul(0.82).sub(p.x.mul(0.57)).mul(0.092).add(n1.x.mul(0.22)))), slab = smoothstep(0.43, 0.57, slabN.z.add(n2.z.sub(0.5).mul(0.22))).sub(0.5).add(n2.z.sub(0.5).mul(0.7)).mul(off.mul(flank.oneMinus())).mul(smoothstep(300, 90, d).mul(0.96).add(0.04)).mul(smoothstep(700, 400, d));
  const small = noise(vec2(p.x.mul(0.82).add(p.z.mul(0.57)).mul(0.11).add(n2.y.mul(0.16)), p.z.mul(0.82).sub(p.x.mul(0.57)).mul(0.27).add(n2.x.mul(0.16)))), chips = smoothstep(0.52, 0.6, small.z).sub(0.35).mul(off.mul(flank.oneMinus())).mul(smoothstep(140, 30, d)); /* and close by, chips and crumbs of the same crust */
  const wdir = p.x.mul(0.82).add(p.z.mul(0.57)), drift = sin(wdir.mul(0.55).add(n1.y.mul(17)).add(n2.x.mul(2.2)).add(env.ripple)).mul(off).mul(mid).mul(0.09).mul(smoothstep(0.35, 0.65, nBig.z.add(n1.x.sub(0.5).mul(0.5))));
  // Tracks of others who came down before: pairs of thin lines in lazy turns, here and there worn away
  // Skied out: the sides of a wide run, chopped into low heaps and crossed by many more tracks
  const sk = smoothstep(0.02, 0.3, gr.y).mul(smoothstep(0.95, 0.45, gr.y)), heap = noise(p.xz.mul(0.057).add(n1.xy.mul(0.02))), ma = p.x.mul(0.74).add(p.z.mul(0.44)).add(n1.x.mul(4)).add(n2.x.mul(0.8)), mb = p.z.mul(0.74).sub(p.x.mul(0.44)).add(n1.y.mul(4)).add(n2.y.mul(0.8)), bumps = sk.mul(smoothstep(0.93, 0.87, macro.y)).mul(smoothstep(0.3, 0.48, nBig.x.add(n1.z.sub(0.5).mul(0.4)))).mul(smoothstep(320, 90, d)).mul(clamp(env.sunDir.y.mul(2.4), 0.2, 1)), /* moguls on the steep sides nobody grooms */ mog = sin(ma).mul(sin(mb)), chop = vec2(heap.x.sub(0.5), heap.y.sub(0.5)).mul(sk).mul(smoothstep(420, 80, d)).mul(clamp(env.sunDir.y.mul(1.1), 0.24, 0.48)).sub(vec2(0.86, 0.51).mul(cos(ma).mul(sin(mb))).add(vec2(-0.51, 0.86).mul(sin(ma).mul(cos(mb)))).mul(bumps).mul(0.36));
  let old: any = float(0), oldB: any = float(0); { const X = gr.x, S = gr.z, C = gr.w, pix = N.fwidth(X).max(0.0005), show = max(gm, sk).mul(smoothstep(230, 40, d)); for (const [x0, a, b, f] of [[-11, 2.6, 0.7, 0.4], [-4.2, -1.9, 0.6, 2.1], [3.4, -2.8, 0.5, 5.3], [10.6, 2.2, 0.7, 1.2], [-24, 3.4, 1.1, 3.7], [-17, -2.9, 1.2, 0.9], [17, 3.1, 1.2, 4.4], [23, -3.3, 1, 2.8], [-20.5, 5.6, 1.6, 5.9], [20, -5.2, 1.7, 0.3]] as const) { const u = X.sub(x0).sub(S.mul(Math.cos(f)).add(C.mul(Math.sin(f))).mul(a)).sub(S.mul(C).mul(0.7 * b)), g = abs(u).sub(0.2), w = max(pix.mul(0.9), sk.mul(0.025).add(0.07)), on = smoothstep(sk.mul(-0.2).add(0.32), sk.mul(-0.24).add(0.56), noise(p.xz.mul(0.0061).add(f)).z.add(n1.y.sub(0.5).mul(0.3))), k = smoothstep(w.mul(1.5), w.mul(0.3), abs(g)).mul(float(0.14).div(w).min(1)).mul(on); old = max(old, k); oldB = oldB.add(g.div(w).clamp(-1.5, 1.5).mul(u.sign()).mul(k)); } old = old.mul(show); oldB = oldB.mul(show).clamp(-1, 1); }
  const soft = vec2(n2.x.sub(0.5), n2.y.sub(0.5)).mul(mix(0.045, 0.13, wild)).mul(mid).add(vec2(n1.x.sub(0.5), n1.y.sub(0.5)).mul(0.13).mul(wild.mul(0.85).add(0.15)).mul(mid.mul(0.5).add(0.5))).add(driftSlope(p.xz).mul(max(off, side.mul(0.6)).mul(0.9).add(0.1)).mul(smoothstep(0.72, 0.96, macro.y).mul(0.72).add(0.28)).mul(smoothstep(0.3, 0.62, nBig.y.add(n1.x.sub(0.5).mul(0.3))).mul(0.75).add(0.25)).mul(smoothstep(1500, 300, d).mul(smoothstep(12, 160, d).mul(0.4).add(0.6))));
  const calm = (b: any) => b.div(b.length().mul(3).add(1)); // steep spikes in the scan would look like cracks in loose snow
  const lumpy = max(flank.mul(0.6).max(churn.mul(0.16)), off.mul(0.62).mul(smoothstep(0.3, 0.6, n1.y.add(n2.y.sub(0.5).mul(0.5))).mul(0.7).add(0.3))).mul(smoothstep(230, 50, d));
  const heaped = vec2(dig.x.sub(0.5), dig.y.sub(0.5)).mul(0.6).add(vec2(dig2.x.sub(0.5), dig2.y.sub(0.5)).mul(0.5)).mul(lumpy); // shovelled lumps on the sides of ramps, wind-packed ones on open slopes
  const fine = heaped.add(b0.mul(close).mul(flank.mul(2).add(off.mul(0.35)).add(0.62)).add(mix(b1, calm(b1).mul(1.3), run).mul(near).mul(mix(0.95, 0.95, off).add(flank.mul(1.5)))).add(calm(b1).mul(near).mul(churn.mul(0.45))).add(mix(b2, calm(b2).mul(1.3), run).mul(mid).mul(mix(0.42, 0.7, off).add(flank.mul(0.7)))).add(calm(b2).mul(mid).mul(churn.mul(-0.35)) /* loose snow is fine grain, not big blotches */).add(b3.mul(mid).mul(crust.mul(1.25).add(0.1))));
  const comb = cord.mul(old.oneMinus()).add(far); // what a ski presses flat
  let bx = soft.x.add(chop.x).add(far.mul(way.y)).add(fine.x).add(drift.mul(0.82)).add(cord.mul(old.oneMinus()).add(seamB).add(oldB.mul(n2.z.mul(0.7).add(0.25))).mul(way.y)), bz = soft.y.add(chop.y).sub(far.mul(way.x)).add(fine.y).add(drift.mul(0.57)).sub(cord.mul(old.oneMinus()).add(seamB).add(oldB.mul(n2.z.mul(0.7).add(0.25))).mul(way.x)), sunk: any = float(0), raised: any = float(0);
  let dug: any = float(0); if (Grooves.now) { const m = Grooves.now.at(p); dug = m.shade; const keep = float(1).sub(clamp(m.depth.mul(9), 0, 0.6)); bx = bx.sub(comb.mul(way.y).mul(clamp(m.depth.mul(45).add(m.berm.mul(70)), 0, 1))).mul(keep).add(m.slope.x.mul(0.62)); bz = bz.add(comb.mul(way.x).mul(clamp(m.depth.mul(45).add(m.berm.mul(70)), 0, 1))).mul(keep).add(m.slope.y.mul(0.62)); sunk = m.depth; raised = m.berm; }
  const N1 = normalize(macro.add(vec3(bx, 0, bz)));
  // Low suns are rescaled so flat snow is always well exposed; real slopes still turn darker away from the sun
  // Under a high sun, ridges and ripples are lit as if the sun stood lower: broad slopes keep their true light, the grain keeps its relief
  const down = float(1).sub(smoothstep(0.1, 0.9, sunTrees)); const low = normalize(vec3(env.sunDir.x, min(env.sunDir.y, env.sunDir.xz.length().mul(0.3)), env.sunDir.z)), nl0 = dot(macro, env.sunDir).div(max(env.sunDir.y, 0.22)), relief = dot(N1, low).sub(dot(macro, low)).div(max(low.y, 0.22)).mul(smoothstep(-0.12, 0.16, dot(macro, env.sunDir))), give = max(nl0, 0.1).mul(float(0.82).sub(churn.mul(0.42))), /* light seeps through snow: a small bump dims the sun on its far side, it never blots it out */ nl = nl0.add(max(relief, 0)).sub(give.mul(float(1).sub(exp(min(relief, 0).div(give))))), dyn = smoothstep(84, 66, length(p.sub(env.rider))), cl = noise(p.xz.mul(0.0019).add(vec2(env.time.mul(0.0011), env.time.mul(0.0006)))).z.add(n1.z.sub(0.5).mul(0.12)), cloud = float(1).sub(smoothstep(0.52, 0.62, cl).mul(env.painted).mul(0.2)), vis = mix(sunTrees, min(sunTerrain, shadowNode), dyn).mul(float(1).sub(exp(dot(p.sub(env.rider).xz, p.sub(env.rider).xz).mul(-2.6)).mul(smoothstep(0.9, 0.05, abs(p.y.sub(env.rider.y)))).mul(0.3))).mul(float(1).sub(dug.mul(0.5)));
  // Light spreads inside snow, red furthest: shadow edges are soft and slightly warm, hollows go blue
  const wrap = vec3(0.3, 0.2, 0.13), ndl = clamp(vec3(nl).add(wrap).div(wrap.add(1)), 0, 2.6), dif0 = pow(ndl, vec3(1.1)), /* the brightest faces are held back, which would iron out their bumps: those are put back in proportion */ dif = min(dif0, 1).add(max(dif0.sub(1), 0).mul(0.3)).mul(0.94).mul(relief.div(max(nl0, 0.5)).clamp(-0.2, 0.26).mul(smoothstep(0.95, 1.7, nl0)).mul(0.8).add(1)), visC = vec3(smoothstep(0, 0.88, vis), smoothstep(0, 0.94, vis), smoothstep(0, 1, vis)).mul(cloud);
  // Beside the runs, hollows between drifts stay a little darker and bluer whatever way the light falls, so a sunny slope still has shape
  const hq = noise(p.xz.mul(0.0083).add(n1.xy.mul(0.05))), laneAt = across.div(5.7).add(0.5), lane = fract(sin(floor(laneAt).mul(12.99)).mul(4375.85)), laneN = fract(sin(floor(laneAt).add(1).mul(12.99)).mul(4375.85)), /* each pass of the groomer lays the snow the other way, so neighbours catch the light differently */ lanes = mix(lane, laneN, smoothstep(0.9, 1, fract(laneAt))).sub(0.5).mul(gr.y).mul(flank.oneMinus()).mul(smoothstep(0.1, 0.5, n2.z.add(n1.z.sub(0.5)))).mul(smoothstep(700, 200, d)), hollow = hq.z.sub(0.5).mul(0.75).add(noise(vec2(p.x.mul(0.82).add(p.z.mul(0.57)).mul(0.031), p.z.mul(0.82).sub(p.x.mul(0.57)).mul(0.011))).z.sub(0.5).mul(0.6).mul(smoothstep(600, 150, d))).mul(max(off, side.mul(0.55))).mul(smoothstep(1600, 500, d));
  const broad = nBig.z.sub(0.5).mul(0.16).add(n1.z.sub(0.5).mul(0.14)).add(n2.z.sub(0.5).mul(mix(0.06, 0.08, run)).mul(mid)).add(n2.x.sub(0.5).mul(0.03).mul(off)).add(hollow), ridges = valley.mul(float(1).sub(clamp(sunk.mul(45).add(raised.mul(70)), 0, 1))), /* a ski presses the ridges flat */ dents = float(1).sub(ridges.mul(along.mul(0.3).add(0.21))).sub(cos(phB).mul(0.5).add(0.5).mul(cwB).mul(along.mul(0.12).add(0.3))).sub(seam.mul(0.1)).sub(old.mul(sk.mul(0.2).add(0.23))).add(broad).add(heap.z.sub(0.5).mul(sk).mul(0.42).mul(smoothstep(420, 80, d))).add(mog.mul(bumps).mul(0.2)).sub(scrape.mul(run).mul(mid).mul(0.07)).add(g1.z.sub(0.5).mul(flank.mul(0.35).add(0.1)).mul(near)).add(g2.z.sub(0.5).mul(flank.mul(0.25)).mul(mid)).add(g0.z.sub(0.5).mul(flank).mul(close).mul(0.3)).add(dig.z.sub(0.5).mul(0.34).add(dig2.z.sub(0.5).mul(0.2)).mul(lumpy).mul(churn.mul(0.8).max(flank.mul(0.9)).oneMinus()).mul(down.mul(0.45).add(1)).max(-0.1)), cavity = clamp(float(1).sub(ridges.mul(0.2)).sub(clamp(sunk.mul(2.4), 0, 0.26)).add(clamp(raised.mul(1.2), 0, 0.12)), 0.35, 1.1), under = p.sub(env.rider), touch = exp(dot(under.xz, under.xz).mul(-2.6)).mul(smoothstep(0.9, 0.05, abs(under.y))).mul(0.34), ao = mix(0.5, 1, cover.w).mul(cavity).mul(float(1).sub(touch)), sun0 = sunLight(), sun = mix(sun0, vec3(lum(sun0)), 0.3), sky0 = skyLight(N1), toSun = normalize(env.sunDir.xz.add(vec2(0.0001, 0))), dip = N1.sub(macro), sky = mix(sky0, vec3(lum(sky0)), down.mul(0.2).add(0.2)).mul(down.mul(0.72).add(1)).mul(clamp(float(1).add(dip.x.mul(toSun.x).add(dip.z.mul(toSun.y)).mul(down.mul(1.15).add(0.75))), 0.5, 1.5).mul(n1.z.sub(0.5).mul(0.5).add(hq.x.sub(0.5).mul(0.6)).mul(down).add(1).clamp(0.74, 1.24))); /* in the shade, bumps still turn towards the brighter half of the sky */
  const tint = mix(vec3(0.9, 0.95, 1), vec3(1, 0.995, 0.985), smoothstep(0.35, 0.65, nBig.x.mul(0.6).add(n1.x.mul(0.4)))), alb = vec3(0.93, 0.945, 0.965).mul(tint).mul(mix(vec3(1), vec3(0.93, 0.965, 1), crust.mul(0.7).add(seam.mul(0.12))));
  let col = alb.mul(sun.mul(dif).mul(visC).mul(0.47).mul(dents).add(sky.mul(0.96).mul(ao).mul(mix(float(1), dents.mul(down.mul(0.16).add(1)), max(down.mul(0.65), along.mul(0.55)).max(cwB.mul(0.6)))) /* in the shade the same dents and tracks still show */));
  col = col.mul(clamp(hollow.mul(0.85).add(lanes.mul(0.24)), -0.24, 0.11).mul(vec3(1.25, 1, 0.7)).add(1));
  col = col.mul(slab.mul(vec3(0.26, 0.21, 0.15)).mul(down.mul(off).mul(0.82).oneMinus()).add(chips.mul(vec3(0.17, 0.14, 0.1)).mul(flank.mul(0.9).add(1))).add(1));
  // Blue light held in dents and tracks
  col = col.mul(mix(vec3(1), vec3(0.9, 0.98, 1.1), old.mul(0.8)));
  col = col.add(env.shade.mul(vec3(0.35, 0.65, 1)).mul(clamp(sunk.mul(2.2), 0, 0.3).add(powder.mul(0.03))).mul(vis.mul(0.6).add(0.4)));
  // Backlit crests glow, and packed snow has a broad wet-looking sheen towards the sun
  const back = pow(max(dot(view.negate(), env.sunDir), 0), 6), graze = pow(float(1).sub(max(dot(N1, view), 0)), 4); col = col.add(sun.mul(visC).mul(back.mul(graze.mul(0.1).add(raised.mul(1.1).min(0.3)))));
  const rough = mix(mix(float(0.62), 0.48, run), 0.36, crust.mul(0.8)); col = col.add(sun.mul(ggx(N1, view, env.sunDir, rough)).mul(vis).mul(0.03).mul(fresnel(vec3(0.6), max(dot(view, normalize(view.add(env.sunDir))), 0))));
  col = mix(col, surroundings(reflect(view.negate(), N1), float(0.6)), graze.mul(0.22));
  const gd = smoothstep(170, 30, d).mul(vis).mul(smoothstep(0.02, 0.3, nl)); col = col.add(sun.mul(glitter(p, normalize(macro.add(vec3(b1.x, 0, b1.y))), view, d, mix(float(0.018), 0.07, off))).mul(gd).mul(smoothstep(0.75, 0.98, vis)).mul(22));
  // A whole slope in the mountain's own shade: the eye opens up a little
  col = col.mul(mix(vec3(1.16, 1.13, 1.08), vec3(1), smoothstep(0, 0.6, sunTerrain)));
  // Rock on steep faces, with snow caught on ledges
  const sq = p.xz.add(vec2(p.y.mul(0.9), p.y.mul(-0.7))), rg0 = noise(sq.mul(0.33)), strata = noise(vec2(p.x.add(p.z).mul(0.035).add(nBig.x.mul(1.3)), p.y.mul(0.11).add(nBig.y.mul(1.6)).add(n1.y.mul(0.35)))), rn = noise(p.xz.mul(0.07)), rockAmt = smoothstep(0.42, 0.56, cover.y.add(rn.z.sub(0.5).mul(0.75)).add(strata.z.sub(0.5).mul(0.4)).add(rg0.z.sub(0.5).mul(0.7).mul(near.mul(0.4).add(0.6))).sub(run.mul(0.6)).sub(smoothstep(0.1, 0.4, gr.y))).mul(smoothstep(0.1, 0.3, cover.y)); /* no stray grey smudges where the map knows no rock */
  const rf = noise(vec2(p.x.add(p.z).mul(0.31).add(n1.x.mul(1.4)), p.y.mul(0.62).add(n1.y.mul(1.7)))), rg = noise(sq.mul(0.97)), rN = normalize(macro.add(vec3(rn.x.sub(0.5), strata.y.sub(0.5).mul(0.6), rn.y.sub(0.5)).mul(1.4)).add(vec3(rf.x.sub(0.5), rf.z.sub(0.5), rg.y.sub(0.5)).mul(mid.mul(1.7).add(0.3))));
  const rockC = mix(mix(vec3(0.075, 0.068, 0.07), vec3(0.24, 0.2, 0.175), strata.x), vec3(0.2, 0.195, 0.2), rn.y.mul(0.7)).mul(smoothstep(0.25, 0.6, rf.z).mul(0.6).add(0.45)).mul(smoothstep(0.3, 0.7, noise(vec2(p.x.add(p.z).mul(0.012), p.y.mul(0.06))).z).mul(0.8).add(0.65)).mul(clamp(dot(rN, low), 0, 1).mul(1.1).add(0.55));
  const shelf = smoothstep(0.47, 0.66, noise(vec2(p.x.sub(p.z).mul(0.021).add(nBig.y.mul(1.1)), p.y.mul(0.17).add(rn.x.mul(0.12)).add(nBig.x.mul(2.2)).add(n1.x.mul(0.5)))).z.add(rf.z.sub(0.5).mul(0.35)).add(macro.y.sub(0.75).mul(0.3))).mul(0.85); // snow lying on ledges
  col = mix(col, lit(p, { albedo: rockC, n: rN, rough: float(0.82), vis, ao }), rockAmt.mul(float(1).sub(shelf)));
  const ft = noise(p.xz.mul(0.045)), forest = smoothstep(0.25, 0.6, cover.x.add(ft.z.sub(0.5).mul(0.7))).mul(smoothstep(1300, 1900, d)); col = mix(col, vec3(0.035, 0.07, 0.065).mul(sun.mul(clamp(nl, 0, 1)).mul(vis).mul(1.2).add(skyLight(macro))), forest.mul(0.9));
  return haze(col, p);
}
void exp;
