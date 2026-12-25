// What racing games say to each other. Shared by the game and the server, so it must not touch the page or three.js.
import type { Discipline } from '../core/types';

/** Raise when messages change shape. */
export const PROTOCOL = 1;
export const MAX_PLAYERS = 8;
export const SEND_HZ = 10;
export type Phase = 'lobby' | 'loading' | 'race' | 'results';
export interface Look { rider: string; colour: number; disc: Discipline }
export interface Pick { mountain: string; course: string }
export interface PlayerInfo extends Look { id: number; name: string; ready: boolean; loaded: boolean; here: boolean; /** In the race now on, rather than waiting for the next. */ racing: boolean }
/** `time` in ms from GO, null for someone who did not finish. */
export interface ResultRow { id: number; name: string; place: number; time: number | null }
export interface RoomView { code: string; phase: Phase; host: number; pick: Pick | null; players: PlayerInfo[]; /** Server time of GO. */ go: number; /** Server time when the race closes, once someone has finished. */ closes: number; finished: { id: number; time: number }[]; results: ResultRow[] }

export type ClientMsg =
  | ({ t: 'join'; v: number; build: number; key: string; name: string } & Look)
  | ({ t: 'look' } & Look)
  | { t: 'pick'; pick: Pick }
  | { t: 'ready'; on: boolean }
  | { t: 'loaded' }
  | { t: 'finish'; time: number }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'ping'; at: number };
export type ErrorCode = 'full' | 'gone' | 'old-game' | 'old-room' | 'replaced' | 'bad';
export type ServerMsg =
  | { t: 'you'; id: number }
  | { t: 'room'; room: RoomView }
  | { t: 'pong'; at: number; now: number }
  | { t: 'error'; code: ErrorCode };

/** Closing codes that mean "do not try again". */
export const CLOSE_FINAL = 4000;
export const MAX_TEXT = 512;

const ID = /^[a-z0-9-]{1,40}$/, KEY = /^[A-Za-z0-9_-]{16,64}$/;
export const cleanName = (s: string) => [...s.normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 14).join('').trim();
const int = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const look = (m: any): Look | null => typeof m.rider === 'string' && ID.test(m.rider) && int(m.colour, 0, 9) && (m.disc === 'ski' || m.disc === 'board') ? { rider: m.rider, colour: m.colour, disc: m.disc } : null;

/** Reads a message from a player. Null for anything that is not exactly right. */
export function readClient(text: string): ClientMsg | null {
  if (text.length > MAX_TEXT) return null;
  let m: any; try { m = JSON.parse(text); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  switch (m.t) {
    case 'join': { const l = look(m); return l && int(m.v, 0, 1e6) && int(m.build, 0, 1e11) && typeof m.key === 'string' && KEY.test(m.key) && typeof m.name === 'string' ? { t: 'join', v: m.v, build: m.build, key: m.key, name: cleanName(m.name) || 'Rider', ...l } : null; }
    case 'look': { const l = look(m); return l && { t: 'look', ...l }; }
    case 'pick': return m.pick && typeof m.pick.mountain === 'string' && ID.test(m.pick.mountain) && typeof m.pick.course === 'string' && ID.test(m.pick.course) ? { t: 'pick', pick: { mountain: m.pick.mountain, course: m.pick.course } } : null;
    case 'ready': return typeof m.on === 'boolean' ? { t: 'ready', on: m.on } : null;
    case 'finish': return int(m.time, 0, 36e5) ? { t: 'finish', time: m.time } : null;
    case 'ping': return typeof m.at === 'number' && Number.isFinite(m.at) ? { t: 'ping', at: m.at } : null;
    case 'loaded': case 'again': case 'leave': return { t: m.t };
    default: return null;
  }
}

/** One rider at one moment, with everything needed to draw them. */
export interface RiderState {
  /** ms from GO */ t: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; yawRate: number;
  mode: 'ground' | 'air' | 'rail' | 'crash'; switchStance: boolean; grab: 0 | 1 | 2 | 3; finished: boolean;
  lean: number; slip: number; charge: number; tuck: number; brake: number; spin: number; flip: number; /** Turn speeds in the air, rad/s. */ flipVel: number; progress: number;
}
/** Bytes per rider, without the kind byte. */
export const STATE_BYTES = 40;
const MODES = ['ground', 'air', 'rail', 'crash'] as const, wrap = (a: number) => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; };
const cl = (v: number, lo: number, hi: number) => Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0;

