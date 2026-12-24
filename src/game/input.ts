import type { RideInput } from '../core/types';
import type { TouchInput } from '../core/contracts';
export type NavDir = 'up' | 'down' | 'left' | 'right' | 'accept' | 'back' | 'pause';
/** Merges keyboard, gamepad and touch into one RideInput. */
export class Input {
  private keys = new Set<string>(); private steer = 0; private padPrev: boolean[] = []; private axisHeld = false; riding = false;
  /** Set when a menu press starts or resumes a run, so that same press doesn't jump. */
  swallowJump = false;
  touch: TouchInput = { steer: 0, tuck: false, brake: false, jump: false, grab: 0, flip: 0 };
  onNav: (d: NavDir) => void = () => {}; onRestart: () => void = () => {}; onAny: () => void = () => {};
  constructor() {
    addEventListener('keydown', e => { this.onAny(); const c = e.code; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c) && !(e.target instanceof HTMLInputElement)) e.preventDefault(); if (e.repeat) return; if (e.target instanceof HTMLInputElement && e.target.type === 'text' && c !== 'Escape') return; /* typing a mountain code */ this.keys.add(c); if (c === 'Escape' || c === 'KeyP') { this.onNav(this.riding ? 'pause' : 'back'); return; } if (this.riding) { if (c === 'KeyR') this.onRestart(); return; }
      if (e.target instanceof HTMLInputElement) return; const m: Record<string, NavDir> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Enter: 'accept', Space: 'accept', Backspace: 'back' }; if (m[c]) { e.preventDefault(); this.onNav(m[c]); } });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear()); for (const n of ['pointerdown', 'pointerup', 'click']) addEventListener(n, () => this.onAny());
  }
  read(dt: number): RideInput {
    const k = (...c: string[]) => c.some(q => this.keys.has(q)), t = this.touch; let s = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0), analog = false, tuck = k('KeyW', 'ArrowUp') ? 1 : 0, brake = k('KeyS', 'ArrowDown') ? 1 : 0, jump = k('Space'), grab: 0 | 1 | 2 | 3 = k('KeyJ') ? 1 : k('KeyK') ? 2 : k('KeyL') ? 3 : 0;
    const p = navigator.getGamepads?.().find(g => g && g.connected);
    if (p) { const b = (i: number) => p.buttons[i]?.pressed ?? false, val = (i: number) => p.buttons[i]?.value ?? 0, ax = Math.abs(p.axes[0]) > 0.14 ? p.axes[0] : 0, ay = Math.abs(p.axes[1]) > 0.3 ? p.axes[1] : 0;
      if (this.riding) { if (ax) { s = Math.sign(ax) * Math.pow(Math.abs(ax), 1.4); analog = true; } tuck = Math.max(tuck, val(7), -ay * 0.999); brake = Math.max(brake, val(6), ay * 0.999); jump ||= b(0); if (b(2)) grab = 1; else if (b(3)) grab = 2; else if (b(1)) grab = 3; if (b(14)) s = -1; if (b(15)) s = 1; }
      const edge = (i: number) => b(i) && !this.padPrev[i]; if (p.buttons.some((q, i) => q.pressed && !this.padPrev[i])) this.onAny();
      if (this.riding) { if (edge(9)) this.onNav('pause'); if (edge(8)) this.onRestart(); } else { if (edge(0)) this.onNav('accept'); if (edge(1)) this.onNav('back'); if (edge(9)) this.onNav('pause'); if (edge(12)) this.onNav('up'); if (edge(13)) this.onNav('down'); if (edge(14)) this.onNav('left'); if (edge(15)) this.onNav('right'); const big = Math.abs(p.axes[0]) > 0.6 || Math.abs(p.axes[1]) > 0.6; if (big && !this.axisHeld) this.onNav(Math.abs(p.axes[0]) > Math.abs(p.axes[1]) ? p.axes[0] > 0 ? 'right' : 'left' : p.axes[1] > 0 ? 'down' : 'up'); this.axisHeld = big; }
      this.padPrev = p.buttons.map(q => q.pressed); }
    if (Math.abs(t.steer) > 0.02) { s = t.steer; analog = true; } if (t.tuck || t.flip > 0) tuck = 1; if (t.brake || t.flip < 0) brake = 1; jump ||= t.jump; if (t.grab) grab = t.grab; if (!jump) this.swallowJump = false; else if (this.swallowJump) jump = false;
    // Keys ramp up quickly so taps give small corrections
    const rate = analog ? 16 : s === 0 ? 11 : Math.sign(s) !== Math.sign(this.steer) ? 13 : 6; this.steer += Math.max(-rate * dt, Math.min(rate * dt, s - this.steer));
    return { steer: this.steer, tuck: Math.max(0, Math.min(1, tuck)), brake: Math.max(0, Math.min(1, brake)), jump, grab };
  }
}
