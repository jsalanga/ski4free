import { describe, expect, it } from 'vitest';
import { Clock } from '../src/net/clock';
import { cleanName, packAll, packState, peekState, PROTOCOL, readClient, unpackAll, type RiderState, type RoomView, type ServerMsg } from '../src/net/protocol';
import { Room, RULES, type Socket } from '../src/net/room';
import { Smooth } from '../src/net/smooth';

const state = (o: Partial<RiderState> = {}): RiderState => ({ t: 1234, x: -812.5, y: 2411.25, z: 1500.75, vx: 3.21, vy: -8.5, vz: 17.02, yaw: 2.5, yawRate: -1.2, mode: 'air', switchStance: true, grab: 2, finished: false, lean: -0.5, slip: 0.25, charge: 1, tuck: 0.5, brake: 0, spin: -9.4, flip: 6.1, flipVel: -4, progress: 812.4, ...o });
class Fake implements Socket { got: ServerMsg[] = []; bin: ArrayBuffer[] = []; shut = 0; send(d: string | ArrayBuffer) { if (typeof d === 'string') this.got.push(JSON.parse(d)); else this.bin.push(d); } close(c: number) { this.shut = c; }
  get room(): RoomView { return (this.got.filter(m => m.t === 'room').at(-1) as { room: RoomView }).room; } get error() { return (this.got.find(m => m.t === 'error') as { code: string } | undefined)?.code; } get id() { return (this.got.find(m => m.t === 'you') as { id: number }).id; } }
class Sim {
  now = 1e6; room = new Room('ABC123', this.now); n = 0;
  say(s: Socket, m: object) { this.room.message(s, JSON.stringify(m), this.now); }
  join(name = `P${this.n}`, o: object = {}) { const s = new Fake(); this.say(s, { t: 'join', v: PROTOCOL, build: 5, key: `key-key-key-key-${this.n++}`, name, rider: 'kit', colour: 0, disc: 'ski', ...o }); return s; }
  wait(ms: number) { const end = this.now + ms; while (this.now < end) { this.now = Math.min(end, this.now + 100); this.room.tick(this.now); } }
  start(all: Fake[]) { this.say(all[0], { t: 'pick', pick: { mountain: 'mammoth', course: 'broadway' } }); for (const s of all) this.say(s, { t: 'ready', on: true }); for (const s of all) this.say(s, { t: 'loaded' }); this.wait(RULES.countdown); }
}

describe('race messages', () => {
  it('carries a rider there and back', () => {
    const s = state(), [{ id, state: g }] = unpackAll(packAll([{ id: 7, raw: packState(s) }])); expect(id).toBe(7);
    for (const k of Object.keys(s) as (keyof RiderState)[]) if (typeof s[k] === 'number') expect(g[k] as number, k).toBeCloseTo(s[k] as number, k === 'progress' ? 0 : 1); else expect(g[k], k).toBe(s[k]);
    expect(peekState(packState(s))!.progress).toBeCloseTo(812.4, 1); expect(packAll(Array.from({ length: 8 }, (_, id) => ({ id, raw: packState(s) }))).byteLength).toBeLessThan(340);
  });
  it('refuses anything malformed', () => {
    for (const t of ['', '{', 'null', '[]', '{"t":"nope"}', '{"t":"ready"}', '{"t":"finish","time":1.5}', '{"t":"finish","time":-1}', '{"t":"pick","pick":{"mountain":"../x","course":"a"}}', JSON.stringify({ t: 'join', v: 1, build: 1, key: 'short', name: 'a', rider: 'kit', colour: 0, disc: 'ski' }), ' '.repeat(600)]) expect(readClient(t), t).toBeNull();
    expect(peekState(new ArrayBuffer(3))).toBeNull(); expect(peekState(packState(state({ x: 1e6 })))).toBeNull(); const b = packState(state()); new DataView(b).setFloat32(5, NaN); expect(peekState(b)).toBeNull(); expect(unpackAll(new ArrayBuffer(9))).toEqual([]);
  });
  it('tidies names', () => { expect(cleanName('  Sam\u202e\n  the   Great\u0000  ')).toBe('Sam the Great'); expect([...cleanName('😀'.repeat(30))]).toHaveLength(14); expect(cleanName('\u200b ')).toBe(''); });
});

