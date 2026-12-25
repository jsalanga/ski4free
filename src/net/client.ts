import { Clock } from './clock';
import { packState, PROTOCOL, SEND_HZ, unpackAll, type ClientMsg, type ErrorCode, type Look, type Pick, type RiderState, type RoomView, type ServerMsg } from './protocol';

export interface RaceEvents { room(r: RoomView, me: number): void; states(all: { id: number; state: RiderState }[]): void; /** Lost for good. */ over(why: ErrorCode | 'offline'): void; link?(up: boolean): void }
export interface Rider extends Look { name: string }

/** Asks the server for a new race code. */
export async function makeRace(server: string): Promise<string> { const r = await fetch(`${server}/new`, { method: 'POST', signal: AbortSignal.timeout(10_000) }); if (!r.ok) throw new Error(`new race: ${r.status}`); return (await r.json()).code; }

/** One player's connection to a race. Comes back by itself after a dropout and keeps its place. */
export class RaceClient {
  readonly clock = new Clock(); room: RoomView | null = null; me = -1; private ws: WebSocket | null = null; private tries = 0; private since = 0; private done = false; private pings: ReturnType<typeof setInterval> | null = null; private again: ReturnType<typeof setTimeout> | null = null;
  private sentAt = 0; private owed: ClientMsg | null = null; private loaded = false;
  constructor(readonly server: string, readonly code: string, private who: Rider, readonly build: number, readonly on: RaceEvents, readonly key: string = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''), private readonly Socket: typeof WebSocket = WebSocket) { this.since = this.clock.local(); this.connect(); }
  private connect() {
    const ws = this.ws = new this.Socket(`${this.server.replace(/^http/, 'ws')}/race/${this.code}`); ws.binaryType = 'arraybuffer'; const slow = setTimeout(() => ws.close(), 8000);
    ws.onopen = () => { clearTimeout(slow); if (this.ws !== ws) return ws.close(); const { name, rider, colour, disc } = this.who; this.send({ t: 'join', v: PROTOCOL, build: this.build, key: this.key, name, rider, colour, disc }); let n = 0; const ping = () => this.send({ t: 'ping', at: this.clock.local() }); ping(); this.stopPings(); const quick = setInterval(() => { ping(); if (++n >= 5) { clearInterval(quick); if (this.pings === quick) this.pings = setInterval(ping, 10_000); } }, 250); this.pings = quick; };
    ws.onmessage = e => { if (this.ws === ws) this.hear(e.data); };
    ws.onclose = () => { clearTimeout(slow); if (this.ws !== ws || this.done) return; this.stopPings(); this.ws = null; if (this.me >= 0 && !this.tries) this.since = this.clock.local(); this.on.link?.(false); if (this.me < 0 ? this.tries >= 3 : this.clock.local() - this.since > 30_000) return this.finish('offline'); this.again = setTimeout(() => this.connect(), Math.min(4000, 300 * 2 ** this.tries++) * (0.7 + Math.random() * 0.6)); };
  }
  private hear(data: string | ArrayBuffer) {
    if (typeof data !== 'string') return this.on.states(unpackAll(data)); let m: ServerMsg; try { m = JSON.parse(data); } catch { return; }
    if (m.t === 'pong') { this.clock.pong(m.at, m.now); this.since = this.clock.local(); }
    else if (m.t === 'you') { this.me = m.id; this.tries = 0; this.since = this.clock.local(); this.on.link?.(true); if (this.loaded) this.send({ t: 'loaded' }); if (this.owed) this.send(this.owed); }
    else if (m.t === 'room') { this.room = m.room; if (m.room.phase !== 'loading' && m.room.phase !== 'race') { this.loaded = false; this.owed = null; } if (this.owed && m.room.finished.some(f => f.id === this.me)) this.owed = null; this.on.room(m.room, this.me); }
    else if (m.t === 'error') this.finish(m.code);
  }
  private send(m: ClientMsg) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  private stopPings() { if (this.pings) clearInterval(this.pings); this.pings = null; }
  private finish(why: ErrorCode | 'offline') { if (this.done) return; this.close(); this.on.over(why); }
  private close() { this.done = true; this.stopPings(); if (this.again) clearTimeout(this.again); this.ws?.close(); this.ws = null; }

  /** ms since GO, negative during the countdown. */
  raceTime() { return this.room?.go ? this.clock.now() - this.room.go : -Infinity; }
  look(l: Look) { Object.assign(this.who, l); this.send({ t: 'look', rider: l.rider, colour: l.colour, disc: l.disc }); }
  pick(p: Pick) { this.send({ t: 'pick', pick: p }); }
  ready(on: boolean) { this.send({ t: 'ready', on }); }
  mountainLoaded() { this.loaded = true; this.send({ t: 'loaded' }); }
  finished(ms: number) { this.owed = { t: 'finish', time: Math.round(ms) }; this.send(this.owed); }
  rematch() { this.send({ t: 'again' }); }
  /** Call every frame: sends at most SEND_HZ times a second, and nothing while the line is clogged. */
  state(make: () => RiderState) { const now = this.clock.local(), w = this.ws; if (w?.readyState !== 1 || this.me < 0 || w.bufferedAmount > 400 || now - this.sentAt < 1000 / SEND_HZ - 4) return; this.sentAt = now; w.send(packState(make())); }
  leave() { this.send({ t: 'leave' }); this.close(); }
}
