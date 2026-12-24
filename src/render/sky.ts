import * as THREE from 'three/webgpu';
import { env, noise, skyColor } from './env';
import { N } from './tsl';
const { positionLocal, normalize, varying, vec2, vec3, float, smoothstep, mix, max, dot, pow, clamp, cameraPosition } = N;
/** Gradient sky with two drifting layers of painterly cel clouds and a stylised sun. */
export function buildSky(): THREE.Mesh {
  const g = new THREE.SphereGeometry(1, 48, 32), m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false }), d = normalize(varying(positionLocal));
  const s = max(dot(d, env.sunDir), 0); let c = skyColor(d);
  c = c.add(env.sun.mul(smoothstep(0.99925, 0.9995, s).mul(5))).add(env.hazeSun.mul(pow(s, 260)).mul(0.9)).add(env.hazeSun.mul(pow(s, 20)).mul(0.16));
  const layer = (h: number, sc: number, sp: number, thr: any, k: number, wisp: number) => {
    const uv = d.xz.div(max(d.y, 0.0).add(0.16)).mul(h).add(cameraPosition.xz.add(env.sky).mul(0.000016 * k)).add(vec2(env.time.mul(sp).add(env.cloud.mul(7.3 * k)), env.time.mul(sp * 0.4).add(env.glow.mul(3.1 * k))));
    const den = (q: any) => { const a = noise(q.mul(vec2(sc, sc * wisp))), b = noise(q.mul(vec2(sc * 2.7, sc * 2.7 * wisp)).add(0.37)), e = noise(q.mul(sc * 7.1).add(0.71)); return a.x.mul(0.52).add(b.z.mul(0.34)).add(e.z.mul(0.14)); };
    const v0 = den(uv), toS = env.sunDir.xz.mul(0.1), v1 = den(uv.add(toS)), cov = smoothstep(thr, thr.add(0.085), v0), thick = smoothstep(thr, thr.add(0.3), v0);
    const l = v0.sub(v1).mul(3.2).add(0.42).sub(thick.mul(0.35)), body = smoothstep(0.12, 0.24, l).mul(0.45).add(smoothstep(0.42, 0.52, l).mul(0.55)), fade = smoothstep(0.015, 0.14, d.y);
    const edge = float(1).sub(smoothstep(thr, thr.add(0.11), v0)), c1 = mix(mix(env.shade, env.skyLow, 0.62), env.cloudTint.mul(mix(vec3(1), env.sun, 0.75)).mul(1.08), body);
    return { a: cov.mul(fade), c: c1.add(env.hazeSun.mul(edge).mul(pow(s, 5)).mul(0.35)) };
  };
  const hi = layer(0.6, 0.16, 0.0008, float(0.66).sub(env.cloud.mul(0.16)), 1, 2.6), lo = layer(0.42, 0.42, 0.0016, float(0.66).sub(env.cloud.mul(0.2)), 2.4, 1);
  c = mix(c, hi.c, clamp(hi.a.mul(0.26), 0, 1)); c = mix(c, lo.c, clamp(lo.a.mul(mix(0.95, 1, smoothstep(0.8, 1, env.cloud))), 0, 1));
  m.outputNode = N.vec4(c, 0); // alpha 0 marks open sky for the light shafts
  const mesh = new THREE.Mesh(g, m); mesh.scale.setScalar(40000); mesh.frustumCulled = false; mesh.renderOrder = 10; mesh.onBeforeRender = () => {}; return mesh;
}
