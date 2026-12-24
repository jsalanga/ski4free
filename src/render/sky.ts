import * as THREE from 'three/webgpu';
import { env, noise, skyColor } from './env';
import { N } from './tsl';
const { positionLocal, normalize, varying, vec2, vec3, float, smoothstep, mix, max, dot, pow, clamp, cameraPosition } = N;
/** Gradient sky with two drifting layers of painterly cel clouds and a stylised sun. */
export function buildSky(): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 48, 32), m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false }), d = normalize(varying(positionLocal));
  const s = max(dot(d, env.sunDir), 0); let c = skyColor(d);
  c = c.add(env.sun.mul(smoothstep(0.99925, 0.9995, s).mul(5))).add(env.hazeSun.mul(pow(s, 260)).mul(1.4)).add(env.hazeSun.mul(pow(s, 20)).mul(0.16));
  const layer = (h: number, sc: number, sp: number, thr: any, k: number) => {
    const uv = d.xz.div(max(d.y, 0.015).add(0.09)).mul(h).add(cameraPosition.xz.mul(0.000016 * k)).add(vec2(env.time.mul(sp), env.time.mul(sp * 0.4)));
    const w = noise(uv.mul(sc * 0.5)), q = uv.add(vec2(w.x.sub(0.5), w.y.sub(0.5)).mul(0.5)), a = noise(q.mul(sc)), b = noise(q.mul(sc * 3.1)), den = a.z.mul(0.72).add(b.z.mul(0.28));
    const toS = env.sunDir.xz.mul(0.045), l = noise(q.add(toS).mul(sc)).z.mul(0.72).add(noise(q.add(toS).mul(sc * 3.1)).z.mul(0.28));
    const cov = smoothstep(thr, thr.add(0.045), den), body = smoothstep(-0.03, 0.05, den.sub(l)).mul(0.6).add(smoothstep(0.03, 0.07, den.sub(l)).mul(0.4)), fade = smoothstep(0.01, 0.16, d.y).mul(smoothstep(1.2, 0.4, d.y));
    return { a: cov.mul(fade).mul(0.93), c: mix(mix(env.shade, env.skyLow, 0.55), env.cloudTint.mul(env.sun).mul(1.12), body).add(env.hazeSun.mul(pow(s, 6)).mul(0.35)) };
  };
  const hi = layer(0.5, 0.35, 0.0012, float(0.66).sub(env.cloud.mul(0.2)), 1), lo = layer(0.34, 0.62, 0.0026, float(0.7).sub(env.cloud.mul(0.22)), 2.4);
  c = mix(c, hi.c, clamp(hi.a.mul(0.55), 0, 1)); c = mix(c, lo.c, clamp(lo.a, 0, 1));
  m.colorNode = vec3(c); const mesh = new THREE.Mesh(g, m); mesh.scale.setScalar(40000); mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.onBeforeRender = () => {}; return mesh;
}
