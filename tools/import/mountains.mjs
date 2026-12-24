// What differs between mountains. Everything else in the pipeline is shared.
import { clamp, smooth } from './math.mjs';

const ATTRIBUTION = ['Elevation: U.S. Geological Survey 3D Elevation Program (public domain)', 'Aerial imagery: USDA NAIP via USGS The National Map (public domain)', 'Trails and lifts: (c) OpenStreetMap contributors, ODbL'];

const mammoth = {
  name: 'Mammoth Mountain', region: 'California, USA', centre: { lat: 37.6410, lon: -119.0380 }, base: 2400,
  cache: '', osm: 'data-raw/mammoth/osm-pistes-lifts.json', attribution: ATTRIBUTION,
  courses: [
    ['easy-rider', [87174856]],
    ['broadway', [87096652]],
    ['saddle-main-park', [87217738, 87096654]],
    ['road-runner', [98535561, 87174853, 103098413]],
    ['cornice', [87276346, 87217731, 87096664]],
    ['hangmans', [87276348, 87217731, 87096664]],
    ['climax', [87276350, 87217740]],
    ['south-park', [87217729, 799235066, 87208034]],
  ],
  /** Longitude of the exposure step between two imagery flights, or null. */
  seam: { lat: 37.641, lon: -119.02 },
  sigma: id => id === 'hangmans' || id === 'climax' ? 7 : 14,
  widths: id => id === 'easy-rider' ? [16, 24] : id === 'road-runner' ? [12, 22] : [16, 30],
  // Steep drops between two levels of the road: [leave at, rejoin at] in metres
  cuts: { 'road-runner': [[940, 1395], [1440, 1885]] },
  // Courses, or stretches of them, that are roads cut into a hillside
  roads: { 'road-runner': {}, climax: { soft: true } },
  rockBare: 1,
  trees: {
    target: 76000, ceiling: 3200,
    density: e => e < 2700 ? 1 : e < 3000 ? 1 - 0.4 * (e - 2700) / 300 : 0.45 * (1 - (e - 3000) / 200) + 0.03,
    kind: (kv, e) => kv < smooth(2900, 3050, e) ? 1 : 0,
    height: (kind, hv, e) => { const tall = 1 - smooth(2600, 3000, e); return kind ? 2.5 + 4 * hv * (1 - 0.4 * smooth(3050, 3200, e)) : 8 + 5 * tall + hv * (5 + 4 * tall); },
  },
  summit: { elevation: 3369, within: 5, nearCourses: 0 },
  zoom: [-500, -900],
};

// Big Bear: 2130-2680 m, all below tree line. Jeffrey pine and white fir, smaller toward the dry, windy tops.
const bigBear = {
  region: 'California, USA', base: 2300, osm: 'data-raw/bigbear/osm.json', attribution: ATTRIBUTION,
  seam: null, cuts: {}, roads: {}, sigma: () => 10, widths: () => [14, 28],
  // Bare dirt in the summer photos is under snow, so it says much less about rock than at Mammoth.
  rockBare: 0.4,
  trees: {
    target: 70000, ceiling: 2850,
    density: e => 1 - 0.25 * smooth(2550, 2700, e),
    kind: () => 0,
    height: (kind, hv, e) => { const tall = 1 - smooth(2450, 2700, e); return 7 + 3 * tall + hv * (5 + 4 * tall); },
  },
  zoom: [-512, -512],
};

export const MOUNTAINS = {
  mammoth,
  'snow-summit': {
    ...bigBear, name: 'Snow Summit', cache: 'snow-summit', centre: { lat: 34.2284, lon: -116.8917 },
    courses: [
      ['summit-run', [330977784]],
      ['miracle-mile', [330977781]],
      ['westridge', [330977786]],
      ['log-chute', [330954806, 330954807]],
      ['the-wall', [330954815, 330954808, 1552342933, 330977781]],
    ],
    // Six Road, the cat track from the foot of The Wall to Miracle Mile. The mapped line cuts its corner across a
    // spur and climbs 7 m, so these points (local metres) follow the track in the aerial photo, downhill all the way.
    trace: { 1552342933: [[264, 189], [258, 180], [257, 165], [256, 150], [255, 127], [245, 115], [230, 108], [218, 100], [214, 83], [213, 63], [203, 40], [187, 20], [172, 2], [158, -19], [129, -60], [107, -93]] },
    roads: { 'the-wall': { from: 340, to: 720 } },
    summit: { elevation: 8200 * 0.3048, within: 40, nearCourses: 250 },
    official: { summitFt: 8200, verticalFt: 1200 },
  },
  'bear-mountain': {
    ...bigBear, name: 'Bear Mountain', cache: 'bear-mountain', centre: { lat: 34.2198, lon: -116.8596 },
    courses: [
      ['easy-street', [330982366]],
      ['park-run', [330987512, 330987513]],
      ['exhibition', [330982367, 330982371, 7141201]],
      ['showtime', [330987509, 330987503, 7141201]],
      ['geronimo', [330982369, 330982366]],
    ],
    summit: { elevation: 8805 * 0.3048, within: 40, nearCourses: 250 },
    official: { summitFt: 8805, verticalFt: 1665 },
  },
};
