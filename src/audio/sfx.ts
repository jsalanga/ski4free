/** One-shot event and UI sounds. Pitched ones sit in D major, the key of the soundtrack. */
import type { RideEvent } from '../core/types';
import { clamp, mtof, Synth } from './synth';

export type UiName = 'hover' | 'select' | 'back' | 'start' | 'medal' | 'count' | 'go' | 'trick' | 'combo';

const bell = (s: Synth, out: AudioNode, t: number, note: number, peak: number, d: number) => s.tone(out, t, { f: mtof(note), peak, d, fm: 3.01, fmAmt: 0.7 });
const run = (s: Synth, out: AudioNode, t: number, notes: number[], gap: number, peak: number, d: number, type: OscillatorType = 'triangle') => notes.forEach((n, i) => s.tone(out, t + i * gap, { f: mtof(n), type, peak, d }));

export function playUi(s: Synth, out: AudioNode, name: UiName, t: number) {
  switch (name) {
    case 'hover': s.tone(out, t, { f: mtof(93), peak: 0.07, d: 0.045 }); break;
    case 'select': run(s, out, t, [81, 86], 0.055, 0.2, 0.14); break;
    case 'back': run(s, out, t, [81, 74], 0.06, 0.18, 0.12); break;
    case 'start': run(s, out, t, [74, 78, 81, 86, 90], 0.06, 0.17, 0.3); s.noise(out, t, { f: 600, to: 5000, q: 1.2, peak: 0.12, a: 0.25, d: 0.2 }); break;
    case 'count': s.tone(out, t, { f: mtof(74), type: 'square', peak: 0.11, h: 0.07, d: 0.12 }); s.tone(out, t, { f: mtof(86), peak: 0.1, h: 0.07, d: 0.12 }); break;
    case 'go': for (const n of [74, 81, 86, 90]) s.tone(out, t, { f: mtof(n), type: 'square', peak: 0.075, h: 0.18, d: 0.35 }); s.noise(out, t, { type: 'highpass', f: 3000, peak: 0.1, d: 0.35 }); break;
    case 'trick': run(s, out, t, [78, 83, 88], 0.045, 0.15, 0.16); break;
    case 'combo': [86, 90, 93].forEach((n, i) => bell(s, out, t + 0.02 + i * 0.04, n, 0.09, 0.22)); break;
    case 'medal': [74, 78, 81, 86].forEach((n, i) => bell(s, out, t + i * 0.11, n, 0.17, 0.5)); for (const n of [86, 90, 93, 98]) bell(s, out, t + 0.48, n, 0.09, 1.1); break;
  }
}

