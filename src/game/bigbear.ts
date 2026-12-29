import type { MountainDef } from './courses';
import type { Section } from './layouts';
/**
 * Big Bear, California: Snow Summit and Bear Mountain. Runs, names and ratings are the resort's own, from its winter trail maps.
 * The jumps and rails are ours: the resort rebuilds its parks through the season. Most of them are on the runs it marks as freestyle.
 */
export const SNOW_SUMMIT: MountainDef = {
  id: 'snow-summit', name: 'Snow Summit', region: 'Big Bear Lake, California', summitFt: 8200, verticalFt: 1200, preset: 'lake', view: { course: 'summit-run', at: 0.12 }, order: ['summit-run', 'miracle-mile', 'westridge', 'log-chute', 'the-wall'],
  defs: {
    'summit-run': { name: 'Summit Run', tagline: 'Top to bottom, with Big Bear Lake shining beyond the trees.', rating: 'easier', conditions: 'Lake morning', preset: 'lake', medals: [5000, 16000, 40000], startSpeed: 6 },
    'miracle-mile': { name: 'Miracle Mile', tagline: 'A mile of rolling blue corduroy between the pines.', rating: 'more-difficult', conditions: 'Fresh groomers', preset: 'pines', medals: [6000, 20000, 50000], startSpeed: 7 },
    'westridge': { name: 'Westridge Park', tagline: 'The long freestyle run off the top. Jumps, rails, repeat.', rating: 'more-difficult', ratingNote: 'Freestyle terrain on the trail map', conditions: 'Park laps', preset: 'socal', sun: [75, 23], medals: [9000, 31000, 78000], startSpeed: 7 },
    'log-chute': { name: 'Log Chute', tagline: 'Easygoing up top, then it tips over.', rating: 'most-difficult', ratingNote: 'The upper half is More difficult', conditions: 'Afternoon shade', preset: 'alpenglow', medals: [6000, 20000, 50000], startSpeed: 6 },
    'the-wall': { name: 'The Wall', tagline: 'Exactly what it sounds like. Then Miracle Mile to calm down.', rating: 'expert', ratingNote: 'Joins Six Road and Miracle Mile, both More difficult', conditions: 'Cold snap', preset: 'cold', sun: [45, 19], medals: [8000, 27000, 66000], startSpeed: 5 },
  },
};
export const BEAR_MOUNTAIN: MountainDef = {
  id: 'bear-mountain', name: 'Bear Mountain', region: 'Big Bear Lake, California', summitFt: 8805, verticalFt: 1665, preset: 'socal', view: { course: 'geronimo', at: 0.05 }, order: ['easy-street', 'park-run', 'exhibition', 'showtime', 'geronimo'],
  defs: {
    'easy-street': { name: 'Easy Street', tagline: 'Wide, mellow and full of small things to play on.', rating: 'easier', ratingNote: 'Freestyle terrain on the trail map', conditions: 'Sunny side', preset: 'socal', medals: [3500, 11000, 28000], startSpeed: 6 },
    'park-run': { name: 'Park Run', tagline: 'Bear is a park with a mountain attached. Start here.', rating: 'more-difficult', ratingNote: 'The lower part is Easier', conditions: 'Park day', preset: 'lake', sun: [285, 23], medals: [9000, 31000, 78000], startSpeed: 7 },
    'exhibition': { name: 'Exhibition', tagline: 'Steep off the top, then Silver Connection and Amusement Park.', rating: 'most-difficult', ratingNote: 'Finishes on Silver Connection and Amusement Park', conditions: 'Desert light', preset: 'alpenglow', sun: [345, 20], medals: [7000, 24000, 60000], startSpeed: 6 },
    'showtime': { name: 'Showtime', tagline: 'A steep opening act, a fast middle and a park to finish.', rating: 'most-difficult', ratingNote: 'Finishes on Expressway and Amusement Park', conditions: 'Cold snap', preset: 'cold', medals: [6000, 21000, 52000], startSpeed: 5 },
    'geronimo': { name: 'Geronimo', tagline: 'The steepest way off Bear Peak, and a long cruise home.', rating: 'expert', ratingNote: 'Finishes on Easy Street, which is Easier', conditions: 'High pines', preset: 'pines', sun: [45, 23], medals: [8000, 28000, 70000], startSpeed: 5 },
  },
};
export const BIG_BEAR_LAYOUTS: Record<string, Section[]> = {
  'summit-run': [{ from: 55, seq: 'rol who>> kS<+box> | hip kM long< | kM>+kS< wall< log> |' }],
  'miracle-mile': [{ from: 50, seq: 'rol kM hip | kL<+kM> who bend> | step kM log< hip> |' }],
  'westridge': [{ from: 60, seq: 'kM<+box> duo> kL | kL<+kM> kink< hip | long<+rail> kX who | down<+box> kL<+kM> bend> |' }],
  'log-chute': [{ from: 50, seq: 'log<+kM> hip log> | kL step | log rol> log< | lip kL<+kM> |' }],
  'the-wall': [{ from: 34, seq: 'lip> step who lip< kM | rol kL<+kM> hip log< kL |' }],
  'easy-street': [{ from: 60, seq: 'who box<+kS> | rail> kM kS<+duo> | hip long< kM |' }],
  'park-run': [{ from: 60, seq: 'kL<+kM> duo<+box> kL | kink<+rail> hip kX | long<+down> kM who | bend> kL<+kM> |' }],
  'exhibition': [{ from: 45, seq: 'step hip kink< kM lip< who kX kL long> kL<+kM> duo> kM |' }],
  'showtime': [{ from: 40, seq: 'lip kX hip> rol kL<+kM> down< kL step hip kM bend> duo< |' }],
  'geronimo': [{ from: 40, seq: 'rock who kM log> kL step hip lip> kL<+kM> long< rol |' }],
};
