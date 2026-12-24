/** Seeded randomness. Everything on the endless mountain is hashed from the seed and a position, so order never matters. */
export function hash(a: number, b: number, seed: number): number {
  let n = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ seed; n = Math.imul(n ^ (n >>> 15), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35); return (n ^ (n >>> 16)) >>> 0;
}
export type Rnd = () => number;
/** mulberry32: a small stream of 0..1 numbers. */
export function stream(seed: number): Rnd { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Mountain codes: 6 characters, 30 bits, without the letters people mix up (I, L, O, U)
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const SEEDS = 2 ** 30;
export const seedToCode = (seed: number) => { let s = '', v = Math.floor(seed) % SEEDS; for (let i = 0; i < 6; i++) { s = ABC[v % 32] + s; v = Math.floor(v / 32); } return s; };
/** Reads a typed code: case, spaces and dashes don't matter, O reads as 0 and I or L as 1. Null when it isn't one. */
export function codeToSeed(code: string): number | null {
  const c = code.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1'); if (c.length !== 6) return null;
  let v = 0; for (const k of c) { const i = ABC.indexOf(k); if (i < 0) return null; v = v * 32 + i; } return v;
}
export const randomSeed = () => Math.floor(Math.random() * SEEDS);
