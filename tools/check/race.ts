// Eight simulated players per race against a running race server, half of them on a slow line (up to 200 ms there and back, 5% of
// updates lost), one of them dropping out and coming back. Needs `npm run dev` in server/.
//   node tools/check/race.ts [server] [rooms] [races per room]
import { makeRace, RaceClient } from '../../src/net/client.ts';
import type { ResultRow, RiderState } from '../../src/net/protocol.ts';
const server = process.argv[2] ?? 'http://localhost:8799', rooms = +(process.argv[3] ?? 5), races = +(process.argv[4] ?? 4), ORIGIN = 'http://localhost:5199';
const real = fetch; globalThis.fetch = ((u: any, o: any = {}) => real(u, { ...o, headers: { ...o.headers, Origin: ORIGIN } })) as typeof fetch;
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, nap = (ms: number) => new Promise(r => setTimeout(r, ms));
let bytesIn = 0, msgsUp = 0;
/** Delays things without letting them overtake each other. */
const pipe = () => { const q: { at: number; f: () => void }[] = []; const run = () => { while (q.length && q[0].at <= performance.now()) q.shift()!.f(); if (q.length) setTimeout(run, Math.max(1, q[0].at - performance.now())); }; return (ms: number, f: () => void) => { q.push({ at: performance.now() + ms, f }); if (q.length === 1) setTimeout(run, ms); }; };
/** A socket with a bad line in front of it. Text always arrives, in order; updates may vanish. */
function line(slow: boolean) {
  return class { static OPEN = 1; w: WebSocket; binaryType = 'arraybuffer'; onopen: any; onmessage: any; onclose: any; private up = pipe(); private down = pipe();
    constructor(url: string) { this.w = new (WebSocket as any)(url, { headers: { Origin: ORIGIN } }); this.w.binaryType = 'arraybuffer'; this.w.onopen = () => this.onopen?.(); this.w.onclose = e => this.onclose?.(e); this.w.onmessage = e => { bytesIn += typeof e.data === 'string' ? e.data.length : e.data.byteLength; if (slow && typeof e.data !== 'string' && rnd() < 0.05) return; this.down(this.lag(), () => this.onmessage?.(e)); }; }
    lag() { return slow ? 60 + rnd() * 40 : 2; } get readyState() { return this.w.readyState; } get bufferedAmount() { return 0; }
    send(d: any) { msgsUp++; if (slow && typeof d !== 'string' && rnd() < 0.05) return; this.up(this.lag(), () => { if (this.w.readyState === 1) this.w.send(d); }); }
    close() { this.w.close(); } } as unknown as typeof WebSocket;
}
const fail: string[] = []; let done = 0, worstGo = 0;
async function room(k: number) {
  const code = await makeRace(server), seen = new Map<number, number>(), results: (ResultRow[] | null)[] = Array(8).fill(null), go = Array(8).fill(0); let drops = 0;
  const cs = Array.from({ length: 8 }, (_, i) => new RaceClient(server, code, { name: `P${i}`, rider: 'kit', colour: 0, disc: i % 2 ? 'board' : 'ski' }, 0, { room: r => { if (r.phase === 'results') results[i] = r.results; }, states: a => { if (i === 0) for (const s of a) seen.set(s.id, (seen.get(s.id) ?? 0) + 1); }, over: w => fail.push(`room ${k} P${i} lost: ${w}`), link: up => { if (!up) drops++; } }, undefined, line(i >= 4)));
  const until = async (what: string, f: () => boolean, ms = 25_000) => { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) throw new Error(`room ${k}: waited too long for ${what}`); await nap(20); } };
  await until('everyone to join', () => cs.every(c => c.room?.players.length === 8));
  for (let n = 0; n < races; n++) {
    const host = cs.find(c => c.me === c.room!.host)!; if (n) { host.rematch(); await until('the lobby', () => cs.every(c => c.room!.phase === 'lobby')); } results.fill(null);
    host.pick({ mountain: 'mammoth', course: `run-${n}` }); await until('the pick', () => cs.every(c => c.room!.pick?.course === `run-${n}`)); for (const c of cs) c.ready(true); await until('loading', () => cs.every(c => c.room!.phase === 'loading')); for (const c of cs) { await nap(rnd() * 40); c.mountainLoaded(); } await until('the start', () => cs.every(c => c.room!.phase === 'race'));
    const base = cs[0].room!.go; cs.forEach((c, i) => { go[i] = c.raceTime(); if (c.room!.go !== base) fail.push(`room ${k}: different GO`); }); const spread = Math.max(...go) - Math.min(...go); worstGo = Math.max(worstGo, spread);
    const times = cs.map(() => 10_100 + Math.round(rnd() * 1500)), sent = cs.map(() => false); let cut = false;
    while (sent.some(x => !x)) { cs.forEach((c, i) => { const t = c.raceTime(); if (t > 0 && !sent[i]) c.state(() => ({ t, x: i, y: 0, z: t / 50, vx: 0, vy: 0, vz: 20, yaw: 0, yawRate: 0, mode: 'ground', switchStance: false, grab: 0, finished: false, lean: 0, slip: 0, charge: 0, tuck: 0, brake: 0, spin: 0, flip: 0, flipVel: 0, progress: t / 50 } satisfies RiderState)); if (!sent[i] && t >= times[i]) { sent[i] = true; c.finished(times[i]); } }); if (!cut && cs[5].raceTime() > 4000) { cut = true; (cs[5] as any).ws.close(); } await nap(16); }
    await until('results', () => results.every(Boolean)); const want = JSON.stringify(results[0]); if (results.some(r => JSON.stringify(r) !== want)) fail.push(`room ${k} race ${n}: results differ`);
    const order = times.map((t, i) => [t, cs[i].me]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[1]); if (JSON.stringify(results[0]!.map(r => r.id)) !== JSON.stringify(order)) fail.push(`room ${k} race ${n}: wrong order`); if (results[0]!.some(r => r.time === null)) fail.push(`room ${k} race ${n}: a finish went missing`); done++;
  }
  if (seen.size !== 8) fail.push(`room ${k}: saw ${seen.size} riders`); if (drops < races) fail.push(`room ${k}: the dropout test did not drop`); for (const c of cs) c.leave();
}
const t0 = performance.now(); for (const r of await Promise.allSettled(Array.from({ length: rooms }, (_, k) => room(k)))) if (r.status === 'rejected') fail.push(String(r.reason));
console.log(`${done}/${rooms * races} races, ${rooms * 8} players, ${((performance.now() - t0) / 1000).toFixed(0)} s. GO spread at worst ${worstGo.toFixed(0)} ms. Per player and race: ${(bytesIn / (rooms * races * 8) / 1024).toFixed(0)} KB in, ${(msgsUp / (rooms * races * 8)).toFixed(0)} messages out.`);
for (const f of fail) console.log('FAIL', f); if (!fail.length) console.log('all passed'); process.exit(fail.length ? 1 : 0);
