# Plan 5: the big look upgrade, painted skies everywhere, and Snow Valley

Status: approved on 28 Dec 2026. Progress is in PROGRESS.md.

## What you chose
| Question | Your answer |
|---|---|
| Where the game lives | Stays in the browser, on PC and phones |
| Look | Realistic world, anime riders, under the dramatic painted sky |
| Speed | A steady 60 frames a second at the best setting on your RTX 3070 at 1440p |
| Art | Free public-domain (CC0) textures and models are fine, and so is a bigger download |

## What I found

### DLSS 5
- It isn't sharper upscaling this time. It's an AI pass at the very end that relights each finished frame: light glowing through skin, hair and leaves, deeper contact shadows, and bounced light.
- It runs only on RTX 50 cards, and games add it through NVIDIA's own software. Web pages can't use it, and your RTX 3070 isn't supported.
- **So we build the same improvements ourselves.** That's possible because we know exactly what's in our scene:

| What DLSS 5 adds | How we do it |
|---|---|
| Bounced light | Light picked up from nearby surfaces on screen, plus light worked out in advance for each mountain |
| Contact shadows | Short rays traced from each pixel towards the sun |
| Light through materials | Snow, needles and fabric that glow when lit from behind |
| Sharp, stable picture | Each frame reuses detail from the ones before it, so edges stop crawling |

### Path tracing
- **Full live path tracing isn't realistic here.** Browsers still can't use a graphics card's ray tracing hardware. The proposals are open, but none has shipped.
- **We can still trace real rays where they matter most:**
  1. **Mountain shadows, live.** The ground is a height map, which is cheap to trace. Ridges will cast soft, accurate shadows for kilometres.
  2. **Everything that doesn't move, in advance.** Blender path-traces lodges and lift stations on this PC, and the game loads the finished light.
  3. **Photo mode.** Pause, and the picture keeps improving as rays build up. This one is an experiment, with a test before I commit to it.

### How other games do it
| Game | What makes it look good | What we take |
|---|---|---|
| **Steep** | A sparkle system in the snow, and tracks that are satisfying to leave behind | Sparkle that reacts to sun and view, better tracks |
| **God of War Ragnarök** | Snow is really pushed down as you move, not faked with a flat texture, and only detailed close to the player | Real grooves and ridges near the rider |
| **SNØ** | The track is as thin as the board when straight and widens as you carve | The same for our skis and boards |
| **Unreal snow scenes** | Snow is never pure white. Hollows turn blue, edges let light through, glitter shows only in sun, and thin fog softens light | Our snow recipe |
| **SNOWFLOW** (a browser snow demo) | Shaped snow, soft shadows and glitter in 3.2 ms a frame on an RTX 5070 Ti at 1440p | Proof this is possible in a browser. Your card is slower, so I'll budget for that |

I couldn't find a proper technical write-up for Riders Republic or Shredders, so nothing here relies on them.

### Where our game stands
- **There's room to spend.** Broadway takes about 5 ms a frame, and 60 frames a second allows 16.6 ms.
- **The biggest gap is materials.** Lifts, gates and lodges are plain boxes in flat colours, with no metal, wood or glass. That's why they look like toys.
- **Useful parts already come with our 3D library:** bounced light, reflections, contact shadows, steady edges and physically based materials.

### Snow Valley
It's part of the same resort company as Snow Summit and Bear Mountain, and sits near Running Springs. The top is 7,841 ft, the base about 6,800 ft, and the drop about 1,041 ft. Its runs and lifts are mapped.

Runs I'd build, joined from real connecting trails:

| Run | Route | Why |
|---|---|---|
| **Mambo Alley** | Upper Wine Rock, Lower Wine Rock, Mambo Alley, base | The classic top-to-bottom cruise. Open now |
| **The Edge** | The Edge, then down to the base | The resort's freestyle run. Open now |
| **Big Bowl** | Upper Wine Rock, The Chute, Big Bowl | Steep bowl in the middle |
| **Race Peak** | Race Peak, then the front side home | Short, fast and steep |
| **Slide Peak** | West Slide, then the long trail back | The wild back side, with trees |

- **Before building:** I'll check names, ratings and connections against the resort's own trail map. I couldn't open it today, and other sources disagree on some ratings.
- **What's open today:** a December 27 snow report lists 9 of 32 runs open. Big Bowl, Race Peak and Slide Peak weren't among them, and Slide Peak usually opens for only a few weeks a year. They're real runs that depend on snow, so I'd include them.

