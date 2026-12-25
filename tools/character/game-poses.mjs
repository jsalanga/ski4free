// Runs the game's own pose solver (src/render/hero.ts) for the drafts and writes bone matrices for sheets.py.
//   node tools/character/game-poses.mjs [folder with rig.json]      -> <folder>/game-poses.json
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module'; import * as THREE from 'three';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), dir = path.resolve(process.argv[2] ?? path.join(root, 'shots/char/models'));
const js = stripTypeScriptTypes(fs.readFileSync(path.join(root, 'src/render/hero.ts'), 'utf8'), { mode: 'transform' }).replaceAll("'three/webgpu'", "'three'");
const tmp = path.join(root, 'shots/char', `_hero${process.pid}.mjs`); fs.writeFileSync(tmp, js); let HeroPose; try { ({ HeroPose } = await import(pathToFileURL(tmp))); } finally { fs.unlinkSync(tmp); }
const HALF = ['L', 'R'].flatMap(s => ['hip' + s, 'knee' + s, 'elbow' + s]), air = { mode: 'air' }, rail = { mode: 'rail' }, D = 180 / Math.PI;
const cases = {
  Ride: {}, 'Carve left': { lean: -1 }, 'Carve right': { lean: 1 }, Tuck: { tuck: 1 }, 'Tuck carve': { tuck: 1, lean: .8 }, Brake: { brake: 1 }, Crouch: { charge: 1 }, Landing: { land: 1 }, Air: air, Spin: { ...air, spinVel: 8 }, Flip: { ...air, flipVel: 6 }, 'Grab 1': { ...air, grab: 1 }, 'Grab 2': { ...air, grab: 2 }, 'Grab 3': { ...air, grab: 3 }, 'Flip with grab': { ...air, grab: 1, flipVel: 6 },
  'Grind along': rail, 'Grind left': { ...rail, yaw: 90 }, 'Grind right': { ...rail, yaw: -90 }, 'Grind backwards': { ...rail, yaw: 180 }, Switch: { switchStance: true }, 'Switch tuck': { switchStance: true, tuck: 1 }, Cheer: { finished: true, speed: 0 }, 'Crash 1': { mode: 'crash', until: 2.0 }, 'Crash 2': { mode: 'crash', until: 2.3 },
};
const rigs = JSON.parse(fs.readFileSync(path.join(dir, 'rig.json'))), out = {};
for (const [name, rig] of Object.entries(rigs)) for (const disc of ['ski', 'board']) for (const [label, c] of Object.entries(cases)) {
  const joints = [...Object.keys(rig.bones), ...HALF], bones = joints.map(() => new THREE.Bone()), hp = new HeroPose({ rig, joints, parts: [], inverse: [] }, disc), k = rig.poseScale?.[disc] ?? 1, ah = rig.ankleHeight;
  // Poses are drawn for the first two riders: scale hips and hands about the ankles, unless hero.ts already does
  const fit = v => v.set(v.x * k, ah + (v.y - ah) * k, v.z * k), table = hp.ski ?? hp.brd; if (!js.includes('poseScale')) for (const p of Object.values(table).flat()) { fit(p.pelvis); fit(p.hand.L.at); fit(p.hand.R.at); }
  const r = { mode: 'ground', speed: 20, grab: 0, spinVel: 0, flipVel: 0, finished: false, vx: 0, vz: 20, switchStance: false, brake: 0, tuck: 0, charge: 0, ...c, yaw: (c.yaw ?? 0) / D }; let s; const T = c.until ?? 2;
  for (let t = 0; t <= T; t += 1 / 60) s = hp.update(r, 1 / 60, t, c.land ?? 0, c.lean ?? 0, (c.lean ?? 0) * .6, 0, bones, 0);
  const v = x => x.toArray().map(q => +q.toFixed(5)), R = q => new THREE.Matrix4().makeRotationFromQuaternion(q).elements.map(x => +x.toFixed(6));
  ((out[name] ??= {})[disc] ??= {})[label] = { joints, m: bones.map(b => b.matrix.elements.map(x => +x.toFixed(6))), hand: { L: v(s.hand.L), R: v(s.hand.R) }, ankle: { L: v(s.ankle.L), R: v(s.ankle.R) }, sole: { L: R(s.sole.L), R: R(s.sole.R) }, stick: { L: v(s.stick.L), R: v(s.stick.R) }, board: R(s.board), boardAt: v(s.boardAt) };
}
fs.writeFileSync(path.join(dir, 'game-poses.json'), JSON.stringify(out)); console.log('wrote', path.join(dir, 'game-poses.json'));
