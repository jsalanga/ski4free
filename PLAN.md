# Ski & Snowboard Game: Plan

Status: **approved 2026-12-23**. Build starts when the overnight goal is set.

## 1. What we're making

A browser game in three.js. You choose a mountain, then a course, then skis or a snowboard, and ride a real mountain built from survey data. Mammoth Mountain, California comes first.

Your decisions:

| Topic | Decision |
|---|---|
| Feel | Arcade flow: forgiving carving, big air, tricks, combos |
| Scope | 6 polished courses on one continuous mountain |
| Mode | Free ride with score |
| Platform | High-end desktop browser first, with lower quality settings, then mobile with touch controls and a smaller graphics budget |

Not in this version: time trials, ghosts, AI riders, the yeti, multiplayer, other mountains.

## 2. What the research found

- **Size:** summit 11,053 ft, base 7,953 ft, 3,100 ft vertical, 180 named trails, 25 lifts, longest run 3 miles (resort fact sheet, 2025/26).
- **Trails:** OpenStreetMap has 169 named run segments (a few are summer roads), plus lift lines. We can use real run shapes and positions.
- **Terrain:** USGS has 1 m lidar tiles over the whole ski area. I tested a coarser 7 m sample from the USGS elevation service. Its highest point is 3,370 m, against the official 3,369 m.
- **Trees:** USGS aerial photos clearly show forest, cleared runs and bare rock, so trees can go roughly where they really are. The photos have a visible exposure seam that needs correcting.

Not confirmed: I could not read the resort's own trail map (it is interactive, and the PDF was too large for my reader). Difficulty ratings below come from OpenStreetMap. The build includes a cross-check, and any rating that can't be confirmed will be listed in the final report.

## 3. The six courses

Distances and slopes are measured from the 7 m sample. The linked courses follow real connections between runs.

| # | Course | Rating (OSM) | Length | Drop | Average / steepest | Character |
|---|---|---|---|---|---|---|
| 1 | **Easy Rider** | Green | 842 m | 123 m | 8° / 14° | Tutorial run, gentle and tree-lined |
| 2 | **Broadway** | Blue | 988 m | 273 m | 16° / 23° | Wide, fast groomer to Main Lodge |
| 3 | **Saddle Bowl → Main Park** | Blue | 1.8 km | 378 m | 12° / 21° | Open bowl into jumps, rails and a halfpipe |
| 4 | **Road Runner** | Blue, green finish | 5.1 km | 639 m | 7° / 17° | Scenic summit-to-base cruise round the back |
| 5 | **Cornice Bowl → World Cup → Terry's Run** | Black, then blue | 1.9 km | 541 m | 16° / 32° | Signature run: cornice drop, big bowl, fast finish |
| 6 | **Hangman's Hollow → World Cup → Terry's Run** | Double black, then blue | 1.9 km | 566 m | 16° / 48° | Narrow rocky hourglass chute, then a release |

Next in line if time allows: Climax → Dry Creek (1.0 km, 417 m drop, 42° at its steepest).

Two adjustments for fun:
- Lower Road Runner is known for being very flat, so it gets gentle speed assistance.
- Park features, rollers and the cornice lip are designed by hand. Survey data only records bare summer ground.

You can leave the marked line. Soft boundaries bring you back if you go too far.

## 4. Look

**Principle: anime characters and shapes, realistic light and scale.**

- **Rider:** cel shading in 2-3 tone bands, ink outlines, rim light, bold outfit colours, helmet and goggles. Speed lines and stretched poses at high speed.
- **Mountain:** real landforms, blue-violet shadows, sun sparkle, wind ripples, groomer lines, exposed volcanic rock on steep faces.
- **Snow effects:** carve trails that stay behind you, powder spray that catches the light, landing bursts, wind-blown snow off the ridges.
- **Atmosphere:** low sun, long shadows, valley haze, light shafts, bloom, filmic colour, painterly clouds.
- **Parallax:** near trees and poles rush by, the mid-mountain slides, and the real Sierra skyline (from USGS data) drifts slowly behind. The camera adds field-of-view stretch, banking and slight lag.
- **Time and weather:** each course gets its own preset, such as dawn on Broadway or a storm clearing over Hangman's.

Honest expectation: this can be a striking stylised game with rich lighting. It will not match Unreal's Nanite or Lumen in a browser. All art and sound will be generated in code, so the rider is the biggest visual risk. If it falls short, a professionally made model can replace it later without changing gameplay.

## 5. How it plays

- **Ride:** carve, tuck, brake, jump, switch stance. Skis turn quicker and are more stable. Snowboards have deeper carves and stronger spins and grabs.
- **Air:** spins, flips and grabs, with landing quality based on alignment with the slope.
- **Score:** tricks × combo, plus airtime, speed, near misses and powder lines. Crashes break the combo and you recover in about 2 seconds.
- **Save data:** best score and medals per course, stored in the browser.

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer / spin | A D or arrows | Left stick | Left thumb slider |
| Tuck / brake | W / S | Triggers | Right-side buttons |
| Jump (hold, release) | Space | A | Jump button |
| Grabs / flips | J K L / W S in air | X Y B / stick | Swipe in air |
| Restart / pause | R / Esc | Back / Start | On-screen icons |

**Menus:** title → mountain (Mammoth playable, a "more coming" card) → course on a 3D relief of the real mountain, showing length, drop, slope profile and best score → ski or snowboard → ride → results.

## 6. Technical approach

- **Stack:** TypeScript, Vite, three.js pinned at 0.188.0, custom arcade physics on the terrain (no physics engine).
- **Renderer:** WebGPU, with WebGL 2 as fallback. Sources disagree on how mature it is, so the first phase tests both on this PC. If WebGPU is unstable, we switch to WebGL 2 before building effects.
- **Mountains are data:** each one is a folder with terrain, trees, lifts and course definitions. Adding another means running the same import script and tuning its courses, not rewriting the game.
- **Terrain:** detail falls with distance. About 2 m resolution near the courses, with fine snow detail added in the shader.

