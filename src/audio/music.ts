/** Generative soundtrack: city-pop harmony over a drum-and-bass pulse, scheduled with lookahead. */
import { clamp, forget, glide, mtof, Synth } from './synth';

export type Scene = 'menu' | 'ride' | 'results' | 'off';
type Kind = Exclude<Scene, 'off'>;

// D major. Each chord: bass note, then a chord-tone ladder the keys, arp and lead all draw from.
interface Chord { bass: number; tones: number[] }
const ch = (bass: number, ...tones: number[]): Chord => ({ bass, tones });
const Gmaj9 = ch(43, 59, 62, 66, 69), A13 = ch(45, 61, 66, 67, 71), Fsm7 = ch(42, 57, 61, 64, 69), Bm9 = ch(47, 57, 61, 62, 66);
const Em9 = ch(40, 55, 59, 62, 66), Dmaj9 = ch(38, 57, 61, 64, 66), B7 = ch(47, 57, 60, 63, 66), Gm6 = ch(43, 58, 62, 64, 67), Asus = ch(45, 59, 62, 64, 67), D69 = ch(38, 57, 59, 64, 66);

interface Section { chords: Chord[]; lead: (number | null)[][]; half?: boolean }
const _ = null;
// Lead motifs are two bars of 8th notes, as indices up the chord ladder
const SECTIONS: Record<'A' | 'B' | 'C' | 'D', Section> = {
  A: { chords: [Gmaj9, A13, Fsm7, Bm9, Gmaj9, A13, Fsm7, Bm9], lead: [[4, _, 5, 6, _, 4, _, 3], [5, _, _, 4, 3, _, 2, _]] },
  B: { chords: [Em9, A13, Dmaj9, B7, Em9, A13, Dmaj9, D69], lead: [[7, 6, _, 4, _, _, 5, _], [6, _, 4, 3, _, 4, _, _]] },
  C: { chords: [Gmaj9, Gm6, Fsm7, B7, Em9, Fsm7, Gmaj9, Asus], lead: [[3, _, _, 5, _, 6, 7, _], [_, 6, 5, _, 4, _, 2, 3]] },
  D: { chords: [Bm9, Bm9, Gmaj9, Gmaj9, Em9, Em9, Asus, A13], lead: [[6, _, _, _, 4, _, _, _], [5, _, _, _, 3, _, 2, _]], half: true },
};
const FORM = ['A', 'A', 'B', 'A', 'C', 'B', 'D', 'C'] as const;
const MENU = [Gmaj9, A13, Fsm7, Bm9, Em9, Fsm7, Gmaj9, Asus, Gmaj9, Gm6, Dmaj9, B7, Em9, A13, Dmaj9, D69];
const RESULTS = [Em9, A13, Dmaj9, D69, Gmaj9, A13, Dmaj9, D69];
const BPM: Record<Kind, number> = { menu: 86, ride: 172, results: 92 };
const LAYERS = ['drums', 'bass', 'keys', 'arp', 'lead', 'air'] as const;
type LayerName = (typeof LAYERS)[number];
const LEVEL: Record<LayerName, number> = { drums: 0.55, bass: 0.55, keys: 0.6, arp: 0.5, lead: 0.55, air: 0.3 };

interface Player { kind: Kind; out: GainNode; layers: Record<LayerName, GainNode>; step: number; next: number; on: boolean; until: number }

export class Music {
  scene: Scene = 'off';
  private intensity = 0;
  private players: Record<Kind, Player>;
  private echo: DelayNode;
  constructor(private s: Synth, out: AudioNode) {
    // One shared tape-style echo for arp, lead and bells
    this.echo = s.ctx.createDelay(1); this.echo.delayTime.value = (60 / 172) * 0.75;
    const damp = s.filter('lowpass', 2800, 0.5), fb = s.gain(0.32, this.echo), wet = s.gain(0.45, out);
    this.echo.connect(damp); damp.connect(fb); damp.connect(wet);
    const player = (kind: Kind): Player => {
      const g = s.gain(0, out), layers = {} as Record<LayerName, GainNode>;
      for (const n of LAYERS) { layers[n] = s.gain(LEVEL[n], g); if (n === 'arp' || n === 'lead') layers[n].connect(s.gain(0.35, this.echo)); }
      return { kind, out: g, layers, step: 0, next: 0, on: false, until: 0 };
    };
    this.players = { menu: player('menu'), ride: player('ride'), results: player('results') };
  }

