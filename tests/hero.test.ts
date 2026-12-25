// The Blender riders must stay finite and keep hold of their board, skis and grabs in every state.
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { RIDERS } from '../src/core/riders';
import { HeroPose, readHero, type HeroAsset } from '../src/render/hero';
const rig = JSON.parse(readFileSync('public/models/rig.json', 'utf8'));
const ALL = RIDERS.flatMap(r => (['ski', 'board'] as const).map(d => [d, r.id] as const));
for (const [d, n] of ALL) it(`${n} on ${d === 'ski' ? 'skis' : 'a board'} holds together`, () => {
  const joints = Object.keys(rig[n].bones), h = new HeroPose({ rig: rig[n], joints, parts: [], inverse: [] } as HeroAsset, d), bones = joints.map(() => new THREE.Bone()), at = (k: string) => new THREE.Vector3().setFromMatrixPosition(bones[joints.indexOf(k)].matrix), base = { mode: 'ground', speed: 15, tuck: 0, charge: 0, brake: 0, grab: 0, spinVel: 0, flipVel: 0, switchStance: false, finished: false };
  for (const s of [{}, { tuck: 1 }, { brake: 1 }, { charge: 1 }, { switchStance: true }, { finished: true }, { idle: true }, { mode: 'crash' }, { mode: 'air', spinVel: 6 }, { mode: 'air', flipVel: 5 }, { mode: 'air', grab: 1 }, { mode: 'air', grab: 2 }, { mode: 'air', grab: 3 }]) for (const lean of [-1, 0, 1]) {
    h.reset(); const air = 'mode' in s && s.mode === 'air'; let o: ReturnType<HeroPose['update']>; for (let i = 0; i < 90; i++) o = h.update({ ...base, ...s } as any, 1 / 60, i / 60, 0, lean, lean * 0.6 * (air ? 0.4 : 1), 0.024, bones);
    for (const b of bones) expect(b.matrix.elements.every(Number.isFinite)).toBe(true); const L = rig[n].lengths;
    for (const S of ['L', 'R']) { expect(at('thigh' + S).distanceTo(at('shin' + S))).toBeCloseTo(L.thigh, 2); expect(at('shin' + S).distanceTo(at('foot' + S))).toBeCloseTo(L.shin, 2); expect(at('upperArm' + S).distanceTo(at('foreArm' + S))).toBeCloseTo(L.upperArm, 2); }
    if (d === 'board') { const u = (S: 'L' | 'R') => o!.ankle[S].clone().sub(o!.boardAt).applyQuaternion(o!.board.clone().invert()).y; expect(u('L')).toBeCloseTo(rig[n].ankleHeight, 1); expect(Math.abs(u('L') - u('R'))).toBeLessThan(0.03); }
  }
});

it('riders look where they are going, forwards and switch', () => {
  for (const [d, n] of ALL) for (const spin of [-5, 5]) for (const sw of [false, true]) for (const s of [{}, { tuck: 1 }, { lean: 1 }, { lean: -1 }, { charge: 1 }]) {
    const joints = Object.keys(rig[n].bones), h = new HeroPose({ rig: rig[n], joints, parts: [], inverse: [] } as HeroAsset, d), bones = joints.map(() => new THREE.Bone()), base = { mode: 'ground', speed: 15, tuck: 0, charge: 0, brake: 0, grab: 0, flipVel: 0, finished: false };
    for (let i = 0; i < 20; i++) h.update({ ...base, mode: 'air', spinVel: spin, switchStance: false } as any, 1 / 60, i / 60, 0, 0, 0, 0.024, bones); for (let i = 0; i < 60; i++) h.update({ ...base, ...s, spinVel: 0, switchStance: sw } as any, 1 / 60, i / 60, 0, (s as any).lean ?? 0, 0, 0.024, bones);
    const rest = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().fromArray(rig[n].bones.head.restMatrix)).invert(), look = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(bones[joints.indexOf('head')].matrix).multiply(rest)), off = Math.atan2(Math.abs(look.x), look.z * (sw ? -1 : 1)) * 57.3;
    expect(off, `${n} switch ${sw} ${JSON.stringify(s)} looks ${off.toFixed(0)} degrees off`).toBeLessThan(35);
  }
});

it('no limb flips over while a pose settles', () => {
  for (const [d, n] of ALL) {
    const joints = Object.keys(rig[n].bones), h = new HeroPose({ rig: rig[n], joints, parts: [], inverse: [] } as HeroAsset, d), bones = joints.map(() => new THREE.Bone()), q = (b: THREE.Bone) => new THREE.Quaternion().setFromRotationMatrix(b.matrix), base = { mode: 'ground', speed: 15, tuck: 0, charge: 0, brake: 0, grab: 0, spinVel: 0, flipVel: 0, switchStance: false, finished: false };
    let prev: THREE.Quaternion[] | null = null, worst = 0, where = '', t = 0;
    for (const s of [{}, { tuck: 1 }, {}, { charge: 1 }, { mode: 'air' }, { mode: 'air', grab: 1 }, { mode: 'air' }, { mode: 'air', grab: 2 }, { mode: 'air' }, { mode: 'air', grab: 3 }, { mode: 'air', flipVel: 5 }, { tuck: 1, lean: 1 }, { tuck: 1, lean: -1 }, { brake: 1 }, { finished: true }]) for (let i = 0; i < 60; i++) {
      t += 1 / 60; h.update({ ...base, ...s } as any, 1 / 60, t, 0, (s as any).lean ?? 0, 0, 0.024, bones); const now = bones.map(q);
      if (prev) now.forEach((a, k) => { const v = a.angleTo(prev![k]); if (v > worst) { worst = v; where = `${n} ${joints[k]} ${JSON.stringify(s)} frame ${i}`; } }); prev = now;
    }
    expect(worst, where).toBeLessThan(0.6);
  }
});

