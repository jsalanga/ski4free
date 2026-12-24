// The endless mountain's drawing side, as far as it can be checked without a graphics card.
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { EndlessRider, EndlessWorld, LaneBot, Mountain, SHIFT_Z } from '../src/endless';
import { GRADE, TREE_CAP } from '../src/endless/mountain';
import { env } from '../src/render/env';
import { EndlessView } from '../src/render/endless';
import { buildCourseProps } from '../src/render/props';
import { N } from '../src/render/tsl';

/** Stands in for the graphics card: keeps its own copy of each texture, changed only by what is uploaded. */
function fakeGpu() {
  const mem = new Map<THREE.DataTexture, any>(), whole = (t: THREE.DataTexture) => { if (!mem.has(t) && t.version > 0) mem.set(t, (t.image.data as any).slice()); };
  return { mem, whole, uploads: 0, backend: { isWebGPUBackend: true }, copyTextureToTexture(src: any, dst: any, _: unknown, at: { y: number }) { this.uploads++; mem.get(dst).set(src.image.data, at.y * (src.image.data.length / src.image.height)); } };
}
const camera = () => { const c = new THREE.PerspectiveCamera(60, 1.6, 0.3, 60000); c.coordinateSystem = THREE.WebGPUCoordinateSystem; c.updateProjectionMatrix(); return c; };

it('uploads arrive a strip at a time, match the snow being ridden, and nothing piles up', () => {
  const w = new EndlessWorld({ worker: false, length: 2500 }), g = fakeGpu(); w.startNow(77, undefined, 900); const v = new EndlessView(w, g as any, N.float(1), { lod: 2.1, trees: [45, 220, 1500], props: 600 }), r = new EndlessRider(w, 'ski'), b = new LaneBot(), cam = camera(), T = v.terrain, ahead = new Mountain(77), made = new Map<number, ReturnType<Mountain['chunk']>>(); for (let c = w.live[w.live.length - 1].c + 1; c < 95; c++) made.set(c, ahead.chunk(c));
  r.vz = 6; let frames = 0, meshes = 0, adopt = 0, view = 0, both = 0, shiftMs = 0, slow = 0; const sum = { view: 0, stream: 0 }; const all: number[] = [];
  while (r.distance < 7000 && r.time < 500) {
    const o = w.origin, s0 = performance.now(); for (let i = 0; i < 2; i++) r.step(b.input(r)); if (w.origin !== o) shiftMs = Math.max(shiftMs, performance.now() - s0);
    // Play the part of the worker: the next chunk is simply there, made before the clock started
    const nx = w.live[w.live.length - 1].c + 1; if (nx * 100 - w.origin < r.z + 1900 && !w.source.ready.has(nx)) w.source.ready.set(nx, made.get(nx)!);
    const a = performance.now(); w.update(0); const m = performance.now(); cam.position.set(r.x, r.y + 14, r.z + 26); cam.lookAt(r.x, r.y, r.z + 5); cam.updateMatrixWorld(); v.update(cam, r); const e = performance.now(); for (const t of [T.heightTex, T.surfTex, T.coverTex, T.groomTex]) g.whole(t);
    if (frames++ > 200) { adopt = Math.max(adopt, m - a); view = Math.max(view, e - m); both = Math.max(both, e - a); all.push(e - a); sum.view += e - m; sum.stream += m - a + v.cost.last; if (m - a + v.cost.last > 2) slow++; } let n = 0; v.group.traverse(() => n++); meshes = Math.max(meshes, n);
    if (frames % 400 === 0) {
      const gpu = g.mem.get(T.heightTex), { x: z0, y: z1 } = (T as any).span.value; expect(z1).toBeGreaterThan(r.z + 300); let bad = 0; for (let z = z0; z < z1; z += 2) { const k = ((z / 2 % 1250) + 1250) % 1250; for (let i = 0; i < 1000; i += 37) if (gpu[k * 1000 + i] !== w.field.ring[k * 1000 + i]) bad++; } expect(bad).toBe(0);
      for (const c of w.live) for (let i = 0; i < w.trees.size(c.slot); i += 50) { const k = c.slot * TREE_CAP + i, p = (v.forest as any).packed; if (c.z0 + 100 <= z1) expect([p[k * 4], p[k * 4 + 1], p[k * 4 + 2]]).toEqual([w.trees.x[k], w.trees.y[k], w.trees.z[k]]); }
      // Ramps drawn before a shift still stand on the snow after it
      for (const [c, grp] of (v as any).built) { const ch = w.live.find(q => q.c === c)!; grp.updateMatrixWorld(true); const f = ch.pieces.find(p => p.feature), first = grp.children.find((q: any) => q.isMesh) as THREE.Mesh | undefined; if (!f || !first) continue; const box = new THREE.Box3().setFromObject(first); expect(box.min.z).toBeLessThan(f.z + 12); expect(box.max.z).toBeGreaterThan(f.z); expect(Math.abs(box.max.y - w.field.height(f.x, f.z))).toBeLessThan(12); }
    }
  }
  all.sort((a, b) => a - b); expect(r.distance).toBeGreaterThan(7000); expect(w.origin).toBe(SHIFT_Z); expect(w.forced).toBe(0); expect(meshes).toBeLessThan(160);
  console.info(JSON.stringify({ frames, meshes, uploads: g.uploads, worstAdoptMs: +adopt.toFixed(2), worstViewMs: +view.toFixed(2), worstFrameMs: +both.toFixed(2), p99FrameMs: +all[Math.floor(all.length * 0.99)].toFixed(2), meanStreamMs: +(sum.stream / all.length).toFixed(3), meanFrameMs: +((sum.view + sum.stream) / all.length).toFixed(3), over2ms: all.filter(q => q > 2).length, streamOver2ms: slow, shiftFrameMs: +shiftMs.toFixed(2) }));
  // Leaving hands the shared shading back exactly as the resort uses it
  v.leave(); expect([env.valleyY.value, env.ripple.value, (env.broad.value as any).y, (env.sky.value as any).y]).toEqual([250, 0, 0, 0]);
}, 60000);