  set(scene: Scene, intensity: number | undefined, t: number) {
    if (intensity !== undefined) this.intensity = clamp(intensity);
    if (scene !== this.scene) {
      const old = this.scene === 'off' ? null : this.players[this.scene];
      if (old) { old.on = false; old.until = t + 1.2; this.fade(old.out.gain, 0, t, 1.1); }
      this.scene = scene;
      if (scene !== 'off') {
        const p = this.players[scene];
        p.on = true; p.step = 0; p.next = t + 0.05; this.fade(p.out.gain, 1, t, scene === 'ride' ? 0.35 : 1.2);
        glide(this.echo.delayTime, (60 / BPM[scene]) * 0.75, t, 0.4);
      }
    }
    if (this.scene === 'ride') this.mixRide(t);
  }
  private fade(p: AudioParam, to: number, t: number, dur: number) { const from = p.value; p.cancelScheduledValues(t); p.setValueAtTime(from, t); p.linearRampToValueAtTime(to, t + dur); forget(p); }
  /** How open each ride layer is at the current intensity. */
  private open(): Record<LayerName, number> {
    const i = this.intensity, o = (a: number) => clamp((i - a) / 0.15);
    return { drums: 0.8 + 0.2 * o(0.2), bass: 0.85 + 0.15 * o(0.3), keys: 1, arp: 0.3 + 0.7 * o(0.2), lead: o(0.4), air: o(0.7) };
  }
  private mixRide(t: number) { const o = this.open(), p = this.players.ride; for (const n of LAYERS) glide(p.layers[n].gain, LEVEL[n] * o[n], t, 0.35); }

  /** Schedule every step that starts before now + ahead. */
  tick(now: number, ahead: number) {
    for (const p of Object.values(this.players)) {
      if (!p.on && now >= p.until) continue;
      const dur = 60 / BPM[p.kind] / 4;
      if (p.next < now - 0.05) { const skipped = Math.ceil((now - p.next) / dur); p.step += skipped; p.next += skipped * dur; } // after a stall, skip rather than burst
      while (p.next < now + ahead) {
        if (p.kind === 'ride') this.ride(p, p.step, p.next, dur); else if (p.kind === 'menu') this.menu(p, p.step, p.next, dur); else this.results(p, p.step, p.next, dur);
        p.step++; p.next += dur;
      }
    }
  }

  private keys(to: AudioNode, c: Chord, t: number, len: number, peak: number) { for (const n of c.tones) this.s.tone(to, t, { f: mtof(n), peak, a: 0.006, d: len, fm: 1, fmAmt: 0.9 }); }
  private pad(to: AudioNode, c: Chord, t: number, len: number, peak: number) { c.tones.forEach((n, i) => this.s.tone(to, t, { f: mtof(n), type: 'triangle', peak, a: len * 0.3, h: len * 0.5, d: len * 0.45, detune: i % 2 ? 6 : -6 })); }
  private bass(to: AudioNode, note: number, t: number, len: number) {
    this.s.tone(to, t, { f: mtof(note), type: 'triangle', peak: 0.3, h: len * 0.6, d: len * 0.5 });
    this.s.tone(to, t, { f: mtof(note), peak: 0.16, h: len * 0.5, d: len * 0.5, fm: 1, fmAmt: 1.6 });
  }

