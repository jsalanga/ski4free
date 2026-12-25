// The rules of one race. Knows nothing about Cloudflare or sockets: whoever hosts it passes in messages and the time, and
// supplies `send`. Moving racing to another server means writing a new host, not touching this.
import { CLOSE_FINAL, MAX_PLAYERS, MAX_TEXT, packAll, peekState, PROTOCOL, readClient, type ErrorCode, type Look, type Phase, type Pick, type ResultRow, type RoomView, type ServerMsg } from './protocol';

export const RULES = {
  /** From "everyone has loaded" to GO. */ countdown: 4000,
  /** Longest wait for a slow loader. The race starts without them and they join when ready. */ loadWait: 60_000,
  /** For the others, once the first is down. */ closing: 60_000,
  /** A race nobody finishes. */ longest: 15 * 60_000,
  /** How long a dropped player's place is kept. */ grace: 30_000,
  /** An empty room lives this long. */ empty: 2 * 60_000,
  /** No run can be ridden faster than this. */ fastest: 10_000,
  /** A finish may be reported this much late, after a dropout. */ late: 30_000,
  perSecond: 25, burst: 60,
};
export interface Socket { send(data: string | ArrayBuffer): void; close(code: number, reason: string): void }
interface Player extends Look { id: number; key: string; name: string; ready: boolean; loaded: boolean; racing: boolean; gone: number; progress: number; time: number | null }
/** Everything worth keeping if the host sleeps or restarts. */
export interface RoomData { code: string; build: number; phase: Phase; host: number; pick: Pick | null; players: Player[]; go: number; closes: number; loadBy: number; results: ResultRow[]; emptySince: number }
interface Link { id: number; tokens: number; at: number }

export class Room {
  d: RoomData; private links = new Map<Socket, Link>(); private moved = new Map<number, ArrayBuffer>(); private out = new WeakSet<Socket>();
  /** Set when `d` has changed and should be saved. */
  dirty = true;
  constructor(code: string, now: number, saved?: RoomData) { this.d = saved ?? { code, build: 0, phase: 'lobby', host: -1, pick: null, players: [], go: 0, closes: 0, loadBy: 0, results: [], emptySince: now }; }

  /** Puts a socket back after the host slept. */
  restore(s: Socket, id: number, now: number) { if (this.d.players.some(p => p.id === id)) this.links.set(s, { id, tokens: RULES.burst, at: now }); }
  idOf(s: Socket) { return this.links.get(s)?.id ?? -1; }
  /** Needs `tick` about SEND_HZ times a second. In the lobby nothing moves, so the host may sleep. */
  get busy() { return this.d.phase === 'loading' || this.d.phase === 'race'; }
  /** When `tick` must next run even if nobody says anything, or 0. */
  wake(): number { const t = this.d.players.filter(p => p.gone).map(p => p.gone + RULES.grace); if (!this.d.players.length) t.push(this.d.emptySince + RULES.empty); return t.length ? Math.min(...t) : 0; }
  dead(now: number) { return !this.d.players.length && now >= this.d.emptySince + RULES.empty; }

