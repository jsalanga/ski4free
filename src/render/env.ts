import * as THREE from 'three/webgpu';
import { N } from './tsl';
import type { Skyline } from './sky';
const { uniform, vec3, vec4, float, mix, smoothstep, exp, max, dot, normalize, pow, clamp, cameraPosition, positionWorld, texture, sin, fract, floor } = N;

export interface EnvPreset {
  name: string; sunAz: number; sunEl: number;       // degrees, azimuth clockwise from north
  sun: string; sunPower: number; skyTop: string; skyMid: string; skyLow: string; shade: string; bounce: string;
  haze: string; hazeSun: string; hazeDensity: number; valley: number; cloud: number; cloudTint: string; snowfall: number; exposure: number; wind: number; glow: number;
  /** 0 = the usual sky, 1 = the painted one: cloud towers, wisps, a star on the sun and deeper colours. */ painted?: number;
  /** Which cloud shapes fill the painted sky. */ skyline?: Skyline;
  /** How much of the thin drifting cloud lies over it (storms). */ veil?: number;
  /** Strength of the star on the sun. */ star?: number;
  /** Cinematic fog: thickness of the air, and of the mist on the ground. */ air?: number; mist?: number;
}
export const PRESETS: Record<string, EnvPreset> = {
  morning: { name: 'Bluebird morning', sunAz: 38, sunEl: 25, sun: '#fff0d2', sunPower: 1.12, skyTop: '#0a3a9e', skyMid: '#2b78dc', skyLow: '#a5d6f8', shade: '#5a83e0', bounce: '#a9c8f4', haze: '#97c5f2', hazeSun: '#ffe9c4', hazeDensity: 0.00016, valley: 0.5, cloud: 0.42, cloudTint: '#ffffff', snowfall: 0, exposure: 1, wind: 0.3, glow: 0.3, painted: 1, skyline: 'fair' },
  dawn: { name: 'First chair', sunAz: 58, sunEl: 14, sun: '#ffe8d0', sunPower: 1.12, skyTop: '#1c3c92', skyMid: '#6a83d6', skyLow: '#ffc79c', shade: '#5f7bd8', bounce: '#adbdf0', haze: '#aeb0e6', hazeSun: '#ffbf85', hazeDensity: 0.00016, valley: 0.9, cloud: 0.5, cloudTint: '#ffd9c0', snowfall: 0, exposure: 1, wind: 0.25, glow: 0.7, painted: 1, skyline: 'evening' },
  summer: { name: 'Painted sky', sunAz: 8, sunEl: 21, sun: '#fff2d6', sunPower: 1.15, skyTop: '#06308f', skyMid: '#1a62d2', skyLow: '#8ccdf6', shade: '#4a74e0', bounce: '#8fbcfb', haze: '#86bdf2', hazeSun: '#fff0cc', hazeDensity: 0.00012, valley: 0.4, cloud: 0.3, cloudTint: '#ffffff', snowfall: 0, exposure: 1, wind: 0.3, glow: 0.12, painted: 1, skyline: 'towers' },
  noon: { name: 'High sun', sunAz: 82, sunEl: 33, sun: '#fff6e2', sunPower: 1.12, skyTop: '#063a9c', skyMid: '#1f72da', skyLow: '#94d0f8', shade: '#4f7de2', bounce: '#a5c9f6', haze: '#8cc0f2', hazeSun: '#fff0d5', hazeDensity: 0.00013, valley: 0.35, cloud: 0.55, cloudTint: '#ffffff', snowfall: 0, exposure: 1, wind: 0.35, glow: 0.2, painted: 1, skyline: 'anvil' },
  summit: { name: 'Summit wind', sunAz: 35, sunEl: 20, sun: '#fff0d8', sunPower: 1.12, skyTop: '#072f86', skyMid: '#2a72cf', skyLow: '#bcdcf2', shade: '#5179dc', bounce: '#a6c6f4', haze: '#9dc2ee', hazeSun: '#ffe9c8', hazeDensity: 0.00017, valley: 0.8, cloud: 0.62, cloudTint: '#ffffff', snowfall: 0.3, exposure: 1, wind: 1, glow: 0.45, painted: 1, skyline: 'wave' },
  endless: { name: 'Endless', sunAz: 128, sunEl: 31, sun: '#fff3dc', sunPower: 1.12, skyTop: '#06348f', skyMid: '#1c69d4', skyLow: '#90cef6', shade: '#4c78e0', bounce: '#a5c9f6', haze: '#88bdf2', hazeSun: '#fff0d5', hazeDensity: 0.00013, valley: 0.35, cloud: 0.55, cloudTint: '#ffffff', snowfall: 0, exposure: 1, wind: 0.35, glow: 0.2, painted: 1, skyline: 'towers' },
  // Big Bear: drier, warmer air than the Sierra, and a big lake at the foot of the hill
  lake: { name: 'Lake morning', sunAz: 64, sunEl: 24, sun: '#fff0cf', sunPower: 1.12, skyTop: '#0642a4', skyMid: '#2280de', skyLow: '#aedff4', shade: '#5686e0', bounce: '#a9cdf5', haze: '#98c8f0', hazeSun: '#ffeac2', hazeDensity: 0.00012, valley: 0.6, cloud: 0.25, cloudTint: '#ffffff', snowfall: 0, exposure: 1, wind: 0.2, glow: 0.35, painted: 1, skyline: 'fair' },
  pines: { name: 'High pines', sunAz: 38, sunEl: 31, sun: '#fff4da', sunPower: 1.12, skyTop: '#0a48a2', skyMid: '#2c86da', skyLow: '#b2e0ee', shade: '#5a8ada', bounce: '#aecff0', haze: '#9accea', hazeSun: '#fff0cc', hazeDensity: 0.00014, valley: 0.45, cloud: 0.42, cloudTint: '#ffffff', snowfall: 0, exposure: 1, wind: 0.3, glow: 0.25, painted: 1, skyline: 'lean' },
  socal: { name: 'Southern sun', sunAz: -42, sunEl: 34, sun: '#ffedc0', sunPower: 1.14, skyTop: '#0b50b4', skyMid: '#3796e4', skyLow: '#d2ecea', shade: '#6294de', bounce: '#b8dcf0', haze: '#b0daee', hazeSun: '#ffe6ac', hazeDensity: 0.00012, valley: 0.4, cloud: 0.18, cloudTint: '#fffaf0', snowfall: 0, exposure: 1, wind: 0.15, glow: 0.4, painted: 1, skyline: 'puffs' },
  alpenglow: { name: 'Alpenglow', sunAz: 302, sunEl: 15, sun: '#ffd0b4', sunPower: 1.14, skyTop: '#28357e', skyMid: '#8371c4', skyLow: '#ffa585', shade: '#6a6cc6', bounce: '#bbaee0', haze: '#c79fd0', hazeSun: '#ff9f7a', hazeDensity: 0.00014, valley: 0.6, cloud: 0.5, cloudTint: '#ffc2b8', snowfall: 0, exposure: 1, wind: 0.2, glow: 0.85, painted: 1, skyline: 'evening' },
  wasatch: { name: 'Bluebird powder', sunAz: 118, sunEl: 27, sun: '#fff4dc', sunPower: 1.13, skyTop: '#05389c', skyMid: '#1f78e0', skyLow: '#aadcfa', shade: '#5585e6', bounce: '#b0d2f8', haze: '#9ccdf4', hazeSun: '#fff0cf', hazeDensity: 0.0001, valley: 0.5, cloud: 0.15, cloudTint: '#ffffff', snowfall: 0, exposure: 1, wind: 0.15, glow: 0.4, painted: 1, skyline: 'anvil' },
  powder: { name: 'Light snow', sunAz: 128, sunEl: 24, sun: '#fdf2e2', sunPower: 1.1, skyTop: '#2a62b4', skyMid: '#649fdc', skyLow: '#d2e6f4', shade: '#6b90da', bounce: '#b8cff0', haze: '#c3d8ec', hazeSun: '#fff2dc', hazeDensity: 0.00018, valley: 0.7, cloud: 0.6, cloudTint: '#ffffff', snowfall: 0.35, exposure: 1, wind: 0.15, glow: 0.5, painted: 1, skyline: 'towers', veil: 0.35, star: 0.5 },
  aspen: { name: 'Aspen gold', sunAz: 104, sunEl: 17, sun: '#ffe2b4', sunPower: 1.14, skyTop: '#13469e', skyMid: '#4c90de', skyLow: '#ffdaa8', shade: '#6a86da', bounce: '#b9c8f2', haze: '#b9c8ea', hazeSun: '#ffd193', hazeDensity: 0.00013, valley: 0.6, cloud: 0.3, cloudTint: '#fff1dc', snowfall: 0, exposure: 1, wind: 0.2, glow: 0.7, painted: 1, skyline: 'lean' },
  cold: { name: 'Cold snap', sunAz: 22, sunEl: 19, sun: '#f8f0e6', sunPower: 1.09, skyTop: '#1c437f', skyMid: '#4f7fbe', skyLow: '#c6d6e6', shade: '#5b7cc6', bounce: '#a7bfe2', haze: '#aec3de', hazeSun: '#f6e6cf', hazeDensity: 0.00024, valley: 0.7, cloud: 0.85, cloudTint: '#e4e8f0', snowfall: 0.55, exposure: 1, wind: 0.5, glow: 0.5, painted: 1, skyline: 'storm', veil: 0.5, star: 0.3 },
  spring: { name: 'Spring laps', sunAz: -48, sunEl: 27, sun: '#ffe9bd', sunPower: 1.14, skyTop: '#0c5ab4', skyMid: '#3aa0e4', skyLow: '#c8ecee', shade: '#6096de', bounce: '#b4dcf2', haze: '#a6d8f0', hazeSun: '#ffe7b0', hazeDensity: 0.00014, valley: 0.4, cloud: 0.3, cloudTint: '#fffaf0', snowfall: 0, exposure: 1, wind: 0.2, glow: 0.4, painted: 1, skyline: 'puffs' },
  golden: { name: 'Golden hour', sunAz: 306, sunEl: 13, sun: '#ffd9b0', sunPower: 1.14, skyTop: '#1d3c8e', skyMid: '#6f7fd2', skyLow: '#ffb673', shade: '#6173cf', bounce: '#b2b2e6', haze: '#c2a6d8', hazeSun: '#ffae66', hazeDensity: 0.00015, valley: 0.7, cloud: 0.6, cloudTint: '#ffcfae', snowfall: 0, exposure: 1, wind: 0.4, glow: 0.8, painted: 1, skyline: 'evening' },
  wind: { name: 'Wind buff', sunAz: 18, sunEl: 22, sun: '#fff1da', sunPower: 1.12, skyTop: '#0b3a8e', skyMid: '#3079d2', skyLow: '#bcdef6', shade: '#567ddb', bounce: '#abc6f2', haze: '#a4c6ee', hazeSun: '#fff0d6', hazeDensity: 0.0002, valley: 0.4, cloud: 0.7, cloudTint: '#ffffff', snowfall: 0.35, exposure: 1, wind: 1, glow: 0.4, painted: 1, skyline: 'wave' },
  storm: { name: 'Storm clearing', sunAz: 5, sunEl: 15, sun: '#fbeedd', sunPower: 1.17, skyTop: '#1b2c55', skyMid: '#4a6498', skyLow: '#c4c4d2', shade: '#6277b8', bounce: '#a3b2d8', haze: '#a7b6d2', hazeSun: '#eedcc4', hazeDensity: 0.00034, valley: 0.9, cloud: 1.15, cloudTint: '#b4b9cc', snowfall: 1, exposure: 1.05, wind: 0.8, glow: 0.8, painted: 1, skyline: 'storm', veil: 0.85, star: 0.25 },
};