function put(d: DataView, o: number, s: RiderState) {
  const i16 = (v: number, k: number) => { d.setInt16(o, Math.round(cl(v * k, -32767, 32767))); o += 2; }, u8 = (v: number) => { d.setUint8(o++, Math.round(cl(v, 0, 1) * 255)); }, i8 = (v: number, k: number) => { d.setInt8(o++, Math.round(cl(v * k, -127, 127))); };
  d.setUint32(o, Math.round(cl(s.t, 0, 4e9))); o += 4; for (const v of [s.x, s.y, s.z]) { d.setFloat32(o, v); o += 4; }
  i16(s.vx, 100); i16(s.vy, 100); i16(s.vz, 100); i16(wrap(s.yaw), 10000); i16(s.flip, 1000); i16(s.spin, 1000); i16(s.flipVel, 1000);
  d.setUint16(o, Math.round(cl(s.progress, 0, 13000) * 5)); o += 2;
  d.setUint8(o++, MODES.indexOf(s.mode) | (s.switchStance ? 4 : 0) | (s.grab << 3) | (s.finished ? 32 : 0));
  i8(s.lean, 127); i16(s.yawRate, 1000); u8(s.slip); u8(s.charge); u8(s.tuck); u8(s.brake);
}
function get(d: DataView, o: number): RiderState {
  const i16 = (k: number) => { const v = d.getInt16(o) / k; o += 2; return v; }, u8 = () => d.getUint8(o++) / 255;
  const t = d.getUint32(o); o += 4; const p = [0, 1, 2].map(() => { const v = d.getFloat32(o); o += 4; return v; });
  const vx = i16(100), vy = i16(100), vz = i16(100), yaw = i16(10000), flip = i16(1000), spin = i16(1000), flipVel = i16(1000), progress = d.getUint16(o) / 5; o += 2;
  const f = d.getUint8(o++), lean = d.getInt8(o++) / 127, yawRate = i16(1000), slip = u8(), charge = u8(), tuck = u8(), brake = u8();
  return { t, x: p[0], y: p[1], z: p[2], vx, vy, vz, yaw, yawRate, mode: MODES[f & 3], switchStance: !!(f & 4), grab: ((f >> 3) & 3) as 0, finished: !!(f & 32), lean, slip, charge, tuck, brake, spin, flip, flipVel, progress };
}
/** Player to server: one rider. */
export function packState(s: RiderState): ArrayBuffer { const b = new ArrayBuffer(1 + STATE_BYTES), d = new DataView(b); d.setUint8(0, 1); put(d, 1, s); return b; }
/** Checks a rider update without unpacking it all. Null when it is not one, or is off any map. */
export function peekState(b: ArrayBuffer): { t: number; progress: number } | null {
  if (b.byteLength !== 1 + STATE_BYTES) return null; const d = new DataView(b); if (d.getUint8(0) !== 1) return null;
  for (let i = 0; i < 3; i++) { const v = d.getFloat32(5 + i * 4); if (!Number.isFinite(v) || Math.abs(v) > 20000) return null; }
  return { t: d.getUint32(1), progress: d.getUint16(31) / 5 };
}
/** Server to players: everyone who moved since the last one. */
export function packAll(all: { id: number; raw: ArrayBuffer }[]): ArrayBuffer {
  const w = STATE_BYTES + 1, b = new Uint8Array(1 + all.length * w); b[0] = 2;
  all.forEach((a, i) => { b[1 + i * w] = a.id; b.set(new Uint8Array(a.raw, 1), 2 + i * w); }); return b.buffer;
}
export function unpackAll(b: ArrayBuffer): { id: number; state: RiderState }[] {
  const w = STATE_BYTES + 1, d = new DataView(b); if (b.byteLength < 1 || d.getUint8(0) !== 2 || (b.byteLength - 1) % w) return [];
  return Array.from({ length: (b.byteLength - 1) / w }, (_, i) => ({ id: d.getUint8(1 + i * w), state: get(d, 2 + i * w) }));
}