  message(s: Socket, data: string | ArrayBuffer, now: number) {
    if (this.out.has(s)) return; // shown the door, but still talking
    const link = this.links.get(s) ?? { id: -1, tokens: RULES.burst, at: now }; this.links.set(s, link);
    link.tokens = Math.min(RULES.burst, link.tokens + (now - link.at) / 1000 * RULES.perSecond) - 1; link.at = now;
    if (link.tokens < -RULES.burst) return this.refuse(s, 'bad'); if (link.tokens < 0) return;
    const me = this.d.players.find(p => p.id === link.id);
    if (typeof data !== 'string') {
      const k = peekState(data); if (!k) return this.refuse(s, 'bad');
      if (me?.racing && this.d.phase === 'race' && now >= this.d.go - RULES.countdown) { me.progress = k.progress; this.moved.set(me.id, data); } return;
    }
    const m = data.length <= MAX_TEXT ? readClient(data) : null; if (!m) return this.refuse(s, 'bad');
    if (m.t === 'ping') return this.tell(s, { t: 'pong', at: m.at, now });
    if (m.t === 'join') { if (!me) this.join(s, m, link, now); return; }
    if (!me) return this.refuse(s, 'bad');
    const d = this.d, host = me.id === d.host, lobby = d.phase === 'lobby';
    if (m.t === 'leave') { this.links.delete(s); this.drop(me, now); s.close(1000, 'bye'); }
    else if (m.t === 'look' && (lobby || d.phase === 'results')) { me.rider = m.rider; me.colour = m.colour; me.disc = m.disc; }
    else if (m.t === 'pick' && host && lobby) { if (d.pick?.course === m.pick.course && d.pick.mountain === m.pick.mountain) return; d.pick = m.pick; for (const p of d.players) p.ready = false; }
    else if (m.t === 'ready' && lobby && (d.pick || !m.on)) { me.ready = m.on; this.begin(now); }
    else if (m.t === 'loaded' && this.busy && me.racing) { me.loaded = true; this.launch(now); }
    else if (m.t === 'finish' && d.phase === 'race' && me.racing && me.time === null) { const run = now - d.go; if (m.time < RULES.fastest || m.time > run + 1500 || m.time < run - RULES.late) return; me.time = m.time; if (!d.closes) d.closes = now + RULES.closing; this.settle(now); }
    else if (m.t === 'again' && host && d.phase === 'results') { d.phase = 'lobby'; for (const p of d.players) p.ready = p.loaded = p.racing = false; }
    else return;
    this.publish();
  }
  /** A socket closed. The place is kept for a while. */
  closed(s: Socket, now: number) {
    const id = this.idOf(s); this.links.delete(s); const p = this.d.players.find(q => q.id === id); if (!p || [...this.links.values()].some(l => l.id === id)) return;
    p.gone = now; p.ready = false; if (p.id === this.d.host) this.newHost(); if (this.d.phase === 'loading') this.launch(now); if (this.d.phase === 'race') this.settle(now); this.publish();
  }
  tick(now: number) {
    const d = this.d; let news = false;
    for (const p of [...d.players]) if (p.gone && now >= p.gone + RULES.grace && !(p.racing && this.busy && p.time !== null)) { this.drop(p, now); news = true; }
    if (d.phase === 'loading' && now >= d.loadBy) { this.launch(now, true); news = true; }
    if (d.phase === 'race' && ((d.closes && now >= d.closes) || now >= d.go + RULES.longest)) { this.settle(now, true); news = true; }
    if (news) this.publish();
    if (this.moved.size) { const all = packAll([...this.moved].map(([id, raw]) => ({ id, raw }))); this.moved.clear(); for (const s of this.links.keys()) if (this.idOf(s) >= 0) this.put(s, all); }
  }