## The phases
Each phase is published once it passes its checks, so you see progress as it happens.

### Phase 1: painted sky everywhere
1. Bring the cloud towers, deep colours and sun star to all five mountains, the menus and Classic Ski Free.
2. Keep each run's own mood: pink dawn, gold evening, grey storm, light snow. More cloud shapes, so runs don't share one sky.
3. Light, haze and shadows on the ground match each sky.

**Done when:** all 29 current runs and Classic have a painted sky, no two neighbouring runs look the same, and phones stay smooth in the phone-size test.

### Phase 2: one run at full quality
1. Build the new lighting, materials, fog and snow together on **Broadway only**.
2. Measure what each part costs, and drop or simplify anything that isn't worth it.
3. Send you before-and-after pictures.

**This is your one stop.** I'd like your opinion here, because everything after it copies this look. Snow Valley and the models carry on while you decide.

**Done when:** Broadway holds 60 frames a second at 1440p on this PC, with the slowest 1% of frames above 50, and you like it.

### Phase 3: light and shadow
1. Physically based light for the whole scene, so metal, wood, snow and cloth each react the way they should.
2. Traced mountain shadows, sharp shadows near the rider and soft ones further away.
3. Bounced light: blue from the sky in shadows, warm light off sunny snow, colour from nearby objects.
4. Contact shadows under skis, trees, poles and buildings.
5. Reflections on ice, windows, metal, goggles and the lake.
6. Film-style colour and brightness, so bright snow keeps its detail.

### Phase 4: fog and weather in the air
1. Real volume fog that light passes through: valley mist, sunbeams between trees, and glow around the sun.
2. Mist pockets on lower slopes at dawn, blowing snow off ridges, and thicker air in storms.
3. Falling snow and rider spray lit by the same light, so they glow against the sun.

### Phase 5: snow
1. New snow material with grain, soft glow, sparkle in the sun and blue hollows.
2. Different snow you can tell apart: fresh corduroy, powder, wind crust, ice and slush, using the snow types the game already has where it can.
3. Real grooves and pushed-up edges behind the rider, thin when straight and wide in a carve.
4. Riding doesn't change. This is only how the snow looks.

### Phase 6: trees, rocks and distant peaks
1. New pines, firs and aspens with real bark and needles, and snow resting on the branches.
2. Rock faces with proper stone and snow caught on the ledges.
3. Detailed distant mountains, which look plain today.
4. Bushes, stumps, fallen branches and drifts, away from the riding line.

### Phase 7: lifts, gates and lodges
1. **Lifts:** steel towers with ladders, wheels and bolts, real chairs, cabins with glass, and stations with working machinery.
2. **Start and finish:** proper race gates, banners, timing boards, fences and safety nets.
3. **Lodges:** a model for each resort, inspired by its real style, with wood, stone, glass, warm windows, chimney smoke and snowy roofs.
4. **Life around them:** ski racks, benches, signs, snow guns, a groomer, parked snowmobiles and lamps.
5. **Jumps and rails:** real metal and shaped snow. The coloured guide lines become neater but stay easy to see.

No resort logos or copied signs. The buildings are original.

### Phase 8: riders that fit in
1. The six riders keep their faces and style. Clothes get real fabric, helmets and goggles get proper shine and reflections, and skis and boards get worn edges.
2. Snow collects on clothes after a crash.
3. Better hair and cloth movement, if there's speed to spare.

The yeti gets the same treatment, with real-looking fur.

### Phase 9: Snow Valley
1. Real terrain, trees, lifts and the five runs above, on skis and snowboard.
2. Jumps, rails and medals tuned like the other mountains, with its own lodge.
3. Built with the new look from the start.

**Done when:** the test rider finishes every run on both, everything matches the map check, and it opens on PC and phones.

### Phase 10: finish
1. **Settings:** a new top setting called Cinematic, plus today's three. The game picks one for you.
2. **Phones:** the painted sky, new models at lower detail, better snow and simple fog. No traced rays or bounced light.
3. **Photo mode**, if its test works.
4. Final reviews, speed tests, offline play and a full check of the live game.

## Speed budget for Cinematic
On your RTX 3070 at 1440p, out of 16.6 ms:

| Part | Limit |
|---|---|
| Ground, trees, models, riders | 5.5 ms |
| Shadows, including traced ones | 2.5 ms |
| Bounced light and contact shadows | 3 ms |
| Fog and sunbeams | 1.5 ms |
| Reflections | 1 ms |
| Edge smoothing, glow and colour | 1.5 ms |
| Spare | 1.6 ms |