describe('race room', () => {
  it('runs a race from lobby to results and back', () => {
    const w = new Sim(), a = w.join('Ann'), b = w.join('Bo'), c = w.join('Bo'); expect(c.room.players.map(p => p.name)).toEqual(['Ann', 'Bo', 'Bo 2']); expect(a.room.host).toBe(a.id);
    w.say(b, { t: 'pick', pick: { mountain: 'x', course: 'y' } }); expect(a.room.pick).toBeNull(); // only the host picks
    w.say(a, { t: 'pick', pick: { mountain: 'mammoth', course: 'broadway' } }); for (const s of [a, b]) w.say(s, { t: 'ready', on: true }); expect(a.room.phase).toBe('lobby'); w.say(c, { t: 'ready', on: true }); expect(a.room.phase).toBe('loading');
    for (const s of [a, b]) w.say(s, { t: 'loaded' }); expect(a.room.phase).toBe('loading'); w.say(c, { t: 'loaded' }); expect(a.room.phase).toBe('race'); expect(a.room.go).toBe(w.now + RULES.countdown); expect(c.room.go).toBe(a.room.go);
    w.wait(RULES.countdown + 40_000); w.say(b, { t: 'finish', time: 39_900 }); w.wait(500); w.say(a, { t: 'finish', time: 39_800 }); // Ann was quicker, but her message came later
    expect(c.room.closes).toBeGreaterThan(w.now); w.wait(5000); w.say(c, { t: 'finish', time: 45_000 }); expect(c.room.phase).toBe('results'); expect(c.room.results.map(r => [r.name, r.place, r.time])).toEqual([['Ann', 1, 39_800], ['Bo', 2, 39_900], ['Bo 2', 3, 45_000]]);
    w.say(b, { t: 'again' }); expect(a.room.phase).toBe('results'); w.say(a, { t: 'again' }); expect(a.room.phase).toBe('lobby'); expect(a.room.players.every(p => !p.ready)).toBe(true);
  });
  it('ranks those still riding by distance when time runs out, and shares a tied place', () => {
    const w = new Sim(), s = [w.join(), w.join(), w.join(), w.join()]; w.start(s); w.wait(30_000);
    w.room.message(s[1], packState(state({ progress: 300 })), w.now); w.room.message(s[3], packState(state({ progress: 700 })), w.now); w.say(s[0], { t: 'finish', time: 29_000 }); w.say(s[2], { t: 'finish', time: 29_000 }); w.wait(RULES.closing + 200);
    expect(s[0].room.phase).toBe('results'); expect(s[0].room.results.map(r => [r.id, r.place, r.time])).toEqual([[0, 1, 29_000], [2, 1, 29_000], [3, 3, null], [1, 4, null]]);
  });
  it('refuses impossible times', () => { const w = new Sim(), s = [w.join(), w.join()]; w.start(s); w.wait(50_000); for (const time of [500, 90_000, 12_000]) w.say(s[0], { t: 'finish', time }); expect(s[0].room.finished).toEqual([]); w.say(s[0], { t: 'finish', time: 49_900 }); expect(s[0].room.finished).toHaveLength(1); });
  it('keeps a dropped rider\'s place, and their late finish', () => {
    const w = new Sim(), a = w.join(), b = w.join('Bo', { key: 'the-key-of-bo-0001' }); w.start([a, b]); w.wait(20_000); w.room.closed(b, w.now); expect(a.room.players[1].here).toBe(false); w.say(a, { t: 'finish', time: 20_000 }); w.wait(10_000);
    const b2 = w.join('Bo', { key: 'the-key-of-bo-0001' }); expect(b2.id).toBe(b.id); expect(b2.room.players).toHaveLength(2); w.say(b2, { t: 'finish', time: 25_000 }); expect(a.room.results.map(r => r.time)).toEqual([20_000, 25_000]);
  });
  it('carries on when people leave, and passes the host on', () => {
    const w = new Sim(), s = [w.join(), w.join(), w.join()]; w.start(s); w.say(s[0], { t: 'leave' }); expect(s[1].room.host).toBe(s[1].id); w.wait(15_000); w.say(s[1], { t: 'finish', time: 15_000 }); expect(s[1].room.phase).toBe('race'); w.room.closed(s[2], w.now); w.wait(RULES.grace + 200); expect(s[1].room.phase).toBe('results'); expect(s[1].room.players).toHaveLength(1);
  });
  it('starts without someone who never loads, and lets them in late', () => {
    const w = new Sim(), s = [w.join(), w.join()]; w.say(s[0], { t: 'pick', pick: { mountain: 'm', course: 'c' } }); for (const x of s) w.say(x, { t: 'ready', on: true }); w.say(s[0], { t: 'loaded' }); w.wait(RULES.loadWait + 100); expect(s[0].room.phase).toBe('race'); w.say(s[1], { t: 'loaded' }); w.wait(40_000); w.say(s[1], { t: 'finish', time: 35_000 }); expect(s[0].room.finished).toHaveLength(1);
  });
  it('lets people arriving mid-race wait for the next one', () => { const w = new Sim(), s = [w.join(), w.join()]; w.start(s); const late = w.join(); expect(late.room.players[2].racing).toBe(false); w.wait(20_000); w.say(late, { t: 'finish', time: 20_000 }); expect(late.room.finished).toEqual([]); for (const x of s) w.say(x, { t: 'finish', time: 20_000 }); expect(late.room.results).toHaveLength(2); });
  it('turns away a ninth rider, other versions, floods and nonsense', () => {
    const w = new Sim(), s = Array.from({ length: 8 }, () => w.join()); expect(w.join().error).toBe('full'); const v = new Sim(); v.join(); expect(v.join('x', { build: 4 }).error).toBe('old-game'); expect(v.join('x', { build: 6 }).error).toBe('old-room'); expect(v.join('x', { v: PROTOCOL + 1 }).error).toBe('old-room');
    w.room.message(s[1], 'hello', w.now); expect(s[1].shut).toBe(4000); for (let i = 0; i < 400; i++) w.say(s[2], { t: 'ping', at: 1 }); expect(s[2].shut).toBe(4000); expect(s[2].got.filter(m => m.t === 'pong').length).toBeLessThan(100);
  });
  it('survives being put to sleep', () => { const w = new Sim(), a = w.join(), b = w.join(); w.say(a, { t: 'pick', pick: { mountain: 'm', course: 'c' } }); const r = new Room('ABC123', w.now, JSON.parse(JSON.stringify(w.room.d))); r.restore(a, a.id, w.now); r.restore(b, b.id, w.now); w.room = r; w.say(a, { t: 'ready', on: true }); w.say(b, { t: 'ready', on: true }); expect(b.room.phase).toBe('loading'); });
  it('never gives away a key, and dies when empty', () => { const w = new Sim(), a = w.join(); expect(JSON.stringify(a.got)).not.toContain('key-key'); w.say(a, { t: 'leave' }); expect(w.room.dead(w.now)).toBe(false); expect(w.room.dead(w.now + RULES.empty)).toBe(true); expect(w.room.wake()).toBe(w.now + RULES.empty); });
});