const col = (c: string) => uniform(new THREE.Color(c));
/** Shared lighting state. Every material reads these, so one preset change relights the whole world. */
export const env = {
  sunDir: uniform(new THREE.Vector3(0.4, 0.5, -0.6).normalize()),
  sun: col('#ffffff'), sunPower: uniform(1), skyTop: col('#1c57b8'), skyMid: col('#4c96e2'), skyLow: col('#bfe2f7'), shade: col('#6f93dc'), bounce: col('#a9c8f4'),
  haze: col('#a9cdf0'), hazeSun: col('#ffe9c4'), hazeDensity: uniform(0.0001), valley: uniform(0.5), cloud: uniform(0.4), painted: uniform(0), veil: uniform(1), star: uniform(0), /** Cinematic fog: how thick overall, and how much lies on the ground. */ air: uniform(1), mist: uniform(0.3), cloudTint: col('#ffffff'),
  time: uniform(0), wind: uniform(0.3), glow: uniform(0.5), rider: uniform(new THREE.Vector3()), snowfall: uniform(0),
  /** Height the valley haze thickens below. The rest keep patterns still when the endless mountain moves its origin: ripple phase, offset of the broad noise, metres for the clouds. */
  valleyY: uniform(250), ripple: uniform(0), broad: uniform(new THREE.Vector2()), sky: uniform(new THREE.Vector2()),
};
export let preset: EnvPreset = PRESETS.morning;
export function applyPreset(p: EnvPreset) {
  preset = p; const az = p.sunAz * Math.PI / 180, el = p.sunEl * Math.PI / 180;
  env.sunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  for (const k of ['sun', 'skyTop', 'skyMid', 'skyLow', 'shade', 'bounce', 'haze', 'hazeSun', 'cloudTint'] as const) env[k].value.set(p[k]);
  env.sunPower.value = p.sunPower; env.hazeDensity.value = p.hazeDensity; env.valley.value = p.valley; env.cloud.value = p.cloud; env.painted.value = p.painted ?? 0; env.veil.value = p.veil ?? 1 - (p.painted ?? 0); env.star.value = p.star ?? p.painted ?? 0; env.air.value = p.air ?? 1; env.mist.value = p.mist ?? 0.25; env.wind.value = p.wind; env.glow.value = p.glow; env.snowfall.value = p.snowfall;
}

