/** Shared Web Audio helpers: procedural buffers, smoothing and self-releasing voices. */
export const clamp = (v: number, a = 0, b = 1) => (v > a ? (v < b ? v : b) : a); // NaN falls to `a`
export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

const targets = new WeakMap<AudioParam, number>();
/** Zipper-free parameter change. Skips redundant automation so per-frame calls stay cheap. */
export function glide(p: AudioParam, v: number, t: number, tau: number) {
  if (!Number.isFinite(v)) return;
  const last = targets.get(p);
  if (last !== undefined && Math.abs(last - v) <= Math.abs(v) * 0.004 + (v === 0 ? 0 : 1e-5)) return;
  targets.set(p, v); p.setTargetAtTime(v, t, tau);
}
/** Forget the cached target after scheduling a parameter by hand. */
export const forget = (p: AudioParam) => targets.delete(p);

function buffer(ctx: BaseAudioContext, seconds: number, fill: (t: number, i: number) => number) {
  const sr = ctx.sampleRate, b = ctx.createBuffer(1, Math.ceil(seconds * sr), sr), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = fill(i / sr, i);
  return b;
}
function seeded(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; }; }

export interface Buffers { white: AudioBuffer; pink: AudioBuffer; kick: AudioBuffer; snare: AudioBuffer; hat: AudioBuffer; open: AudioBuffer; cymbal: AudioBuffer; rim: AudioBuffer }
export function makeBuffers(ctx: BaseAudioContext): Buffers {
  const r = seeded(1234567), white = buffer(ctx, 3, () => r() * 0.7);
  let b0 = 0, b1 = 0, b2 = 0;
  const pink = buffer(ctx, 4, () => { const w = r(); b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; return (b0 + b1 + b2 + w * 0.1848) * 0.16; });
  // Loop seams: blend the tail into the head so the loop point is silent of steps
  for (const b of [white, pink]) { const d = b.getChannelData(0), n = 512; for (let i = 0; i < n; i++) { const k = i / n; d[d.length - n + i] = d[d.length - n + i] * (1 - k) + d[0] * k; } }
  // Drums: all start at zero and end at zero
  const env = (t: number, len: number, decay: number) => Math.min(1, t / 0.0015) * Math.exp(-t / decay) * Math.min(1, (len - t) / 0.01);
  const drum = (len: number, decay: number, f: (t: number) => number) => buffer(ctx, len, t => Math.max(-1, Math.min(1, f(t) * env(t, len, decay))));
  let ph = 0; const kick = drum(0.3, 0.09, t => { ph += 2 * Math.PI * (48 + 120 * Math.exp(-t / 0.028)) / ctx.sampleRate; return Math.sin(ph) * 1.1 + (t < 0.004 ? r() * 0.25 : 0); });
  let lp = 0; const snare = drum(0.24, 0.06, t => { const w = r(); lp += (w - lp) * 0.3; return (w - lp) * 0.75 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t / 0.04) * 0.6 + Math.sin(2 * Math.PI * 330 * t) * Math.exp(-t / 0.025) * 0.3; });
  let p1 = 0, p2 = 0; const hp = () => { const w = r(), y = w - 2 * p1 + p2; p2 = p1; p1 = w; return y * 0.3; };
  const hat = drum(0.07, 0.014, hp), open = drum(0.3, 0.08, hp);
  let q = 0; const cymbal = drum(1.4, 0.35, t => { const w = r(), y = w - q; q = w; return (y * 0.45 + Math.sin(2 * Math.PI * 5273 * t) * 0.08 + Math.sin(2 * Math.PI * 7411 * t) * 0.07) * Math.min(1, t / 0.008); });
  const rim = drum(0.08, 0.012, t => Math.sin(2 * Math.PI * 1760 * t) * 0.6 + r() * 0.15);
  return { white, pink, kick, snare, hat, open, cymbal, rim };
}