If it doesn't fit, the scene is drawn a little smaller and rebuilt sharply, as DLSS does in other games. Fog and reflections get cut back before snow or light.

## Download sizes
| | Today | Limit |
|---|---|---|
| First visit on PC | 20–25 MB | 80 MB |
| First visit on a phone | 20–25 MB | 35 MB |
| Each extra mountain | 15 MB | 25 MB |

GitHub Pages is meant for about 100 GB of downloads a month. At 80 MB each, that's roughly 1,200 new PC players a month. That's plenty for friends and testing, but a popular launch would need different hosting.

## How I'll check it
- Same camera spots on every run, before and after each phase
- An independent picture review each round, scored against real photos and the best ski games. Every run should reach at least 8 out of 10
- Speed tests on every mountain, only when the PC is quiet
- All current tests, plus menus, touch, offline, updates and the live game, before each publish
- Riding, scoring and medals must not change. Tests already cover this

## Order and who does what
At most three subagents alongside me. I check and combine everything.

| Wave | Who | Job |
|---|---|---|
| 1 | Me | Painted skies, then the Broadway look test |
| 1 | `sonnet-map-builder` | Snow Valley's terrain, trees, lifts and routes |
| 2 | Me | Light, fog and snow |
| 2 | `opus-environment-artist` | Trees, rocks, lifts, lodges and gates in Blender |
| 2 | `sonnet-course-builder` | Snow Valley's jumps, rails and medals |
| 3 | `opus-character-artist` | Rider and yeti materials |
| 3 | `opus-visual-critic` | Picture reviews after phases 2, 7 and 10 |
| 3 | `opus-code-reviewer` | Final code review |

## Sharing the PC
Same rules as before. Your other agent's Unreal and Blender work comes first. I check before every heavy job, run one at a time, and never touch anything I didn't start. This plan needs a lot of Blender and testing, so a busy PC will slow it down more than earlier plans.

## Risks
- **It won't be identical to DLSS 5 or Unreal.** I expect a big step up, but a browser on an RTX 3070 has limits.
- **Mixed styles:** realistic snow and anime riders can clash. The Broadway test is there to catch that early.
- **Reused frames can smear** behind a fast rider. If I can't fix that, I'll go back to today's edge smoothing.
- **Weaker PCs and browsers:** Cinematic needs a good graphics card. Everyone else gets a lighter setting.
- **Phones:** I still can't test on a real one. Your phone tests after each publish would help a lot.
- **Names:** resort and run names belong to their owners. The game says it isn't connected to them.

## What approval covers
- Free CC0 textures and models from Poly Haven and ambientCG, up to about 2 GB kept on this PC. I'll check the licence on each one and list them in the credits
- Free USGS and aerial photo data for Snow Valley, about 125 MB, and OpenStreetMap data
- Blender from the command line, and the subagents above
- Publishing each phase to your live page once it passes its checks

It doesn't cover any paid service, any account or sign-up, or racing with friends, which stays paused.

## Sources
- NVIDIA: [DLSS 5](https://www.nvidia.com/en-us/geforce/news/dlss-5-3d-guided-neural-rendering/)
- WebGPU ray tracing: [open proposal](https://github.com/gpuweb/gpuweb/issues/535)
- Fog: [three.js forum on volume lighting](https://discourse.threejs.org/t/volumetric-lighting-in-webgpu/87959)
- Snow in a browser: [SNOWFLOW](https://raw.githubusercontent.com/Noniv/snowflow_demo/main/README.md)
- Steep: [3DVF interview, in French](https://3dvf.com/redaction/dossier-1326-ubisoft-annecy-retour-sur-le-jeu-steep-html/)
- [God of War Ragnarök snow](https://80.lv/articles/santa-monica-s-senior-programmer-on-how-god-of-war-ragnar-k-s-snow-system-was-made), [SNØ tracks](https://80.lv/articles/check-out-this-adventurous-snowboarding-setup-from-ski-game-devs), [snow material](https://80.lv/articles/setting-up-a-detailed-snow-shader-in-unreal-engine-5)
- Snow Valley: [run status, December 27](https://www.onthesnow.com/california/snow-valley/skireport), [resort guide](https://www.bigbearmountainresort.com/blog/first-timers-guide-to-skiing-and-snowboarding), [resort facts](https://snowbrains.com/hometown-mountain-shoutout-snow-valley-ca/), OpenStreetMap
- Free art: [Poly Haven licence](https://polyhaven.com/license), [ambientCG](https://ambientcg.com)
