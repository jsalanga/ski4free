// The yeti's files must stay small, its clips finite and smooth, and its feet on the snow at the speed it runs.
import { readFileSync, statSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { parseYeti, YetiModel, type YetiClip } from '../src/render/yeti';
import { N } from '../src/render/tsl';
const read = (f: string) => { const b = readFileSync(`public/models/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const load = (low = false) => parseYeti(read(`yeti${low ? '-low' : ''}.bin`), read('yeti-clips.bin')), make = (low = false) => new YetiModel(load(low), N.float(1));
const bone = (y: YetiModel, n: string) => y.root.children.find(b => b.name === n) as THREE.Bone, at = (y: YetiModel, n: string, x = 0, up = 0, z = 0) => new THREE.Vector3(x, up, z).applyMatrix4(bone(y, n).matrix);
const CLIPS: YetiClip[] = ['run', 'lunge', 'gobble', 'giveup'];
/** Skinned vertices, optionally only those moved by some bones. */
const skinned = (y: YetiModel, only?: string[]) => {
  const g = y.asset.geometry, P = g.getAttribute('position'), J = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), B = y.asset.bones, m = B.map(b => bone(y, b.name).matrix.clone().multiply(new THREE.Matrix4().makeTranslation(-b.head[0], -b.head[1], -b.head[2]))), out: THREE.Vector3[] = [], v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { if (only && !only.includes(B[J.getX(i)].name)) continue; const r = new THREE.Vector3(); for (let k = 0; k < 4; k++) { const w = W.getComponent(i, k); if (w) r.addScaledVector(v.fromBufferAttribute(P, i).applyMatrix4(m[J.getComponent(i, k)]), w); } out.push(r); } return out;
};

it('stays inside the triangle and download budgets', () => {
  const hi = load(), lo = load(true); expect(hi.triangles).toBeLessThanOrEqual(12000); expect(lo.triangles).toBeLessThanOrEqual(4000); expect(hi.geometry.index!.count).toBe(hi.triangles * 3); expect(lo.geometry.index!.count).toBe(lo.triangles * 3);
  expect(['yeti.bin', 'yeti-low.bin', 'yeti-clips.bin'].reduce((s, f) => s + statSync(`public/models/${f}`).size, 0)).toBeLessThan(400 * 1024);
});

it('has sound geometry: weights add up, indices in range, about 3.4 m tall', () => {
  for (const a of [load(), load(true)]) {
    const g = a.geometry, W = g.getAttribute('skinWeight'), J = g.getAttribute('skinIndex'), P = g.getAttribute('position'), N0 = g.getAttribute('normal'); let bad = 0;
    for (let i = 0; i < P.count; i++) { if (Math.abs(W.getX(i) + W.getY(i) + W.getZ(i) + W.getW(i) - 1) > 0.01) bad++; for (let k = 0; k < 4; k++) if (J.getComponent(i, k) >= a.bones.length) bad++; if (!Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i)) || Math.abs(Math.hypot(N0.getX(i), N0.getY(i), N0.getZ(i)) - 1) > 0.05) bad++; }
    expect(bad).toBe(0); expect(Math.max(...g.index!.array)).toBeLessThan(P.count); g.computeBoundingBox(); expect(g.boundingBox!.max.y).toBeGreaterThan(3.3); expect(g.boundingBox!.max.y).toBeLessThan(3.9); expect(g.boundingBox!.min.y).toBeGreaterThan(-0.05);
  }
});

it('clips have the promised lengths and events', () => {
  const c = load().clips; expect(c.lunge.dur).toBeCloseTo(0.7, 1); expect(c.gobble.dur).toBeCloseTo(3.2, 1); expect(c.giveup.loop).toBeCloseTo(2, 1); expect(c.giveup.dur).toBeGreaterThan(c.giveup.loop!);
  expect(c.gobble.mouth!).toBeLessThan(c.gobble.gulp!); expect(c.gobble.gulp!).toBeLessThan(c.gobble.spit!); expect(c.gobble.spit!).toBeLessThan(c.gobble.stick!); expect(c.gobble.stick!).toBeLessThan(c.gobble.dur);
  for (const [k, end] of [['lunge', c.lunge.dur], ['gobble', c.gobble.dur], ['giveup', c.giveup.loop!]] as const) { const y = make(); y.play(k); expect(y.done).toBe(false); y.update(end - 0.05, 0); expect(y.done).toBe(false); y.update(0.1, 0); expect(y.done).toBe(true); expect(y.time).toBeCloseTo(end + 0.05, 5); }
  const y = make(); for (let i = 0; i < 300; i++) y.update(1 / 60, 15); expect(y.done).toBe(false);
});

it('every clip stays finite, above the snow and free of jumps, also while blending', () => {
  const y = make(), names = y.asset.bones.map(b => b.name).filter(n => n !== 'ski'), q = new THREE.Quaternion(), prev = new Map<string, THREE.Quaternion>(); let worst = 0, where = '';
  for (const c of [...CLIPS, 'run', 'gobble', 'run'] as YetiClip[]) { y.play(c); for (let i = 0; i < 260; i++) {
    y.update(1 / 60, 16); for (const b of y.asset.bones) expect(bone(y, b.name).matrix.elements.every(Number.isFinite)).toBe(true);
    for (const n of names) { q.setFromRotationMatrix(bone(y, n).matrix); const p = prev.get(n); if (p && p.angleTo(q) > worst) { worst = p.angleTo(q); where = `${c} ${n} frame ${i}`; } prev.set(n, q.clone()); }
    if (i % 12 === 0) expect(Math.min(...skinned(y, ['footL', 'footR', 'handL', 'handR', 'fingersL', 'fingersR']).map(v => v.y)), `${c} frame ${i}`).toBeGreaterThan(-0.16);
  } }
  expect(worst, where).toBeLessThan(1.2);
});

it('running feet reach the snow and stay put on it at ground speed', () => {
  const y = make(), { stride, duty } = y.asset.clips.run, speed = 14, dt = 1 / 240; let slip = 0, low = 9, gap = 0; const last: Record<string, number | null> = { footL: null, footR: null };
  for (let i = 0; i < 480; i++) { y.update(dt, speed); for (const [f, o] of [['footL', 0], ['footR', 0.5]] as const) {
    const ph = (y.phase + o) % 1, ball = at(y, f, 0, -0.16, 0.4); low = Math.min(low, ball.y);
    if (ph > 0.02 && ph < duty! - 0.02) { gap = Math.max(gap, Math.abs(ball.y - 0.04)); if (last[f] !== null) slip = Math.max(slip, Math.abs(last[f]! - ball.z - speed * dt)); last[f] = ball.z; } else last[f] = null;
  } }
  expect(low).toBeLessThan(0.08); expect(gap).toBeLessThan(0.08); expect(slip / (speed * dt)).toBeLessThan(0.35); expect(stride).toBeGreaterThan(3);
});

it('brings the snack to its mouth, spits the ski out and leaves it standing in the snow', () => {
  const y = make(), c = y.asset.clips.gobble; y.root.position.set(5, 2, -3); y.root.rotation.y = 0.7; y.play('gobble', 0); const m = new THREE.Vector3(), h = new THREE.Vector3();
  y.update(c.mouth!, 0); expect(y.mouth(m).distanceTo(y.hand(h))).toBeLessThan(0.55); expect(m.y - 2).toBeGreaterThan(2);
  const size = () => new THREE.Vector3().setFromMatrixScale(bone(y, 'ski').matrix).x; expect(size()).toBeCloseTo(1, 1); y.update(c.gulp! + 0.1 - y.time, 0); expect(size()).toBeLessThan(0.05); y.update(c.dur - y.time, 0); expect(size()).toBeCloseTo(1, 1); expect(at(y, 'ski').y).toBeLessThan(0.9);
  y.play('run', 0); expect(size()).toBeLessThan(0.01); y.play('gobble'); y.showSki = false; y.update(0.1, 0); expect(size()).toBeLessThan(0.01);
});

it('reaches well forward in the lunge and shakes a fist above its head when it gives up', () => {
  const y = make(); y.play('lunge', 0); y.update(y.asset.clips.lunge.grab! - 0.02, 0); expect(at(y, 'handR', 0, -0.3).z).toBeGreaterThan(1.8);
  y.play('giveup', 0); let top = 0; for (let i = 0; i < 90; i++) { y.update(1 / 60, 0); top = Math.max(top, at(y, 'fingersR').y); } expect(top).toBeGreaterThan(3);
});
