# Progress

| Phase | Status |
|---|---|
| 0 Foundation | done: WebGPU and WebGL 2 both run on this PC |
| 1 Mountain | done: USGS terrain, 76,000 trees, 7 courses, ratings cross-checked |
| 2 Ride | done: scripted rider finishes all 7 courses on skis and snowboard, with and without tricks |
| 3 Look | done: 3 independent review rounds (scores below) |
| 4 Tricks | done: spins, flips, grabs, rails, pipe, combos, medals |
| 5 Courses | done: features, light and weather per course |
| 6 Game shell | done: menus, HUD, sound, saves; full loop passes with no console errors |
| 7 Performance, mobile, PWA | done: see measurements |
| 8 Final pass | done: all 11 code review findings fixed, final build and checks pass |

## Measurements (this PC, RTX 3070)
Ultra at 2560x1440, resolution scaler off: 177 to 255 fps average on every course (final run); lowest "1% low" 90 fps (Easy Rider, densest forest).
Phone tier in emulation: 60 fps (capped). Not tested on a real phone.

## Art review scores (out of 10)
| Course | Round 1 | Round 2 | Round 3 | Round 4 |
|---|---|---|---|---|
| Easy Rider | 6.5 | 7 | 7.5 | 8 |
| Broadway | 5 | 7.5 | 8 | 8 |
| Saddle Bowl to Main Park | 6 | 6.5 | 7 | 7.5 |
| Road Runner | 6 | 7.5 | 8 | 8 |
| Cornice Bowl | 6 | 6.5 | 7 | 7.5 |
| Hangman's Hollow | 3.5 | 5.5 | 6.5 | 7 |
| Climax (joined in round 2) | - | 6 | 6.5 | 7 |

Fixed after round 4, not re-scored: shimmer in the groomed lines, Climax's own weather, flag colour, spray size.

## Subagents used
`haiku-ratings-check`, `sonnet-terrain-import`, `sonnet-audio`, `sonnet-menus-hud`, `opus-visual-critic`, `opus-code-reviewer`

## Decisions made during the build
- The game was renamed from the working title "Fall Line" to Ski4Free.
- Climax was added as a bonus seventh course.
- Ratings use the resort's official five-step scale, read from its interactive map data. Level names were matched by icon order, not a printed legend.
- The sun is placed for looks on each course, not astronomically: these runs face north, so a true winter sun would never be in view.
- The importer joined some mapped trails with computed gap sections of up to 287 m.

## Known limits
- A thin jagged light crack shows on the shaded wall of the Main Park pipe.
- Ground rock on very steep faces looks streaky at speed (Hangman's Hollow).
- Sound was checked by measurement, not by ear.
- Real phones, Safari, Firefox and physical gamepads are untested.

## Checks
`npm test`, `npm run build`, `npm run check:e2e` (menu loop, touch, offline), `node tools/check/fps.mjs`

## Deviation: commits were not strictly one per phase
The goal asked for a commit after each phase. Some phases were built in parallel and committed together, and this can't be corrected without inventing history:
- Phase 0: `73cefb3`
- Phases 1 and 2: `a8facf2` (riding core and renderer groundwork earlier, in `bb0a821`)
- Phase 3: several commits, from the first art review pass to `f4608cb`
- Phases 4 to 7, including phase 5: `6bbd2ed`
- Phase 8: `c8c75b6`

All the work is committed; what's missing is a separate restore point for phases 1, 4, 5, 6 and 7.
