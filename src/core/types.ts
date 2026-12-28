export type Discipline = 'ski' | 'board';
export type QualityTier = 'cinematic' | 'ultra' | 'medium' | 'mobile';

export interface CourseLine { id: string; osmIds: number[]; line: [number, number, number, number][]; length: number; drop: number; avgDeg: number; maxDeg: number; /** How much of a cut road each point is, 0..1. */ road?: number[]; cuts?: Shortcut[] }
/** A drop from one level of a road to a lower one, in metres along the course. */
export interface Shortcut { from: number; to: number; pts: [number, number][]; drop: number }
export interface MountainJson {
  id: string; name: string; region: string;
  origin: { utmE: number; utmN: number; zone: number };
  baseElevation: number; summitElevation: number; summit: [number, number, number];
  height: { size: number; spacing: number; min: number; max: number };
  far: { size: number; spacing: number; min: number; max: number };
  cover: { size: number; spacing: number };
  treeCount: number;
  runs: { osmId: number; name: string; difficulty: string; points: [number, number][] }[];
  lifts: { name: string; type: string; points: [number, number][] }[];
  courses: CourseLine[];
  attribution: string[];
  /** Published resort figures and trail-map ratings, by course id. Not present for Mammoth. */
  official?: { summitFt: number; verticalFt: number; checkedOn: string; source: string; ratings: Record<string, { rating: string; freestyle?: boolean; segments: { name: string; rating: string; layer: string; note?: string }[] }> };
}

/** Per-frame input, already normalised across keyboard, gamepad and touch. */
export interface RideInput {
  steer: number;      // -1 left .. 1 right (spin in air)
  tuck: number;       // 0..1 (front flip in air)
  brake: number;      // 0..1 (back flip in air)
  jump: boolean;      // held = charge, release = pop
  grab: 0 | 1 | 2 | 3;
}
export const NO_INPUT: RideInput = { steer: 0, tuck: 0, brake: 0, jump: false, grab: 0 };

export type RideEvent =
  | { type: 'jump'; power: number }
  | { type: 'land'; quality: 'perfect' | 'clean' | 'sketchy'; impact: number; airTime: number }
  | { type: 'crash'; reason: 'tree' | 'landing' | 'tower' }
  | { type: 'recover' }
  | { type: 'nearMiss'; distance: number }
  | { type: 'railOn'; kind: 'rail' | 'box' | 'log' } | { type: 'railOff'; time: number; side: number; kind: 'rail' | 'box' | 'log' } // side: 0 straight along it, 1 across it
  | { type: 'offCourse' } | { type: 'reset' }
  | { type: 'shortcut'; drop: number }
  | { type: 'finish' }
  | { type: 'bottom' }; // Free Ride: reached the end of the run, nothing is over
