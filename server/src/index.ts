// Cloudflare host for race rooms: the front door (Worker) and one Durable Object per race. All rules live in src/net/room.ts.
import { DurableObject } from 'cloudflare:workers';
import { SEND_HZ } from '../../src/net/protocol';
import { Room, type RoomData, type Socket } from '../../src/net/room';
import { codeToSeed, SEEDS, seedToCode } from '../../src/endless/rng';

interface Env { ROOMS: DurableObjectNamespace<RaceRoom>; MAKING: RateLimit; JOINING: RateLimit; LOCAL: string }
const SITE = 'https://jsalanga.github.io', HOME = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url), origin = req.headers.get('Origin') ?? '', ok = origin === SITE || (!!env.LOCAL && HOME.test(origin)); if (!ok) return new Response('Not allowed', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Cache-Control': 'no-store' }, who = req.headers.get('CF-Connecting-IP') ?? 'local';
    if (url.pathname === '/new' && req.method === 'POST') {
      if (!env.LOCAL && !(await env.MAKING.limit({ key: who })).success) return new Response('Too many', { status: 429, headers: cors });
      for (let i = 0; i < 4; i++) { const code = seedToCode(crypto.getRandomValues(new Uint32Array(1))[0] % SEEDS); if (await env.ROOMS.getByName(code).open(code)) return Response.json({ code }, { headers: cors }); }
      return new Response('Busy', { status: 503, headers: cors });
    }
    const m = /^\/race\/([^/]{1,12})$/.exec(url.pathname), seed = m && codeToSeed(m[1]);
    if (m && seed !== null && req.headers.get('Upgrade') === 'websocket') {
      if (!env.LOCAL && !(await env.JOINING.limit({ key: who })).success) return new Response('Too many', { status: 429 });
      return env.ROOMS.getByName(seedToCode(seed)).fetch(req);
    }
    return new Response('Not found', { status: 404, headers: cors });
  },
} satisfies ExportedHandler<Env>;

export class RaceRoom extends DurableObject<Env> {
  private room: Room | null = null; private timer: ReturnType<typeof setInterval> | null = null;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env); const d = ctx.storage.kv.get<RoomData>('room'); if (!d) return;
    const now = Date.now(); this.room = new Room(d.code, now, d); this.room.dirty = false;
    for (const ws of ctx.getWebSockets()) { const id = ws.deserializeAttachment(); if (typeof id === 'number') this.room.restore(ws as Socket, id, now); }
    this.after();
  }
  /** Claims an unused code. */
  async open(code: string): Promise<boolean> { if (this.room) return false; this.room = new Room(code, Date.now()); this.after(); return true; }
  override async fetch(): Promise<Response> {
    const { 0: client, 1: server } = new WebSocketPair();
    if (!this.room || this.ctx.getWebSockets().length >= 24) { server.accept(); server.send(JSON.stringify({ t: 'error', code: this.room ? 'full' : 'gone' })); server.close(4000, 'gone'); }
    else this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  override webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const r = this.room; if (!r) return ws.close(4000, 'gone'); const was = r.idOf(ws as Socket); r.message(ws as Socket, data, Date.now());
    const id = r.idOf(ws as Socket); if (id !== was && id >= 0) ws.serializeAttachment(id); this.after();
  }
  override webSocketClose(ws: WebSocket) { this.lost(ws); try { ws.close(); } catch { /* closed */ } }
  override webSocketError(ws: WebSocket) { this.lost(ws); }
  private lost(ws: WebSocket) { this.room?.closed(ws as Socket, Date.now()); this.after(); }
  override async alarm() { const r = this.room; if (!r) return; const now = Date.now(); r.tick(now); if (r.dead(now)) { this.room = null; this.beat(false); await this.ctx.storage.deleteAll(); return; } this.after(); }
  private beat(on: boolean) { if (on && !this.timer) this.timer = setInterval(() => { this.room?.tick(Date.now()); this.after(); }, 1000 / SEND_HZ); else if (!on && this.timer) { clearInterval(this.timer); this.timer = null; } }
  /** Saves changes, and runs the clock only while a race needs it, so an idle lobby costs nothing. */
  private after() {
    const r = this.room; if (!r) return; this.beat(r.busy); if (!r.dirty) return; r.dirty = false; this.ctx.storage.kv.put('room', r.d);
    const at = r.busy ? 0 : r.wake(); if (at) void this.ctx.storage.setAlarm(Math.max(at, Date.now() + 1000)); else void this.ctx.storage.deleteAlarm();
  }
}
