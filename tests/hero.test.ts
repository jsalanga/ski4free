// The Blender riders must stay finite and keep hold of their board, skis and grabs in every state.
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { HeroPose, type HeroAsset } from '../src/render/hero';
const rig = JSON.parse(readFileSync('public/models/rig.json', 'utf8'));
for (const [d, n] of [['ski', 'skier'], ['board', 'boarder']] as const) it(`${n} poses hold together`, () => {
  const joints = Object.keys(rig[n].bones), h = new HeroPose({ rig: rig[n], joints, parts: [], inverse: [] } as HeroAsset, d), bones = joints.map(() => new THREE.Bone()), at = (k: string) => new THREE.Vector3().setFromMatrixPosition(bones[joints.indexOf(k)].matrix), base = { mode: 'ground', speed: 15, tuck: 0, charge: 0, brake: 0, grab: 0, spinVel: 0, flipVel: 0, switchStance: false, finished: false };
  for (const s of [{}, { tuck: 1 }, { brake: 1 }, { charge: 1 }, { switchStance: true }, { finished: true }, { mode: 'crash' }, { mode: 'air', spinVel: 6 }, { mode: 'air', flipVel: 5 }, { mode: 'air', grab: 1 }, { mode: 'air', grab: 2 }, { mode: 'air', grab: 3 }]) for (const lean of [-1, 0, 1]) {
    h.reset(); const air = 'mode' in s && s.mode === 'air'; let o: ReturnType<HeroPose['update']>; for (let i = 0; i < 90; i++) o = h.update({ ...base, ...s } as any, 1 / 60, i / 60, 0, lean, lean * 0.6 * (air ? 0.4 : 1), 0.024, bones);
    for (const b of bones) expect(b.matrix.elements.every(Number.isFinite)).toBe(true); const L = rig[n].lengths;
    for (const S of ['L', 'R']) { expect(at('thigh' + S).distanceTo(at('shin' + S))).toBeCloseTo(L.thigh, 2); expect(at('shin' + S).distanceTo(at('foot' + S))).toBeCloseTo(L.shin, 2); expect(at('upperArm' + S).distanceTo(at('foreArm' + S))).toBeCloseTo(L.upperArm, 2); }
    if (d === 'board') { const u = (S: 'L' | 'R') => o!.ankle[S].clone().sub(o!.boardAt).applyQuaternion(o!.board.clone().invert()).y; expect(u('L')).toBeCloseTo(rig[n].ankleHeight, 1); expect(Math.abs(u('L') - u('R'))).toBeLessThan(0.03); }
  }
});
