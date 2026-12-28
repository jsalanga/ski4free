/**
 * What there is to hit on each run, written as a sequence that repeats to the end of its section.
 *
 *   kS kM kL kX   jumps, small to huge (table and landing are sized from arrival speed)
 *   hip           jump you can land off either side
 *   rol           wide roller that throws you      who   three whoops in rhythm
 *   step          step-down off a built edge       rock  taller cliff drop
 *   lip           wind lip                         wall  banked wall to ride up
 *   rail box log  things to slide                  pipe  half-pipe
 *   long kink     long rail, rail with a hump      bend  rail that curves
 *   down duo      steep rail, two in a row
 *
 * Suffix < or > puts it left or right of centre, << or >> at the trail edge.
 * a+b puts two side by side (easy line and big line). | is a breather.
 */
import { BIG_BEAR_LAYOUTS } from './bigbear';
import { PARK_CITY_LAYOUTS } from './parkcity';
import { SNOW_VALLEY_LAYOUTS } from './snowvalley';
export interface Section { from: number; seq: string }
export const LAYOUTS: Record<string, Section[]> = {
  ...BIG_BEAR_LAYOUTS, ...PARK_CITY_LAYOUTS, ...SNOW_VALLEY_LAYOUTS,
  'easy-rider': [{ from: 57, seq: 'hip who>> box<+kS | kM long<+kS | kM log>+kS< wall<' }],
  'broadway': [{ from: 40, seq: 'kL<+kM> hip | kL step | who long<+kL> kM bend<+hip>' }],
  'saddle-main-park': [{ from: 82, seq: 'kL who> kM | hip wall hip> | rol lip lip' }, { from: 1015, seq: 'duo<+log> kL kX | kink<+box> kX bend<+down>' }, { from: 1481, seq: 'pipe |' }],
  'road-runner': [
    { from: 70, seq: 'rol kM hip log< | who step kM kS log> kL |' },
    { from: 1500, seq: 'lip kL | rock kM who | box< hip step |' },
    { from: 2700, seq: 'log< who log> | kM step | hip log< kL |' },
    { from: 3900, seq: 'kL box> | who hip kM | step long< kX | kM bend> hip |' },
  ],
  'cornice': [{ from: 16, seq: 'kL kS<+lip> rock | step lip<+kM> hip | log<+kM> lip<+kS> kL | hip log>+kM< rock |' }],
  'hangmans': [{ from: 29, seq: 'lip>> kL<+rock> rol< | lip<+rock> hip> log<+rock> | hip step | hip step<+kL> |' }],
  'climax': [{ from: 40, seq: 'step<+kS> rock | step lip | log step | lip<+rock> log< |' }],
  'south-park': [
    { from: 60, seq: 'rol kM hip step kL who' },
    { from: 535, seq: 'kS<+duo> kM<+box> kL kink<+log> long<+down> kL<+kM> kX bend<+rail> hip kM' },
  ],
};