describe('clock and smoothing', () => {
  it('finds the server time through uneven delays', () => { let t = 0, s = 1; const c = new Clock(() => t), rnd = () => (s = s * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 6; i++) { const at = t, up = 80 + rnd() * 60, dn = 80 + rnd() * 60; t += up; const srv = t + 5e6; t += dn; c.pong(at, srv); t += 250; } expect(Math.abs(c.now() - (t + 5e6))).toBeLessThan(35); });
  it('draws an even path at 200 ms delay with 5% lost', () => {
    const q = new Smooth(), path = (t: number) => { const a = t / 1500, sp = 18; return state({ t, mode: 'ground', x: Math.sin(a) * 25, z: sp * t / 1000, y: -4 * t / 1000, vx: Math.cos(a) * 25 / 1.5, vz: sp, vy: -4 }); }; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const mail: { at: number; s: RiderState }[] = []; for (let t = 0; t < 40_000; t += 100) if (rnd() > 0.05) mail.push({ at: t + 200 + rnd() * 40, s: path(t) }); let worst = 0, jump = 0, px = NaN, pz = 0;
    for (let now = 0; now < 40_000; now += 1000 / 60) { while (mail.length && mail[0].at <= now) { const m = mail.shift()!; q.push(m.s, now); } const g = q.at(now); if (!g || now < 4000) continue; const want = path(now - q.delay); worst = Math.max(worst, Math.hypot(g.x - want.x, g.z - want.z)); if (!Number.isNaN(px)) jump = Math.max(jump, Math.hypot(g.x - px, g.z - pz)); px = g.x; pz = g.z; }
    expect(worst).toBeLessThan(0.6); expect(jump).toBeLessThan(0.75); expect(q.delay).toBeLessThan(500);
  });
});
