# Plan 4: Park City, racing friends and choosing your rider

Status: **approved on 24 December 2026,** with the progress bar and watching friends finish added.

**Racing (Phase 3) is paused at the user's request and will be resumed later.** The room rules, connection code and server are written and tested on this PC (`src/net`, `server`), but not used by the game and not on Cloudflare. Do not deploy the server until the user says so. Phases 1, 2 and 4 go ahead without it.

## Your choices
| Question | You picked |
|---|---|
| Park City | Both sides of the resort, as two mountains |
| Connecting players | A small Cloudflare server |
| Race style | First to the bottom, up to 8 riders, no bumping |
| Characters | 6 original riders, each with their own outfit in 3 color choices |

## Choices I made for you
Change any of these when you approve.

1. **Today's skier and snowboarder become two of the six riders,** so I make four new ones.
2. **Any rider can use skis or a snowboard.** Today each one is tied to their own gear.
3. **Friends join with a link or a short code.** No sign-up, no public matchmaking and no chat.
4. **Racing works on every real run,** Mammoth and Big Bear included. Classic Ski Free stays single-player.
5. **Races are about finishing first.** Tricks still work, but don't score, and there are no gate or jump boosts. Those stay in Classic.

## Phase 1: six riders
1. **Six people you can tell apart from behind at speed,** through body shape, hair, headwear and outfit. Working names, all easy to change:

| Rider | Look |
|---|---|
| Kit | Today's skier: red-orange jacket, navy pants, cream helmet |
| Juno | Today's snowboarder: teal jacket, sand pants, navy helmet |
| Moss | Tall and broad, big beard, long forest-green parka, wool hat |
| Rio | Small and quick, 80s one-piece in hot pink and yellow, headband and big curls |
| Sable | Lean racer, sleek black and silver race suit, long braid |
| Pip | Baggy park style, oversized lilac hoodie and cargo pants, beanie and short bright hair |

2. **Faces you can see.** Today's riders are covered by a helmet, goggles and neck warmer. Each rider gets their own face, with goggles up in the menu and down while riding.
3. **Picking a rider:** the gear screen shows your rider turning in 3D, with arrows to change rider, color dots and a skis or snowboard switch. It remembers your choice and works in every mode.
4. **Small downloads:** only the rider you pick is loaded, about 1 MB on desktop and 0.3 MB on phones. The others load when you look at them.

**Done when:** all six ride, carve, grind, flip and crash cleanly on both skis and snowboard, with nothing poking through the clothes. In small pictures taken from behind, a reviewer who hasn't seen the designs can match every rider to their portrait.

## Phase 2: Park City
Built like Big Bear, from USGS heights, aerial photos and OpenStreetMap runs. The two sides are separate mountains, and I checked that each set of runs fits on one map. The resort lists a 10,026 ft summit and 6,800 ft base.

**Park City side**

| Run | Mapped rating | Length | Drop |
|---|---|---|---|
| Homerun | Easy | 4.3 km | 556 m |
| PayDay | More difficult | 1.9 km | 386 m |
| Parley's Park | More difficult | 1.9 km | 389 m |
| C.B.'s Run | Most difficult | 1.2 km | 353 m |
| The Hoist, into Thaynes Canyon | Most difficult at the top, then more difficult | 3.3 km | 571 m |

**Canyons side**

| Run | Mapped rating | Length | Drop |
|---|---|---|---|
| Doc's Run | More difficult | 1.7 km | 399 m |
| Another World | More difficult | 2.5 km | 499 m |
| Crowning Glory, upper into lower | More difficult | 2.4 km | to be measured |
| Upper Apex Ridge, into Apex Ridge and Willow Draw | More difficult | 3.0 km | to be measured |
| Cloud 9 | Most difficult | 1.3 km | to be measured |
| Moraine | Experts only | 1.8 km | 460 m |

- **Homerun will be the longest run in the game.** It is also gentle, so it gets more jumps and rails to keep it lively.
- **Check before building:** lengths and ratings come from OpenStreetMap, and drops from USGS. I still need to compare every name and rating with the resort's 2025–26 map. If a run doesn't hold up, I swap it for another real one and tell you.
- **Jupiter and McConkey's bowls are left out.** They sit too far south to share a map with the village runs. They could be a third mountain later.
- **Its own look:** aspens without leaves among the firs, light dry powder and bright Utah mornings. Jumps and rails are my own layouts.
- **Size:** about 15 MB for each side, downloaded only when picked.

**Done when:** all eleven runs stay on the real trail and pass the same tests as the other mountains: no crashes for a simple test rider, regular air, always put back when lost, and a smooth load.

## Phase 3: racing friends
**How it plays**
1. Choose **Race Friends**, type a name and pick your rider.
2. One person makes a race and shares the link. On phones this opens the normal share menu. Friends tap it and land in the same lobby.
3. The person who made the race picks the mountain and run. Everyone taps Ready, and the countdown starts once every mountain has loaded.
4. You start side by side. Friends show up with name tags, and your place (such as 2nd of 5) and the gap to the next rider stay on screen.
5. You pass through each other. A friend who gets very close turns see-through, so they never block your view.
6. **A small progress bar** shows where everyone is on the run, including friends behind you.
7. **Once you finish, you watch the others come down.** The camera follows a friend who is still riding, and you can switch between them.
8. After the first finisher, the others get 60 seconds. Then you see the results, with **Race again** and **Pick another run**.