| Tier | Target | Main differences |
|---|---|---|
| Ultra | 60 fps at 1440p on your RTX 3070 | Everything on |
| Medium | 60 fps at 1080p on a mid-range laptop | Fewer trees and particles, simpler shadows |
| Mobile | 30-60 fps on a recent phone | WebGL 2 path, short tree distance, no light shafts, dynamic resolution |

Only the Ultra target can be measured on this PC. Medium can be approximated, and mobile layout and touch can be tested by emulation. **Real phone speed needs you to try it on a phone.**

## 7. Build order

Each phase ends with a check. If time runs short, later phases shrink, not the quality of earlier ones.

| Phase | Work | Done when |
|---|---|---|
| 0. Foundation | Project setup, renderer test, automated screenshots and frame-rate capture | Test scene runs in both renderers |
| 1. Mountain | Import terrain, trails, lifts, trees and skyline | Summit and course heights within 5 m of source, checked at 20 points |
| 2. Ride | Physics, camera, input, both disciplines, on Broadway | A scripted rider finishes without getting stuck or falling through |
| 3. Look | Snow, sky, cel shading, outlines, trails, spray, colour | Screenshots reviewed and improved over at least 3 rounds |
| 4. Tricks | Air, landings, crashes, combos, scoring | Automated tests cover the scoring and landing rules |
| 5. Courses | All 6 courses, park features, lifts, lodge, presets | Scripted rider finishes all 6 on skis and snowboard |
| 6. Game shell | Menus, relief map, HUD, results, sound, saves | Full loop works from title to results and back |
| 7. Performance, mobile and PWA | Quality tiers, touch controls, phone layout, installable app with offline play (added at your request during the build) | Ultra target met on all 6 courses, touch works in emulation, app is installable and a course loads with the network off |
| 8. Final pass | Full test run, bug fixes, report | All checks pass, remaining issues listed |

### Subagents

The main session (Opus 5.6) builds the core itself: physics, camera, renderer, look, tricks and courses. Those parts depend on each other, so splitting them would cost more than it saves. Six subagents do the rest, named `<model>-<role>`:

| Name | Model | Phase | Job | Owns |
|---|---|---|---|---|
| `haiku-ratings-check` | Haiku | 1 | Read the resort's trail map with playwright-cli and compare ratings for the runs we use | `data-raw/mammoth/ratings.json` |
| `sonnet-terrain-import` | Sonnet | 1 | Import script: terrain, trails, lifts, tree positions, skyline | `tools/import/`, `public/mountains/` |
| `sonnet-menus-hud` | Sonnet | 3-6 | Menus, course relief map, HUD, results, touch layout | `src/ui/` |
| `sonnet-audio` | Sonnet | 3-6 | Generated sound: wind, carving, landings, music | `src/audio/` |
| `opus-visual-critic` | Opus | 3 and 5 | Judge screenshots against section 4 with fresh eyes | Read-only |
| `opus-code-reviewer` | Opus | 8 | Review the finished code for bugs | Read-only |

Rules:
- At most three run at once, and no two edit the same files.
- The name goes in each subagent's display label, and its model is set explicitly to match.
- Each gets a short written brief with agreed interfaces. The main session checks the result before using it.
- Follow-up work goes back to the same subagent, so it doesn't have to relearn the project.
- No others are started unless one of these fails. A replacement follows the same naming and is noted in PROGRESS.md.

**Time:** my rough estimate is 2-4 hours of running time, mostly testing and visual iteration. Extra time goes into look and feel, then Climax.

## 8. Risks

| Risk | Response |
|---|---|
| Real slopes feel dull at arcade speed | Tune speed and gravity, add rollers. Never flatten the landmark terrain |
| Code-built rider looks basic | Helmet and goggles hide the hardest parts, and extra time goes on poses and silhouette |
| I can't judge feel by hand | Scripted runs catch failures, but **feel needs your playtest**. Tuning values live in one file |
| Map server is busy (it was tonight) | Run data already fetched will be saved into the project |

**Rights:** USGS data is public domain. OpenStreetMap needs a visible credit, and trail data derived from it must stay under its open licence (ODbL). We use real run names but no Mammoth logos or trail map artwork. Get legal advice on the names before any commercial release.

## 9. What approval covers

- Creating the project in this folder, with a local git repository and a commit per phase
- Installing npm packages: three.js, Vite, TypeScript, test tools and small helpers
- Downloading terrain and aerial images from USGS (expected under 500 MB, kept out of git) and trail data from OpenStreetMap
- Using the six subagents listed in section 7, at most three at once
- Using playwright-cli to load sites a plain fetch cannot read, starting with the resort's interactive trail map for the ratings cross-check (CAPTCHAs and logins are left alone)

Not covered: publishing, pushing to GitHub, creating accounts, or spending money.

## 10. Goal to paste for the overnight run

> Build the game in PLAN.md, phases 0 to 8 in order. Use only the subagents listed in section 7, with the listed models, and label each one `<model>-<role>`. Commit locally after each phase and keep PROGRESS.md current. Done means: the production build succeeds; all automated tests pass; a scripted rider finishes all 6 Mammoth courses on both skis and snowboard; the full menu-to-results loop works with no console errors; Ultra averages 60 fps at 1440p on this PC on every course; touch controls work in mobile emulation; and screenshots of every course have been reviewed against section 4 over at least 3 rounds. Don't publish or push anything. If something is blocked, record it in PROGRESS.md and continue with the next item. Finish with a report of what works, what doesn't, and what I should playtest first.
