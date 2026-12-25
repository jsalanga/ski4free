import type { Discipline } from './types';
/** The six riders. Everything else about them, colours included, comes from public/models/rig.json. */
export interface RiderInfo { id: string; name: string; line: string; /** Name of each colour choice, with two colours to show on its button. */ ways: { name: string; a: string; b: string }[]; scarf?: boolean }
const w = (name: string, a: string, b: string) => ({ name, a, b });
export const RIDERS: RiderInfo[] = [
  { id: 'kit', name: 'Kit', line: 'First chair, every day', ways: [w('Ember', '#ff4b2e', '#1c2350'), w('Glacier', '#2f7bff', '#f4f8ff'), w('Goldrush', '#ffb51f', '#5b2447')], scarf: true },
  { id: 'juno', name: 'Juno', line: 'Knows every side hit', ways: [w('Lagoon', '#13b5b1', '#1b2454'), w('Sunset', '#ff7a45', '#5a1f5c'), w('Arcade', '#3a2fd0', '#b6ff3c')] },
  { id: 'moss', name: 'Moss', line: 'Been here since the rope tow', ways: [w('Forest', '#2f7a4b', '#e8622e'), w('Rust', '#c65a2a', '#3f6fc4'), w('Midnight', '#33408f', '#ff7a59')] },
  { id: 'rio', name: 'Rio', line: 'The 80s never ended', ways: [w('Neon', '#ff2e93', '#ffd91f'), w('Tropic', '#12b886', '#ff8a1f'), w('Disco', '#5b3df5', '#ff6a5a')] },
  { id: 'sable', name: 'Sable', line: 'Here for the clock', ways: [w('Silver', '#1d1f2b', '#dfe8ff'), w('Crimson', '#a3122f', '#f6efe2'), w('Volt', '#16324a', '#c8ff2e')] },
  { id: 'pip', name: 'Pip', line: 'One more lap, promise', ways: [w('Lilac', '#b79cf2', '#ffe27a'), w('Mint', '#8fe3c0', '#ff6f91'), w('Bubblegum', '#ff9ec4', '#ffffff')] },
];
export interface Look { rider: string; colour: number; disc: Discipline }
/** A look that certainly exists, whatever was saved or sent. Without a saved rider, the ones the game started with. */
export function realLook(l: { rider?: string; colour?: number; disc?: Discipline } | null | undefined): Look {
  const disc = l?.disc === 'board' ? 'board' : 'ski', r = RIDERS.find(q => q.id === l?.rider) ?? RIDERS[disc === 'board' ? 1 : 0], c = l?.colour; return { rider: r.id, colour: r.id === l?.rider && Number.isInteger(c) && c! >= 0 && c! < r.ways.length ? c! : 0, disc };
}