  private ride(p: Player, step: number, t: number, d: number) {
    const s = this.s, L = p.layers, i = this.intensity, o = this.open();
    const st = step % 16, bar = Math.floor(step / 16), secN = Math.floor(bar / 8), inSec = bar % 8, sec = SECTIONS[FORM[secN % FORM.length]], pass = Math.floor(secN / FORM.length), c = sec.chords[inSec];
    const half = !!sec.half && inSec < 6, fill = inSec === 7 && st >= 12;
    // Drums: two-step break, half time in the breakdown
    if (st === 0 || (!half && st === 10) || (i > 0.6 && !half && st === 7 && bar % 2 === 1)) s.hit(L.drums, s.buf.kick, t, st === 7 ? 0.5 : 0.9);
    if (half ? st === 8 : st === 4 || st === 12) s.hit(L.drums, s.buf.snare, t, 0.65);
    else if (fill) s.hit(L.drums, s.buf.snare, t, 0.18 + (st - 12) * 0.1, 1.15);
    else if (i > 0.55 && (st === 7 || st === 9) && !half) s.hit(L.drums, s.buf.snare, t, 0.14, 1.3);
    if (st % 2 === 0) s.hit(L.drums, s.buf.hat, t, st % 4 === 2 ? 0.34 : 0.22); else if (i > 0.3) s.hit(L.drums, s.buf.hat, t, 0.13, 1.1);
    if (o.air > 0 && st % 8 === 6) s.hit(L.air, s.buf.open, t, 0.4);
    if (st === 0 && inSec === 0 && step > 0) s.hit(L.drums, s.buf.cymbal, t, 0.25 + i * 0.2);
    // Bass: syncopated, octave hops
    const riff: Record<number, [number, number]> = half ? { 0: [0, 6], 10: [0, 4] } : { 0: [0, 3], 3: [12, 2], 6: [0, 3], 10: [7, 1], 11: [12, 2], 14: [bar % 2 ? 10 : 7, 2] };
    if (riff[st]) this.bass(L.bass, c.bass + riff[st][0], t, d * riff[st][1]);
    // Electric piano comping
    if (st === 0) this.keys(L.keys, c, t, d * 7, 0.085);
    else if (!half && (st === 7 || st === 10)) this.keys(L.keys, c, t, d * 1.6, 0.06);
    // Arpeggio
    if (o.arp > 0 && (i > 0.3 || st % 2 === 0)) {
      const ladder = [0, 1, 2, 3, 2, 1, 3, 2], k = ladder[(st + (secN % 2) * 3) % 8];
      s.tone(L.arp, t, { f: mtof(c.tones[k] + 12 + (i > 0.75 && st % 4 === 2 ? 12 : 0)), type: 'square', peak: st % 4 === 0 ? 0.06 : 0.04, d: d * 1.4 });
    }
    // Lead: rests on the first pass of a repeated A, varies on later cycles
    if (o.lead > 0 && st % 2 === 0) {
      const motif = sec.lead[(bar + pass) % 2], k = motif[st / 2];
      if (k !== null) {
        const note = c.tones[k % 4] + 12 * (1 + Math.floor(k / 4)) - (pass % 2 && inSec >= 4 ? 12 : 0);
        let len = 2; while (st / 2 + len / 2 < 8 && motif[st / 2 + len / 2] === null && len < 6) len += 2;
        s.tone(L.lead, t, { f: mtof(note), type: 'sawtooth', peak: 0.05, a: 0.012, h: d * len * 0.6, d: d * len * 0.6 });
        s.tone(L.lead, t, { f: mtof(note), type: 'square', peak: 0.035, a: 0.012, h: d * len * 0.6, d: d * len * 0.6, detune: 9 });
      }
    }
  }

  private menu(p: Player, step: number, t: number, d: number) {
    const s = this.s, L = p.layers, st = step % 16, bar = Math.floor(step / 16), c = MENU[bar % MENU.length];
    if (st === 0) { this.pad(L.keys, c, t, d * 16, 0.11); this.bass(L.bass, c.bass, t, d * 9); }
    if (st === 10) this.bass(L.bass, c.bass + 7, t, d * 4);
    if (st % 2 === 0 && [0, 3, 6, 8, 11, 14].includes((st + (bar % 2) * 2) % 16)) s.tone(L.arp, t, { f: mtof(c.tones[(st / 2 + bar) % 4] + 12), peak: 0.09, d: d * 6, fm: 3, fmAmt: 0.4 });
    if (bar >= 4 && st % 4 === 2) s.hit(L.drums, s.buf.hat, t, 0.14);
    if (bar >= 4 && st === 8) s.hit(L.drums, s.buf.rim, t, 0.16);
  }

  private results(p: Player, step: number, t: number, d: number) {
    const s = this.s, L = p.layers, st = step % 16, bar = Math.floor(step / 16), c = RESULTS[bar % RESULTS.length];
    if (st === 0) { this.pad(L.keys, c, t, d * 16, 0.08); this.keys(L.keys, c, t, d * 9, 0.08); this.bass(L.bass, c.bass, t, d * 7); }
    if (st === 10) { this.keys(L.keys, c, t, d * 4, 0.05); this.bass(L.bass, c.bass + 12, t, d * 3); }
    if (st % 4 === 2) s.tone(L.arp, t, { f: mtof(c.tones[3 - ((st >> 2) % 4)] + 12), peak: 0.08, d: d * 5, fm: 3, fmAmt: 0.4 });
    if (st === 0 || st === 8) s.hit(L.drums, s.buf.kick, t, 0.4);
    if (st === 4 || st === 12) s.hit(L.drums, s.buf.rim, t, 0.3);
    if (st % 2 === 0) s.hit(L.drums, s.buf.hat, t, 0.16);
  }
}
