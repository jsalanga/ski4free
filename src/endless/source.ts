import { Mountain, type ChunkData } from './mountain';
import { seedToCode } from './rng';

export type Sun = { x: number; y: number; z: number };
export type ToWorker = { t: 'start'; job: number; seed: number; sun: Sun } | { t: 'chunk'; job: number; c: number };
export type FromWorker = { job: number; d: ChunkData };
export const buffers = (d: ChunkData) => [d.height.buffer, d.surf.buffer, d.cover.buffer, d.groom.buffer, d.range.buffer, d.trees.buffer, d.treeStart.buffer, d.line.buffer] as ArrayBuffer[];

/** Makes chunks in the background: in a worker, or a couple of milliseconds at a time here when there isn't one. */
export class ChunkSource {
  private worker: Worker | null = null; private job = 0; private local: Mountain | null = null; private want: number[] = []; private going: { c: number; it: Generator<void, ChunkData> } | null = null; private seed = 0; private sun: Sun = { x: 0, y: 1, z: 0 };
  readonly ready = new Map<number, ChunkData>(); private asked = new Set<number>();
  /** Called when a chunk comes back from the worker, for code that waits instead of polling. */
  onReady: () => void = () => {};
  constructor(useWorker = true) {
    if (!useWorker || typeof Worker === 'undefined') return;
    try {
      const w = this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<FromWorker>) => { if (e.data.job !== this.job) return; const d = e.data.d; if (this.asked.delete(d.c)) this.ready.set(d.c, d); this.onReady(); };
      w.onerror = e => { console.warn('Endless mountain worker failed, building on the main thread', e.message); this.toLocal(); };
    } catch { this.worker = null; }
  }
  get inWorker() { return !!this.worker; }
  private toLocal() { this.worker?.terminate(); this.worker = null; this.want = [...this.asked].sort((a, b) => a - b); this.onReady(); }
  start(seed: number, sun: Sun) { this.job++; this.seed = seed; this.sun = { x: sun.x, y: sun.y, z: sun.z }; this.ready.clear(); this.asked.clear(); this.want = []; this.going = null; this.local = null; this.worker?.postMessage({ t: 'start', job: this.job, seed, sun: this.sun } satisfies ToWorker); }
  get pending() { return this.asked.size; }
  request(c: number) { if (this.asked.has(c) || this.ready.has(c)) return; this.asked.add(c); if (this.worker) this.worker.postMessage({ t: 'chunk', job: this.job, c } satisfies ToWorker); else this.want.push(c); }
  take(c: number) { const d = this.ready.get(c); if (d) this.ready.delete(c); return d ?? null; }
  /** Works on the main thread for up to `ms`, only when there is no worker. */
  pump(ms: number) {
    if (this.worker) return; const end = performance.now() + ms;
    while (performance.now() < end) { if (!this.going) { const c = this.want.shift(); if (c === undefined) return; this.going = { c, it: this.mountain().steps(c) }; } const r = this.going.it.next(); if (r.done) { this.asked.delete(this.going.c); this.ready.set(this.going.c, r.value); this.going = null; } }
  }
  /** Builds a chunk right now, whatever it costs: the last resort before the rider would run out of snow. */
  force(c: number): ChunkData { const d = this.take(c); this.asked.delete(c); this.want = this.want.filter(k => k !== c); if (this.going?.c === c) this.going = null; return d ?? this.mountain().chunk(c); }
  mountain() { return this.local ??= new Mountain(this.seed, this.sun); }
  get code() { return seedToCode(this.seed); }
  dispose() { this.worker?.terminate(); this.worker = null; }
}
