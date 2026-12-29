import * as THREE from 'three/webgpu';
import { env, noise, skyColor } from './env';
import { LOOK } from './real';
import { N } from './tsl';
const { positionLocal, normalize, varying, vec2, vec3, float, smoothstep, mix, max, dot, pow, clamp, cameraPosition, positionWorld, attribute, texture, uv, uniform, cross, fract, sin, min } = N;
/** Gradient sky with two drifting layers of painterly cel clouds and a stylised sun. */
export function buildSky(): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 48, 32), m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false }), d = normalize(varying(positionLocal));
  const s = max(dot(d, env.sunDir), 0); let c = skyColor(d);
  c = c.add(env.sun.mul(smoothstep(mix(0.99925, 0.99968, env.painted), mix(0.9995, 0.9998, env.painted), s).mul(5))).add(env.hazeSun.mul(pow(s, 260)).mul(0.9)).add(env.hazeSun.mul(pow(s, 20)).mul(0.16).mul(float(1).sub(env.painted.mul(0.6))));
  const layer = (h: number, sc: number, sp: number, thr: any, k: number, wisp: number) => {
    const uv = d.xz.div(max(d.y, 0.0).add(0.16)).mul(h).add(cameraPosition.xz.add(env.sky).mul(0.000016 * k)).add(vec2(env.time.mul(sp).add(env.cloud.mul(7.3 * k)), env.time.mul(sp * 0.4).add(env.glow.mul(3.1 * k))));
    const den = (q: any) => { const a = noise(q.mul(vec2(sc, sc * wisp))), b = noise(q.mul(vec2(sc * 2.7, sc * 2.7 * wisp)).add(0.37)), e = noise(q.mul(sc * 7.1).add(0.71)); return a.x.mul(0.52).add(b.z.mul(0.34)).add(e.z.mul(0.14)); };
    const v0 = den(uv), toS = env.sunDir.xz.mul(0.1), v1 = den(uv.add(toS)), cov = smoothstep(thr, thr.add(0.085), v0), thick = smoothstep(thr, thr.add(0.3), v0);
    const l = v0.sub(v1).mul(3.2).add(0.42).sub(thick.mul(0.35)), body = smoothstep(0.12, 0.24, l).mul(0.45).add(smoothstep(0.42, 0.52, l).mul(0.55)), fade = smoothstep(0.015, 0.14, d.y);
    const edge = float(1).sub(smoothstep(thr, thr.add(0.11), v0)), c1 = mix(mix(env.shade, env.skyLow, 0.62), env.cloudTint.mul(mix(vec3(1), env.sun, 0.75)).mul(1.08), body);
    return { a: cov.mul(fade), c: c1.add(env.hazeSun.mul(edge).mul(pow(s, 5)).mul(0.35)) };
  };
  const hi = layer(0.6, 0.16, 0.0008, float(0.66).sub(env.cloud.mul(0.16)), 1, 2.6), lo = layer(0.42, 0.42, 0.0016, float(0.66).sub(env.cloud.mul(0.2)), 2.4, 1);
  c = mix(c, hi.c, clamp(hi.a.mul(0.26).mul(env.veil), 0, 1)); c = mix(c, lo.c, clamp(lo.a.mul(mix(0.95, 1, smoothstep(0.8, 1, env.cloud))).mul(env.veil), 0, 1));
  m.outputNode = N.vec4(c, LOOK.real ? 1 : 0); // alpha 0 marks open sky for the light shafts
  const mesh = new THREE.Mesh(g, m); mesh.scale.setScalar(40000); mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.onBeforeRender = () => {}; return mesh;
}

/** [cell, azimuth from the way the run points, height of the base above the horizon, width, mirrored, haze]: angles in degrees.
 *  Cells: 0-3 towers, 4-5 small, 6-7 wisps, 8 anvil, 9 storm wall, 10 twin towers, 11 leaning tower, 12 long bank, 13 wave clouds, 14 puffs, 15 evening bars. */
