// The Cinematic picture: one frame drawn plainly, then given bounced light, contact shadows, lit fog and edges built up over several frames.
import * as THREE from 'three/webgpu';
import { env, noise } from './env';
import { SHADE, skyLight, sunLight, STILL, TICK } from './real';
import { N } from './tsl';
const { uniform, screenUV, screenCoordinate, vec2, vec3, vec4, float, mat4, mix, smoothstep, max, min, exp, dot, length, clamp, pow, Fn, If, Loop, texture, normalize, cross, abs, fract, floor, sin, cos, step, select, Break } = N;
void mat4;

/** Extra alpha a rider's pixels carry, so the picture before can be looked up where the rider was. */
export const RIDER_MARK = 8;
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export interface CinemaCfg { aoSteps: number; fogSteps: number; contactSteps: number }
export class Cinema {
  private scene!: THREE.RenderTarget; private light: THREE.RenderTarget; private fog: THREE.RenderTarget; private lit: THREE.RenderTarget; private hist: THREE.RenderTarget; readonly out: THREE.RenderTarget; private quads: Record<string, THREE.QuadMesh> = {};
  private iVP = uniform(new THREE.Matrix4()); private VP = uniform(new THREE.Matrix4()); private pVP = uniform(new THREE.Matrix4()); private cam = uniform(new THREE.Vector3()); private frame = uniform(0); private size = uniform(new THREE.Vector2(1, 1)); private step3 = uniform(new THREE.Vector3()); private keep = uniform(0); private focal = uniform(1); private jit = uniform(new THREE.Vector2());
  private n = 0; private last = new THREE.Vector3(); private lastCam = new THREE.Vector3(); private m = new THREE.Matrix4(); private pj = new THREE.Matrix4(); private cut = true;
  /** Passes to leave out, for measuring what each costs. */ skip = new Set<string>();
  on = { light: uniform(1), contact: uniform(1), fog: uniform(1) };
  constructor(readonly r: THREE.WebGPURenderer, readonly cfg: CinemaCfg) {
    const rt = (o: any = {}) => { const t = new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o }); t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter; t.texture.generateMipmaps = false; return t; };
    const depth = new THREE.DepthTexture(4, 4, THREE.FloatType); this.scene = rt({ depthBuffer: true, depthTexture: depth }); this.light = rt(); this.fog = rt(); this.lit = rt(); this.hist = rt(); this.out = rt();
    const q = (name: string, node: any) => { const m = new THREE.NodeMaterial(); m.fragmentNode = node; m.depthTest = m.depthWrite = false; m.blending = THREE.NoBlending; this.quads[name] = new THREE.QuadMesh(m); };
    q('light', this.lightNode()); q('fog', this.fogNode()); q('mixed', this.mixNode()); q('settle', this.settleNode()); q('copy', Fn(() => { const o = texture(this.out.texture, screenUV), z = this.depthAt(screenUV).toVar(), mark = o.a.toVar(), px = vec2(1).div(this.size); for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]) { const u = screenUV.add(px.mul(vec2(x, y))), q = this.depthAt(u); If(q.lessThan(z), () => { z.assign(q); mark.assign(texture(this.out.texture, u).a); }); } /* edges count as the thing in front: its colour is blended into them */ const far = this.rVP.mul(vec4(this.rel(screenUV, min(z, 0.999999)), 1)).w.min(60000); return vec4(o.rgb, far.mul(select(mark.greaterThan(RIDER_MARK - 1), float(-1), float(1)))); })()); /* kept with each frame: how far away things were, negative on the rider */
  }
  private depthAt(uv: any) { return texture(this.scene.depthTexture!, uv).x; }
  /** The same measured from the camera: world positions run to thousands of metres, too coarse on a graphics card to compare points millimetres apart. */
  private rVP = uniform(new THREE.Matrix4()); private irVP = uniform(new THREE.Matrix4()); private before = new THREE.Matrix4(); private tmp = new THREE.Matrix4();
  private rel(uv: any, z: any) { const h = this.irVP.mul(vec4(uv.x.mul(2).sub(1), uv.y.mul(-2).add(1), z, 1)); return h.xyz.div(h.w); }
  private world(uv: any, z: any) { const h = this.iVP.mul(vec4(uv.x.mul(2).sub(1), uv.y.mul(-2).add(1), z, 1)); return h.xyz.div(h.w); }
  /** Noise that a few frames average away. */
  private grain(k: number) { return fract(fract(dot(floor(screenCoordinate.xy).add(this.frame.mul(5.588238)), vec2(0.06711056, 0.00583715))).mul(52.9829189).add(k * 0.618)); }
  /** Bounced colour from what is near on screen (rgb) and how closed-in the spot is (a). Half size. */
  private lightNode() {
    return Fn(() => {
      // Places are read at the middle of a full-size pixel and measured from the camera: anything less exact draws fine lines on slopes seen edge-on
      const exact = (u: any, k = 0) => floor(u.mul(this.size).add(k)).add(0.5).div(this.size), uv = exact(screenUV, 0.25).toVar(), z = this.depthAt(uv), res = vec4(0, 0, 0, 1).toVar();
      If(z.lessThan(0.999999), () => {
        const px = vec2(1).div(this.size), P = this.rel(uv, z).toVar(), D = length(P).toVar();
        const at = (x: number, y: number) => { const u = uv.add(px.mul(vec2(x, y))); return this.rel(u, this.depthAt(u)); };
        const l = P.sub(at(-2, 0)).toVar(), r = at(2, 0).sub(P).toVar(), u = P.sub(at(0, -2)).toVar(), d = at(0, 2).sub(P).toVar(), dx = select(dot(l, l).lessThan(dot(r, r)), l, r), dy = select(dot(u, u).lessThan(dot(d, d)), u, d), n = normalize(cross(dy, dx)).toVar();
        const R = clamp(D.mul(0.045), 0.7, 9).toVar(), rad = min(R.div(D).mul(this.focal), 0.16).toVar(), a0 = this.grain(1).mul(6.2832), j = this.grain(2), occ = float(0).toVar(), col = vec3(0).toVar(), S = this.cfg.aoSteps;
        Loop(S, ({ i }: any) => {
          const t = float(i).add(j).div(S), a = a0.add(float(i).mul(2.39996)), q = exact(uv.add(vec2(cos(a).mul(this.size.y.div(this.size.x)), sin(a)).mul(rad).mul(t.mul(t).add(0.02)))).toVar();
          const Q = this.rel(q, this.depthAt(q)), w = Q.sub(P).toVar(), dd = max(length(w), 0.0001), c = max(dot(n, w).div(dd).sub(0.07), 0), f = smoothstep(R.mul(1.6), R.mul(0.15), dd);
          occ.addAssign(c.mul(f)); col.addAssign(min(texture(this.scene.texture, q).rgb, vec3(1.4)).mul(c).mul(f));
        });
        res.assign(vec4(col.mul(2.4 / S), clamp(float(1).sub(occ.mul(2.6 / S)), 0, 1)));
      });
      return res;
    })();
  }
  /** Fog the sun shines through: mist lying on the ground and in the valleys, cut by the shadows of ridges and trees. Half size. rgb light, a how much shows through. */
  private fogNode() {
    return Fn(() => {
      const z = this.depthAt(screenUV), far = this.world(screenUV, max(min(z, 0.999999), 0)), ray = far.sub(this.cam), D = length(ray), dir = ray.div(D).toVar(), S = this.cfg.fogSteps, end = min(D, 1500).toVar();
      const g = dot(dir, env.sunDir), hg = (k: number) => float((1 - k * k) / 4).div(pow(max(float(1 + k * k).sub(g.mul(2 * k)), 0.001), 1.5)), phase = hg(0.76).mul(0.62).add(hg(0.2).mul(0.4)), sun = mix(sunLight(), vec3(dot(sunLight(), vec3(0.2126, 0.7152, 0.0722))), 0.45).mul(mix(vec3(1), env.hazeSun, 0.3)).mul(phase).mul(0.5).toVar(), sky = mix(skyLight(vec3(0, 1, 0)), env.haze, 0.75).mul(0.66).toVar();
      const j = this.grain(3), T = float(1).toVar(), L = vec3(0).toVar(), t0 = float(0).toVar();
      Loop(S, ({ i }: any) => {
        const f = float(i).add(j).div(S), t1 = f.mul(f).mul(end), dt = float(i).add(1).div(S).mul(float(i).add(1).div(S)).sub(float(i).div(S).mul(float(i).div(S))).mul(end), p = this.cam.add(dir.mul(t1)).toVar(); void t0;
        // Nothing is known past the edge of the detailed map: plain sunlit air there
        const s = SHADE.at(p.xz).toVar(), out = smoothstep(1750, 2000, max(abs(p.x), abs(p.z))).toVar(), up = p.y.sub(s.x).add(out.mul(400)), n = noise(p.xz.mul(0.0031).add(vec2(env.time.mul(env.wind.mul(0.004).add(0.0012)), p.y.mul(0.0042)))).z, n2 = noise(p.xz.mul(0.017).add(vec2(env.time.mul(env.wind.mul(0.02).add(0.004)), p.y.mul(0.02)))).z;
        const wisp = smoothstep(0.4, 0.68, n.mul(0.72).add(n2.mul(0.28))), low = exp(max(p.y.sub(env.valleyY), 0).mul(-0.006)), ground = exp(max(up, 0).div(-14)), den = env.air.mul(float(0.00008).add(low.mul(env.valley.mul(0.8).add(0.2)).mul(0.0008).mul(wisp.mul(1.1).add(0.25))).add(ground.mul(env.mist).mul(0.0052).mul(wisp.add(0.1)))).toVar();
        // Lit only above the shadow that the ridge or the trees throw
        // Single trees only matter close by: far off, their thin shadows would show as streaks
        const wide = t1.mul(0.03).add(3), vis = smoothstep(wide.negate().mul(0.5), wide, p.y.sub(s.y)).mul(mix(smoothstep(-4, 5, p.y.sub(s.z)).mul(0.7).add(0.3), 0.85, smoothstep(40, 170, t1))).max(out), a = float(1).sub(exp(den.mul(dt).negate()));
        L.addAssign(sun.mul(vis).add(sky).mul(a).mul(T)); T.mulAssign(float(1).sub(a));
      });
      return vec4(L, T);
    })();
  }
  /** Half-size passes brought up without bleeding over edges. */
  private up(tex: THREE.Texture, uv: any, z: any) {
    const half = this.size.mul(0.5), c = uv.mul(half).sub(0.5), b = floor(c), f = c.sub(b), lin = (q: any) => float(1).div(float(1).sub(q).mul(3000).add(0.001)), z0 = lin(z); let s: any = vec4(0), w: any = float(0.0001);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const u = b.add(vec2(x + 0.5, y + 0.5)).div(half), wx = x ? f.x : float(1).sub(f.x), wy = y ? f.y : float(1).sub(f.y), k = wx.mul(wy).add(0.02).mul(exp(abs(lin(this.depthAt(u)).div(z0).sub(1)).mul(-24))); s = s.add(texture(tex, u).mul(k)); w = w.add(k); }
    return s.div(w);
  }
  private mixNode() {
    return Fn(() => {
      const uv = screenUV, z = this.depthAt(uv).toVar(), src = texture(this.scene.texture, uv).toVar(), c = src.rgb.toVar(), fogged = this.up(this.fog.texture, uv, z).toVar();
      If(z.lessThan(0.999999), () => {
        const P = this.world(uv, z).toVar(), D = length(P.sub(this.cam)).toVar(), li = this.up(this.light.texture, uv, z), l = dot(c, vec3(0.2126, 0.7152, 0.0722)), dark = smoothstep(0.85, 0.2, l);
        // Contact shadows: a short ray towards the sun, for skis, poles, trunks and posts
        const S = this.cfg.contactSteps, reach = clamp(D.mul(0.05), 0.35, 5), hit = float(0).toVar(), j = this.grain(4);
        // Snow turned away from the sun is dark already: a ray from there only runs into the slope itself
        const e = vec2(2).div(this.size), sx = select(uv.x.lessThan(0.5), float(1), float(-1)), sy = select(uv.y.lessThan(0.5), float(1), float(-1)), uX = uv.add(vec2(e.x.mul(sx), 0)), uY = uv.add(vec2(0, e.y.mul(sy))), R = this.rel(uv, z).toVar(), nr = cross(this.rel(uX, this.depthAt(uX)).sub(R), this.rel(uY, this.depthAt(uY)).sub(R)).toVar(), face = normalize(nr.mul(select(dot(nr, R).greaterThan(0), float(-1), float(1))).add(vec3(0, 1e-9, 0))), sunny = smoothstep(0.02, 0.2, dot(face, env.sunDir)).toVar();
        // On snow seen nearly edge-on, one point of the picture spans metres: a ray must dive that much deeper to count, or slopes shade themselves in dots
        const least = D.mul(0.002).div(max(dot(face, R).div(D).negate(), 0.03).mul(3).min(1)).add(0.018).toVar();
        If(D.lessThan(160).and(sunny.greaterThan(0.01)), () => { Loop(S, ({ i }: any) => {
          const t = float(i).add(j).div(S), Q = R.add(env.sunDir.mul(reach.mul(t).add(D.mul(0.0012)))), h = this.rVP.mul(vec4(Q, 1)), s = h.xyz.div(h.w), u = vec2(s.x.mul(0.5).add(0.5), s.y.mul(-0.5).add(0.5)), W = this.rel(u, this.depthAt(u)), gap = length(Q).sub(length(W));
          If(gap.greaterThan(least).and(gap.lessThan(reach.mul(0.32).add(0.05))), () => { hit.assign(mix(pow(float(1).sub(t), 1.6), float(1).sub(t.mul(0.55)), smoothstep(10, 30, D))); Break(); });
        }); });
        const shade = hit.mul(sunny).mul(this.on.contact).mul(smoothstep(160, 90, D)).mul(smoothstep(0.12, 0.5, l)); c.assign(mix(c, c.mul(mix(vec3(0.42, 0.5, 0.68), vec3(1), 0)), shade));
        // Further away the depth picture is too coarse to shade nooks, and shows as streaks
        const close = smoothstep(380, 130, D).toVar(); const ao = mix(float(1), li.a, close.mul(this.on.light).mul(dark.mul(0.5).add(0.42))); c.mulAssign(mix(vec3(ao), pow(vec3(ao), vec3(1.12, 1.03, 0.9)), 0.8)); c.addAssign(li.rgb.mul(mix(vec3(0.5), clamp(c.div(max(l, 0.04)), 0, 1.6).mul(0.5), 0.6)).mul(dark.mul(0.35).add(0.1)).mul(this.on.light).mul(close));
      });
      const open = step(0.999999, z); c.assign(mix(c, c.mul(fogged.a).add(fogged.rgb), this.on.fog.mul(mix(float(1), env.painted.mul(-0.85).add(1), open)))); // the painted sky already has its own haze
      return vec4(c, src.a);
    })();
  }
  /** Builds each frame on the ones before: many slightly shifted pictures make one with smooth edges. */
  private settleNode() {
    return Fn(() => {
      const uv = screenUV, px = vec2(1).div(this.size), T = this.lit.texture, tone = (c: any) => c.div(max(max(c.r, c.g), max(c.b, 0)).add(1)), back = (c: any) => c.div(max(float(1).sub(max(max(c.r, c.g), c.b)), 0.004)), Y = (c: any) => vec3(c.r.mul(0.25).add(c.g.mul(0.5)).add(c.b.mul(0.25)), c.r.sub(c.b).mul(0.5), c.g.mul(0.5).sub(c.r.mul(0.25)).sub(c.b.mul(0.25))), RGB = (y: any) => { const t = y.x.sub(y.z); return vec3(t.add(y.y), y.x.add(y.z), t.sub(y.y)); };
      const cur = texture(T, uv).toVar(), m1 = vec3(0).toVar(), m2 = vec3(0).toVar(), zN = float(1).toVar(), off = vec2(0).toVar(), mark = float(0).toVar(), sharp = vec3(0).toVar(), sw = float(0).toVar(), mw = float(0).toVar(), top = vec4(-1, 0, 0, 0).toVar(), lo = vec3(9).toVar(), hi = vec3(-9).toVar();
      for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const o = px.mul(vec2(x, y)), s = texture(T, uv.add(o)), k = Y(tone(max(s.rgb, 0))).toVar(), z = this.depthAt(uv.add(o)).toVar(); const own = x || y ? float(1).sub(clamp(s.a.sub(1).mul(4), 0, 1).mul(step(s.a, RIDER_MARK - 1)).mul(0.96)) : float(1); /* one bright flake must not let old shadows live on around it */ m1.addAssign(k.mul(own)); m2.addAssign(k.mul(k).mul(own)); mw.addAssign(own); lo.assign(min(lo, k)); hi.assign(max(hi, k)); if (x || y) If(k.x.greaterThan(top.x), () => { top.assign(vec4(k, own)); }); const e = vec2(x, y).add(this.jit), w = exp(dot(e, e).mul(-2.1)); sharp.addAssign(k.mul(w)); sw.addAssign(w); If(z.lessThan(zN), () => { zN.assign(z); off.assign(o); mark.assign(s.a); }); }
      // A single glint beside this spot would stretch what counts as plausible and keep old shadows alive as tiny squares
      { const r = mw.sub(top.w).max(1), a = m1.sub(top.xyz.mul(top.w)).div(r), v = max(m2.sub(top.xyz.mul(top.xyz).mul(top.w)).div(r).sub(a.mul(a)), 0).sqrt(); If(top.x.sub(a.x).greaterThan(v.x.mul(4).add(0.07)), () => { m1.subAssign(top.xyz.mul(top.w)); m2.subAssign(top.xyz.mul(top.xyz).mul(top.w)); mw.assign(r); }); }
      const mean = m1.div(mw), dev = max(m2.div(mw).sub(mean.mul(mean)), 0).sqrt(), now = sharp.div(sw).toVar(), rider = step(RIDER_MARK - 1, mark), P = this.rel(uv.add(off), min(zN, 0.9999999)).sub(this.step3.mul(rider)), h = this.pVP.mul(vec4(P, 1)), was = vec2(h.x.div(h.w).mul(0.5).add(0.5), h.y.div(h.w).mul(-0.5).add(0.5)).sub(off).toVar();
      const inside = step(0, was.x).mul(step(was.x, 1)).mul(step(0, was.y)).mul(step(was.y, 1)), speed = length(was.sub(uv).mul(this.size));
      // A sharp lookup, so detail survives many passes
      const sp = was.mul(this.size), t1 = floor(sp.sub(0.5)).add(0.5), f = sp.sub(t1).toVar(), w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1), w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)), w3 = f.mul(f).mul(f.mul(0.5).sub(0.5)), w12 = w1.add(w2), a = t1.sub(1).div(this.size), b = t1.add(w2.div(w12)).div(this.size), c = t1.add(2).div(this.size), H = (u: any) => texture(this.hist.texture, u);
      const hs = H(vec2(b.x, a.y)).mul(w12.x.mul(w0.y)).add(H(vec2(a.x, b.y)).mul(w0.x.mul(w12.y))).add(H(b).mul(w12.x.mul(w12.y))).add(H(vec2(c.x, b.y)).mul(w3.x.mul(w12.y))).add(H(vec2(b.x, c.y)).mul(w12.x.mul(w3.y))), hw = w12.x.mul(w0.y).add(w0.x.mul(w12.y)).add(w12.x.mul(w12.y)).add(w3.x.mul(w12.y)).add(w12.x.mul(w3.y));
      const old = Y(tone(max(hs.rgb.div(hw), 0))).toVar(), spot = (x: number, y: number) => texture(this.hist.texture, floor(was.mul(this.size)).add(vec2(x + 0.5, y + 0.5)).div(this.size)).a, near4 = [spot(-2, 0), spot(2, 0), spot(0, -2), spot(0, 2)].map(q => q.toVar()), clear = step(h.w.mul(0.88), min(min(abs(near4[0]), abs(near4[1])), min(abs(near4[2]), abs(near4[3])))).mul(float(1).sub(rider)).mul(float(1).sub(clamp(cur.a.sub(1), 0, 1))).toVar(), /* nothing nearer was here a moment ago */ wide = mix(mix(float(1.35), 0.9, smoothstep(0, 30, speed)), 1.45, smoothstep(16, 40, speed).mul(clear)).mul(mix(float(0.65), 1, clear.max(rider))) /* snow rushing by close to the camera turns into little steps if held as tightly as the rest; anywhere else a loose hold leaves ghosts */, d = old.sub(mean), calm = smoothstep(2, 10, STILL).toVar(), e = dev.mul(wide.add(calm.mul(3))).add(calm.mul(0.02).add(0.0008)), q = max(max(abs(d.x).div(e.x), abs(d.y).div(e.y)), abs(d.z).div(e.z)); old.assign(mean.add(d.div(max(q, 1)))); /* two glints side by side stretch the spread as well: nothing darker or bluer than what is really here */ old.assign(mix(clamp(old, lo.sub(0.004), hi.add(0.004)), old, calm));
      // Spray, flakes and anything see-through moves on its own: trust the new picture more there
      const loose = clamp(cur.a.sub(1).sub(rider.mul(RIDER_MARK - 1)), 0, 1), had = texture(this.hist.texture, floor(was.mul(this.size)).add(0.5).div(this.size)).a, hid = abs(had), /* a close thing has just moved off this spot: what was joined up here before is of that thing */ left = step(hid, h.w.mul(0.9).sub(0.1)).mul(step(hid, 30)).mul(mix(float(0.75), 0.95, step(had, 0))), fresh = max(left, max(max(mix(float(0.07), mix(float(0.16), 0.5, clear), smoothstep(2, 24, speed)) /* on fast snow every look back softens the picture a little more */, loose.mul(0.6)), rider.mul(0.22))), slow = max(float(1).div(STILL.add(1)), 0.012), k = select(this.keep.mul(inside).greaterThan(0.5), mix(fresh, slow, calm), float(1));
      return vec4(max(back(max(RGB(mix(old, mix(mix(now, clamp(now.add(now.sub(mean).mul(0.55)), lo, hi), smoothstep(2, 24, speed).mul(clear)), mean, smoothstep(0.4, 0.8, left).mul(float(1).sub(calm))), k)), 0)) /* ground just uncovered has no earlier frames to smooth its grain: its neighbours do */, 0), cur.a);
    })();
  }
  /** Depth of the finished frame, for effects that need to know what is covered. */
  sky(uv: any) { return step(0.999999, this.depthAt(uv)); }
  resize(w: number, h: number) { w = Math.max(4, Math.floor(w)); h = Math.max(4, Math.floor(h)); if (w === this.scene.width && h === this.scene.height) return; for (const t of [this.scene, this.lit, this.hist, this.out]) t.setSize(w, h); for (const t of [this.light, this.fog]) t.setSize(Math.ceil(w / 2), Math.ceil(h / 2)); this.size.value.set(w, h); this.cut = true; }
  /** Forget the frames before: after a jump cut or a move of the world. */
  forget() { this.cut = true; }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    const r = this.r as any, W = this.scene.width, H = this.scene.height, i = this.n = (this.n + 1) % 1024, jx = halton(i % 16 + 1, 2) - 0.5, jy = halton(i % 16 + 1, 3) - 0.5, e = cam.projectionMatrix.elements;
    const rp = env.rider.value as THREE.Vector3; if (cam.position.distanceToSquared(this.lastCam) > 900) this.cut = true; this.step3.value.copy(rp).sub(this.last); if (this.step3.value.lengthSq() > 100) this.step3.value.set(0, 0, 0); this.last.copy(rp); this.lastCam.copy(cam.position);
    this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.pj.copy(cam.projectionMatrix); e[8] += jx * 2 / W; e[9] += jy * 2 / H; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); this.jit.value.set(-jx, jy);
    (this.VP.value as THREE.Matrix4).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); (this.iVP.value as THREE.Matrix4).copy(this.VP.value as THREE.Matrix4).invert(); this.cam.value.copy(cam.position); const T = this.tmp.makeTranslation(cam.position.x, cam.position.y, cam.position.z); (this.pVP.value as THREE.Matrix4).multiplyMatrices(this.before, T); (this.rVP.value as THREE.Matrix4).multiplyMatrices(this.VP.value as THREE.Matrix4, T); (this.irVP.value as THREE.Matrix4).copy(this.rVP.value as THREE.Matrix4).invert(); this.frame.value = TICK.value = i % 64; this.focal.value = e[5] * 0.5; this.keep.value = this.cut ? 0 : 1; this.cut = false;
    const pass = (name: string, t: THREE.RenderTarget) => { if (this.skip.has(name)) return; r.setRenderTarget(t); this.quads[name].render(r); };
    r.setRenderTarget(this.scene); r.render(scene, cam); pass('light', this.light); pass('fog', this.fog); pass('mixed', this.lit); pass('settle', this.out); pass('copy', this.hist); r.setRenderTarget(null);
    cam.projectionMatrix.copy(this.pj); cam.projectionMatrixInverse.copy(this.pj).invert(); this.before.copy(this.m);
  }
}
