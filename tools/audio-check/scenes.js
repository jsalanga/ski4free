// Browser side of the audio check: renders the real engine offline and measures what comes out.
import { AudioEngine } from '/src/audio/engine.ts';
import { createAudio } from '/src/audio/index.ts';

const SR = 44100;
const base = { speed: 22, mode: 'ground', slip: 0.05, lean: 0, brake: 0, powder: 0, tuck: 0, wind: 0.3, discipline: 'ski', paused: false };

async function render(seconds, { init, step, dt = 1 / 60, sr = SR } = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr), e = new AudioEngine(ctx);
  init?.(e, ctx);
  step?.(e, 0); e.tick();
  for (let k = 1; k * dt < seconds - 0.001; k++) ctx.suspend(k * dt).then(() => { step?.(e, k * dt, k); e.tick(); ctx.resume(); });
  const b = await ctx.startRendering();
  return { L: b.getChannelData(0), R: b.getChannelData(1), sr, e };
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), p = i + k, q = p + len / 2, tr = re[q] * c - im[q] * s, ti = re[q] * s + im[q] * c; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; } }
}
const EDGES = [0, 200, 800, 2000, 5000, 22050];
const db = v => (v > 0 ? +(20 * Math.log10(v)).toFixed(1) : -999);
function measure({ L, R, sr }, from = 0, to = L.length / sr) {
  const a = Math.floor(from * sr), b = Math.min(L.length, Math.floor(to * sr));
  let peak = 0, sq = 0, bad = 0;
  for (let i = a; i < b; i++) for (const x of [L[i], R[i]]) { if (!Number.isFinite(x)) bad++; else { peak = Math.max(peak, Math.abs(x)); sq += x * x; } }
  const N = 4096, spec = new Float64Array(N / 2);
  for (let s = a; s + N <= b; s += N / 2) { const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (L[s + i] + R[s + i]) / 2 * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); fft(re, im); for (let k = 0; k < N / 2; k++) spec[k] += re[k] ** 2 + im[k] ** 2; }
  let total = 0, weighted = 0; const bands = EDGES.slice(1).map(() => 0);
  spec.forEach((p, k) => { const f = k * sr / N; total += p; weighted += p * f; const i = EDGES.findIndex((e, j) => f >= e && f < EDGES[j + 1]); if (i >= 0) bands[i] += p; });
  return { peak: db(peak), rms: db(Math.sqrt(sq / (2 * (b - a)))), bad, centroid: total ? Math.round(weighted / total) : 0, bands: bands.map(x => Math.round(100 * x / (total || 1))).join('/') };
}

const holding = state => ({ step: e => e.update({ ...base, ...state }, 1 / 60) });

