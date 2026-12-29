import type { MountainDef } from './courses';
import type { Section } from './layouts';
/**
 * Snow Valley, near Running Springs, California. Runs, names and ratings are from the resort's trail map
 * (data-raw/snowvalley/ratings.json). The jumps and rails are ours. Most of them are on The Edge, which the map marks as freestyle.
 */
export const SNOW_VALLEY: MountainDef = {
  id: 'snow-valley', name: 'Snow Valley', region: 'Running Springs, California', summitFt: 7841, verticalFt: 1041, preset: 'morning', view: { course: 'mambo-alley', at: 0.1 }, order: ['mambo-alley', 'the-edge', 'big-bowl', 'race-peak', 'slide-peak'],
  defs: {
    'mambo-alley': { name: 'Mambo Alley', tagline: 'Top to bottom on the classic cruise, by way of Wine Rock.', rating: 'more-difficult', ratingNote: 'Finishes on Thunder Mountain, which is Easier', conditions: 'Bluebird morning', preset: 'morning', sun: [330, 25], medals: [8000, 26000, 65000], startSpeed: 7 },
    'the-edge': { name: 'The Edge', tagline: 'The freestyle run. There is always another hit coming.', rating: 'more-difficult', ratingNote: 'Freestyle terrain on the trail map', conditions: 'Park laps', preset: 'spring', sun: [270, 18], medals: [11000, 36000, 90000], startSpeed: 7 },
    'big-bowl': { name: 'Big Bowl', tagline: 'Down the Chute, then the bowl drops away under you.', rating: 'most-difficult', ratingNote: 'Finishes on Thunder Mountain, which is Easier', conditions: 'Wind buff', preset: 'wind', sun: [270, 18], medals: [9500, 32000, 80000], startSpeed: 6 },
    'race-peak': { name: 'Race Peak', tagline: 'Short, fast and steep. Blink and you are home.', rating: 'most-difficult', ratingNote: 'Finishes on Thunder Mountain, which is Easier', conditions: 'High sun', preset: 'noon', sun: [270, 18], medals: [7500, 25000, 62000], startSpeed: 6 },
    'slide-peak': { name: 'Slide Peak', tagline: 'Off the back side, along the cat track, and the long way home through the trees.', rating: 'more-difficult', ratingNote: 'Finishes on Mambo Alley and Thunder Mountain', conditions: 'Golden hour', preset: 'golden', sun: [285, 18], medals: [8000, 26000, 65000], startSpeed: 6 },
  },
};
export const SNOW_VALLEY_LAYOUTS: Record<string, Section[]> = {
  'mambo-alley': [{ from: 55, seq: 'rol kM log> hip who kL<+kM> long< kM bend> |' }],
  'the-edge': [{ from: 55, seq: 'box<+kS> kX rol kS<+duo> bend> who long<+rail> long<+rail> rol kL kM kM<+box> rol kX kM<+box> kS<+duo> kM |' }],
  'big-bowl': [{ from: 45, seq: 'rol kM log< lip kL<+kM> step hip who long> |' }],
  'race-peak': [{ from: 40, seq: 'rol kM box< lip kL<+kM> hip step down> |' }],
  'slide-peak': [{ from: 40, seq: 'hip wall< rock lip kL who kM long> log< hip |' }],
};
