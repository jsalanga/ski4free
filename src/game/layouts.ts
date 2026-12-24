/**
 * What there is to hit on each run, written as a sequence that repeats to the end of its section.
 *
 *   kS kM kL kX   jumps, small to huge (table and landing are sized from arrival speed)
 *   hip           jump you can land off either side
 *   rol           wide roller that throws you      who   three whoops in rhythm
 *   step          step-down off a built edge       rock  taller cliff drop
 *   lip           wind lip                         wall  banked wall to ride up
 *   rail box log  things to slide                  pipe  half-pipe
 *
 * Suffix < or > puts it left or right of centre, << or >> at the trail edge.
 * a+b puts two side by side (easy line and big line). | is a breather.
 */
export interface Section { from: number; seq: string }
export const LAYOUTS: Record<string, Section[]> = {
  'easy-rider': [{ from: 57, seq: 'hip who>> box<+kS | kM box<+kS | kM log>+kS< wall<' }],
  'broadway': [{ from: 40, seq: 'kL<+kM> hip | kL step | who box<+kL> kM' }],
  'saddle-main-park': [{ from: 82, seq: 'kL who> kM | hip wall hip> | rol lip lip' }, { from: 1015, seq: 'rail<+log> kL kX | rail<+box> kX' }, { from: 1481, seq: 'pipe |' }],
  'road-runner': [
    { from: 70, seq: 'rol kM hip log< | who step kM kS log> kL |' },
    { from: 1500, seq: 'lip kL | rock kM who | box< hip step |' },
    { from: 2700, seq: 'log< who log> | kM step | hip log< kL |' },
    { from: 3900, seq: 'kL box> | who hip kM | step rail< kX |' },
  ],
  'cornice': [{ from: 16, seq: 'kL kS<+lip> rock | step lip<+kM> hip | lip<+kM> lip<+kS> kL | hip who rock |' }],
  'hangmans': [{ from: 29, seq: 'lip>> kL<+rock> rol< | lip<+rock> hip> rock | hip step | hip step<+kL> |' }],
  'climax': [{ from: 40, seq: 'step<+kS> rock | step lip | rock step | lip<+rock> lip<< |' }],
  'south-park': [
    { from: 60, seq: 'rol kM hip step kL who' },
    { from: 535, seq: 'kS<+rail> kM<+box> kL who rail<+log> kL<+kM> kX hip kM' },
  ],
};
