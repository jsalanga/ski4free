# Rider characters

Builds the six riders (kit, juno, moss, rio, sable, pip) from scratch in Blender 5.2 with the MPFB extension enabled. No other downloads or assets.

    blender -b --python tools/character/build.py -- kit juno            drafts, to shots/char/models (not in git)
    blender -b --python tools/character/build.py -- kit juno final      to public/models

Each rider gives `<name>.glb`, `<name>-low.glb` (phones) and an entry in `rig.json` beside them. Never run two builds at once: they share `rig.json`.
The build uses no random numbers.

Review sheets, written to `shots/char/` (drafts are used unless `final` is given):

    blender -b --python tools/character/sheets.py -- lineup back colours faces
    blender -b --python tools/character/sheets.py -- poses r=moss,pip p=tuck+indy view=180/24,38/8 zoom=1.6

The game's own poses (24 states, ski and board, from `HeroPose` in `src/render/hero.ts`), after each build:

    node tools/character/game-poses.mjs                                 writes shots/char/models/game-poses.json
    blender -b --python tools/character/sheets.py -- game r=kit [d=ski]

`low` = phone models, `r=` = only these riders, `p=` = only poses whose name contains one of these words, `view=` = azimuth/elevation (180 = from behind).

## Files

- `config.py` measurements per rider, on two base bodies (SLIM, LOOSE): joints, girth, garments, face, hair, headwear, triangle budgets
- `design.py` folds and colour borders per rider; `palettes.py` the three colourways of each
- `base.py` MPFB body, reshaped to our proportions, with skin weights
- `head.py` face, hair, helmet, hat, headband, goggles; `garments.py` jacket and trousers; `parts.py` gloves, boots, hood, cords, buckle
- `geom.py` mesh tools and the GLB writer; `build.py` entry point
- `game-poses.mjs` runs the game's pose code on every rider
- `poses.py` solver and poses; `sheets.py` review sheets; `cel.py` preview look only

## Model

- glTF space: y up, metres, faces +z, left = +x, soles at y = 0.
- 21 bones, `pelvis` is the root: spine, chest, neck, head, and per side clavicle, upperArm, foreArm, foreArmTwist, hand, thigh, shin, foot (suffix L/R).
- Materials: jacket, trousers, skin, face, hair, helmet or hat, goggles, lens, gogglesUp, lensUp, gloves, bootsSki, bootsBoard.
- `goggles` and `lens` sit over the eyes, `gogglesUp` and `lensUp` on the headwear: show one pair. Show `bootsSki` or `bootsBoard`, to match the equipment.
- `face` holds eyes, brows and mouth as thin patches. It gets no ink outline, nor do the lenses.
- Vertices are 28 bytes: POSITION float, NORMAL signed byte, `_PALETTE` unsigned byte, JOINTS_0, WEIGHTS_0. `KHR_mesh_quantization` is required. No textures.
- `_PALETTE` is an index into `palette.slots`, so all three colourways share one file.
- Equipment is not included. Skis, poles and board in the sheets are stand-ins.

## Driving the bones

- Rest local axes: +Y along the bone to the next joint, +Z to the character's front (foot: +Z up). Rest rotations are not identity: start from `restMatrix`.
- Elbow bend is +X, knee bend is -X.
- `hand` and `foreArmTwist` are both children of `foreArm`. Give `foreArmTwist` about 0.6 of the hand's twist about the forearm axis.
- Raise the clavicle with the arm once the upper arm goes above horizontal (`Rig.solve` in `poses.py` shows how).
- Spread a tuck over pelvis, spine and chest instead of the hips alone.

## rig.json

Per rider: `bones` (parent, head, tail, restMatrix column-major, all world space), `lengths`, `hands` (forward axis, palm direction, grip point), `soleHeight`, `ankleHeight`, `eyeHeight`, `height`, and:

- `palette`: `slots` (names) and `ways` (three of `name` and `colors`, sRGB hex in slot order).
- `poseScale`: `ski` and `board`, leg length against the original skier and boarder. Multiply pelvis and hand positions of a pose by it, measured from ankle height; feet stay where they are.

## Licence

See MPFB's own files: the add-on manifest says GPL-3.0-or-later (code), the base mesh header and the rig weight files say CC0.
