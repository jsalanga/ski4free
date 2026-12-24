/**
 * The endless mountain: seeded, always downhill, streamed around the rider. No three.js or DOM in this folder; drawing is in
 * src/render/endless.ts.
 *
 * HOW IT WORKS
 * - Mountain (mountain.ts) is a pure function of (seed, position): snow, run, lane, hits, trees, rocks, in 100 m chunks.
 * - EndlessWorld (world.ts) keeps 5000 m (2500 m on phones) of chunks as a normal RideWorld and trims what is behind.
 * - A worker builds chunks; without one they are built between frames. Heights are stored as the difference from a plane that
 *   falls 0.2 m per metre of z, in rings along z, so moving on writes only new rows.
 *
 * THE SHIFT CONTRACT
 * - When the rider passes local z = 2500 the origin moves: every world position changes by { dx: 0, dy: +1000, dz: -5000 }
 *   (SHIFT_Y, SHIFT_Z; dx is always 0 today, but add it anyway). Speeds, headings, normals and distances do not change.
 * - It happens inside EndlessRider.step(), before that step's physics, so it lands on the same step at any frame rate.
 *   The world, then riders, then world.on({ shift }) listeners are told, in that order and in the same call.
 * - Add dx, dy, dz once to anything of yours that remembers a world position from an earlier frame. Anything worked out
 *   afresh every frame from the rider needs nothing.
 * - Local numbers stay within: x +-1000, z -3100..7100, y about +-2000.
 *
 * DISTANCE
 * - rider.progress is metres along the run from the gate. It keeps counting for ever: trimming the line never renumbers it.
 *   rider.distance is the furthest progress so far, never goes down, and is the number to show and save.
 * - rider.length is just the end of the snow built so far (it grows). Don't use progress / length; 'finish' never fires.
 * - rider.lineAt(d) and world.laneAt(d) take the same distances, from about 400 m behind to 1.5 km or more ahead.
 *   laneAt is the clear way through (at least 6 m wide), handy for the yeti's path.
 *
 * WIRING IT INTO game.ts
 *  1. Once, when the mode is first opened (behind a loading screen; it adds shaders):
 *       const mobile = tier === 'mobile';
 *       this.world = new EndlessWorld({ length: mobile ? 2500 : 5000 });
 *       this.view = new EndlessView(this.world, e.renderer, e.shadowNode, { lod: e.cfg.lod, trees: e.cfg.trees, props: mobile ? 500 : 900 });
 *       this.view.leave(); S.add(this.view.group);
 *       this.world.on({ shift: s => this.onShift(s) });
 *  2. To start or retry a mountain (seed number or 6-letter code; retry = the same world.seed):
 *       applyPreset(...);                                   // the sun is baked into the chunks, so set it first
 *       if (!await this.world.start(randomSeed(), env.sunDir.value, 1500, f => ...)) return;   // false: another start took over
 *       this.rider = new EndlessRider(this.world, d);       // after start(), and a new one for every start
 *       hide terrain.group, forest.group, lifts.group, the rocks group and course props; this.view.enter();
 *     The run falls towards +z (south), so a sun low in the north (golden, storm, wind) leaves it in shade. Use one from the
 *     side or the south, such as sunAz 110..150, sunEl 28..35.
 *     First time only: view.update(cam, rider), then renderer.compileAsync(scene, cam), as prewarm() does.
 *  3. Physics loop: unchanged. rider.step() drives the shift. Anyone else on the run (a yeti that uses the rider's physics) is
 *     new EndlessRider(world, d, false): it is shifted too, but the snow follows only the player.
 *  4. Each frame, after the camera has moved:
 *       this.world.update();                                // takes in at most one chunk; about 0.1 ms
 *       this.view.update(cam, this.rider);                  // replaces terrain.update and forest.update
 *     and skip lifts.update. Pass world.field wherever assets.field is used: camera, model.update, lit(), snap(), effects.
 *  5. onShift(s) in Game (copyPrev has already run for this step, so prev is still in the old position):
 *       this.prev.x += s.dx; this.prev.y += s.dy; this.prev.z += s.dz; this.pos.x += s.dx; this.pos.y += s.dy; this.pos.z += s.dz;
 *       this.chase.shift(s); this.powder.shift(s); for (const t of this.fx!.tracks) t.shift(s); this.model!.shift(s);
 *       and the yeti, its camera and any markers.
 *     camera.ts, ChaseCamera:   shift(s: Shift) { for (const v of [this.pos, this.look, this.aim, this.cam.position]) { v.x += s.dx; v.y += s.dy; v.z += s.dz; } }
 *     effects.ts, Powder:       shift(s: Shift) { const a = this.a.array; for (let i = 0; i < a.length; i += 4) { a[i] += s.dx; a[i + 1] += s.dy; a[i + 2] += s.dz; } this.a.needsUpdate = true; }
 *     effects.ts, Track:        shift(s: Shift) { const a = this.pos.array; for (let i = 0; i < a.length; i += 3) { a[i] += s.dx; a[i + 1] += s.dy; a[i + 2] += s.dz; }
 *                                 this.last.x += s.dx; this.last.y += s.dy; this.last.z += s.dz; this.pos.clearUpdateRanges(); this.pos.needsUpdate = true; }
 *     riderModel.ts:            shift(s: Shift) { for (const v of [...this.scarf.p, ...this.scarf.o]) { v.x += s.dx; v.y += s.dy; v.z += s.dz; } }
 *                               (without this the scarf snaps back to the neck by itself, a one-frame pop)
 *     effects.ts, buildFlakes:  only matters with snowfall: use cameraPosition.add(vec3(0, env.sky.y.mul(-0.2), env.sky.y)) inside fract(), or the flakes jump once.
 *  6. effects.ts, Powder and Track hold `readonly field`. Make it assignable and set it to world.field in this mode, back to
 *     assets.field after. world.field is the same object for every mountain, so once per mode change is enough.
 *  7. Leaving the mode: this.view.leave(); show the resort's groups again. leave() restores the shared haze and pattern values.
 *
 * WATCH IN TESTING: world.forced (chunks built on the main thread because the worker fell behind; should stay 0) and
 * view.cost.worst (longest streaming work in one frame, ms).
 */
export { EndlessRider, LaneBot } from './rider';
export { Mountain, type Section } from './mountain';
export { codeToSeed, randomSeed, seedToCode } from './rng';
export { EndlessWorld, SHIFT_Y, SHIFT_Z, type Chunk, type Shift, type WorldEvents, type WorldOptions } from './world';