  private join(s: Socket, m: Look & { v: number; build: number; key: string; name: string }, link: Link, now: number) {
    const d = this.d, look = { rider: m.rider, colour: m.colour, disc: m.disc }; let p = d.players.find(q => q.key === m.key);
    if (!d.players.length) d.build = m.build;
    if (m.v !== PROTOCOL || m.build !== d.build) return this.refuse(s, m.v < PROTOCOL || m.build < d.build ? 'old-game' : 'old-room');
    if (p) { for (const [o, l] of [...this.links]) if (l.id === p.id && o !== s) { this.links.delete(o); this.refuse(o, 'replaced'); } p.gone = 0; }
    else {
      if (d.players.length >= MAX_PLAYERS) return this.refuse(s, 'full');
      let id = 0; while (d.players.some(q => q.id === id) || (d.phase !== 'lobby' && d.results.some(r => r.id === id))) id++;
      p = { id, key: m.key, name: this.unique(m.name), ...look, ready: false, loaded: false, racing: false, gone: 0, progress: 0, time: null }; d.players.push(p);
    }
    link.id = p.id; if (!d.players.some(q => q.id === d.host && !q.gone)) d.host = p.id;
    this.tell(s, { t: 'you', id: p.id }); this.publish();
  }
  private unique(name: string) { let n = name, k = 2; while (this.d.players.some(p => p.name === n)) n = `${name} ${k++}`; return n; }
  /** Everyone here is ready: load the mountain. */
  private begin(now: number) {
    const d = this.d, here = d.players.filter(p => !p.gone); if (d.phase !== 'lobby' || !d.pick || here.length < 2 || here.some(p => !p.ready)) return;
    d.phase = 'loading'; d.loadBy = now + RULES.loadWait; d.go = d.closes = 0; d.results = []; this.moved.clear();
    for (const p of d.players) { p.racing = !p.gone; p.loaded = false; p.time = null; p.progress = 0; }
  }
  private launch(now: number, late = false) {
    const d = this.d, on = d.players.filter(p => p.racing && !p.gone); if (d.phase !== 'loading') return;
    if (!on.length || (late && !on.some(p => p.loaded))) { this.toLobby(); return; }
    if (late || on.every(p => p.loaded)) { d.phase = 'race'; d.go = now + RULES.countdown; }
  }
  private toLobby() { this.d.phase = 'lobby'; for (const p of this.d.players) p.ready = p.loaded = p.racing = false; }
  /** Ends the race once everyone still riding is down. */
  private settle(now: number, force = false) {
    const d = this.d, on = d.players.filter(p => p.racing); if (d.phase !== 'race') return; if (!on.length) return this.toLobby();
    if (!force && on.some(p => p.time === null && (!p.gone || now < p.gone + RULES.grace))) return;
    on.sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity) || b.progress - a.progress || a.id - b.id);
    d.results = on.map((p, i) => ({ id: p.id, name: p.name, time: p.time, place: i > 0 && p.time !== null && p.time === on[i - 1].time ? -1 : i + 1 })); d.results.forEach((r, i) => { if (r.place < 0) r.place = d.results[i - 1].place; });
    d.phase = 'results'; for (const p of d.players) p.racing = p.ready = p.loaded = false; this.moved.clear();
  }
  private drop(p: Player, now: number) {
    const d = this.d; d.players = d.players.filter(q => q !== p); this.moved.delete(p.id); if (p.id === d.host) this.newHost();
    if (!d.players.length) { d.emptySince = now; d.phase = 'lobby'; d.pick = null; d.results = []; } else if (d.phase === 'loading') this.launch(now); else if (d.phase === 'race') this.settle(now); else if (d.phase === 'lobby') this.begin(now);
  }
  private newHost() { const n = this.d.players.find(p => !p.gone); if (n) this.d.host = n.id; }
  view(): RoomView {
    const d = this.d; return { code: d.code, phase: d.phase, host: d.host, pick: d.pick, go: d.go, closes: d.closes, results: d.results, finished: d.players.filter(p => p.racing && p.time !== null).map(p => ({ id: p.id, time: p.time! })),
      players: d.players.map(p => ({ id: p.id, name: p.name, rider: p.rider, colour: p.colour, disc: p.disc, ready: p.ready, loaded: p.loaded, here: !p.gone, racing: p.racing })) };
  }
  private publish() { this.dirty = true; const m: ServerMsg = { t: 'room', room: this.view() }, text = JSON.stringify(m); for (const s of this.links.keys()) if (this.idOf(s) >= 0) this.put(s, text); }
  private tell(s: Socket, m: ServerMsg) { this.put(s, JSON.stringify(m)); }
  private put(s: Socket, data: string | ArrayBuffer) { try { s.send(data); } catch { /* closing; `closed` follows */ } }
  private refuse(s: Socket, code: ErrorCode) { this.tell(s, { t: 'error', code }); this.links.delete(s); this.out.add(s); try { s.close(CLOSE_FINAL, code); } catch { /* already closed */ } }
}
