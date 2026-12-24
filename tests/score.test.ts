import { describe, expect, it } from 'vitest';
import { Rider } from '../src/game/rider';
import { medalFor, rateTrick, SCORE, ScoreKeeper } from '../src/game/score';
import { slopeWorld } from './helpers';
const base = { spin: 0, flip: 0, grab: 0, grabTime: 0, airTime: 1, switchTakeoff: false }, T = Math.PI * 2;
const rider = () => { const r = new Rider(slopeWorld(10), 'board'); r.vz = 14; r.speed = 14; return r; };
const land = (s: ScoreKeeper, r: Rider, spin = Math.PI, quality: 'perfect' | 'clean' | 'sketchy' = 'clean') => { r.airSpin = spin; s.handle({ type: 'land', quality, impact: 3, airTime: 1 }, r); };
describe('tricks', () => {
  it('names spins, flips and grabs', () => { expect(rateTrick({ ...base, spin: T }, 'ski')!.label).toBe('360'); expect(rateTrick({ ...base, flip: -T }, 'ski')!.label).toBe('Backflip'); expect(rateTrick({ ...base, flip: T * 2 }, 'ski')!.label).toBe('Double Frontflip'); expect(rateTrick({ ...base, spin: T, grab: 1, grabTime: 0.5 }, 'board')!.label).toBe('360 Indy'); expect(rateTrick({ ...base, spin: T, switchTakeoff: true }, 'board')!.label).toBe('Switch 360'); });
  it('ignores tiny hops and rewards bigger spins more than linearly', () => { expect(rateTrick({ ...base, airTime: 0.4 }, 'ski')).toBeNull(); const p = (n: number) => rateTrick({ ...base, spin: Math.PI * n }, 'ski')!.points; expect(p(4)).toBeGreaterThan(p(2) * 1.8); });
});
describe('combo', () => {
  it('multiplies pending points when banked', () => { const s = new ScoreKeeper('board'), r = rider(); land(s, r); land(s, r, T); const v = Math.round(s.pending * s.mult); expect(s.mult).toBe(3); s.bank(); expect(s.score).toBe(v); expect(s.pending).toBe(0); expect(s.mult).toBe(1); });
  it('banks by itself after riding clean', () => { const s = new ScoreKeeper('board'), r = rider(); land(s, r); for (let t = 0; t < SCORE.comboTime + 0.1; t += 1 / 120) s.update(r, 1 / 120); expect(s.score).toBeGreaterThan(0); expect(s.pending).toBe(0); });
  it('loses the pot on a crash but keeps banked score', () => { const s = new ScoreKeeper('board'), r = rider(); land(s, r); s.bank(); const v = s.score; land(s, r, T); s.handle({ type: 'crash', reason: 'landing' }, r); expect(s.score).toBe(v); expect(s.pending).toBe(0); expect(s.crashes).toBe(1); });
  it('pays more for clean landings and less for repeats', () => { const q = (k: 'perfect' | 'sketchy') => { const s = new ScoreKeeper('board'); land(s, rider(), T, k); return s.pending; }; expect(q('perfect')).toBeGreaterThan(q('sketchy') * 2); const s = new ScoreKeeper('board'), r = rider(); land(s, r); const a = s.pending; land(s, r); expect(s.pending - a).toBeLessThan(a); });
  it('caps the multiplier and banks at the finish', () => { const s = new ScoreKeeper('board'), r = rider(); for (let i = 0; i < 30; i++) land(s, r, Math.PI * (1 + i % 5)); expect(s.mult).toBe(SCORE.maxMult); s.handle({ type: 'finish' }, r); expect(s.score).toBeGreaterThan(0); });
  it('awards medals at thresholds', () => { const m = { bronze: 10, silver: 20, gold: 30 }; expect([5, 10, 25, 30].map(v => medalFor(v, m))).toEqual(['none', 'bronze', 'silver', 'gold']); });
});