**How it works**
1. Your own game always controls your own rider, so steering never feels delayed.
2. Each game sends its position about 10 times a second. Friends are drawn a fraction of a second behind and smoothed.
3. **Finishing order uses each rider's own time from GO,** so a slow connection doesn't cost you the win. The server gives everyone the same GO.
4. A short dropout reconnects by itself. If someone leaves, the race carries on. Pausing doesn't stop the race for others.
5. Everyone must be on the same version of the game. If not, it asks that person to reload.
6. **Not tied to Cloudflare:** the race rules are kept separate from the Cloudflare code, so racing could move to another server later by replacing only the connection layer.
7. **Privacy:** the server only passes along the name typed, the rider and the positions. Nothing is kept after the race room closes.

**Done when:** eight test players finish 20 races in a row with the same results on every screen, including with a slow, patchy connection (200 ms delay and 5% of updates lost). Friends move smoothly, the progress bar matches the real order, watching works until the last rider is down, late joiners and leavers cause no errors, and a race with eight riders holds 60 fps on this PC at 1440p Ultra.

### Fix before the race server is ever deployed (code review, 24 December 2026)
Racing is paused, so none of these is fixed yet. The first was reproduced by the reviewer; the others come from reading the code.
1. High: a player kicked for a bad message stays in the room for good and blocks the lobby (`src/net/room.ts`, `refuse()` skips what `closed()` does). Treat them as gone, with a test.
2. High: a server restart leaves the same ghosts (`server/src/index.ts`, `RaceRoom` constructor). Mark saved players without a socket as gone, and keep an alarm set during races so the room always expires.
3. Medium to high: every `look` or `ready` saves the room, even when nothing changed, so one player could use up the free plan's writes. Ignore repeats, limit to about 2 a second, batch saves.
4. Medium: connections that never join count toward the room's limit. Close them after about 10 seconds and cap them separately.
5. Low to medium: rate limits use the full IPv6 address. Use its /64 prefix.
Also: show player names only through the existing `esc()` helper.

## What racing costs
- **Cloudflare's free plan** allows 100,000 requests a day. It can't bill you: if you go over, racing stops until midnight UTC and the rest of the game keeps working.
- **Roughly 160 full races a day** should fit, with 8 riders and 2.5 minutes each. Cloudflare counts 20 game messages as one request for billing.
- **One thing to prove first:** its documentation doesn't clearly say the 20-to-1 rule also applies to the free daily limit. If it doesn't, only about 8 full races a day would fit. I'll test this before building the rest. If it's a problem, I'll bring you the options, including the current price of the paid plan. I won't sign you up for anything.

**What I need from you:** a free Cloudflare account, and for you to sign in once in your browser when I ask. Please don't send me a password or key. I can build and test everything on this PC before then, so it only holds up the final step.

## Phase 4: final checks
- All tests, plus the full menu loop in every mode, on touch and offline
- Speed tests on both Park City mountains and in an eight-rider race
- Two rounds of screenshot review, and one code review that includes the race server's safety: bad messages, too many connections and made-up race codes
- A real race between you and a friend, because I can't test real phones on real networks

## Order and who does what
At most three subagents run alongside me. I check and combine everything.

| Wave | Name | Job |
|---|---|---|
| 1 | Me | Test the Cloudflare limit question as far as possible, then the race server and lobby |
| 1 | `opus-character-artist` | Design sheet first, then the riders in Blender |
| 1 | `sonnet-map-builder` | Terrain, trees, lifts and run lines for both sides |
| 2 | Me | Rider picker, then friends on the slope, places and results |
| 2 | `sonnet-course-builder` | Jumps and rails for the eleven runs |
| 3 | `opus-visual-critic` | Screenshot reviews of riders and mountains |
| 3 | `opus-code-reviewer` | Final code and server review |

**Your one stop along the way:** I'll send you pictures of the six rider designs before finishing them, since changing them later is slow. Other work carries on while you look.

**Publishing:** each phase goes to the normal link once it passes its checks. The riders or Park City will probably arrive first, and racing last.

## Sharing the PC
Same rules as Plan 3. Your other agent's Unreal and Blender work comes first, I check before every heavy job, run one heavy job at a time, and never touch anything I didn't start. This plan has a lot of Blender and terrain building, so a busy PC will slow it down.

## Risks
- **Riders are the biggest art job.** Loose clothes and long hair can poke through the body in deep crouches and flips. Every rider goes through the same pose checks, and hair or hems get simplified if needed.
- **Racing on phones:** eight riders is a lot to draw. Phones get simpler friends, and distant ones are simplified further.
- **Friends-only trust:** a determined cheater could fake a time. That's fine for races between friends, but not for a public leaderboard.
- **Names:** resort and run names belong to their owners. The game says it isn't connected to the resorts. If you ever sell it, get advice first.

## What approval covers
- Free USGS heights and aerial photos for two mountains (roughly 250 MB, kept on this PC) and OpenStreetMap data
- Blender from the command line, and the subagents above
- Publishing each phase to your GitHub Pages site
- Putting the race server on your free Cloudflare account, after you've signed in

It doesn't cover any paid plan.

## Sources
- Park City Mountain's [2025–26 winter trail map](https://www.parkcitymountain.com/-/aemasset/sitecore/park-city/maps/20251114_PC_winter-trail_map_001.pdf) for elevations and lifts
- OpenStreetMap for run lines, lengths and ratings; USGS 3D Elevation Program for drops
- Cloudflare's [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) and [limits](https://developers.cloudflare.com/durable-objects/platform/limits/)
