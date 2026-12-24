/** The mix: buses, ducking, limiter, and the glue between game calls and sound. Works on any BaseAudioContext. */
import type { AudioState, GameAudio } from '../core/contracts';
import type { RideEvent } from '../core/types';
import { Music, type Scene } from './music';
import { RideLayers } from './ride';
import { playEvent, playUi, playYeti, type UiName, type YetiSound } from './sfx';
import { clamp, glide, Synth } from './synth';

const MUSIC_TRIM = 0.75, SFX_TRIM = 0.9, OPEN = 18000;
const GAP: Partial<Record<UiName | RideEvent['type'], number>> = { hover: 0.04, trick: 0.06, combo: 0.08, nearMiss: 0.12, land: 0.08, offCourse: 1 };

export class AudioEngine implements GameAudio {
  readonly synth: Synth;
  private ride: RideLayers;
  private score: Music;
  private musicIn: GainNode; private musicTone: BiquadFilterNode; private musicDuck: GainNode; private musicVol: GainNode;
  private gate: GainNode; private sfxVol: GainNode; private uiIn: GainNode; private fxIn: GainNode; private mute: GainNode;
  private open: number; private lastUpdate = -1; private riding = false; private wasAir = false; private lastPlayed = new Map<string, number>();

  constructor(readonly ctx: BaseAudioContext) {
    const s = (this.synth = new Synth(ctx));
    this.open = Math.min(OPEN, ctx.sampleRate * 0.45);
    // master: limiter -> makeup trim -> soft ceiling -> mute
    this.mute = s.gain(1, ctx.destination);
    const ceiling = ctx.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) { const x = i / 1024 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.2 * Math.tanh((a - 0.75) / 0.2)); }
    ceiling.curve = curve; ceiling.connect(this.mute);
    const trim = s.gain(0.75, ceiling), limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8; limiter.knee.value = 6; limiter.ratio.value = 16; limiter.attack.value = 0.002; limiter.release.value = 0.18; limiter.connect(trim);
    // music: scenes -> tone filter -> duck -> volume
    this.musicVol = s.gain(0.6 * MUSIC_TRIM, limiter); this.musicDuck = s.gain(1, this.musicVol);
    this.musicTone = s.filter('lowpass', this.open, 0.5, this.musicDuck); this.musicIn = s.gain(1, this.musicTone);
    // sfx: ride layers and events pass the pause gate, UI does not
    this.sfxVol = s.gain(0.8 * SFX_TRIM, limiter); this.uiIn = s.gain(1, this.sfxVol); this.gate = s.gain(1, this.sfxVol); this.fxIn = s.gain(1, this.gate);
    this.ride = new RideLayers(s, this.gate); this.score = new Music(s, this.musicIn);
  }

  unlock() {}
  private get now() { return this.ctx.currentTime; }

  setVolumes(music: number, sfx: number, muted: boolean, instant = false) {
    const t = this.now, m = Math.pow(clamp(music), 1.3) * 1.15 * MUSIC_TRIM, f = Math.pow(clamp(sfx), 1.3) * 1.3 * SFX_TRIM;
    const set = (p: AudioParam, v: number) => { const from = p.value; p.cancelScheduledValues(t); if (instant) { p.value = v; p.setValueAtTime(v, t); } else { p.setValueAtTime(from, t); p.linearRampToValueAtTime(v, t + 0.06); } };
    set(this.musicVol.gain, m); set(this.sfxVol.gain, f); set(this.mute.gain, muted ? 0 : 1);
  }

  update(st: AudioState, _dt: number) {
    const t = this.now; this.lastUpdate = t; this.riding = true;
    this.ride.update(st, t);
    glide(this.gate.gain, st.paused ? 0 : 1, t, 0.04);
    const air = st.mode === 'air' && !st.paused;
    if (this.score.scene === 'ride') glide(this.musicTone.frequency, st.paused ? 650 : air ? 3800 : this.open, t, st.paused ? 0.08 : air ? 0.25 : this.wasAir ? 0.03 : 0.1);
    else glide(this.musicTone.frequency, st.paused ? 650 : this.open, t, 0.1);
    this.wasAir = air;
  }

  /** The ride is over or has stalled: fade its layers and open the music back up. */
  private endRide() {
    const t = this.now; this.riding = false; this.ride.silence(t);
  }

  private fresh(key: UiName | RideEvent['type']) {
    const gap = GAP[key], t = this.now; if (!gap) return true;
    if (t - (this.lastPlayed.get(key) ?? -9) < gap) return false;
    this.lastPlayed.set(key, t); return true;
  }

  private duck(depth: number, hold: number) {
    const p = this.musicDuck.gain, t = this.now;
    p.cancelScheduledValues(t); p.setTargetAtTime(depth, t, 0.025); p.setTargetAtTime(1, t + hold, 0.35);
  }

  event(e: RideEvent) {
    const t = this.now + 0.005;
    if (e.type === 'railOn') this.ride.rail(true, t, e.kind === 'log');
    else if (e.type === 'railOff' || e.type === 'crash' || e.type === 'reset' || e.type === 'finish') this.ride.rail(false, t);
    if (e.type === 'crash') this.duck(0.3, 0.9);
    else if (e.type === 'land' && e.impact > 9) this.duck(1 - 0.5 * clamp((e.impact - 6) / 12), 0.2);
    if (this.fresh(e.type)) playEvent(this.synth, this.fxIn, e, t);
  }

  yeti(name: YetiSound, near = 1) { playYeti(this.synth, this.fxIn, name, near, this.now + 0.005); }
  ui(name: UiName) { if (this.fresh(name)) playUi(this.synth, this.uiIn, name, this.now + 0.005); }

  music(scene: Scene, intensity?: number) {
    const changed = scene !== this.score.scene, t = this.now;
    this.score.set(scene, intensity, t);
    if (!changed) return;
    if (scene === 'menu' || scene === 'off') { this.endRide(); glide(this.gate.gain, 1, t, 0.04); }
    if (scene !== 'ride') glide(this.musicTone.frequency, this.open, t, 0.2);
    else { glide(this.gate.gain, 1, t, 0.04); glide(this.musicTone.frequency, this.open, t, 0.1); }
    this.tick();
  }

  /** Drive the sequencer. Call often (every 25 ms live). */
  tick(ahead = 0.15) {
    this.score.tick(this.now, ahead);
    if (this.riding && this.now - this.lastUpdate > 0.3) this.endRide();
  }
}
