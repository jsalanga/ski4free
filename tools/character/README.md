# Rider characters

Builds the skier and the snowboarder from scratch in Blender 5.2 with the MPFB extension enabled. No other downloads or assets.

    blender -b --python tools/character/build.py -- skier
    blender -b --python tools/character/build.py -- boarder

Run them one after the other: both update `public/models/rig.json`. Each writes `<name>.glb` and `<name>-low.glb` (phones).
The build uses no random numbers, so the same inputs give the same files.

Review sheets (written to `shots/char/`):

    blender -b --python tools/character/poses.py -- skier turn poses
    blender -b --python tools/character/poses.py -- boarder turn poses test low

`test` = joint range sheet, `low` = use the phone models, `p=indy` = only poses whose name contains "indy", drawn large.

## Files

- `config.py` all measurements: joints, girth, garment sizes, triangle budgets
- `design.py` colours, colour borders, folds
- `base.py` MPFB body, reshaped to our proportions, with skin weights
- `garments.py` jacket and trousers; `parts.py` head, helmet, goggles, gaiter, gloves, boots, hood
- `geom.py` mesh tools and the GLB writer; `build.py` entry point
- `poses.py` solver and poses; `cel.py` preview look only

## Model

- glTF space: y up, metres, faces +z, left = +x, soles at y = 0.
- 21 bones, `pelvis` is the root: spine, chest, neck, head, and per side clavicle, upperArm, foreArm, foreArmTwist, hand, thigh, shin, foot (suffix L/R).
- Materials: jacket, trousers, gloves, boots, helmet, lens, skin, gaiter, strap. Colour is in COLOR_0 (linear); no textures.
- Equipment is not included. Skis, poles and board in the sheets are stand-ins.

## Driving the bones

- Rest local axes: +Y along the bone to the next joint, +Z to the character's front (foot: +Z up). Rest rotations are not identity: start from `restMatrix`.
- Elbow bend is +X, knee bend is -X.
- `hand` and `foreArmTwist` are both children of `foreArm`. Give `foreArmTwist` about 0.6 of the hand's twist about the forearm axis.
- Raise the clavicle with the arm once the upper arm goes above horizontal (`Rig.solve` in `poses.py` shows how).
- Spread a tuck over pelvis, spine and chest instead of the hips alone.

## rig.json

Per character: `bones` (parent, head, tail, restMatrix column-major, all world space), `lengths`, `hands` (forward axis, palm direction, grip point), `soleHeight`, `ankleHeight`, `height`.

## Licence

See MPFB's own files: the add-on manifest says GPL-3.0-or-later (code), the base mesh header and the rig weight files say CC0.
