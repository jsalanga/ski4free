# Plan 2: fixes, more fun, a real road and new riders

Status: waiting for approval. Nothing below has been built yet.

## What I found

| You said | What's going on |
|---|---|
| Character looks weird on the next course | Reproduced. The results screen changes the camera's shape and never puts it back, so everything is drawn about 1.8 times too wide until you reload. |
| Still leaning forward after landing | The leftover flip angle isn't cleared on landing, so an almost-complete flip leaves the body tilted. |
| Runs are boring | Jumps and bumps are 170 to 380 m apart. A rider going straight down Broadway gets at most 0.17 seconds of air, because the rollers are too gentle to launch you. |
| Are the runs accurate? | Mostly. Routes come from mapped trails and the terrain from elevation surveys, and people do ski them. Some trails are joined by sections I computed (up to 287 m), so not every metre is a real trail. |
| Road Runner crosses the hill | It really does: it's a blue run from the summit around the backside to Main Lodge. No part of our route goes uphill; it always drops slightly while crossing the slope. The mistake is the surface: a groomed road should be close to flat side to side, but ours typically tilts 13 degrees, and over 25 in places. |
| Snowboarder's arms look off | The body is built from simple rounded shapes in code: tube arms, no real elbow or shoulder, mitten hands. Blender will help a lot. |

## Your choices
- Real trails with arcade jumps
- South Park added as an eighth course
- Road Runner keeps its 3 miles, with a carved road and things to hit
- New riders from an anatomical base, restyled with anime proportions

## Phase 1: bug fixes
1. Restore the camera shape when leaving results, and reset the rider's whole pose at every start.
2. Clear the flip on landing and blend smoothly back to a riding stance.
3. Add tests for both: finish, start the next course, compare with a fresh start; land with a slightly unfinished flip and check the body is upright within 0.4 s.

**Done when:** every course looks the same after a results screen as after a reload.

## Phase 2: courses worth riding
1. **New features:** side hits, step-downs, hips, tabletops with a proper landing slope, wall rides, log and box slides, wind lips, cliff drops, and rollers that launch you at speed.
2. **Placement:** something to hit every 4 to 6 seconds, in groups that link into combos, with quieter stretches between groups. Each group gets an easy line and a big line.
3. **Jumps that fit your speed:** landings sized from the speed riders actually arrive at, so the good line lands on the downslope.
4. **Each run keeps its character:** small side hits on Easy Rider, long fast jumps on Broadway, wind lips and drops on Cornice, rock drops on Hangman's and Climax.
5. **Readable at speed:** coloured lips, flags and landing marks you can see early.
6. Re-set medal scores for the new courses.

**Done when:** a straight-down rider gets at least 0.8 s of air 5 or more times per run (more on longer runs), no gap between features exceeds 8 seconds, and every jump can be landed on skis and snowboard.

## Phase 3: Road Runner
1. Cut a road 12 to 16 m wide into the slope: tilt under 4 degrees, a banked wall uphill, a soft berm downhill, blended into the real terrain.
2. Use the uphill wall for wall rides and hits, and add log slides, step-downs and two or three shortcuts that drop between road levels.
3. Check the same problem on Climax, which also tilts over 25 degrees in places.

**Done when:** at least 95% of the road is under 4 degrees side to side, and you can ride it without fighting the slope.

## Phase 4: South Park
1. Build it from the real mapped trail. The mapped line is only 730 m, about 40 seconds of riding, so I'll look for a real run to link in above it.
2. It ends about 130 m from the edge of our detailed terrain, so I may need to extend that area from the same free USGS elevation data (under 200 MB).
3. A full park: jump lines in three sizes, rails, boxes and a finishing feature. The layout is my design, since the real one changes each season.
4. Its own weather, medals and menu entry.

## Phase 5: new skier and snowboarder
1. Install MPFB, a free add-on, from Blender's official extension site. Its bundled assets are listed as CC0 (free to use); I'll confirm that covers our exported characters before using it.
2. Build with scripts through Blender's command line, so the characters can be regenerated: anatomical body, restyled with longer legs, a slightly larger head and clean shapes.
3. Fitted jacket, trousers, gloves with fingers, boots, helmet and goggles, with folds modelled in and clean shapes for the cartoon shading.
4. A proper skeleton with shoulders, forearm twist and fingers, so elbows bend correctly and hands hold the poles or grab the board.
5. Redo the poses: snowboard stance and arm balance first, then carving, tuck, grabs, flips, landing, crash and a finish celebration.
6. Same cartoon shading and outlines as now, with a lighter version for phones.

**Done when:** you've approved a turntable and pose sheet of both riders. **I'll stop and show you these before putting them in the game.**

## Phase 6: checks
- All tests, the full menu loop on 8 courses, touch and offline checks
- Ultra at 60 fps or more at 1440p on every course
- Three rounds of screenshot review, now including **consecutive runs in one session** and **frames right after landing**. My earlier checks missed both, which is how these bugs got through.

## Subagents

| Name | Job | Phase |
|---|---|---|
| `opus-character-artist` | Blender riders and pose sheets | 5 |
| `sonnet-course-builder` | Feature placement and tuning, using tools I build | 2, 4 |
| `opus-visual-critic` | Screenshot and character reviews | 5, 6 |
| `opus-code-reviewer` | Final review | 6 |

I do the bug fixes, terrain, riding feel and putting it all together. At most two run at once.

## Order and commits
Phases run in order, with one local commit each. The exception is the character artist, who can work in Blender from Phase 2 on because it touches no game code. Nothing gets published or pushed.

## Risks
- **Characters are the least certain part.** Script-made clothing can look stiff, which is why there's an approval stop. The current riders stay until you're happy.
- **More air changes the balance.** Speeds, scores and medals will all shift, and only your playtesting can confirm it feels right.
- **Carving terrain** can leave visible seams, so Road Runner gets its own visual check.

## What approval covers
Installing the MPFB add-on in Blender, using Blender from the command line, the four subagents above, extra USGS terrain data (under 200 MB) if South Park needs it, and local commits.
