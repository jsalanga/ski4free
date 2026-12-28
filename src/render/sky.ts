import * as THREE from 'three/webgpu';
import { env, noise, skyColor } from './env';
import { N } from './tsl';
const { positionLocal, normalize, varying, vec2, vec3, float, smoothstep, mix, max, dot, pow, clamp, cameraPosition, positionWorld, attribute, texture, uv, uniform, cross } = N;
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
  c = mix(c, hi.c, clamp(hi.a.mul(0.26).mul(float(1).sub(env.painted)), 0, 1)); c = mix(c, lo.c, clamp(lo.a.mul(mix(0.95, 1, smoothstep(0.8, 1, env.cloud))).mul(float(1).sub(env.painted)), 0, 1));
  m.outputNode = N.vec4(c, 0); // alpha 0 marks open sky for the light shafts
  const mesh = new THREE.Mesh(g, m); mesh.scale.setScalar(40000); mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.onBeforeRender = () => {}; return mesh;
}

/** [cell, azimuth from north, height of the base above the horizon, width, mirrored, haze]: all in degrees. Cells: 0-3 towers, 4-5 small, 6-7 wisps. */
const SKY: [number, number, number, number, number, number][] = [
  [6, 20, 24, 62, 0, 0], [7, -52, 20, 66, 0, 0], [6, 92, 22, 70, 1, 0], [7, 165, 22, 70, 1, 0], [6, 238, 22, 70, 0, 0],
  [2, -8, -2.5, 26, 1, 0.62], [1, 58, -2.5, 28, 0, 0.6], [2, 104, -2.5, 30, 0, 0.6], [0, 150, -2.5, 28, 1, 0.6], [2, 200, -2.5, 30, 1, 0.6], [1, 246, -2.5, 28, 1, 0.6], [2, 286, -2.5, 26, 0, 0.6],
  [0, -36, -2, 44, 0, 0.22], [1, 34, -2, 37, 1, 0.25], [3, 78, -2, 34, 0, 0.25], [0, 126, -2, 44, 1, 0.22], [1, 180, -2, 42, 0, 0.22], [3, 222, -2, 36, 1, 0.25], [0, 268, -2, 44, 1, 0.22],
  [4, 2, 6, 20, 0, 0.25], [5, 52, 13, 19, 0, 0.08], [4, -68, 15, 22, 1, 0.08], [5, 100, 17, 24, 1, 0.05], [4, 160, 18, 24, 0, 0.05], [5, 206, 16, 22, 0, 0.05], [4, 252, 19, 24, 1, 0.05]];
