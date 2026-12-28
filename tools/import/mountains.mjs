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

// Park City, Utah: 2100-3050 m, UTM zone 12. One resort, two mountains. Aspens (bare in winter) among fir and spruce.
const parkCity = {
  region: 'Utah, USA', zone: 12, base: 2400, osm: 'data-raw/parkcity/osm.json', attribution: ATTRIBUTION,
  seam: null, cuts: {}, roads: {}, sigma: () => 10, widths: () => [14, 30],
  rockBare: 0.4,
  trees: {
    target: 80000, ceiling: 3100,
    density: e => 1 - 0.45 * smooth(2850, 3050, e),
    // 0 fir or spruce, 2 bare aspen (1 is Mammoth's whitebark). `aspen` is the broadleaf share the photo shows here.
    kind: (kv, e, aspen) => kv < aspen ? 2 : 0,
    height: (kind, hv, e) => { const tall = 1 - smooth(2750, 3000, e); return kind === 2 ? 7 + 3 * tall + hv * (4 + 2 * tall) : 7 + 4 * tall + hv * (6 + 5 * tall); },
    // Where aspens grow: the photo's bright, rough, leafy ground between these heights
    aspen: e => smooth(2080, 2200, e) * (1 - smooth(2800, 2950, e)),
  },
  zoom: [-512, -512],
};

export const MOUNTAINS = {
  'park-city': {
    ...parkCity, name: 'Park City', cache: 'park-city', centre: { lat: 40.6375, lon: -111.5223 },
    courses: [
      ['homerun', [137624990]],
      ['payday', [137624963]],
      ['parleys-park', [137624957]],
      ['cbs-run', [137754929]],
      ['the-hoist', [137624970, 137624961]],
    ],
    // Deer Valley shares this tile and is another resort: only ways mostly inside this outline [lat, lon] are used.
    area: [[40.66, -111.56], [40.66, -111.495], [40.645, -111.495], [40.638, -111.502], [40.632, -111.5065], [40.626, -111.5105], [40.621, -111.5165], [40.616, -111.521], [40.61, -111.523], [40.61, -111.56]],
    // The cat tracks, rebuilt as benches: metres along the course
    roads: { homerun: { spans: [[0, 380], [850, 1450], [3620, 3850]] }, 'the-hoist': { soft: true, from: 1700, to: 3000 } },
    margin: 190,
    // Jupiter Peak (10,026 ft) is south of the tile: the summit in the data is the highest ground by the tops of the runs.
    summit: { elevation: 10026 * 0.3048, within: 200, nearCourses: 250 },
    official: { summitFt: 10026, verticalFt: 3226 },
  },
  canyons: {
    // 12 m south of the suggested centre, so the runs' north and south ends have the same room
    ...parkCity, name: 'Canyons Village', cache: 'canyons', centre: { lat: 40.67339, lon: -111.5766 },
    courses: [
      ['docs-run', [366237309]],
      ['another-world', [32217170]],
      ['crowning-glory', [32216036, 260543203]],
      ['apex-ridge', [260543213, 260543195, 260543201]],
      ['cloud-9', [32206070]],
      ['moraine', [260786239]],
    ],
    roads: { 'apex-ridge': { from: 2300, to: 2700 } },
    // The runs span 3.8 km of the 4 km tile
    margin: 140,
    summit: { elevation: 9990 * 0.3048, within: 200, nearCourses: 250 },
    official: { summitFt: 9990, verticalFt: 3190 },
  },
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
  // Snow Valley, Running Springs: 2070-2390 m, the same pine and fir forest as Big Bear.
  'snow-valley': {
    ...bigBear, name: 'Snow Valley', region: 'California, USA', cache: 'snow-valley', base: 2200, osm: 'data-raw/snowvalley/osm.json', centre: { lat: 34.2155, lon: -117.0365 },
    courses: [
      ['mambo-alley', [661883708, 661883707, 661883694, 661883710, 330951562]],
      // The Edge ends part way down the hill: East Bowl and Thunder Mountain bring it home
      ['the-edge', [104596004, 661883697, 330951562]],
      ['big-bowl', [661883708, 661883703, 661883701, 661883710, 330951562]],
      // 661883705 is the level traverse from Upper Wine Rocks to the top of Race Peak
      ['race-peak', [661883708, 661883705, 104596015, 661883700, 661883710, 330951562]],
      ['slide-peak', [122553674, 104595996, 661883694, 661883710, 330951562]],
    ],
    // East Bowl stops short of the top of Thunder Mountain: cross the open snow and join it lower, without a zigzag
    trace: { 661883697: [[208, -359], [193, -430], [144, -479], [110, -518], [97, -565], [95, -626]] },
    // The long cat track off the back side, rebuilt as a bench: metres along the course
    roads: { 'slide-peak': { from: 580, to: 1800 } },
    summit: { elevation: 7841 * 0.3048, within: 40, nearCourses: 250 },
    official: { summitFt: 7841, verticalFt: 1041 },
  },
};
