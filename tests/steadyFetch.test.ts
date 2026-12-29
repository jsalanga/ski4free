import { afterEach, expect, it, vi } from 'vitest';
import { steadyFetch } from '../src/core/heightfield';

afterEach(() => vi.unstubAllGlobals());
const stalls = (signal: AbortSignal, first?: Uint8Array) => new Response(new ReadableStream({ start(c) { if (first) c.enqueue(first); signal.addEventListener('abort', () => c.error(new Error('aborted'))); } }));

it('starts over when a download stalls halfway, and keeps no half file', async () => {
  let n = 0; vi.stubGlobal('fetch', async (_: string, o: { signal: AbortSignal }) => ++n === 1 ? stalls(o.signal, new Uint8Array([9, 9])) : new Response(new Uint8Array([1, 2, 3])));
  expect([...new Uint8Array(await (await steadyFetch('x', 30)).arrayBuffer())]).toEqual([1, 2, 3]); expect(n).toBe(2);
});
it('gives up after its tries', async () => {
  let n = 0; vi.stubGlobal('fetch', async (_: string, o: { signal: AbortSignal }) => { n++; return stalls(o.signal); });
  await expect(steadyFetch('x', 10, 2)).rejects.toThrow(); expect(n).toBe(2);
});
it('does not ask again for a file that is not there', async () => {
  let n = 0; vi.stubGlobal('fetch', async () => { n++; return new Response('', { status: 404 }); });
  await expect(steadyFetch('x', 1000)).rejects.toThrow('404'); expect(n).toBe(1);
});