it('in a hard turn the legs tip at least twice as far as the chest', () => {
  for (const [d, n, bank] of ALL.map(([d, n]) => [d, n, d === 'ski' ? 0.8 : 0.8 * 0.86] as const)) for (const lean of [-1, 1]) {
    const joints = Object.keys(rig[n].bones), h = new HeroPose({ rig: rig[n], joints, parts: [], inverse: [] } as HeroAsset, d), bones = joints.map(() => new THREE.Bone()), tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), lean * bank);
    for (let i = 0; i < 90; i++) h.update({ mode: 'ground', speed: 18, tuck: 0, charge: 0, brake: 0, grab: 0, spinVel: 0, flipVel: 0, switchStance: false, finished: false } as any, 1 / 60, i / 60, 0, lean, lean * bank, 0.024, bones);
    const at = (k: string) => new THREE.Vector3().setFromMatrixPosition(bones[joints.indexOf(k)].matrix).applyQuaternion(tip), a = (u: THREE.Vector3, v: THREE.Vector3) => Math.atan2(u.x - v.x, v.y - u.y) * 57.3 * lean, hip = at('pelvis'), legs = a(at('footL').add(at('footR')).multiplyScalar(0.5), hip), chest = a(hip, at('neck'));
    expect(legs, `${n} ${lean} legs`).toBeGreaterThan(35); expect(chest, `${n} ${lean} chest ${chest.toFixed(0)} legs ${legs.toFixed(0)}`).toBeLessThan(legs / 2); for (const k of ['shinL', 'shinR']) expect(at(k).y, `${n} ${lean} knee above the snow`).toBeGreaterThan(0.1);
  }
});

it('grinding: eyes along the rail, feet on it, low stance', () => {
  for (const [d, n] of ALL) for (const yaw of d === 'ski' ? [-Math.PI / 2, Math.PI / 2] : [-Math.PI / 2, 0, Math.PI / 2]) for (const sw of [false, true]) {
    const joints = Object.keys(rig[n].bones), h = new HeroPose({ rig: rig[n], joints, parts: [], inverse: [] } as HeroAsset, d), bones = joints.map(() => new THREE.Bone()), at = (k: string) => new THREE.Vector3().setFromMatrixPosition(bones[joints.indexOf(k)].matrix); let o: ReturnType<HeroPose['update']>;
    for (let i = 0; i < 90; i++) o = h.update({ mode: 'rail', speed: 14, vx: 0, vz: 14, yaw, tuck: 0, charge: 0, brake: 0, grab: 0, spinVel: 0, flipVel: 0, switchStance: sw, finished: false } as any, 1 / 60, i / 60, 0, 0, 0, 0.024, bones);
    const rest = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().fromArray(rig[n].bones.head.restMatrix)).invert(), look = new THREE.Vector3(0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromRotationMatrix(bones[joints.indexOf('head')].matrix).multiply(rest)), way = -yaw - (sw ? Math.PI : 0), off = Math.abs(Math.atan2(Math.sin(Math.atan2(look.x, look.z) - way), Math.cos(Math.atan2(look.x, look.z) - way))) * 57.3;
    expect(off, `${n} ${yaw.toFixed(1)} switch ${sw}: looks ${off.toFixed(0)} off`).toBeLessThan(35); expect(at('pelvis').y).toBeLessThan(0.68); expect(Math.abs(o!.ankle.L.y - o!.ankle.R.y)).toBeLessThan(0.03); if (d === 'ski') expect(at('footL').distanceTo(at('footR'))).toBeGreaterThan(0.45);
  }
});

it('every part of every rider file is one the game draws, for both gears', () => {
  const drawn = [['jacket'], ['trousers'], ['skin'], ['face'], ['hair'], ['hat', 'helmet'], ['gloves'], ['bootsSki'], ['bootsBoard'], ['goggles'], ['lens'], ['gogglesUp'], ['lensUp']];
  for (const r of RIDERS) for (const low of ['', '-low']) {
    const b = readFileSync(`public/models/${r.id}${low}.glb`), a = readHero(rig[r.id], b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), names = a.parts.map(p => p.name);
    expect([r.id + low, names.filter(n => !drawn.some(d => d.includes(n))), drawn.filter(d => names.filter(n => d.includes(n)).length !== 1)]).toEqual([r.id + low, [], []]);
    const top = Math.max(...rig[r.id].palette.ways.map((w: any) => w.colors.length)); expect(top).toBeLessThanOrEqual(48); expect(rig[r.id].palette.ways.map((w: any) => w.name)).toEqual(r.ways.map(w => w.name));
    for (const p of a.parts) { const q = p.geometry.getAttribute('pal'); let hi = 0; for (let i = 0; i < q.count; i++) hi = Math.max(hi, q.getX(i)); expect(hi).toBeLessThan(top); }
  }
});
