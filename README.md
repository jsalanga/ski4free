# Ski4Free

An anime-styled arcade ski and snowboard game in the browser, ridden on real terrain. Pick one of six riders and ride Mammoth Mountain, Snow Summit, Bear Mountain and Snow Valley in California, or Park City and Canyons Village in Utah, or outrun a yeti on an endless one.

**Play:** https://jsalanga.github.io/ski4free/

Works with keyboard, gamepad and touch. It can be installed as an app and played offline. Best in a recent Chrome or Edge on a desktop; phones get a lighter version.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Steer, or spin in the air | A D or left and right | Left stick |
| Tuck and brake | W and S or up and down | Triggers |
| Jump: hold, then release | Space | A |
| Grabs | J K L | X Y B |
| Flips: press after takeoff | W and S | Left stick up and down |
| Restart and pause | R, Esc | Back, Start |

## Run it yourself

```
npm install
npm run dev
```

Then open http://localhost:5199. `npm test` runs the tests and `npm run build` makes the production build. Every push to `main` is tested, built and published to GitHub Pages.

## Credits

- Elevation: U.S. Geological Survey 3D Elevation Program (public domain)
- Aerial imagery: USDA NAIP via USGS The National Map (public domain)
- Trails and lifts: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, available under the ODbL
- Built with [three.js](https://threejs.org)

Jumps, rails and some connecting sections are invented for the game. This is a fan project with no connection to any resort. Don't use it to plan a real ski day.
