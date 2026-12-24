import { Mountain } from './mountain';
import { buffers, type FromWorker, type ToWorker } from './source';
let m: Mountain | null = null, job = 0;
const port = self as unknown as { onmessage: (e: MessageEvent<ToWorker>) => void; postMessage(v: FromWorker, t: Transferable[]): void };
port.onmessage = e => { const q = e.data; if (q.t === 'start') { m = new Mountain(q.seed, q.sun); job = q.job; } else if (m && q.job === job) { const d = m.chunk(q.c); port.postMessage({ job, d }, buffers(d)); } };
