/** Continuous ride layers: persistent nodes whose levels follow the rider every frame. */
import type { AudioState } from '../core/contracts';
import { clamp, glide, Synth } from './synth';

export type LayerName = 'hiss' | 'body' | 'carve' | 'powder' | 'skid' | 'wind' | 'whistle' | 'rail';
interface Layer { gain: GainNode; filters: BiquadFilterNode[] }

export class RideLayers {
  private layers: Record<LayerName, Layer>;
  private railTones: OscillatorNode[] = [];
  private railOn = false; private wood = false;
  constructor(private s: Synth, out: AudioNode) {
    const layer = (bufs: [AudioBuffer, number, BiquadFilterType, number, number][], am?: [number, number]): Layer => {
      const gain = s.gain(0, out); let into: AudioNode = gain;
      if (am) { const a = s.gain(1 - am[1], gain); s.osc('triangle', am[0], s.gain(am[1], a.gain)); into = a; }
      const filters = bufs.map(([b, offset, type, freq, q]) => { const f = s.filter(type, freq, q, into); s.loop(b, offset, f); return f; });
      return { gain, filters };
    };
    const { white, pink } = s.buf;
    this.layers = {
      hiss: layer([[white, 0, 'highpass', 2600, 0.5]]),
      body: layer([[pink, 0.4, 'bandpass', 600, 0.7]]),
      carve: layer([[white, 0.7, 'bandpass', 3200, 3.5], [white, 1.9, 'bandpass', 4700, 5]], [27, 0.3]),
      powder: layer([[pink, 1.3, 'lowpass', 700, 0.6]], [1.7, 0.2]),
      skid: layer([[white, 2.3, 'bandpass', 1100, 1.1], [pink, 2.1, 'bandpass', 420, 1.4]], [38, 0.45]),
      wind: layer([[pink, 2.8, 'bandpass', 350, 0.6], [pink, 0.9, 'lowpass', 220, 0.8]], [0.43, 0.18]),
      whistle: layer([[white, 1.1, 'bandpass', 900, 7]], [0.71, 0.3]),
      rail: { gain: s.gain(0, out), filters: [] },
    };
    // Rail: inharmonic partials shimmering against each other, plus grinding grit
    const g = this.layers.rail.gain, grit = s.gain(0.7, g);
    s.osc('sine', 61, s.gain(0.3, grit.gain));
    for (const [f, a, type] of [[311, 0.2, 'sawtooth'], [847, 0.22, 'square'], [1391, 0.16, 'sine'], [2213, 0.12, 'sine'], [3377, 0.07, 'sine']] as const) {
      const low = s.filter('highpass', 500, 0.7, grit), lvl = s.gain(a, low), o = s.osc(type, f, lvl); this.railTones.push(o);
    }
    s.loop(white, 0.2, s.filter('bandpass', 2900, 2.5, grit));
  }
  set(name: LayerName, level: number, t: number, tau: number) { glide(this.layers[name].gain.gain, level, t, tau); }
  private freq(name: LayerName, i: number, f: number, t: number) { glide(this.layers[name].filters[i].frequency, f, t, 0.08); }

  /** Metal rings; wood is a low scrape. */
  rail(on: boolean, t: number, wood = this.wood) {
    if (on === this.railOn) return;
    this.railOn = on; this.wood = wood; this.set('rail', on ? (wood ? 0.06 : 0.27) : 0, t, on ? 0.012 : 0.04);
  }
  silence(t: number) { this.railOn = false; for (const n of Object.keys(this.layers) as LayerName[]) this.set(n, 0, t, 0.05); }

  update(st: AudioState, t: number) {
    const speed = clamp(st.speed, 0, 50), v = clamp(speed / 34, 0, 1.25), ski = st.discipline === 'ski';
    const ground = st.mode === 'ground' ? 1 : 0, air = st.mode === 'air', crash = st.mode === 'crash';
    const powder = clamp(st.powder), lean = clamp(Math.abs(st.lean)), slip = clamp(st.slip), brake = clamp(st.brake), tuck = clamp(st.tuck), wind = clamp(st.wind);
    const moving = clamp(speed / 6);
    // Snow contact leaves fast on take-off and comes back faster on touchdown
    const tau = ground ? 0.025 : 0.045;
    const snow = ground * moving;
    this.set('hiss', snow * Math.pow(v, 1.1) * (ski ? 0.2 : 0.11) * (1 - 0.6 * powder), t, tau);
    this.set('body', snow * Math.sqrt(v) * (ski ? 0.2 : 0.42) * (1 - 0.3 * powder), t, tau);
    this.freq('hiss', 0, (ski ? 2900 : 1500) + v * 900 - powder * 700, t);
    this.freq('body', 0, (ski ? 800 : 380) + v * 300, t);
    const edge = clamp((lean - 0.12) / 0.75);
    this.set('carve', snow * edge * (0.35 + 0.65 * clamp(v * 1.4)) * (1 - 0.7 * powder) * (ski ? 0.7 : 0.62), t, tau);
    this.freq('carve', 0, (ski ? 3000 : 1250) + edge * (ski ? 700 : 350) + slip * 300, t);
    this.freq('carve', 1, (ski ? 4700 : 1850) + edge * (ski ? 900 : 400), t);
    this.set('powder', snow * powder * (0.25 + 0.75 * clamp(v * 1.3)) * 0.55, t, ground ? 0.07 : 0.05);
    this.freq('powder', 0, (ski ? 850 : 560) + v * 500, t);
    const skid = Math.max(brake, clamp((slip - 0.2) * 1.6));
    this.set('skid', (ground * skid * clamp(speed / 14) * 0.85 + (crash ? clamp(speed / 16) * 0.35 : 0)) * (1 - 0.4 * powder), t, tau);
    this.freq('skid', 0, (ski ? 1350 : 900) + v * 500, t);
    const roar = Math.pow(v, 1.8) * (0.75 + 0.45 * tuck) * (air ? 1.5 : 1);
    this.set('wind', roar * 0.75 + wind * 0.05 + (air ? 0.12 : 0), t, air ? 0.09 : 0.14);
    this.freq('wind', 0, 260 + v * 620 + tuck * 220 + (air ? 120 : 0), t);
    this.set('whistle', clamp((v - 0.35) * 1.5) * (0.25 + 0.75 * tuck + (air ? 0.5 : 0)) * 0.16, t, 0.12);
    this.freq('whistle', 0, 700 + v * 900, t);
    this.rail(st.mode === 'rail', t);
    if (st.mode === 'rail') this.railTones.forEach(o => glide(o.detune, -250 + v * 500, t, 0.08));
  }
}