/** A context plus voice bookkeeping: every one-shot disconnects itself when its sources end. */
export class Synth {
  live = 0;
  readonly buf: Buffers;
  constructor(readonly ctx: BaseAudioContext) { this.buf = makeBuffers(ctx); }
  gain(value: number, to?: AudioNode | AudioParam) { const g = this.ctx.createGain(); g.gain.value = value; if (to) g.connect(to as AudioNode); return g; }
  filter(type: BiquadFilterType, freq: number, q: number, to?: AudioNode) { const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; if (to) f.connect(to); return f; }
  /** Persistent oscillator or noise loop for continuous layers. */
  osc(type: OscillatorType, freq: number, to?: AudioNode | AudioParam) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq; if (to) o.connect(to as AudioNode); o.start(); return o; }
  loop(buf: AudioBuffer, offset: number, to: AudioNode, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, offset % buf.duration); return s; }
  /** Disconnect `nodes` once `last` has finished. */
  release(last: AudioScheduledSourceNode, nodes: AudioNode[]) { this.live++; last.onended = () => { this.live--; for (const n of nodes) n.disconnect(); }; }
  /** Attack / hold / exponential decay envelope. Returns the time it is safe to stop. */
  env(p: AudioParam, t: number, peak: number, attack: number, hold: number, decay: number) {
    p.value = 0; p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + attack); p.setValueAtTime(peak, t + attack + hold);
    p.setTargetAtTime(0, t + attack + hold, decay / 5); const end = t + attack + hold + decay; p.setTargetAtTime(0, end, 0.004); return end + 0.03;
  }
  /** One pitched note: oscillator -> envelope -> destination, with optional glide and FM. */
  tone(to: AudioNode, t: number, o: { f: number; to?: number; type?: OscillatorType; peak: number; a?: number; h?: number; d: number; fm?: number; fmAmt?: number; detune?: number }) {
    const c = this.ctx, osc = c.createOscillator(), g = this.gain(0, to), nodes: AudioNode[] = [osc, g];
    osc.type = o.type ?? 'sine'; osc.frequency.setValueAtTime(o.f, t); if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.a ?? 0.004) + (o.h ?? 0) + o.d * 0.6); if (o.detune) osc.detune.value = o.detune;
    osc.connect(g); const end = this.env(g.gain, t, o.peak, o.a ?? 0.004, o.h ?? 0, o.d);
    if (o.fm) { const m = c.createOscillator(), mg = this.gain(0, osc.frequency); m.frequency.value = o.f * o.fm; mg.gain.setValueAtTime(o.f * (o.fmAmt ?? 1), t); mg.gain.setTargetAtTime(o.f * (o.fmAmt ?? 1) * 0.15, t, o.d / 4); m.connect(mg); m.start(t); m.stop(end); nodes.push(m, mg); }
    osc.start(t); osc.stop(end); this.release(osc, nodes);
  }
  /** Filtered noise burst with a frequency sweep. */
  noise(to: AudioNode, t: number, o: { type?: BiquadFilterType; f: number; to?: number; q?: number; peak: number; a?: number; h?: number; d: number; am?: number; pink?: boolean; pan?: [number, number] }) {
    const c = this.ctx, s = c.createBufferSource(), f = this.filter(o.type ?? 'bandpass', o.f, o.q ?? 1), g = this.gain(0), nodes: AudioNode[] = [s, f, g];
    s.buffer = o.pink ? this.buf.pink : this.buf.white; s.loop = true; s.connect(f); f.connect(g);
    const dur = (o.a ?? 0.004) + (o.h ?? 0) + o.d; f.frequency.setValueAtTime(o.f, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const end = this.env(g.gain, t, o.peak, o.a ?? 0.004, o.h ?? 0, o.d); let out: AudioNode = g;
    if (o.am) { const amp = this.gain(0.6), lfo = c.createOscillator(), depth = this.gain(0.4, amp.gain); lfo.type = 'triangle'; lfo.frequency.value = o.am; lfo.connect(depth); lfo.start(t); lfo.stop(end); g.connect(amp); out = amp; nodes.push(amp, lfo, depth); }
    if (o.pan && 'createStereoPanner' in c) { const p = c.createStereoPanner(); p.pan.setValueAtTime(o.pan[0], t); p.pan.linearRampToValueAtTime(o.pan[1], t + dur); out.connect(p); out = p; nodes.push(p); }
    out.connect(to); s.start(t, Math.random() * 2); s.stop(end); this.release(s, nodes);
  }
  /** Play a pre-rendered buffer. */
  hit(to: AudioNode, b: AudioBuffer, t: number, level: number, rate = 1) {
    const s = this.ctx.createBufferSource(), g = this.gain(level, to); s.buffer = b; s.playbackRate.value = rate; s.connect(g); s.start(t); this.release(s, [s, g]);
  }
}