/** Tiling noise: R,G = smooth value noise (two seeds), B = fbm, A = white noise. */
export function makeNoise(size = 512): THREE.DataTexture {
  let seed = 1337; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const layer = (cells: number) => { const g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = rnd(); return (x: number, y: number) => { const u = x / size * cells, v = y / size * cells, i = Math.floor(u), j = Math.floor(v); let f = u - i, h = v - j; f = f * f * f * (f * (f * 6 - 15) + 10); h = h * h * h * (h * (h * 6 - 15) + 10); const a = i % cells, b = (i + 1) % cells, c = (j % cells) * cells, d = ((j + 1) % cells) * cells; return (g[c + a] * (1 - f) + g[c + b] * f) * (1 - h) + (g[d + a] * (1 - f) + g[d + b] * f) * h; }; };
  const l1 = layer(16), l2 = layer(16), oct = [8, 16, 32, 64, 128].map(layer), d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0, a = 0.5, t = 0; for (const o of oct) { s += o(x, y) * a; t += a; a *= 0.52; }
    const k = (y * size + x) * 4; d[k] = l1(x, y) * 255; d[k + 1] = l2(x, y) * 255; d[k + 2] = s / t * 255; d[k + 3] = rnd() * 255;
  }
  const tx = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearMipmapLinearFilter; tx.generateMipmaps = true; tx.anisotropy = 8; tx.needsUpdate = true;
  return tx;
}
export const noiseTex = makeNoise();
export const noise = (uv: any) => texture(noiseTex, uv);

