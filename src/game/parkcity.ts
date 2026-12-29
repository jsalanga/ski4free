import type { MountainDef } from './courses';
import type { Section } from './layouts';
/**
 * Park City, Utah: the Park City side and Canyons Village. Runs, names and ratings are the resort's own, from its 2025-26 winter trail map
 * (data-raw/parkcity/ratings.json). The jumps and rails are ours.
 */
export const PARK_CITY: MountainDef = {
  id: 'park-city', name: 'Park City', region: 'Park City, Utah', summitFt: 10026, verticalFt: 3226, preset: 'wasatch', view: { course: 'parleys-park', at: 0.25 }, order: ['homerun', 'payday', 'parleys-park', 'the-hoist', 'cbs-run'],
  defs: {
    'homerun': { name: 'Homerun', tagline: 'The long way home. Miles of easy turns between the aspens.', rating: 'easier', conditions: 'Bluebird powder', preset: 'wasatch', sun: [75, 27], medals: [12000, 41000, 105000], startSpeed: 6 },
    'payday': { name: 'PayDay', tagline: 'Wide and fast, straight down the front to town.', rating: 'more-difficult', conditions: 'Fresh groomers', preset: 'aspen', sun: [45, 22], medals: [9000, 31000, 80000], startSpeed: 7 },
    'parleys-park': { name: "Parley's Park", tagline: 'Rolls all the way down. Each one hides the next.', rating: 'more-difficult', conditions: 'Light snow', preset: 'powder', sun: [50, 24], medals: [9000, 29000, 75000], startSpeed: 7 },
    'the-hoist': { name: 'The Hoist', tagline: 'A steep plunge, then let it run down Thaynes Canyon.', rating: 'most-difficult', ratingNote: 'Finishes in Thaynes Canyon, which is More difficult', conditions: 'Canyon shade', preset: 'cold', sun: [0, 20], medals: [12000, 39000, 100000], startSpeed: 5 },
    'cbs-run': { name: "C.B.'s Run", tagline: 'Short, steep and straight to the point.', rating: 'most-difficult', conditions: 'Evening light', preset: 'alpenglow', sun: [135, 20], medals: [5000, 17000, 43000], startSpeed: 5 },
  },
};
export const CANYONS: MountainDef = {
  id: 'canyons', name: 'Canyons Village', region: 'Park City, Utah', summitFt: 9990, verticalFt: 3190, preset: 'powder', view: { course: 'cloud-9', at: 0.1 }, order: ['docs-run', 'another-world', 'crowning-glory', 'apex-ridge', 'cloud-9', 'moraine'],
  defs: {
    'docs-run': { name: "Doc's Run", tagline: 'Smooth, sunny and just steep enough to grin.', rating: 'more-difficult', conditions: 'Bluebird powder', preset: 'wasatch', sun: [165, 20], medals: [7000, 22000, 57000], startSpeed: 7 },
    'another-world': { name: 'Another World', tagline: 'Out on its own, with a new view around every bend.', rating: 'more-difficult', conditions: 'Light snow', preset: 'powder', medals: [9000, 31000, 80000], startSpeed: 7 },
    'crowning-glory': { name: 'Crowning Glory', tagline: 'Upper, middle and lower, all in one go.', rating: 'more-difficult', conditions: 'Aspen gold', preset: 'aspen', sun: [0, 17], medals: [6000, 19000, 49000], startSpeed: 7 },
    'apex-ridge': { name: 'Apex Ridge', tagline: 'Ride the ridge, then swoop home down Willow Draw.', rating: 'more-difficult', ratingNote: 'Finishes on Willow Draw', conditions: 'High sun', preset: 'noon', sun: [345, 18], medals: [11000, 37000, 95000], startSpeed: 7 },
    'cloud-9': { name: 'Cloud 9', tagline: 'Three quarters of a mile that feels like falling.', rating: 'most-difficult', conditions: 'Evening light', preset: 'alpenglow', sun: [150, 15], medals: [3000, 11000, 27000], startSpeed: 5 },
    'moraine': { name: 'Moraine', tagline: 'Two black diamonds. Pick your line and mean it.', rating: 'expert', ratingNote: 'Experts Only on the trail map', conditions: 'Storm clearing', preset: 'storm', medals: [8000, 27000, 68000], startSpeed: 4 },
  },
};
export const PARK_CITY_LAYOUTS: Record<string, Section[]> = {
  'homerun': [{ from: 60, seq: 'rol kM long< box> hip kM<+kS> who kL<+kM> kM kS log> hip who> |' }],
  'payday': [{ from: 55, seq: 'kL kM hip kL<+kM> rol who kX who kink< long> |' }],
  'parleys-park': [{ from: 55, seq: 'rol bend> kM log< kL kL<+kM> rol hip who |' }],
  'the-hoist': [{ from: 45, seq: 'down> hip kL lip step rol who kL<+kM> kM log< |' }],
  'cbs-run': [{ from: 40, seq: 'step long< lip kL hip who kM< down> |' }],
  'docs-run': [{ from: 55, seq: 'long< rol kX hip who kM kL<+kM> box> kM |' }],
  'another-world': [{ from: 55, seq: 'rol hip log> kM kL who kink< lip kL<+kM> bend> |' }],
  'crowning-glory': [{ from: 55, seq: 'kL<+kM> kM long< box> kL rol rol duo> hip who |' }],
  'apex-ridge': [{ from: 55, seq: 'kL<+kM> lip hip kL kM log< who long> rol rol |' }],
  'cloud-9': [{ from: 40, seq: 'down> lip log< hip< kL kM who step |' }],
  'moraine': [{ from: 40, seq: 'step lip> hip kM who< kL rock down> kS log< |' }],
};
