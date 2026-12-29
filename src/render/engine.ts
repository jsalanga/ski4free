import * as THREE from 'three/webgpu';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import type { QualityTier } from '../core/types';
import { env, noise } from './env';
import { Cinema } from './cinema';
import { Grooves } from './grooves';
import { LOOK, STILL } from './real';
import { N } from './tsl';
const { pass, uniform, screenUV, vec2, vec3, vec4, float, mix, smoothstep, max, exp, dot, length, atan, clamp, pow, Fn, shadow, step } = N;

export interface QualityCfg { pixelRatio: number; samples: number; shadowSize: number; shadowRange: number; trees: [number, number, number]; particles: number; flakes: number; trackLen: number; shafts: number; bloom: boolean; lod: number; minScale: number }
export const QUALITY: Record<QualityTier, QualityCfg> = {
  cinematic: { pixelRatio: 1.5, samples: 4, shadowSize: 4096, shadowRange: 85, trees: [170, 650, 3000], particles: 9000, flakes: 3200, trackLen: 2800, shafts: 22, bloom: true, lod: 3.2, minScale: 0.66 },
  ultra: { pixelRatio: 1.5, samples: 4, shadowSize: 3072, shadowRange: 85, trees: [170, 650, 3000], particles: 3600, flakes: 3200, trackLen: 2800, shafts: 22, bloom: true, lod: 2.7, minScale: 0.75 },
  medium: { pixelRatio: 1.25, samples: 4, shadowSize: 2048, shadowRange: 70, trees: [45, 220, 1500], particles: 1300, flakes: 1200, trackLen: 1500, shafts: 12, bloom: true, lod: 2.1, minScale: 0.6 },
  mobile: { pixelRatio: 1.75, samples: 4, shadowSize: 1024, shadowRange: 45, trees: [20, 120, 850], particles: 500, flakes: 400, trackLen: 700, shafts: 0, bloom: true, lod: 1.6, minScale: 0.5 },
};
export class Engine {
  renderer!: THREE.WebGPURenderer; scene = new THREE.Scene(); private pipe!: any; private scenePass: any; cinema: Cinema | null = null; sunLight = new THREE.DirectionalLight('#fff', 1); shadowNode: any; cfg: QualityCfg; scale = 1; backend = '';
  private sunUV = uniform(new THREE.Vector2(0.5, 0.5)); private sunVis = uniform(0); private sunOn = uniform(0); speed = uniform(0); fade = uniform(1); private aspect = uniform(1); private slow = 0; private fast = 0; private ema = 1 / 60; private before = 0; private hold = 0; onLost: () => void = () => {}; /** Cinematic stayed slow even with the smallest picture. */ onSlow: () => void = () => {}; private crawl = 0; dynamic = true; private v = new THREE.Vector3();
  constructor(readonly canvas: HTMLCanvasElement, readonly tier: QualityTier, readonly forceWebGL: boolean) { this.cfg = { ...QUALITY[tier] }; LOOK.real = tier === 'cinematic' && !forceWebGL; LOOK.small = tier === 'mobile'; }
  async init(cam: THREE.PerspectiveCamera) {
    this.renderer = new THREE.WebGPURenderer({ canvas: this.canvas, antialias: false, forceWebGL: this.forceWebGL, ...(LOOK.real && !/Win/.test(navigator.platform) ? { powerPreference: 'high-performance' } : {}) } as any); await this.renderer.init(); (this.renderer as any).onDeviceLost = (i: unknown) => { console.error('Graphics device lost', i); this.onLost(); }; this.backend = (this.renderer.backend as any).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'; if (this.backend !== 'WebGPU') LOOK.real = false;
    if (LOOK.real) Grooves.now = new Grooves(this.renderer); this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.NoToneMapping;
    const s = this.sunLight, R = this.cfg.shadowRange, c = s.shadow.camera; s.castShadow = true; s.shadow.mapSize.set(this.cfg.shadowSize, this.cfg.shadowSize); c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 420; s.shadow.bias = -0.0006; s.shadow.normalBias = LOOK.real ? 0.09 : 0.03; if (LOOK.real) { /* nine still samples in place of five that turn from pixel to pixel: those left dots in every soft edge */
      const t = 1.15 / this.cfg.shadowSize; (s.shadow as any).filterNode = Fn(({ depthTexture, shadowCoord }: any) => { let a: any = float(0); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) a = a.add((N.texture(depthTexture, shadowCoord.xy.add(vec2(i * t, j * t))) as any).compare(shadowCoord.z).mul((2 - Math.abs(i)) * (2 - Math.abs(j)) / 16)); return a; }); } this.scene.add(s, s.target); this.shadowNode = (shadow as any)(s);
    this.pipe = new (THREE as any).RenderPipeline(this.renderer); this.setCamera(cam); this.resize();
  }
  setCamera(cam: THREE.PerspectiveCamera) {
    if (LOOK.real) this.cinema ??= new Cinema(this.renderer, { aoSteps: 12, fogSteps: 20, contactSteps: 10 }); else this.scenePass = pass(this.scene, cam, { samples: this.cfg.samples }); const cine = this.cinema, src = cine ? N.texture(cine.out.texture) : this.scenePass.getTextureNode('output'), taps = cine ? 0 : this.cfg.shafts;
    let col: any = src.rgb; const raw = src.rgb; if (this.cfg.bloom) { const b = cine ? bloom(src, 0.16, 0.6, 1.5) : bloom(src, 0.32, 0.55, 1.02); col = col.add(b.rgb); }
    if (taps) { const rays = Fn(() => { const d = this.sunUV.sub(screenUV).mul(0.85 / taps), j = noise(screenUV.mul(vec2(this.aspect, 1)).mul(3.7)).w; let acc: any = float(0); for (let i = 0; i < taps; i++) acc = acc.add(float(1).sub(src.sample(clamp(screenUV.add(d.mul(float(i).add(j))), 0.001, 0.999)).a).mul(Math.pow(0.93, i))); const dist = length(this.sunUV.sub(screenUV).mul(vec2(this.aspect, 1))); return acc.div(taps * 0.62).mul(smoothstep(1.15, 0.05, dist)); })(); col = col.add(env.hazeSun.mul(rays).mul(this.sunVis).mul(env.glow.mul(0.16).add(0.07)).mul(float(1).sub(env.painted.mul(0.55)))); }
    // Painted skies: a long-armed star on the sun and a faint chain of lens ghosts, hidden when something covers the sun
    const star = Fn(() => { const q = screenUV.sub(this.sunUV).mul(vec2(this.aspect, 1)), r = length(q), an = atan(q.y, q.x), arm = (n: number, o: number, k: number) => pow(max(N.cos(an.mul(n / 2).add(o)).abs(), 0.0001), k); let open: any = float(0); for (const [x, y] of [[0, 0], [0.006, 0.004], [-0.006, 0.005], [0.002, -0.008]]) { const at = clamp(this.sunUV.add(vec2(x, y)), 0.001, 0.999); open = open.add((cine ? cine.sky(at) : float(1).sub(src.sample(at).a)).mul(0.25)); }
      const rays = arm(6, 0.35, 220).mul(exp(r.mul(-7))).add(arm(8, 1.1, 420).mul(exp(r.mul(-11))).mul(0.7)).mul(1.1), core = exp(r.mul(-48)).mul(1.1).add(exp(r.mul(-9)).mul(0.13)); let gh: any = vec3(0);
      for (const [k, s, cr, cg, cb] of [[0.55, 0.028, 0.5, 0.8, 1], [0.8, 0.014, 1, 0.55, 0.75], [1.25, 0.05, 0.45, 0.65, 1], [1.5, 0.02, 0.7, 1, 0.75]]) { const p = mix(this.sunUV, vec2(1).sub(this.sunUV), k), w = length(screenUV.sub(p).mul(vec2(this.aspect, 1))); gh = gh.add(vec3(cr, cg, cb).mul(smoothstep(s, s * 0.8, w).mul(smoothstep(0, s, w).mul(0.7).add(0.3))).mul(0.085)); }
      return env.hazeSun.mul(rays.add(core)).add(gh).mul(cine ? 0.8 : 1).mul(open).mul(this.sunOn).mul(env.star); })(); col = col.add(star);
    const crisp = (c: any) => { if (!cine) return c; const s = 1, t = (x: number, y: number) => src.sample(screenUV.add(vec2(x, y).mul(s).div(N.screenSize))).rgb.min(3); const a = t(0, -1), b = t(-1, 0), d = t(1, 0), e = t(0, 1), lo = a.min(b).min(d).min(e).min(c), hi = a.max(b).max(d).max(e).max(c); return c.add(c.min(3).mul(4).sub(a).sub(b).sub(d).sub(e).mul(0.22)).clamp(lo, hi); };
    const g = Fn(() => {
      let c: any = max(col, 0).toVar(); if (cine) return vec4(this.film(max(c.add(crisp(raw)).sub(raw), 0)), 1); const a = 0.62; c = mix(c, float(a).add(float(1 - a).mul(float(1).sub(exp(c.sub(a).div(1 - a).negate().mul(1.02))))), step(a, c));
      const l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, env.painted.mul(0.12).add(1.13)); c = mix(c, c.mul(c).mul(float(3).sub(c.mul(2))), 0.2); c = c.mul(mix(vec3(0.965, 0.985, 1.06), vec3(1.005, 1, 1), smoothstep(0.1, 0.7, l)));
      const q = screenUV.sub(0.5).mul(vec2(this.aspect, 1)), r = length(q), ang = atan(q.y, q.x), streak = noise(vec2(ang.mul(3.1), env.time.mul(1.9).add(r.mul(0.25)))).x.mul(0.5).add(noise(vec2(ang.mul(9.3), env.time.mul(2.7))).y.mul(0.5)); c = c.add(vec3(0.95, 0.98, 1).mul(smoothstep(0.66, 0.76, streak)).mul(smoothstep(0.62, 1.15, r)).mul(this.speed).mul(0.3));
      c = c.mul(float(1).sub(smoothstep(0.55, 1.25, r).mul(0.3))); return vec4(mix(vec3(0.012, 0.03, 0.09), c, this.fade), 1);
    })(); this.pipe.outputNode = g; this.pipe.needsUpdate = true;
  }
  /** The Cinematic grade: exposed for snow, with a film-like shoulder that keeps bright detail, and gentle blue shadows. */
  private film(c0: any) {
    const c = c0.mul(0.95).toVar(), l0 = dot(c, vec3(0.2126, 0.7152, 0.0722)).toVar(), a = 0.64, peak = max(max(c.r, c.g), c.b).toVar(), roll = mix(peak, float(a).add(float(1 - a).mul(float(1).sub(exp(peak.sub(a).div(1 - a).negate())))), step(a, peak)); c.mulAssign(roll.div(max(peak, 0.0001))); c.assign(mix(c, vec3(roll), smoothstep(1.2, 5, peak).mul(0.8)));
    const l = dot(c, vec3(0.2126, 0.7152, 0.0722)).toVar(); void l0; c.assign(mix(vec3(l), c, 1.26)); c.assign(mix(c, c.mul(c).mul(float(3).sub(c.mul(2))), 0.24)); c.mulAssign(mix(vec3(0.95, 0.985, 1.07), vec3(1.012, 1, 0.985), smoothstep(0.08, 0.7, l)));
    const q = screenUV.sub(0.5).mul(vec2(this.aspect, 1)), r = length(q), ang = atan(q.y, q.x), streak = noise(vec2(ang.mul(3.1), env.time.mul(1.9).add(r.mul(0.25)))).x.mul(0.5).add(noise(vec2(ang.mul(9.3), env.time.mul(2.7))).y.mul(0.5)); c.addAssign(vec3(0.95, 0.98, 1).mul(smoothstep(0.66, 0.76, streak)).mul(smoothstep(0.62, 1.15, r)).mul(this.speed).mul(0.16));
    c.mulAssign(float(1).sub(smoothstep(0.5, 1.25, r).mul(0.34))); return mix(vec3(0.012, 0.03, 0.09), c, this.fade);
  }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.cfg.pixelRatio) * this.scale); this.renderer.setSize(w, h, false); const b = this.renderer.getDrawingBufferSize(new THREE.Vector2()); this.cinema?.resize(b.x, b.y); this.aspect.value = w / h; }
  /** Keeps the shadow map centred on the rider and snapped to texels so shadows don't shimmer. */
  focus(p: THREE.Vector3) { const s = this.sunLight, d = env.sunDir.value as THREE.Vector3, t = this.cfg.shadowRange * 2 / this.cfg.shadowSize * 4, v = this.v.copy(p); v.x = Math.round(v.x / t) * t; v.y = Math.round(v.y / t) * t; v.z = Math.round(v.z / t) * t; s.target.position.copy(v); s.position.copy(v).addScaledVector(d, 210); s.updateMatrixWorld(); s.target.updateMatrixWorld(); }
  render(cam: THREE.PerspectiveCamera, dt: number) {
    const v = this.v.copy(env.sunDir.value as THREE.Vector3).multiplyScalar(1000).add(cam.position).project(cam), f = new THREE.Vector3(); cam.getWorldDirection(f); const facing = f.dot(env.sunDir.value as THREE.Vector3); this.sunUV.value.set(v.x * 0.5 + 0.5, 0.5 - v.y * 0.5); { const u = this.sunUV.value, off = Math.max(-u.x, u.x - 1, -u.y, u.y - 1, 0); this.sunOn.value = facing > 0 ? Math.max(0, 1 - off * 25) : 0; } this.sunVis.value = Math.max(0, Math.min(1, (facing - 0.25) * 2.2));
    if (Grooves.now) { const p = env.rider.value as THREE.Vector3; Grooves.now.update(p.x, p.z); } this.cinema?.render(this.scene, cam); this.pipe.render(); if (this.dynamic) this.adapt(dt);
  }
  /** Frames the view has stood still in photo mode: the picture keeps improving. */ get still() { return STILL; }
  private adapt(dt: number) { if (STILL.value) return; if (dt > 0.2) return; if (LOOK.real && this.crawl >= 0) { this.crawl = this.ema > 1 / 42 && (this.hold > 0 || this.scale <= this.cfg.minScale + 0.01) ? this.crawl + dt : Math.max(0, this.crawl - dt); if (this.crawl > 10) { this.crawl = -1; this.onSlow(); } } this.ema += (dt - this.ema) * 0.05; if (this.ema > 1 / 52) { this.slow += dt; this.fast = 0; } else if (this.ema < 1 / 58.5) { this.fast += dt; this.slow = 0; } else this.slow = this.fast = 0; this.hold = Math.max(0, this.hold - dt);
    // A drop that didn't help means the display or CPU sets the pace, so give the pixels back
    if (this.slow > 1.2 && this.before && this.ema > this.before * 0.94) { this.scale = Math.min(1, this.scale + 0.1); this.before = 0; this.hold = 45; this.slow = 0; this.resize(); }
    else if (this.slow > 1.2 && !this.hold && this.scale > this.cfg.minScale) { this.before = this.ema; this.scale = Math.max(this.cfg.minScale, this.scale - 0.1); this.slow = 0; this.resize(); } else if (this.ema < 1 / 58.5) this.before = 0; if (this.fast > 12 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.05); this.fast = 0; this.resize(); } }
}
void pow;