/** Sky colour for a view direction, without sun disc or clouds. */
export const skyColor = (dir: any) => {
  const h = clamp(dir.y, 0, 1), base = mix(env.skyLow, env.skyMid, smoothstep(0, 0.2, h)), c = mix(base, env.skyTop, smoothstep(0.12, 0.75, h));
  const s = max(dot(dir, env.sunDir), 0); return c.add(env.hazeSun.mul(pow(s, 7).mul(0.32).add(pow(s, 48).mul(0.5)).mul(env.glow)));
};
/** Aerial perspective: distance haze, thicker in the valleys, glowing towards the sun. */
export const haze = (c: any, wp: any = positionWorld) => {
  const v = wp.sub(cameraPosition), d = v.length(), dir = v.div(max(d, 0.001));
  const low = exp(max(wp.y.sub(env.valleyY), 0).mul(-0.0035)).mul(env.valley).mul(1.6).add(0.55);
  const a = float(1).sub(exp(d.mul(env.hazeDensity).mul(low).negate())), s = pow(max(dot(dir, env.sunDir), 0), 5);
  const hz = mix(mix(env.haze, env.skyLow, 0.35), env.hazeSun, s.mul(0.75).mul(env.glow.mul(0.6).add(0.3)));
  return mix(c, hz, clamp(a, 0, 0.94));
};
/** Cel ramp: three soft-edged tones. Returns 0..1. */
export const ramp = (l: any, soft: any = 0.05) => { const s = float(soft); return smoothstep(float(0.02).sub(s), float(0.02).add(s), l).mul(0.55).add(smoothstep(float(0.42).sub(s), float(0.42).add(s), l).mul(0.45)); };
/** Standard anime surface used by props, trees and the rider. */
export const cel = (albedo: any, n: any, vis: any = 1, rim: any = 0.35, soft: any = 0.04) => {
  const l = dot(n, env.sunDir), t = ramp(l, soft).mul(vis), up = n.y.mul(0.5).add(0.5);
  const amb0 = mix(env.shade.mul(0.62), env.bounce.mul(0.85), up), amb = mix(amb0, vec3(dot(amb0, vec3(0.3, 0.5, 0.2))), 0.48).mul(1.12), light = amb.add(env.sun.mul(env.sunPower).mul(t).mul(0.92));
  const view = normalize(cameraPosition.sub(positionWorld)), fr = pow(float(1).sub(max(dot(n, view), 0)), 3.2);
  return albedo.mul(light).add(mix(env.skyLow, env.sun, vis).mul(smoothstep(0.35, 0.6, fr)).mul(rim).mul(l.mul(0.5).add(0.5)));
};
export { vec3, vec4, sin, fract, floor };
