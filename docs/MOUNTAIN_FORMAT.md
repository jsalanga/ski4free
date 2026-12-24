# Mountain data format (`public/mountains/<id>/`)

World frame, metres: +x = east, +z = SOUTH, +y = up. Origin = grid centre (UTM 11N for Mammoth).
`y = elevation - baseElevation`. All binary files little-endian, row-major, row 0 = north edge, col 0 = west edge.

| File | Type | Layout |
|---|---|---|
| `mountain.json` | JSON | see below |
| `height.bin` | Uint16 | 2048x2048, 2 m spacing. Sample (i,j) at x=(i-1024)*2, z=(j-1024)*2. y = min + v/65535*(max-min), min/max are y values (already minus baseElevation) |
| `far.bin` | Uint16 | 1024x1024, 64 m spacing, sample (i,j) at x=(i-512)*64, z=(j-512)*64. Same encoding with its own min/max |
| `cover.bin` | Uint8 x4 | 1024x1024, 4 m spacing, sample at x=(i-512)*4. R=forest density, G=rock exposure (steep/bare cliffs that shed snow), B=ski-run mask (soft edge, 255 on groomed runs), A=ambient occlusion from terrain (255=open) |
| `trees.bin` | Int16 x4 | per tree: x*10, z*10, height*10 (dm), kind (0 = tall conifer, 1 = small whitebark pine near treeline) |

```ts
interface MountainJson {
  id: string; name: string; region: string;
  origin: { utmE: number; utmN: number; zone: 11 };
  baseElevation: number; summitElevation: number;           // metres above sea level
  summit: [x: number, y: number, z: number];
  height: { size: 2048; spacing: 2; min: number; max: number };
  far: { size: 1024; spacing: 64; min: number; max: number };
  cover: { size: 1024; spacing: 4 };
  treeCount: number;
  runs: { osmId: number; name: string; difficulty: string; points: [number, number][] }[];  // x,z
  lifts: { name: string; type: string; points: [number, number][] }[];                      // x,z, bottom->top as mapped
  courses: CourseLine[];
  attribution: string[];
}
interface CourseLine {
  id: string; osmIds: number[];
  line: [x: number, y: number, z: number, halfWidth: number][];  // smoothed centre line, ~5 m steps, start->finish, joins bridged
  length: number; drop: number; avgDeg: number; maxDeg: number;   // maxDeg over 30 m windows
}
```

Courses (id: osm ids in order):
- `easy-rider`: 87174856
- `broadway`: 87096652
- `saddle-main-park`: 87217738, 87096654
- `road-runner`: 98535561, 87174853, 103098413
- `cornice`: 87276346, 87217731, 87096664
- `hangmans`: 87276348, 87217731, 87096664
- `climax`: 87276350, 87217740