type Patch = [number, number, number, number, number, number];
const LOW: Patch[] = [[2, 3, -2.5, 26, 1, 0.62], [1, 69, -2.5, 28, 0, 0.6], [2, 115, -2.5, 30, 0, 0.6], [0, 161, -2.5, 28, 1, 0.6], [2, 211, -2.5, 30, 1, 0.6], [1, 257, -2.5, 28, 1, 0.6], [2, 297, -2.5, 26, 0, 0.6]];
const WISPS: Patch[] = [[6, 31, 24, 62, 0, 0], [7, -41, 20, 66, 0, 0], [6, 103, 22, 70, 1, 0], [7, 176, 22, 70, 1, 0], [6, 249, 22, 70, 0, 0]];
const BACK: Patch[] = [[0, 137, -2, 44, 1, 0.22], [1, 191, -2, 42, 0, 0.22], [3, 233, -2, 36, 1, 0.25], [4, 171, 18, 24, 0, 0.05], [5, 217, 16, 22, 0, 0.05]];
export type Skyline = 'towers' | 'anvil' | 'wave' | 'fair' | 'evening' | 'storm' | 'puffs' | 'lean';
const SKIES: Record<Skyline, Patch[]> = {
  towers: [...WISPS, ...LOW, ...BACK, [0, -25, -2, 44, 0, 0.22], [1, 45, -2, 37, 1, 0.25], [3, 89, -2, 34, 0, 0.25], [0, 279, -2, 44, 1, 0.22], [4, 13, 6, 20, 0, 0.25], [5, 63, 13, 19, 0, 0.08], [4, -57, 15, 22, 1, 0.08], [5, 111, 17, 24, 1, 0.05], [4, 263, 19, 24, 1, 0.05]],
  anvil: [[7, -30, 26, 60, 1, 0], [6, 60, 24, 62, 0, 0], ...LOW, ...BACK, [8, -20, -2, 42, 0, 0.16], [5, 14, 3, 22, 1, 0.3], [10, 38, -2.5, 30, 0, 0.34], [2, 78, -2, 40, 1, 0.25], [11, -68, -2, 38, 1, 0.25], [4, 24, 17, 15, 0, 0.06], [5, -52, 20, 18, 0, 0.05], [8, 270, -2, 44, 1, 0.22]],
  wave: [[7, -10, 30, 70, 0, 0], [6, 64, 22, 66, 1, 0], [7, 140, 24, 70, 0, 0], [6, 215, 22, 70, 0, 0], ...LOW, [13, -24, 13, 46, 0, 0.05], [13, 27, 19, 36, 1, 0.03], [13, 70, 10, 44, 0, 0.1], [13, -78, 14, 46, 1, 0.06], [13, 150, 14, 50, 0, 0.06], [13, 230, 12, 50, 1, 0.06], [12, 22, 0, 40, 0, 0.42], [12, -42, 0.5, 42, 1, 0.4], [12, 95, 0, 44, 1, 0.4], [12, 190, 0, 46, 0, 0.4], [3, 52, -3, 22, 1, 0.45]],
  fair: [[6, -36, 24, 60, 1, 0], [7, 50, 28, 60, 0, 0], ...LOW, [4, -27, 12, 27, 0, 0.05], [5, 9, 19, 23, 1, 0.02], [4, 36, 9, 24, 1, 0.1], [5, -8, 5, 15, 0, 0.26], [4, 21, 5.5, 13, 1, 0.3], [5, 62, 18, 30, 0, 0.04], [5, -62, 20, 32, 1, 0.03], [4, 98, 12, 30, 0, 0.08], [5, 140, 17, 30, 1, 0.05], [4, 186, 12, 32, 0, 0.06], [5, 232, 18, 30, 0, 0.05], [4, 276, 10, 28, 1, 0.08], [12, 74, 1, 40, 0, 0.4], [12, -52, 1, 38, 1, 0.42]],
  evening: [[6, 0, 30, 74, 0, 0], ...LOW, [15, -22, 12, 58, 0, 0.02], [15, 32, 17, 54, 1, 0.02], [15, 84, 11, 58, 0, 0.04], [15, 140, 15, 60, 1, 0.04], [15, 206, 12, 60, 0, 0.04], [15, 268, 15, 60, 1, 0.04], [12, 12, 4, 44, 0, 0.18], [12, -48, 3, 46, 1, 0.2], [12, 62, 3, 44, 1, 0.22], [12, 160, 3, 50, 0, 0.2], [12, 230, 3, 50, 1, 0.2], [3, -30, -2.5, 25, 0, 0.36], [11, 48, -3, 27, 1, 0.38]],
  storm: [ /* no small white towers on the horizon: under dark clouds they look cut out */ [9, -26, -3, 56, 0, 0.12], [9, 30, -4, 50, 1, 0.2], [2, 3, -2, 34, 0, 0.36], [9, 82, -3, 58, 0, 0.14], [9, 136, -3, 56, 1, 0.14], [9, 192, -3, 60, 0, 0.14], [9, 244, -3, 56, 1, 0.14], [9, 292, -4, 50, 0, 0.18], [8, 56, -2, 40, 1, 0.2], [12, -12, 21, 60, 0, 0], [12, 48, 24, 60, 1, 0], [12, -72, 22, 60, 1, 0], [12, 118, 22, 64, 0, 0], [12, 190, 23, 64, 1, 0], [12, 250, 22, 64, 0, 0]],
  puffs: [[7, 66, 22, 60, 1, 0], [6, 150, 22, 70, 0, 0], [7, 240, 22, 70, 1, 0], ...LOW, [14, -20, 18, 50, 0, 0.1], [14, 28, 24, 46, 1, 0.1], [14, 84, 17, 52, 0, 0.1], [14, -76, 20, 52, 1, 0.1], [14, 150, 18, 56, 0, 0.1], [14, 215, 20, 56, 1, 0.1], [2, -34, -2.5, 32, 0, 0.3], [10, 34, -3, 25, 1, 0.36], [12, 0, 1, 36, 1, 0.42], [1, 78, -2, 34, 0, 0.3], [2, 190, -2, 38, 1, 0.3], [0, 262, -2, 38, 0, 0.28]],
  lean: [[7, 16, 27, 64, 0, 0], [6, -56, 22, 64, 1, 0], ...LOW, ...BACK, [11, 26, -2, 45, 0, 0.18], [2, -14, -2.5, 27, 0, 0.36], [10, -46, -2, 36, 1, 0.24], [5, -20, 16, 21, 0, 0.06], [4, 4, 12, 13, 1, 0.14], [3, 72, -2, 34, 1, 0.25], [4, 60, 20, 22, 1, 0.04], [11, 280, -2, 44, 1, 0.22]],
};
/** The painted sky: sculpted cloud towers on the horizon, lit by whatever sun is up. */
export class PaintedClouds {
  readonly mesh: THREE.Mesh; private asked = false; private tex = new THREE.Texture(); private ready = uniform(0); private heading = 0; private shown = '';
  /** Lays out a sky around the way a run points. Mirrored, the same clouds make a different picture. */
  arrange(sky: Skyline, heading: number, mirror = false) {
    this.heading = heading; const key = sky + mirror; if (this.shown === key) return; this.shown = key; const g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], inf: number[] = [], ix: number[] = [], rad = Math.PI / 180, R = 38000;
    SKIES[sky].forEach(([cell, az0, el, wide, flip0, hz], n) => { const az = mirror ? -az0 : az0, flip = mirror ? !flip0 : !!flip0, top = cell % 8 < 4, aspect = top ? 1280 / 1024 : 768 / 1024, x0 = (cell % 4) / 4, y0 = (cell < 8 ? 0 : 0.5) + (top ? 0 : 0.3125), vh = top ? 0.3125 : 0.1875, N0 = 8, tall = wide * aspect, wisp = cell === 6 || cell === 7;
      // Curved patches, so nothing leans or stretches as the camera turns
      for (let j = 0; j <= N0; j++) for (let i = 0; i <= N0; i++) { const u = i / N0, v = j / N0, e = (el + (1 - v) * tall) * rad, a = az * rad + (u - 0.5) * wide * rad / Math.max(0.35, Math.cos((el + tall * 0.35) * rad)); pos.push(Math.sin(a) * Math.cos(e) * R, Math.sin(e) * R, -Math.cos(a) * Math.cos(e) * R); uv.push(x0 + (0.002 + (flip ? 1 - u : u) * 0.996) / 4, y0 + (0.002 + v * 0.996) * vh); inf.push(flip ? -1 : 1, hz, wisp ? 1 : 0, top || cell < 8 ? v : 0.35 + v * 0.3); }
      const b = n * 81; for (let j = 0; j < N0; j++) for (let i = 0; i < N0; i++) { const a = b + j * 9 + i; ix.push(a, a + 1, a + 9, a + 1, a + 10, a + 9); } });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('inf', new THREE.Float32BufferAttribute(inf, 4)); g.setIndex(ix); this.mesh.geometry.dispose(); this.mesh.geometry = g;
  }
  constructor(readonly small: boolean) {
    const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true; this.tex = blank;
    const m = this.mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.fog = false; this.paint(m);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = -5; this.mesh.visible = false; this.arrange('towers', 0);
  }
  private mat: THREE.MeshBasicNodeMaterial;
  private paint(m: THREE.MeshBasicNodeMaterial) {
    const f = varying(attribute('inf', 'vec4')), u0 = uv(), d = normalize(positionWorld.sub(cameraPosition)), /* steep sides are puffed out a little, or they look sliced off */ cu = fract(u0.x.mul(4)), puff = smoothstep(0.26, 0.1, min(cu, float(1).sub(cu))), t = texture(this.tex, u0.add(vec2(sin(u0.y.mul(510)).mul(0.0021).add(sin(u0.y.mul(1230).add(1)).mul(0.0011)).mul(puff), 0))), s = max(dot(d, env.sunDir), 0);
    const side = normalize(vec3(d.z.negate(), 0, d.x)), up = normalize(cross(side, d)), nx = t.x.mul(2).sub(1).mul(f.x), ny = t.y.mul(2).sub(1), nz = max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0).sqrt();
    // Light comes from the side the sun is on, and always a little from above: that is what models the billows
    const L = env.sunDir, lx = dot(L, side), ly = dot(L, up).add(0.45), lz = dot(L, d).negate().mul(0.5).add(0.25), ll = vec3(lx, ly, lz).normalize(), l = nx.mul(ll.x).add(ny.mul(ll.y)).add(nz.mul(ll.z)), ao = t.z;
    const v = l.mul(0.95).add(ao.sub(0.5).mul(0.6)).add(float(1).sub(f.w).mul(0.34)).sub(0.22), a1 = smoothstep(-0.1, 0.12, v).mul(0.4), a2 = smoothstep(0.22, 0.42, v).mul(0.35), a3 = smoothstep(0.55, 0.8, v).mul(0.25), body = mix(a1.add(a2).add(a3), smoothstep(-0.8, 1.7, v), env.veil.mul(1.1).min(0.92)); /* storm clouds are soft and grey, not flecked */
    const dark = mix(env.shade, env.skyMid, 0.5).mul(0.82), half = mix(env.shade, env.bounce, 0.72), sunC = mix(vec3(1), env.sun, 0.7).mul(env.cloudTint).mul(1.06);
    let c = mix(mix(dark, half, smoothstep(0, 0.5, body)), sunC, smoothstep(0.4, 1, body));
    // Thin edges glow when the sun is behind them
    const edge = smoothstep(0.95, 0.25, t.w); c = c.add(env.hazeSun.mul(edge.mul(0.5).add(0.06)).mul(pow(s, 6)).mul(0.9));
    c = mix(c, mix(env.skyLow, sunC, 0.35), smoothstep(0.6, 1, f.w).mul(0.4).add(f.y).min(0.9).mul(float(1).sub(f.z))); c = mix(c, vec3(1.02), f.z);
    m.colorNode = c; m.opacityNode = t.w.mul(mix(float(1), 0.62, f.z)).mul(this.ready).mul(smoothstep(-0.03, 0.03, d.y)).mul(mix(float(1), smoothstep(0.999, 0.985, s).mul(0.6).add(0.4), f.z));
  }
  /** Fetches the picture the first time a painted sky is wanted, and drifts the clouds slowly. */
  update(cam: THREE.Camera) {
    this.mesh.visible = env.painted.value > 0; if (!this.mesh.visible) return; this.mesh.position.copy(cam.position); this.mesh.rotation.y = Math.sin(env.time.value * 0.004) * 0.12 - this.heading; if (!this.asked) { this.asked = true; void this.load(); }
  }
  async load() {
    this.asked = true; try { const r = await fetch(`./sky/clouds${this.small ? '-s' : ''}.webp`, { signal: AbortSignal.timeout(90000) }); if (!r.ok) throw new Error(String(r.status)); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = new THREE.Texture(b as any); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; this.tex = t; this.paint(this.mat); this.mat.needsUpdate = true; this.ready.value = 1; } catch (e) { console.warn('Painted clouds skipped', e); }
  }
}
