import type { Discipline } from '../core/types';
/** Every feel value lives here. Units: metres, seconds, radians. */
export const TUNING = {
  step: 1 / 120,
  gravity: 11.5,            // on snow
  airGravity: 13.5,         // snappier jumps than real life
  stickAccel: 24,           // how hard the rider hugs rolls before taking off
  dragUpright: 0.0046, dragTuck: 0.0026, dragBrake: 0.02,
  frictionGroomed: 0.028, frictionPowder: 0.06,
  brakeDecel: 9,
  pushAccel: 3.4, pushMaxSpeed: 7.5,      // skating on the flats
  flatAssistMaxSpeed: 15,                 // gentle help on very flat trails
  jumpMin: 4.2, jumpMax: 8.2, jumpChargeTime: 0.55,
  coyoteTime: 0.12,
  spinRate: 6.4, flipRate: 5.6, airControl: 14,
  landPerfect: 0.26, landClean: 0.62, landMax: 1.15, flipMax: 1.05,
  hardImpact: 19,
  railPull: 2,              // metres to the side of a rail within which a jump is drawn onto it
  crashTime: 1.5, graceTime: 1.6,
  treeRadius: 0.55, nearMiss: 2.1, nearMissSpeed: 11,
  softEdge: 26, hardEdge: 18, // metres past the edge of the run before the pull back starts, then before the rider is put back
  cliffDrop: 16, stuckOff: 5, stuckOn: 9, // metres below the run, and seconds without getting anywhere (off the run, on it)
  maxSpeed: 46,
} as const;
export interface RideTuning { turnLow: number; turnHigh: number; turnResponse: number; grip: number; carveKeep: number; spin: number; lean: number; stability: number }
export const DISCIPLINE: Record<Discipline, RideTuning> = {
  ski:   { turnLow: 2.7, turnHigh: 1.05, turnResponse: 8.5, grip: 5.2, carveKeep: 0.93, spin: 0.94, lean: 0.62, stability: 1.12 },
  board: { turnLow: 2.45, turnHigh: 1.15, turnResponse: 6.2, grip: 4.3, carveKeep: 0.965, spin: 1.1, lean: 0.85, stability: 1.0 },
};