export function playEvent(s: Synth, out: AudioNode, e: RideEvent, t: number) {
  switch (e.type) {
    case 'jump': {
      const p = clamp(e.power);
      s.noise(out, t, { f: 350, to: 1600 + p * 1800, q: 1.3, peak: 0.6 + p * 0.6, a: 0.07, d: 0.22 + p * 0.2 });
      s.tone(out, t, { f: 130 + p * 50, to: 260 + p * 120, type: 'triangle', peak: 0.24 + p * 0.14, d: 0.11 });
      break;
    }
    case 'land': {
      const k = clamp(e.impact / 16), lvl = 0.3 + 0.7 * k;
      s.tone(out, t, { f: 120 + 30 * k, to: 42, peak: 0.75 * lvl, a: 0.003, d: 0.2 + 0.2 * k });
      s.noise(out, t, { type: 'lowpass', f: 2600, to: 350, q: 0.7, peak: 0.75 * lvl, d: 0.18 + 0.22 * k, pink: true });
      s.noise(out, t, { type: 'highpass', f: 2500, peak: 0.22 * lvl, d: 0.14 + 0.1 * k });
      if (e.quality === 'perfect') { [86, 90, 93, 98].forEach((n, i) => bell(s, out, t + 0.05 + i * 0.055, n, 0.14, 0.55)); }
      else if (e.quality === 'clean') bell(s, out, t + 0.04, 86, 0.07, 0.18);
      else s.noise(out, t + 0.04, { f: 1700, to: 800, q: 2.5, peak: 0.45, h: 0.12, d: 0.25, am: 31 });
      break;
    }
    case 'crash': {
      [0, 0.17, 0.39, 0.66, 0.98].forEach((d, i) => {
        const k = 1 - i * 0.17;
        s.tone(out, t + d, { f: 140 - i * 9, to: 40, peak: 0.6 * k, d: 0.18 });
        s.noise(out, t + d, { type: 'lowpass', f: 3500 - i * 450, to: 300, peak: 0.6 * k, d: 0.2, pink: true });
      });
      s.noise(out, t, { f: 2400, to: 500, q: 0.8, peak: 0.35, a: 0.02, h: 0.3, d: 0.7, am: 17 });
      if (e.reason === 'tree') { s.tone(out, t, { f: 196, to: 150, type: 'triangle', peak: 0.5, d: 0.16 }); s.noise(out, t, { f: 900, q: 6, peak: 0.6, d: 0.09 }); }
      else if (e.reason === 'tower') for (const f of [233, 617, 1103, 1789]) s.tone(out, t, { f, peak: 0.16, d: 0.8 });
      break;
    }
    case 'nearMiss': {
      const k = 1 - clamp(e.distance / 2.6) * 0.6, side = Math.random() < 0.5 ? -0.85 : 0.85;
      s.noise(out, t, { f: 2600, to: 420, q: 1.6, peak: 1.9 * k, a: 0.11, d: 0.24, pan: [side, -side] });
      s.tone(out, t, { f: 520, to: 240, type: 'sine', peak: 0.14 * k, a: 0.1, d: 0.22 });
      break;
    }
    case 'recover': run(s, out, t, [69, 74, 78], 0.08, 0.13, 0.22); s.noise(out, t, { f: 500, to: 2000, peak: 0.25, a: 0.12, d: 0.15 }); break;
    case 'railOn': if (e.kind === 'log') { s.tone(out, t, { f: 190, to: 95, peak: 0.4, d: 0.16 }); s.noise(out, t, { f: 700, q: 1, peak: 0.35, d: 0.1 }); break; } s.tone(out, t, { f: 1760, peak: 0.16, d: 0.2, fm: 1.41, fmAmt: 1.5 }); s.noise(out, t, { f: 3000, q: 1.5, peak: 0.25, d: 0.07 }); break;
    case 'railOff': if (e.kind === 'log') break; s.tone(out, t, { f: 1175, peak: 0.1, d: 0.14, fm: 1.41, fmAmt: 1 }); break;
    case 'offCourse': run(s, out, t, [71, 66], 0.16, 0.14, 0.18, 'square'); break;
    case 'reset': s.noise(out, t, { f: 3000, to: 300, q: 1, peak: 0.6, a: 0.08, d: 0.3 }); break;
    case 'finish': {
      run(s, out, t, [74, 78, 81, 86, 90, 93], 0.07, 0.15, 0.3);
      for (const n of [74, 78, 81, 85, 88]) s.tone(out, t + 0.45, { f: mtof(n), type: 'triangle', peak: 0.09, a: 0.02, h: 0.25, d: 1.1 });
      s.noise(out, t + 0.4, { type: 'highpass', f: 5000, peak: 0.14, a: 0.05, d: 1.1 });
      break;
    }
  }
}

export type YetiSound = 'roar' | 'step' | 'grab' | 'gulp' | 'giveup';
/** A big throat: rough low tones under growling noise. */
const growl = (s: Synth, out: AudioNode, t: number, f: number, to: number, d: number, v: number) => {
  s.tone(out, t, { f, to, type: 'sawtooth', peak: 0.3 * v, a: 0.06, h: d * 0.4, d: d * 0.6 }); s.tone(out, t, { f: f * 1.5, to: to * 1.46, type: 'square', peak: 0.1 * v, a: 0.08, h: d * 0.3, d: d * 0.6 });
  s.noise(out, t, { f: f * 6, to: to * 5, q: 1.1, peak: 0.9 * v, a: 0.07, h: d * 0.4, d: d * 0.6, am: 27, pink: true });
};
export function playYeti(s: Synth, out: AudioNode, name: YetiSound, near: number, t: number) {
  const v = clamp(near);
  switch (name) {
    case 'roar': growl(s, out, t, 95, 150, 0.45, 0.9); growl(s, out, t + 0.4, 150, 62, 1.0, 1); break;
    case 'step': s.tone(out, t, { f: 78, to: 34, peak: 0.15 + 0.6 * v * v, d: 0.16 }); s.noise(out, t, { type: 'lowpass', f: 900, to: 250, peak: 0.1 + 0.4 * v * v, d: 0.12, pink: true }); break;
    case 'grab': growl(s, out, t, 130, 80, 0.35, 0.9); s.noise(out, t, { f: 500, to: 2400, q: 1, peak: 0.5, a: 0.05, d: 0.15 }); break;
    case 'gulp': for (const [i, d] of [0, 0.19, 0.37].entries()) s.noise(out, t + d, { f: 1500 - i * 250, q: 2, peak: 0.7, d: 0.06 }); s.tone(out, t + 0.62, { f: 210, to: 85, peak: 0.5, a: 0.03, d: 0.22 }); growl(s, out, t + 1.15, 85, 58, 0.4, 0.55); break;
    case 'giveup': growl(s, out, t, 120, 55, 0.8, 0.55); break;
  }
}