it('the skyline sits level with the snow at the sides of the window', () => {
  const w = new EndlessWorld({ worker: false, length: 2500 }); w.startNow(9, undefined, 600); const v = new EndlessView(w, fakeGpu() as any, N.float(1), { lod: 2, trees: [40, 200, 900] }), cam = camera(); cam.position.set(0, 20, 0); cam.updateMatrixWorld(); v.update(cam, { y: 0, z: 0 });
  const p = (v.terrain as any).farGeo.getAttribute('position') as THREE.BufferAttribute; let worst = 0; for (let j = 0; j <= 5; j++) for (const i of [50, 70]) worst = Math.max(worst, Math.abs(p.getY(j * 121 + i) - w.field.base(Math.sign(p.getX(j * 121 + i)) * 992, p.getZ(j * 121 + i)))); expect(worst).toBeLessThan(9);
  for (let i = 0; i < 121; i++) expect(p.getY(100 * 121 + i) + GRADE * 10000).toBeCloseTo(p.getY(i), 2);
});

it('every endless material turns into WGSL and GLSL', () => {
  for (const forceWebGL of [false, true]) {
    const canvas: any = { style: {}, width: 8, height: 8, addEventListener() {}, setAttribute() {}, getContext: () => null }, r: any = new THREE.WebGPURenderer({ canvas, forceWebGL } as any), B = r.backend; B.renderer = r; r._bindings = undefined; r.hasFeature = B.hasFeature = r.hasCompatibility = B.hasCompatibility = () => true; B.capabilities = { getUniformBufferLimit: () => 65536 }; B.extensions = { has: () => true };
    const w = new EndlessWorld({ worker: false, length: 2500 }); w.startNow(5, undefined, 500); const v = new EndlessView(w, r, N.float(1), { lod: 2, trees: [40, 200, 900] }), scene = new THREE.Scene(), cam = camera(), seen = new Set<THREE.Material>(); v.group.add(buildCourseProps(w, { pieces: w.live.flatMap(c => c.pieces).slice(0, 2), line: w.course }, v.terrain, v.propMat, N.float(1), 'start'));
    v.group.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material; if (!m || seen.has(m)) return; seen.add(m); const b = B.createNodeBuilder(o, r); Object.assign(b, { scene, material: m, camera: cam, lightsNode: new (THREE as any).LightsNode(), environmentNode: null, fogNode: null, clippingContext: null }); b.context.material = m; b.build(); expect(b.fragmentShader.length).toBeGreaterThan(500); });
    expect(seen.size).toBeGreaterThanOrEqual(8);
  }
}, 60000);