/** The painted sky: sculpted cloud towers on the horizon, lit by whatever sun is up. */
export class PaintedClouds {
  readonly mesh: THREE.Mesh; private asked = false; private tex = new THREE.Texture(); private ready = uniform(0);
  constructor(readonly small: boolean) {
    const g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], inf: number[] = [], ix: number[] = [], rad = Math.PI / 180, R = 38000;
    SKY.forEach(([cell, az, el, wide, flip, hz], n) => { const top = cell < 4, aspect = top ? 1280 / 1024 : 768 / 1024, x0 = (cell % 4) / 4, y0 = top ? 0 : 0.625, vh = top ? 0.625 : 0.375, N0 = 8, tall = wide * aspect;
      // Curved patches, so nothing leans or stretches as the camera turns
      for (let j = 0; j <= N0; j++) for (let i = 0; i <= N0; i++) { const u = i / N0, v = j / N0, e = (el + (1 - v) * tall) * rad, a = az * rad + (u - 0.5) * wide * rad / Math.max(0.35, Math.cos((el + tall * 0.35) * rad)); pos.push(Math.sin(a) * Math.cos(e) * R, Math.sin(e) * R, -Math.cos(a) * Math.cos(e) * R); uv.push(x0 + (0.002 + (flip ? 1 - u : u) * 0.996) / 4, y0 + (0.002 + v * 0.996) * vh); inf.push(flip ? -1 : 1, hz, cell > 5 ? 1 : 0, v); }
      const b = n * 81; for (let j = 0; j < N0; j++) for (let i = 0; i < N0; i++) { const a = b + j * 9 + i; ix.push(a, a + 1, a + 9, a + 1, a + 10, a + 9); } });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('inf', new THREE.Float32BufferAttribute(inf, 4)); g.setIndex(ix);
    const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true; this.tex = blank;
    const m = this.mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.fog = false; this.paint(m);
    this.mesh = new THREE.Mesh(g, m); this.mesh.scale.setScalar(1); this.mesh.frustumCulled = false; this.mesh.renderOrder = -5; this.mesh.visible = false;
  }
  private mat: THREE.MeshBasicNodeMaterial;
  private paint(m: THREE.MeshBasicNodeMaterial) {
    const f = varying(attribute('inf', 'vec4')), u0 = uv(), d = normalize(positionWorld.sub(cameraPosition)), t = texture(this.tex, u0), s = max(dot(d, env.sunDir), 0);
    const side = normalize(vec3(d.z.negate(), 0, d.x)), up = normalize(cross(side, d)), nx = t.x.mul(2).sub(1).mul(f.x), ny = t.y.mul(2).sub(1), nz = max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0).sqrt();
    // Light comes from the side the sun is on, and always a little from above: that is what models the billows
    const L = env.sunDir, lx = dot(L, side), ly = dot(L, up).add(0.45), lz = dot(L, d).negate().mul(0.5).add(0.25), ll = vec3(lx, ly, lz).normalize(), l = nx.mul(ll.x).add(ny.mul(ll.y)).add(nz.mul(ll.z)), ao = t.z;
    const v = l.mul(0.95).add(ao.sub(0.5).mul(0.6)).add(float(1).sub(f.w).mul(0.34)).sub(0.22), a1 = smoothstep(-0.1, 0.12, v).mul(0.4), a2 = smoothstep(0.22, 0.42, v).mul(0.35), a3 = smoothstep(0.55, 0.8, v).mul(0.25), body = a1.add(a2).add(a3);
    const dark = mix(env.shade, env.skyMid, 0.5).mul(0.82), half = mix(env.shade, env.bounce, 0.72), sunC = mix(vec3(1), env.sun, 0.7).mul(env.cloudTint).mul(1.06);
    let c = mix(mix(dark, half, smoothstep(0, 0.5, body)), sunC, smoothstep(0.4, 1, body));
    // Thin edges glow when the sun is behind them
    const edge = smoothstep(0.95, 0.25, t.w); c = c.add(env.hazeSun.mul(edge.mul(0.5).add(0.06)).mul(pow(s, 6)).mul(0.9));
    c = mix(c, mix(env.skyLow, sunC, 0.35), smoothstep(0.6, 1, f.w).mul(0.4).add(f.y).min(0.9).mul(float(1).sub(f.z))); c = mix(c, vec3(1.02), f.z);
    m.colorNode = c; m.opacityNode = t.w.mul(mix(float(1), 0.62, f.z)).mul(this.ready).mul(smoothstep(-0.03, 0.03, d.y)).mul(mix(float(1), smoothstep(0.999, 0.985, s).mul(0.6).add(0.4), f.z));
  }
  /** Fetches the picture the first time a painted sky is wanted, and drifts the clouds slowly. */
  update(cam: THREE.Camera) {
    this.mesh.visible = env.painted.value > 0; if (!this.mesh.visible) return; this.mesh.position.copy(cam.position); this.mesh.rotation.y = Math.sin(env.time.value * 0.004) * 0.12; if (!this.asked) { this.asked = true; void this.load(); }
  }
  async load() {
    this.asked = true; try { const r = await fetch(`./sky/clouds${this.small ? '-s' : ''}.webp`); if (!r.ok) throw new Error(String(r.status)); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const t = new THREE.Texture(b as any); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; this.tex = t; this.paint(this.mat); this.mat.needsUpdate = true; this.ready.value = 1; } catch (e) { console.warn('Painted clouds skipped', e); }
  }
}
