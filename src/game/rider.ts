import type { Heightfield, TreeField } from '../core/heightfield';
import type { CourseLine, Discipline, RideEvent, RideInput, Shortcut } from '../core/types';
import { DISCIPLINE, TUNING as T } from './tuning';

/** One straight stretch. Longer rails that bend are several joined by `next`; `on` marks every stretch but the first. */
export interface Rail { ax: number; ay: number; az: number; bx: number; by: number; bz: number; kind?: 'rail' | 'box' | 'log'; next?: Rail; on?: boolean }
export interface Obstacle { x: number; z: number; r: number }
export interface RideWorld { field: Heightfield; trees: TreeField; course: CourseLine; rails: Rail[]; obstacles: Obstacle[]; groomed(x: number, z: number): number; /** every tower and boulder on the mountain, for Free Ride */ all?: Obstacle[] }
export type RideMode = 'ground' | 'air' | 'rail' | 'crash';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrap = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
export const angleDiff = wrap;

/** Deterministic arcade rider. Heading 0 faces +z (south), positive yaw turns towards +x. */
export class Rider {
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0;
  yaw = 0;                       // direction of travel the board points along
  yawRate = 0;
  switchStance = false; /** Standing about on the gear screen. */ idle = false;
  mode: RideMode = 'ground';
  lean = 0;                      // -1..1 smoothed edge angle, for visuals
  slip = 0;                      // 0..1 how sideways the board is sliding
  charge = 0;
  normal = { x: 0, y: 1, z: 0 };
  airTime = 0; airSpin = 0; airFlip = 0; spinVel = 0; flipVel = 0; groundGap = 0;
  grab: 0 | 1 | 2 | 3 = 0; grabTime = 0;
  tuck = 0; brake = 0;
  speed = 0; topSpeed = 0;
  crashT = 0; graceT = 0; crashSpin = 0;
  progress = 0; seg = 0; lateral = 0; halfWidth = 20; offCourse = false;
  cut = false; finished = false; time = 0; powder = 0;
  rail: Rail | null = null; railT = 0; railTime = 0; private railSide = 0; private slot = { x: 0, y: 0, z: 0 }; private railCooldown = 0; private offRail = 0;
  events: RideEvent[] = [];
  private cum: number[] = []; private coyote = 0; private jumpHeld = false; private flipReady = false; private carry = false; private passing = new Map<number, number>(); private nearSet = new Map<number, number>();
  private n2 = { x: 0, y: 1, z: 0 };
  /** Towers and boulders worth testing against. */
  private near: Obstacle[] = [];
  constructor(readonly w: RideWorld, readonly discipline: Discipline, readonly free = false) {
    this.near = w.obstacles;
    let l = 0; const p = w.course.line; this.cum.push(0);
    for (let i = 1; i < p.length; i++) { l += Math.hypot(p[i][0] - p[i - 1][0], p[i][2] - p[i - 1][2]); this.cum.push(l); }
    this.placeAt(0);
  }
  get length() { return this.cum[this.cum.length - 1]; }
  /** Point on the course line at a distance from the start. */
  lineAt(d: number): { x: number; z: number; yaw: number; hw: number } {
    const p = this.w.course.line, c = this.cum; d = clamp(d, 0, this.length - 0.01);
    let lo = 0, hi = c.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= d) lo = m; else hi = m; }
    const f = (d - c[lo]) / (c[hi] - c[lo] || 1), a = p[lo], b = p[hi];
    return { x: a[0] + (b[0] - a[0]) * f, z: a[2] + (b[2] - a[2]) * f, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), hw: a[3] + (b[3] - a[3]) * f };
  }
  placeAt(d: number, speed = 0) {
    const s = this.lineAt(d);
    this.x = s.x; this.z = s.z; this.y = this.w.field.height(s.x, s.z); this.yaw = s.yaw; this.yawRate = 0;
    this.vx = Math.sin(s.yaw) * speed; this.vz = Math.cos(s.yaw) * speed; this.vy = 0;
    this.mode = 'ground'; this.airSpin = this.airFlip = this.spinVel = this.flipVel = 0; this.rail = null; this.charge = 0; this.lean = 0;
    this.updateProgress(true);
  }
  private emit(e: RideEvent) { this.events.push(e); }
  /** The shortcut being ridden: nearest point, distance from it, and whether it is closer than the course itself. */
  private trail: { q: Shortcut; at: number; off: number; on: boolean } | null = null;
  /** A point `m` metres on, along the shortcut while on one, for recovery and for the pull back to the course. */
  private ahead(m: number): { x: number; z: number } {
    const t = this.trail; if (!t?.on) return this.lineAt(this.progress + m);
    const p = t.q.pts; let i = t.at, left = m; while (i < p.length - 1 && left > 0) { left -= Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]); i++; } return left > 0 ? this.lineAt(t.q.to + left) : { x: p[i][0], z: p[i][1] };
  }
  private updateProgress(full = false) {
    const p = this.w.course.line, c = this.cum; let best = 1e9, bi = this.seg, bf = 0, side = 0, jumped = 0;
    const a = full ? 0 : Math.max(0, this.seg - 6), b = full ? p.length - 1 : Math.min(p.length - 1, this.seg + 14);
    for (let i = a; i < b; i++) {
      const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][2] - p[i][2], q = dx * dx + dz * dz || 1;
      const f = clamp(((this.x - p[i][0]) * dx + (this.z - p[i][2]) * dz) / q, 0, 1), ex = this.x - p[i][0] - dx * f, ez = this.z - p[i][2] - dz * f, d = ex * ex + ez * ez;
      if (d < best) { best = d; bi = i; bf = f; side = Math.sign(ex * dz - ez * dx); }
    }
    // On a shortcut, pick the course up again on the lower level as soon as that is the closer one
    const held = this.trail; this.trail = null; this.cut = false;
    for (const q of this.w.course.cuts ?? []) {
      if (full || this.progress < q.from - 20 || this.progress > q.to) continue; let near = 1e9, at = 0; for (let i = 0; i < q.pts.length; i++) { const e = (q.pts[i][0] - this.x) ** 2 + (q.pts[i][1] - this.z) ** 2; if (e < near) { near = e; at = i; } }
      if (near > (held?.q === q ? 3600 : 324)) continue; this.cut = true; this.trail = { q, at, off: Math.sqrt(near), on: near < best };
      let m = 0; while (m < c.length - 2 && c[m + 1] < q.to - 60) m++;
      for (let i = m; i < Math.min(p.length - 1, m + 44); i++) { if (i <= bi + 14) continue; const dx = p[i + 1][0] - p[i][0], dz = p[i + 1][2] - p[i][2], f = clamp(((this.x - p[i][0]) * dx + (this.z - p[i][2]) * dz) / (dx * dx + dz * dz || 1), 0, 1), ex = this.x - p[i][0] - dx * f, ez = this.z - p[i][2] - dz * f, d = ex * ex + ez * ez; if (d < best && d < 900) { best = d; bi = i; bf = f; side = Math.sign(ex * dz - ez * dx); jumped = q.drop; } }
    }
    if (jumped) { this.trail = null; this.cut = false; } if (jumped) this.emit({ type: 'shortcut', drop: jumped });
    this.seg = bi; this.progress = c[bi] + (c[bi + 1] - c[bi]) * bf; this.lateral = Math.sqrt(best) * (side || 1); this.halfWidth = p[bi][3];
  }
  step(inp: RideInput) { this.carry = inp.tuck >= 0.3 || inp.brake >= 0.3;
    const dt = T.step; this.time += dt;
    if (this.graceT > 0) this.graceT -= dt;
    if (this.railCooldown > 0) this.railCooldown -= dt; if (this.offRail > 0) this.offRail -= dt;
    this.tuck += ((this.mode === 'ground' ? inp.tuck : 0) - this.tuck) * Math.min(1, dt * 9);
    this.brake += ((this.mode === 'ground' ? inp.brake : 0) - this.brake) * Math.min(1, dt * 10);
    if (this.mode === 'crash') this.stepCrash(dt);
    else if (this.mode === 'rail') this.stepRail(inp, dt);
    else if (this.mode === 'air') this.stepAir(inp, dt);
    else this.stepGround(inp, dt);
    this.speed = Math.hypot(this.vx, this.vy, this.vz);
    if (this.speed > this.topSpeed) this.topSpeed = this.speed;
    if (!this.finished) { this.updateProgress(); this.bounds(inp, dt); if (this.mode !== 'crash') this.collide(); if (!this.free && this.progress >= this.length - 6) { this.finished = true; this.emit({ type: 'finish' }); } }
    this.jumpHeld = inp.jump;
  }
  /** Slope under the rider. Right before a lip it reads only the snow already ridden, so the lip throws you instead of flattening your path. */
  private surface(out: { x: number; y: number; z: number }) {
    const f = this.w.field, l = Math.hypot(this.vx, this.vz); if (l < 5) return f.normal(this.x, this.z, out);
    const hx = this.vx / l * 0.62, hz = this.vz / l * 0.62, edge = 2 * f.height(this.x, this.z) - f.height(this.x - hx, this.z - hz) - f.height(this.x + hx, this.z + hz);
    return edge > 0.07 ? f.normal(this.x - hx, this.z - hz, out, 0.5) : f.normal(this.x, this.z, out);
  }
  private stepGround(inp: RideInput, dt: number) {
    const d = DISCIPLINE[this.discipline], f = this.w.field, n = this.surface(this.normal);
    const sp = Math.hypot(this.vx, this.vy, this.vz);
    const groomed = this.w.groomed(this.x, this.z); this.powder = 1 - groomed;
    // Steering eases in; turn radius widens with speed
    const k = clamp(sp / 32, 0, 1), rate = (d.turnLow + (d.turnHigh - d.turnLow) * Math.sqrt(k)) * (1 - 0.35 * inp.tuck) * (1 + 0.45 * inp.brake) * clamp(0.45 + sp / 5, 0, 1);
    this.yawRate += (-inp.steer * rate - this.yawRate) * Math.min(1, dt * d.turnResponse);
    this.yaw = wrap(this.yaw + this.yawRate * dt);
    this.lean += (inp.steer * clamp(sp / 14, 0.15, 1) - this.lean) * Math.min(1, dt * 7);
    // Board axis on the slope
    let fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), fy = -(fx * n.x + fz * n.z) / n.y; let l = 1 / Math.hypot(fx, fy, fz); fx *= l; fy *= l; fz *= l;
    // Gravity along the slope
    const g = T.gravity, gn = g * n.y; this.vx += n.x * gn * dt; this.vy += (n.y * gn - g) * dt; this.vz += n.z * gn * dt;
    let vf = this.vx * fx + this.vy * fy + this.vz * fz;
    if (vf < -2.5 && sp > 3) { this.yaw = wrap(this.yaw + Math.PI); this.switchStance = !this.switchStance; return; }
    let sx = this.vx - fx * vf, sy = this.vy - fy * vf, sz = this.vz - fz * vf; const vs = Math.hypot(sx, sy, sz);
    this.slip += (clamp(vs / (Math.abs(vf) + 3), 0, 1) - this.slip) * Math.min(1, dt * 10);
    // Edges turn sideways motion into forward motion; most of the energy is kept
    const grip = 1 - Math.exp(-d.grip * (1 + 0.6 * Math.abs(inp.steer)) * (1 - 0.62 * inp.brake) * dt), keep = vs * grip;
    sx *= 1 - grip; sy *= 1 - grip; sz *= 1 - grip;
    const before = vf * vf + vs * vs, left = (vs - keep) * (vs - keep); const conv = Math.sqrt(Math.max(0, before - left)); vf = Math.sign(vf || 1) * (Math.abs(vf) + (conv - Math.abs(vf)) * d.carveKeep * (1 - 0.8 * inp.brake));
    const fr = (T.frictionGroomed + (T.frictionPowder - T.frictionGroomed) * this.powder) * g * n.y + T.brakeDecel * inp.brake * clamp(sp / 6, 0, 1);
    const cd = T.dragUpright + (T.dragTuck - T.dragUpright) * inp.tuck + T.dragBrake * inp.brake * 0.3;
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), (fr + cd * vf * vf) * dt);
    // Skating and flat-trail help
    const down = -fy;
    if (inp.brake < 0.1) {
      if (vf < T.pushMaxSpeed) vf += T.pushAccel * (0.55 + 0.45 * inp.tuck) * dt;
      if (Math.abs(down) < 0.11 && vf < T.flatAssistMaxSpeed) vf += (0.11 - Math.max(down, -0.03)) * 13 * dt;
    }
    vf = Math.min(vf, T.maxSpeed);
    this.vx = fx * vf + sx; this.vy = fy * vf + sy; this.vz = fz * vf + sz;
    // Jump: hold to load, release to pop
    if (inp.jump) this.charge = Math.min(1, this.charge + dt / T.jumpChargeTime);
    else if (this.jumpHeld && this.charge > 0) { this.pop(); return; }
    this.integrate(dt, true);
  }
  private pop() {
    const p = T.jumpMin + (T.jumpMax - T.jumpMin) * this.charge, n = this.normal;
    this.vx += n.x * p * 0.3; this.vy = Math.max(this.vy, this.vy * 0.4) + p * (0.7 + 0.3 * n.y); this.vz += n.z * p * 0.3; this.y += 0.05;
    this.emit({ type: 'jump', power: this.charge }); this.charge = 0; this.takeOff();
  }
  private takeOff() { this.mode = 'air'; this.flipReady = !this.carry; this.airTime = 0; this.airSpin = 0; this.airFlip = 0; this.spinVel = this.yawRate * 0.5; this.flipVel = 0; this.grab = 0; this.grabTime = 0; this.coyote = T.coyoteTime; }
  private integrate(dt: number, grounded: boolean) {
    this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
    const f = this.w.field, h = f.height(this.x, this.z), gap = this.y - h; this.groundGap = gap;
    if (grounded) {
      if (gap > (T.stickAccel - 0) * dt * dt && this.speed > 5) { this.takeOff(); return; }
      this.y = h; const n = this.surface(this.n2), vn = this.vx * n.x + this.vy * n.y + this.vz * n.z;
      // Follow the surface while keeping speed, so rolls and compressions don't bleed momentum
      const s0 = Math.hypot(this.vx, this.vy, this.vz); this.vx -= n.x * vn; this.vy -= n.y * vn; this.vz -= n.z * vn;
      const s1 = Math.hypot(this.vx, this.vy, this.vz); if (s1 > 0.01 && Math.abs(vn) < s0 * 0.35) { const r = 1 + (s0 / s1 - 1) * 0.9; this.vx *= r; this.vy *= r; this.vz *= r; }
    }
  }
  private stepAir(inp: RideInput, dt: number) {
    const d = DISCIPLINE[this.discipline]; this.airTime += dt; this.coyote -= dt;
    if (this.coyote > 0 && this.jumpHeld && !inp.jump && this.charge > 0) { this.pop(); return; }
    if (inp.jump && this.coyote > 0) this.charge = Math.min(1, this.charge + dt / T.jumpChargeTime); else if (this.coyote <= 0) this.charge = 0;
    this.vy -= T.airGravity * dt;
    const drag = 1 - 0.0015 * this.speed * dt; this.vx *= drag; this.vz *= drag;
    // Rotation: full control while steering, gentle alignment help when hands are off
    const soon = this.vy < 0 ? (this.y - this.w.field.height(this.x, this.z)) / Math.max(4, -this.vy + 4) : 9;
    const travel = Math.atan2(this.vx, this.vz);
    if (Math.abs(inp.steer) > 0.1 && this.airTime > 0.06) this.spinVel += (-inp.steer * T.spinRate * d.spin - this.spinVel) * Math.min(1, dt * 7);
    else { let e = wrap(travel - this.yaw); if (Math.abs(e) > Math.PI / 2) e = wrap(e + Math.PI); const want = clamp(e * 7, -5, 5); this.spinVel += (want - this.spinVel) * Math.min(1, dt * (soon < 0.5 ? 12 : 5)); }
    // Tuck or brake carried over from the snow must be released once before it flips
    if (inp.tuck < 0.3 && inp.brake < 0.3) this.flipReady = true; const flip = this.flipReady ? inp.tuck - inp.brake : 0;
    if (Math.abs(flip) > 0.3 && this.airTime > 0.14) this.flipVel += (flip * T.flipRate - this.flipVel) * Math.min(1, dt * 7);
    else { const turns = Math.round(this.airFlip / (2 * Math.PI)) * 2 * Math.PI, e = turns - this.airFlip; const want = Math.abs(e) < 2.3 ? clamp(e * 7, -6.5, 6.5) : Math.sign(this.flipVel || 1) * 4.6; this.flipVel += (want - this.flipVel) * Math.min(1, dt * 9); }
    const ds = this.spinVel * dt; this.yaw = wrap(this.yaw + ds); this.airSpin += ds; this.airFlip += this.flipVel * dt;
    this.grab = this.airTime > 0.12 ? inp.grab : 0; if (this.grab) this.grabTime += dt;
    this.lean += (inp.steer * 0.4 - this.lean) * Math.min(1, dt * 5);
    // Small in-air steering so landings are controllable
    const rx = Math.cos(travel), rz = -Math.sin(travel); this.vx -= rx * inp.steer * T.airControl * 0.12 * dt; this.vz -= rz * inp.steer * T.airControl * 0.12 * dt;
    this.guide(inp, dt); this.integrate(dt, false);
    if (this.railCooldown <= 0 && this.vy < 2 && this.tryRail()) return;
    if (this.groundGap <= 0) this.land();
  }
  private land() {
    const f = this.w.field, n = f.normal(this.x, this.z, this.normal, 0.9); this.y = f.height(this.x, this.z);
    const vn = -(this.vx * n.x + this.vy * n.y + this.vz * n.z), travel = Math.atan2(this.vx, this.vz), hs = Math.hypot(this.vx, this.vz);
    let off = wrap(this.yaw - travel); const sw = Math.abs(off) > Math.PI / 2; if (sw) off = wrap(off + Math.PI);
    const flipOff = Math.abs(this.airFlip - Math.round(this.airFlip / (2 * Math.PI)) * 2 * Math.PI), a = hs > 4 ? Math.abs(off) : 0, st = DISCIPLINE[this.discipline].stability;
    const small = this.airTime < 0.3;
    if (!small && this.graceT <= 0 && !(this.offRail > 0 && this.airTime < 0.8 && flipOff < T.flipMax) && (a > T.landMax * st || flipOff > T.flipMax || vn > T.hardImpact * st)) { this.crash('landing'); return; }
    if (sw && hs > 2) { this.yaw = wrap(this.yaw + Math.PI); this.switchStance = !this.switchStance; }
    const worst = Math.max(a, flipOff * 0.8), q = worst < T.landPerfect && vn < 10 ? 'perfect' : worst < T.landClean && vn < 15 ? 'clean' : 'sketchy';
    const s0 = Math.hypot(this.vx, this.vy, this.vz); this.vx += n.x * vn; this.vy += n.y * vn; this.vz += n.z * vn;
    const s1 = Math.hypot(this.vx, this.vy, this.vz) || 1, keep = q === 'perfect' ? 0.5 : q === 'clean' ? 0.2 : -0.12, target = s1 + (s0 - s1) * keep;
    this.vx *= target / s1; this.vy *= target / s1; this.vz *= target / s1;
    this.mode = 'ground'; this.yawRate = 0; this.charge = 0;
    this.emit({ type: 'land', quality: q, impact: vn, airTime: this.airTime });
    this.flipVel = 0; this.grab = 0;
  }
  private tryRail(): boolean {
    for (const r of this.w.rails) {
      const dx = r.bx - r.ax, dy = r.by - r.ay, dz = r.bz - r.az, q = dx * dx + dz * dz, t = ((this.x - r.ax) * dx + (this.z - r.az) * dz) / q;
      if (t < -0.02 || t > (r.next ? 1 : 0.94)) continue;
      const px = r.ax + dx * t, pz = r.az + dz * t, py = r.ay + dy * t;
      if (Math.hypot(this.x - px, this.z - pz) > 1.0 || this.y > py + 0.35 || this.y < py - 0.55) continue;
      const len = Math.sqrt(q + dy * dy), along = (this.vx * dx + this.vy * dy + this.vz * dz) / len; if (along < 4) continue;
      this.rail = r; this.railT = Math.max(0, t); this.slot.x = this.x - r.ax - dx * this.railT; this.slot.y = this.y - r.ay - dy * this.railT; this.slot.z = this.z - r.az - dz * this.railT; this.railTime = this.railSide = 0; this.mode = 'rail'; this.speed = along; this.charge = 0; this.vx = dx / len * along; this.vy = dy / len * along; this.vz = dz / len * along; this.airFlip = 0; this.flipVel = 0;
      this.emit({ type: 'railOn', kind: r.kind ?? 'rail' }); return true;
    }
    return false;
  }
  /** Draws a jump that is already heading for a rail onto it. Coming in well off to the side, or steering away, gets no help. */
  private guide(inp: RideInput, dt: number) {
    if (this.railCooldown > 0) return; let best: Rail | null = null, bs: number = T.railPull, bu = 0;
    for (const r of this.w.rails) {
      const dx = r.bx - r.ax, dz = r.bz - r.az, l = Math.hypot(dx, dz), u = ((this.x - r.ax) * dx + (this.z - r.az) * dz) / l; if (u < (r.on ? 0 : -18) || u > l) continue;
      const s = Math.abs((this.z - r.az) * dx - (this.x - r.ax) * dz) / l; if (s < bs) { best = r; bs = s; bu = u; }
    }
    if (!best) return; const r = best, dx = r.bx - r.ax, dz = r.bz - r.az, l = Math.hypot(dx, dz), ex = dx / l, ez = dz / l, along = this.vx * ex + this.vz * ez, side = this.vz * ex - this.vx * ez, s = (this.z - r.az) * ex - (this.x - r.ax) * ez;
    if (along < 4 || Math.abs(side) > along * 0.5 || inp.steer * s > 0.5 * Math.abs(s) && this.airTime > 0.2 && bs > 1) return;
    const dv = (clamp(-s * 5, -4, 4) - side) * Math.min(1, dt * 9); this.vx -= ez * dv; this.vz += ex * dv;
    // Come down near the start of it: hold up a jump that falls short, hurry one that would sail over
    let left = l - bu; for (let q = r.next, n = 0; q && n < 12; q = q.next, n++) left += Math.hypot(q.bx - q.ax, q.bz - q.az);
    const tilt = (r.by - r.ay) / l, h = this.y - (r.ay + tilt * bu) - 0.1, w = this.vy - along * tilt, g = T.airGravity, x = along * (w + Math.sqrt(Math.max(0, w * w + 2 * g * Math.max(0, h)))) / g, lo = Math.max(0, -bu) + 1, hi = Math.max(lo + 0.5, left * 0.4 + Math.max(0, -bu)), t = Math.max(0.12, clamp(x, lo, hi) / along);
    if (x < lo || x > hi) this.vy -= clamp(2 * (h + w * t) / (t * t) - g, -9, 16) * dt;
  }
  private stepRail(inp: RideInput, dt: number) {
    let r = this.rail!; this.railTime += dt; this.lean -= this.lean * Math.min(1, dt * 8);
    let v = this.speed, len = Math.hypot(r.bx - r.ax, r.by - r.ay, r.bz - r.az); v += (-(r.by - r.ay) / len * T.gravity - 0.4) * dt; this.railT += v * dt / len;
    while (this.railT >= 1 && r.next) { const over = (this.railT - 1) * len; r = this.rail = r.next; len = Math.hypot(r.bx - r.ax, r.by - r.ay, r.bz - r.az); this.railT = over / len; }
    const dx = r.bx - r.ax, dy = r.by - r.ay, dz = r.bz - r.az, flat = Math.hypot(dx, dz);
    const o = this.slot, k = Math.exp(-22 * dt); o.x *= k; o.y *= k; o.z *= k; // slides onto the rail instead of snapping
    this.x = r.ax + dx * this.railT + o.x; this.y = r.ay + dy * this.railT + o.y; this.z = r.az + dz * this.railT + o.z; this.vx = dx / len * v; this.vy = dy / len * v; this.vz = dz / len * v;
    // Steering turns you. Hands off, skis settle across the rail and a board either along or across it, straightening up before the end
    const rel = wrap(this.yaw - Math.atan2(dx, dz)), H = Math.PI / 2, off = !r.next && (1 - this.railT) * len < v * 0.42, sign = Math.sign(Math.abs(rel) > 0.05 ? rel : this.airSpin || 1);
    const goal = off ? (Math.abs(rel) < 2 ? 0 : Math.PI * Math.sign(rel)) : this.discipline === 'ski' ? H * sign : Math.round(rel / H) * H;
    const want = Math.abs(inp.steer) > 0.15 ? -inp.steer * 4.5 : clamp(wrap(goal - rel) * 9, -6, 6); this.spinVel += (want - this.spinVel) * Math.min(1, dt * 12); this.yaw = wrap(this.yaw + this.spinVel * dt); this.airSpin += this.spinVel * dt;
    this.railSide += Math.abs(Math.sin(rel)) * dt; this.normal.x = -dx * dy / (len * flat); this.normal.y = flat / len; this.normal.z = -dz * dy / (len * flat); this.groundGap = this.y - this.w.field.height(this.x, this.z);
    if (inp.jump) this.charge = Math.min(1, this.charge + dt / T.jumpChargeTime);
    const popOff = this.jumpHeld && !inp.jump && this.charge > 0;
    if (this.railT >= 1 || popOff || v < 1) { const spin = this.airSpin; this.rail = null; this.railCooldown = 0.3; this.offRail = 0.9; this.emit({ type: 'railOff', time: this.railTime, side: this.railSide / this.railTime, kind: r.kind ?? 'rail' }); if (popOff) this.pop(); else { this.takeOff(); this.vy += 0.8; } this.airSpin = spin; this.coyote = 0; }
  }
  crash(reason: 'tree' | 'landing' | 'tower') { this.falls.push(this.time); this.mode = 'crash'; this.crashT = T.crashTime; this.crashSpin = 0; this.rail = null; this.charge = 0; this.vx *= 0.55; this.vz *= 0.55; this.vy = Math.max(this.vy * 0.2, 2.2); this.emit({ type: 'crash', reason }); }
  private stepCrash(dt: number) {
    this.crashT -= dt; this.vy -= T.airGravity * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt; this.crashSpin += this.speed * dt * 0.55;
    const h = this.w.field.height(this.x, this.z); if (this.y <= h) { this.y = h; if (this.vy < 0) this.vy *= -0.25; const k = Math.exp(-1.9 * dt); this.vx *= k; this.vz *= k; }
    this.w.trees.near(this.x, this.z, 1.4, i => { const dx = this.x - this.w.trees.x[i], dz = this.z - this.w.trees.z[i], l = Math.hypot(dx, dz) || 1; this.x = this.w.trees.x[i] + dx / l * 1.45; this.z = this.w.trees.z[i] + dz / l * 1.45; });
    if (this.crashT <= 0) {
      const ln = this.ahead(14); this.yaw = Math.atan2(ln.x - this.x, ln.z - this.z); const s = 5; this.vx = Math.sin(this.yaw) * s; this.vz = Math.cos(this.yaw) * s; this.vy = 0;
      this.mode = 'ground'; this.y = h; this.graceT = T.graceTime; this.airFlip = 0; this.airSpin = 0; this.yawRate = 0; this.switchStance = false; this.emit({ type: 'recover' });
    }
  }
  private hit(x: number, z: number, r: number, d: number, reason: 'tree' | 'tower') {
    const hs = Math.hypot(this.vx, this.vz), nx = (this.x - x) / (d || 1), nz = (this.z - z) / (d || 1), into = -(this.vx * nx + this.vz * nz);
    this.x = x + nx * (r + 0.02); this.z = z + nz * (r + 0.02);
    if (hs > 7 && into > hs * 0.42 && this.graceT <= 0) this.crash(reason); else if (into > 0) { this.vx += nx * into * 1.2; this.vz += nz * into * 1.2; }
  }
  private collide() {
    const t = this.w.trees, alt = this.y - this.w.field.height(this.x, this.z), sp = this.speed;
    t.near(this.x, this.z, T.nearMiss + 0.6, (i, d) => {
      const r = T.treeRadius * (t.kind[i] ? 0.8 : 1) + 0.3; if (alt > t.h[i] * 0.85) return;
      if (d < r) { this.hit(t.x[i], t.z[i], r, d, 'tree'); this.nearSet.set(i, this.time); this.passing.delete(i); return; }
      if (d < T.nearMiss && sp > T.nearMissSpeed && this.mode !== 'crash') { const last = this.nearSet.get(i); if (last === undefined) this.passing.set(i, Math.min(d, this.passing.get(i) ?? 9)); }
    });
    // Only a tree you got past counts as a near miss
    if (this.passing.size) { if (this.mode === 'crash') this.passing.clear(); else for (const [i, d] of this.passing) if (Math.hypot(this.x - t.x[i], this.z - t.z[i]) > T.nearMiss) { this.passing.delete(i); this.nearSet.set(i, this.time); this.emit({ type: 'nearMiss', distance: d }); } }
    if (alt < 9) for (const o of this.near) { if (alt > 1 && o.r !== 0.55 && alt > o.r) continue; const dx = this.x - o.x, dz = this.z - o.z; if (Math.abs(dx) < 5 && Math.abs(dz) < 5) { const d = Math.hypot(dx, dz); if (d < o.r + 0.35) this.hit(o.x, o.z, o.r + 0.35, d, 'tower'); } }
  }
  private roamT = 0; private bottomed = false; private falls: number[] = [];
  /** Free Ride: the whole mountain is open. Only the edge of the map, or being truly stuck, puts you back. */
  private roam(inp: RideInput, dt: number) {
    if ((this.roamT -= dt) <= 0) { this.roamT = 0.5; if (Math.abs(this.lateral) > 30) this.updateProgress(true); this.near = (this.w.all ?? this.w.obstacles).filter(o => Math.abs(o.x - this.x) < 70 && Math.abs(o.z - this.z) < 70); }
    const atEnd = this.progress > this.length - 6 && Math.abs(this.lateral) < this.halfWidth + 30; if (atEnd && !this.bottomed) { this.bottomed = true; this.emit({ type: 'bottom' }); } else if (this.progress < this.length - 80) this.bottomed = false;
    const edge = this.w.field.half * this.w.field.s - 60; if (Math.abs(this.x) > edge || Math.abs(this.z) > edge) { this.recentre(); return; }
    const a = this.anchor; if (Math.hypot(this.x - a.x, this.z - a.z) > 8 || this.mode === 'rail' || inp.brake > 0.3) { a.x = this.x; a.z = this.z; a.t = 0; } else a.t += dt;
    if (a.t > T.stuckOn || this.falls.length >= 4 && this.time - this.falls[this.falls.length - 4] < 14) { a.t = 0; this.falls = []; if (this.bottomed) this.emit({ type: 'bottom' }); else this.recentre(); }
  }
  private bounds(inp: RideInput, dt: number) {
    if (this.free) return this.roam(inp, dt);
    const main = Math.abs(this.lateral) - this.halfWidth - T.softEdge, over = this.trail ? Math.min(main, this.trail.off - 18) : main;
    const was = this.offCourse; this.offCourse = over > 0; if (this.offCourse && !was) this.emit({ type: 'offCourse' });
    if (over > 0 && this.mode !== 'crash') { const ln = this.ahead(20), dx = ln.x - this.x, dz = ln.z - this.z, l = Math.hypot(dx, dz) || 1, a = clamp(over / 12, 0, 1) * 7; this.vx += dx / l * a * dt; this.vz += dz / l * a * dt; if (this.mode === 'ground') this.yaw = wrap(this.yaw + clamp(wrap(Math.atan2(dx, dz) - this.yaw), -1, 1) * a * 0.16 * dt); }
    // Way off, over a cliff, or going nowhere: back to the middle of the run
    const beside = Math.abs(this.lateral) - this.halfWidth, fell = !this.trail && over > -T.softEdge / 2 && this.lineHeight(this.progress) - this.y > T.cliffDrop;
    if (over > T.hardEdge || fell || this.stuck(inp, beside, dt)) this.recentre();
  }
  private anchor = { d: 0, x: 0, z: 0, t: 0 };
  private lineHeight(d: number) { const s = this.lineAt(d); return this.w.field.height(s.x, s.z); }
  /** True after several seconds without getting anywhere. Standing on the run with the brake on is the player's choice. */
  private stuck(inp: RideInput, beside: number, dt: number): boolean {
    const a = this.anchor, off = beside > 3, moved = Math.hypot(this.x - a.x, this.z - a.z) > 8;
    if ((off && !this.trail ? this.progress > a.d + 8 : moved) || this.mode === 'rail' || (!off && inp.brake > 0.3)) { a.d = this.progress; a.x = this.x; a.z = this.z; a.t = 0; return false; }
    return (a.t += dt) > (off || this.trail ? T.stuckOff : T.stuckOn);
  }
  /** Puts the rider on the middle of the run, never further on than they got, clear of trees and towers and not facing up a jump. */
  recentre() {
    const clear = (d: number) => { const s = this.lineAt(d); let ok = true; this.w.trees.near(s.x, s.z, 2.5, () => { ok = false; }); for (const o of this.w.all ?? this.w.obstacles) if (Math.hypot(o.x - s.x, o.z - s.z) < o.r + 2) ok = false; for (let q = 0; q < 10 && ok; q += 2) if (this.lineHeight(d + q + 2) > this.lineHeight(d + q) + 0.25) ok = false; return ok; };
    let d = this.progress; for (let b = 0; b <= 60; b += 4) if (this.progress - b >= 0 && clear(this.progress - b)) { d = this.progress - b; break; }
    this.placeAt(d, 6); this.switchStance = false; this.offCourse = false; this.grab = 0; this.airTime = 0; this.graceT = T.graceTime; this.anchor = { d: this.progress, x: this.x, z: this.z, t: 0 }; this.emit({ type: 'reset' });
  }
}
