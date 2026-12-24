/** Public entry: a safe shell around AudioEngine that waits for a user gesture. */
import type { CreateAudio, GameAudio } from '../core/contracts';
import { AudioEngine } from './engine';

export const createAudio: CreateAudio = () => {
  let ctx: AudioContext | null = null, engine: AudioEngine | null = null, failed = false;
  let volumes: [number, number, boolean] = [0.6, 0.8, false], scene: Parameters<GameAudio['music']> = ['off'];

  const resume = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && !(typeof document !== 'undefined' && document.hidden)) ctx.resume().catch(() => {}); };
  /** Audio must never take the game down. */
  const run = (f: (e: AudioEngine) => void) => { if (!engine) return; try { f(engine); } catch (err) { console.warn('[audio]', err); } };

  return {
    unlock() {
      if (engine) return resume();
      if (failed) return;
      try {
        const AC: typeof AudioContext | undefined = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) { failed = true; return; }
        ctx = new AC({ latencyHint: 'interactive' });
        engine = new AudioEngine(ctx);
        // iOS only opens the output once something is started inside the gesture
        const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start();
        resume();
        engine.setVolumes(...volumes, true);
        engine.music(...scene);
        setInterval(() => { if (ctx?.state === 'running') run(e => e.tick()); }, 25);
        if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend().catch(() => {}); else resume(); });
      } catch (err) { console.warn('[audio] unavailable', err); failed = true; engine = null; }
    },
    update(s, dt) { run(e => e.update(s, dt)); },
    // One-shots are dropped while suspended so they don't pile up and burst on return
    event(ev) { if (typeof document !== 'undefined' && document.hidden) return; run(e => e.event(ev)); },
    yeti(name, near) { if (typeof document !== 'undefined' && document.hidden) return; run(e => e.yeti(name, near)); },
    ui(name) { run(e => e.ui(name)); },
    music(...a) { scene = [a[0], a[1] ?? scene[1]]; run(e => e.music(...a)); },
    setVolumes(m, s, muted) { volumes = [m, s, muted]; run(e => e.setVolumes(m, s, muted)); },
  };
};