export const suites = {
  async layers() {
    const cases = {
      skiCruise: {}, boardCruise: { discipline: 'board' }, skiCarve: { lean: 0.95, slip: 0.2 }, boardCarve: { lean: 0.95, slip: 0.2, discipline: 'board' },
      powder: { powder: 1 }, brake: { brake: 1, slip: 0.6, speed: 18 }, air: { mode: 'air' }, airFast: { mode: 'air', speed: 36 }, tuckFast: { tuck: 1, speed: 40 }, rail: { mode: 'rail' }, slow: { speed: 5 }, stopped: { speed: 0 }, paused: { paused: true },
    };
    const out = {};
    for (const [n, s] of Object.entries(cases)) out[n] = measure(await render(2.5, holding(s)), 1);
    return out;
  },
  async music() {
    const out = {};
    for (const [n, scene, i] of [['menu', 'menu', 0], ['ride0', 'ride', 0], ['ride05', 'ride', 0.5], ['ride1', 'ride', 1], ['results', 'results', 0]]) out[n] = measure(await render(14, { init: e => e.music(scene, i), dt: 0.05 }), 1.5);
    // whole song form, loudest setting: every section
    const full = await render(95, { init: e => { e.setVolumes(1, 1, false, true); e.music('ride', 1); }, dt: 0.1, sr: 22050 });
    out.fullFormMaxVolume = measure(full, 1);
    out.sections = Array.from({ length: 8 }, (_, i) => measure(full, i * 11.163 + 0.3, (i + 1) * 11.163).rms).join(' ');
    out.airMuffle = measure(await render(5, { init: e => e.music('ride', 1), step: e => { e.update({ ...base, mode: 'air', speed: 0, wind: 0 }); e.ride.silence(e.ctx.currentTime); } }), 2);
    out.pausedMuffle = measure(await render(5, { init: e => e.music('ride', 1), step: e => e.update({ ...base, paused: true }) }), 2);
    for (const n of ['drums', 'bass', 'keys', 'arp', 'lead', 'air']) out['solo_' + n] = measure(await render(9, { dt: 0.05, init: e => { e.music('ride', 1); for (const [k, g] of Object.entries(e.score.players.ride.layers)) if (k !== n) g.disconnect(); } }), 1.5);
    return out;
  },
  async sfx() {
    const events = {
      jumpSmall: { type: 'jump', power: 0 }, jumpBig: { type: 'jump', power: 1 }, landSoft: { type: 'land', quality: 'clean', impact: 3, airTime: 0.5 }, landPerfect: { type: 'land', quality: 'perfect', impact: 9, airTime: 1 },
      landHard: { type: 'land', quality: 'clean', impact: 17, airTime: 2 }, landSketchy: { type: 'land', quality: 'sketchy', impact: 12, airTime: 1 }, crashTree: { type: 'crash', reason: 'tree' }, crashTower: { type: 'crash', reason: 'tower' }, crashLanding: { type: 'crash', reason: 'landing' },
      nearMiss: { type: 'nearMiss', distance: 0.9 }, recover: { type: 'recover' }, railOn: { type: 'railOn' }, railOff: { type: 'railOff', time: 1 }, offCourse: { type: 'offCourse' }, reset: { type: 'reset' }, finish: { type: 'finish' },
    };
    const out = {};
    for (const [n, ev] of Object.entries(events)) out[n] = measure(await render(2, { step: (e, t, k) => { if (k === 6) e.event(ev); if (n === 'railOn' && k === 7) e.event({ type: 'railOff', time: 0 }); } }));
    for (const n of ['hover', 'select', 'back', 'start', 'count', 'go', 'trick', 'combo', 'medal']) out['ui_' + n] = measure(await render(2, { step: (e, t, k) => { if (k === 6) e.ui(n); } }));
    return out;
  },
  async mix() {
    const evs = [{ type: 'jump', power: 1 }, { type: 'land', quality: 'perfect', impact: 18, airTime: 2 }, { type: 'crash', reason: 'tower' }, { type: 'nearMiss', distance: 0.3 }, { type: 'finish' }];
    const worst = await render(12, { init: e => { e.setVolumes(1, 1, false, true); e.music('ride', 1); }, step: (e, t, k) => { e.update({ ...base, speed: 46, lean: 1, slip: 1, brake: 1, tuck: 1, wind: 1 }); if (k % 9 === 0) { e.event(evs[(k / 9) % 5 | 0]); e.ui(['medal', 'go', 'combo'][k % 3]); } } });
    const typical = { init: e => e.music('ride', 0.5), step: e => e.update({ ...base, lean: 0.4 }) };
    const muted = await render(3, { init: e => { e.setVolumes(1, 1, true, true); e.music('ride', 1); }, step: (e, t, k) => { e.update(base); if (k === 20) e.event(evs[2]); } });
    const lateMute = await render(3, { init: e => e.music('ride', 1), step: (e, t, k) => { e.update(base); if (k === 60) e.setVolumes(1, 1, true); } });
    // ride stops being updated (quit to menu without a music call)
    const stalled = await render(3, { step: (e, t) => { if (t < 1) e.update(base); } });
    const toMenu = await render(3, { step: (e, t, k) => { if (t < 1) e.update({ ...base, mode: 'rail' }); if (k === 60) e.music('off'); } });
    return { worstCase: measure(worst), typical: measure(await render(8, typical), 2), muted: measure(muted), mutedAfter1_1s: measure(lateMute, 1.1), stalledTail: measure(stalled, 2), leftRailTail: measure(toMenu, 2) };
  },
  async clicks() {
    // Turn every noise loop into a 1 kHz sine: any gain or filter step then shows as a spike in the 2nd difference.
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { if (this.loop && this.buffer.duration >= 3 && !this.buffer.done) { const d = this.buffer.getChannelData(0); const n = Math.round(d.length * 1000 / this.buffer.sampleRate); for (let i = 0; i < d.length; i++) d[i] = 0.7 * Math.sin(2 * Math.PI * n * i / d.length); this.buffer.done = true; } return start.apply(this, a); };
    const d2 = ({ L }) => { let m = 0, p = 0; for (let i = 2; i < L.length; i++) { m = Math.max(m, Math.abs(L[i] - 2 * L[i - 1] + L[i - 2])); p = Math.max(p, Math.abs(L[i])); } return { peak: +p.toFixed(3), maxD2: +m.toFixed(4), ratio: +(m / p).toFixed(4) }; };
    let seed = 7; const r = () => ((seed = seed * 16807 % 2147483647) / 2147483647);
    const pick = () => ({ ...base, speed: r() * 46, mode: r() < 0.3 ? 'air' : r() < 0.1 ? 'crash' : 'ground', lean: r() * 2 - 1, slip: r(), brake: r() < 0.3 ? 1 : 0, powder: r() < 0.4 ? r() : 0, tuck: r(), wind: r(), discipline: r() < 0.5 ? 'ski' : 'board', paused: r() < 0.08 });
    let s = pick(); const sweep = d2(await render(12, { step: (e, t, k) => { if (k % 6 === 0) s = pick(); e.update(s); } }));
    const steady = d2(await render(3, holding({ speed: 46, lean: 1, tuck: 1 })));
    // control: a deliberately hard gain step must be caught
    const control = d2(await render(2, { step: (e, t, k) => { e.update({ ...base, speed: 40 }); if (k === 60) e.gate.gain.setValueAtTime(0, e.ctx.currentTime + 0.0031); } }));
    AudioBufferSourceNode.prototype.start = start;
    // Rail partials are steep by design, so compare sample steps: toggling must not beat the steady loop
    const d1 = ({ L }) => { let m = 0; for (let i = 1; i < L.length; i++) m = Math.max(m, Math.abs(L[i] - L[i - 1])); return +m.toFixed(4); };
    const railSteady = d1(await render(3, holding({ mode: 'rail', speed: 0, wind: 0 }))), railToggle = d1(await render(6, { step: (e, t, k) => e.update({ ...base, speed: 0, wind: 0, mode: (k / 7 | 0) % 2 ? 'rail' : 'ground' }) }));
    return { railSteady, railToggle, sweep, steady, control, limitFor1kHz: +((2 * Math.PI * 1000 / SR) ** 2).toFixed(4) };
  },
  async nodes() {
    const counts = { created: 0, released: 0 }, proto = BaseAudioContext.prototype, orig = {}, disc = AudioNode.prototype.disconnect;
    for (const k of ['createGain', 'createOscillator', 'createBufferSource', 'createBiquadFilter', 'createStereoPanner', 'createDynamicsCompressor', 'createWaveShaper', 'createDelay']) { orig[k] = proto[k]; proto[k] = function (...a) { counts.created++; return orig[k].apply(this, a); }; }
    AudioNode.prototype.disconnect = function (...a) { if (!a.length) counts.released++; return disc.apply(this, a); };
    const evs = [{ type: 'jump', power: 0.7 }, { type: 'land', quality: 'perfect', impact: 8, airTime: 1 }, { type: 'nearMiss', distance: 1 }, { type: 'railOn' }, { type: 'railOff', time: 1 }, { type: 'crash', reason: 'tree' }, { type: 'recover' }];
    const samples = []; let n = 0;
    const out = await render(66, { sr: 22050, dt: 0.05, init: e => e.music('ride', 1), step: (e, t, k) => {
      if (t < 60) { e.update({ ...base, mode: t % 7 < 1 ? 'air' : 'ground' }); e.music('ride', 1); if (k % 8 === 0) e.event(evs[n++ % evs.length]); if (k % 30 === 0) e.ui('combo'); }
      else if (e.score.scene === 'ride') e.music('off');
      if (k % 100 === 0) samples.push({ t: Math.round(t), live: counts.created - counts.released, voices: e.synth.live });
    } });
    for (const k in orig) proto[k] = orig[k]; AudioNode.prototype.disconnect = disc;
    return { samples: samples.map(s => `${s.t}s:${s.live}n/${s.voices}v`).join(' '), created: counts.created, end: measure(out, 65) };
  },
  async live() {
    const noThrow = [];
    const AC = window.AudioContext; window.AudioContext = undefined; window.webkitAudioContext = undefined;
    const a = createAudio(); a.unlock(); a.music('ride', 1); a.update(base, 0.016); a.event({ type: 'finish' }); a.ui('go'); a.setVolumes(1, 1, false); noThrow.push('no-AudioContext ok'); window.AudioContext = AC;
    let ctx; window.AudioContext = class extends AC { constructor(o) { super(o); ctx = this; } };
    const b = createAudio(); b.update(base, 0.016); b.music('menu'); b.event({ type: 'recover' }); b.setVolumes(0.6, 0.8, false); noThrow.push('pre-unlock ok'); b.unlock(); b.unlock();
    const an = ctx.createAnalyser(); const dest = ctx.destination;
    await new Promise(r => setTimeout(r, 1500));
    const state = ctx.state, t = +ctx.currentTime.toFixed(2);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 300)); const hidden = ctx.state;
    delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); await new Promise(r => setTimeout(r, 300)); const back = ctx.state;
    window.AudioContext = AC; await ctx.close();
    return { noThrow, state, t, hidden, back };
  },
};
window.suites = suites;
