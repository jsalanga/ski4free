import type { Discipline, RideEvent } from '../core/types';
import type { Medal, TrickPopup } from '../core/contracts';
import type { Rider } from './rider';
export const SCORE = { spin180: 220, flip: 750, grabPerSec: 420, grabBase: 160, airPerSec: 160, minAir: 0.45, nearMiss: 180, railPerSec: 520, railBase: 200, railLong: 180, speedPerSec: 22, powderPerSec: 65, comboTime: 3.4, maxMult: 12, quality: { perfect: 1.5, clean: 1, sketchy: 0.5 } } as const;
const GRABS: Record<Discipline, string[]> = { ski: ['', 'Safety', 'Mute', 'Japan'], board: ['', 'Indy', 'Tail Grab', 'Nose Grab'] };
export interface TrickInput { spin: number; flip: number; grab: number; grabTime: number; airTime: number; switchTakeoff: boolean }
/** Names and values one air. Pure, so it is easy to test. */
export function rateTrick(t: TrickInput, d: Discipline): { label: string; points: number } | null {
  const halves = Math.round(Math.abs(t.spin) / Math.PI), flips = Math.round(Math.abs(t.flip) / (2 * Math.PI)), parts: string[] = []; let pts = 0;
  if (t.switchTakeoff && (halves || flips)) { parts.push('Switch'); pts += 100; }
  if (flips) { parts.push(`${flips > 1 ? ['', '', 'Double ', 'Triple '][Math.min(flips, 3)] : ''}${t.flip > 0 ? 'Frontflip' : 'Backflip'}`); pts += SCORE.flip * flips * (1 + (flips - 1) * 0.5); }
  if (halves) { parts.push(`${halves * 180}`); pts += SCORE.spin180 * halves * (1 + (halves - 1) * 0.22); }
  if (t.grab && t.grabTime > 0.15) { parts.push(GRABS[d][t.grab]); pts += SCORE.grabBase + SCORE.grabPerSec * Math.min(t.grabTime, 2.5); }
  if (t.airTime >= SCORE.minAir) pts += SCORE.airPerSec * t.airTime;
  if (!parts.length) { if (t.airTime < 0.9) return null; parts.push(t.airTime > 1.9 ? 'Huge Air' : 'Big Air'); }
  return { label: parts.join(' '), points: Math.round(pts / 10) * 10 };
}
export function medalFor(score: number, m: { bronze: number; silver: number; gold: number }): Medal { return score >= m.gold ? 'gold' : score >= m.silver ? 'silver' : score >= m.bronze ? 'bronze' : 'none'; }
/** Combo bank: tricks add to a pending pot and raise the multiplier. Ride clean until it banks; crash and it's gone. */
export class ScoreKeeper {
  score = 0; pending = 0; mult = 1; timer = 0; airTotal = 0; crashes = 0; nearMisses = 0; bestCombo = 0; bestTrick = ''; private bestPts = 0; private switchAt = false; private lastGrab = 0; private repeats = new Map<string, number>(); private acc = 0; private closed = false;
  onPopup: (p: TrickPopup) => void = () => {};
  constructor(readonly d: Discipline) {}
  private addTrick(label: string, pts: number, step = 1) {
    // Repeating the same trick is worth less, so variety pays
    const n = this.repeats.get(label) ?? 0; this.repeats.set(label, n + 1); pts = Math.round(pts * Math.max(0.1, 1 - n * 0.18) / 10) * 10;
    this.pending += pts; this.mult = Math.min(SCORE.maxMult, this.mult + step); this.timer = SCORE.comboTime; if (pts > this.bestPts) { this.bestPts = pts; this.bestTrick = label; } return pts;
  }
  bank() { if (this.pending > 0) { const v = Math.round(this.pending * this.mult); this.score += v; this.bestCombo = Math.max(this.bestCombo, v); if (this.mult > 2) this.onPopup({ label: `Combo x${this.mult} banked`, points: v, kind: 'bonus' }); } this.pending = 0; this.mult = 1; this.timer = 0; }
  private onX = 0; private onZ = 0;
  handle(e: RideEvent, r: Rider) {
    if (this.closed) return;
    if (e.type === 'jump') { this.switchAt = r.switchStance; }
    else if (e.type === 'land') { if (e.airTime > 0.3) this.airTotal += e.airTime; const t = rateTrick({ spin: r.airSpin, flip: r.airFlip, grab: this.lastGrab, grabTime: r.grabTime, airTime: e.airTime, switchTakeoff: this.switchAt }, this.d), sp = Math.max(0, Math.min(1, (r.speed - 4) / 6)); if (t && sp > 0.05) { const q = SCORE.quality[e.quality] * sp, p = this.addTrick(t.label, t.points * q); this.onPopup({ label: `${t.label}${e.quality === 'perfect' ? ' · Perfect' : e.quality === 'sketchy' ? ' · Sketchy' : ''}`, points: p, kind: 'trick' }); } this.lastGrab = 0; this.switchAt = r.switchStance; }
    else if (e.type === 'nearMiss') { this.nearMisses++; const p = this.addTrick('Near Miss', SCORE.nearMiss, 0.5 as number); this.mult = Math.min(SCORE.maxMult, Math.round(this.mult * 2) / 2); this.onPopup({ label: 'Near Miss', points: p, kind: 'bonus' }); }
    else if (e.type === 'railOn') { this.onX = r.x; this.onZ = r.z; if (this.pending > 0) this.timer = SCORE.comboTime; }
    else if (e.type === 'railOff') { if (e.time > 0.15) { const on = e.kind === 'log' ? 'Log ' : e.kind === 'box' ? 'Box ' : '', name = this.d === 'ski' ? `${on || 'Rail '}Slide` : e.side > 0.55 ? (on ? `${on}Slide` : 'Boardslide') : `${on}50-50`, slid = Math.hypot(r.x - this.onX, r.z - this.onZ), t = Math.min(e.time * 2.5, slid / 13) /* by the metre: creeping along a rail earns nothing extra */, p = this.addTrick(name, SCORE.railBase + t * SCORE.railPerSec + t * t * SCORE.railLong); this.onPopup({ label: e.time > 1.4 ? `Long ${name}` : name, points: p, kind: 'trick' }); } }
    else if (e.type === 'shortcut') { const p = this.addTrick('Drop-in', 600 + Math.round(e.drop) * 10); this.onPopup({ label: 'Drop-in', points: p, kind: 'bonus' }); }
    else if (e.type === 'crash') { this.crashes++; const lost = Math.round(this.pending * this.mult); this.pending = 0; this.mult = 1; this.timer = 0; this.lastGrab = 0; this.onPopup({ label: lost ? 'Combo lost' : 'Wipeout', points: -lost, kind: 'bad' }); }
    else if (e.type === 'recover' || e.type === 'reset') { this.switchAt = r.switchStance; this.lastGrab = 0; }
    else if (e.type === 'finish') { // A trick still in the air at the line counts as landed clean
      if (r.mode === 'air') { const t = rateTrick({ spin: r.airSpin, flip: r.airFlip, grab: this.lastGrab, grabTime: r.grabTime, airTime: r.airTime, switchTakeoff: this.switchAt }, this.d); if (t) this.onPopup({ label: t.label, points: this.addTrick(t.label, t.points), kind: 'trick' }); this.airTotal += r.airTime; }
      this.bank(); this.closed = true;
    }
  }
  update(r: Rider, dt: number) {
    if (r.mode === 'air' && r.grab) this.lastGrab = r.grab;
    if (r.mode === 'ground') { this.acc += (r.speed > 18 ? SCORE.speedPerSec * (r.speed - 18) / 10 : 0) * dt + (r.powder > 0.6 && r.speed > 9 && !r.offCourse ? SCORE.powderPerSec : 0) * dt; if (this.acc >= 10) { const p = Math.floor(this.acc / 10) * 10; this.acc -= p; if (this.pending > 0) this.pending += p; else this.score += p; }
      if (this.timer > 0) { this.timer -= dt; if (this.timer <= 0) this.bank(); } }
  }
}
