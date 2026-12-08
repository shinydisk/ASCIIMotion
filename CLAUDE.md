# ascii-motion — instructions for Claude Code

Animated ASCII art scenes rendered character by character on a `<canvas>`, in the
spirit of "a treehouse at night", "whales in deep blue", "a turntable under a disco ball".
We grow the project **from 2D to full 3D, one phase at a time**. Read this whole file
before any change; it is the source of truth for scope, rules and progress.

## Stack (do not change)
- Vanilla JavaScript, ES modules, **no framework, no bundler, no runtime dependency**.
- Runs by opening `view.html?scene=<id>` through `npm run dev` (static server).
- Dev-only deps: `playwright` (screenshots / perf), `gifenc` (GIF export). Nothing else
  without asking the user first.
- All code, file names, comments and commit messages in **English**.
  Single exception: `docs/OVERVIEW.fr.md`, the French twin of `docs/OVERVIEW.md`.

## Commands
| Command | What it does |
|---|---|
| `npm run dev` | static server on http://localhost:5173 (gallery at `/`, grouped by phase; scene at `/view.html?scene=<id>`) |
| `npm run shot -- <id> [--t 3] [--cols N --rows N]` | renders one frame to `out/shots/<id>.png`, prints ms/frame and console errors |
| `npm run gif -- <id> [--seconds 4 --fps 20 --start 1 --scale 1]` | records `showroom/<id>.gif` (deterministic) |
| `npm run perf [-- <id>]` | CPU cost per frame at 200×120 for one or all scenes |
| `docker compose up -d --build` | self-hosting: nginx serving the static site on host port 3002 (`HOST_PORT` to override) |

Viewer keys: `space` pause · `g` glow on/off · `c` code panel · `r` restart · `s` save PNG · `f` fullscreen · `←/→` prev/next scene.
The viewer is responsive: touch toolbar, swipe between scenes, code panel beside the scene on wide screens.
URL params: `scene, cols, rows, font, glow, seed, t, code=1, capture=1`.

## Architecture
```
engine/grid.js      AsciiGrid: typed arrays (chars, r, g, b, depth) → pixels via glyph atlas, + bloom
engine/loop.js      createRunner(): sizing (live: cell size fitted to the screen), time, update/render, capture stepping, stats
engine/shading.js   RAMPS, compileRamp, rampGlyph, shade, palettes, hex()
engine/noise.js     rng(seed), hash2, createNoise(seed) → n1/n2/n3/fbm2
engine/math.js      clamp/mix/smoothstep, hang() (sagging curve), line(), slopeChar()
engine/math3d.js    phase 3: vectors, camera() (project / projectTo / ray), SDFs, raymarch(), sdfNormal(), softShadow()
engine/raster.js    phase 3: rasterTriangle() (cell-space triangles, barycentrics, culling), meshNormals()
engine/moon.js      createMoon() bakes a moon once (phase, limb, maria, earthshine, halo), drawMoon() copies it each frame
engine/codepanel.js editor-style panel showing the scene's own source (code=1)
scenes/index.js     registry — every scene must be listed here, in roadmap order, with a one-line `blurb`
scenes/_template.js starting point for any new scene
tools/              serve, shot, gif, perf (Node + Playwright)
Dockerfile, docker-compose.yml, docker/nginx.conf   deployment only: static files behind nginx
                    (new top-level files the browser needs must be added to the Dockerfile COPY lines)
showroom/           committed GIFs, one per finished scene (used by README + gallery)
out/                scratch output (screenshots), git-ignored
docs/TECHNIQUES.md  how each technique works, by phase — read the relevant section first
docs/OVERVIEW.md    project overview (EN) + docs/OVERVIEW.fr.md (FR) — keep both in sync
```

## Scene contract
Every scene is **one file** `scenes/<id>.js` exporting:
```js
export default {
  id, title, phase,                       // phase: 1 | 2 | 3
  options: { bg, glow, fontSize, captureCols, captureRows, persist, seed },
  init({ grid, rand, noise, t, params }) {}, // build state; called again on resize
  update(t, dt) {},                        // simulation only, no drawing
  render(grid, t) {},                      // drawing only, grid already cleared (unless persist)
};
```
- Write cells with `grid.put / putZ / add / text`. Never touch the canvas from a scene.
- Use `rand` and `noise` from `init` (seeded) — **never `Math.random()`**, GIFs must be reproducible.
- Multiply horizontal distances by `grid.aspect` so circles are round (cells are ~0.6 wide/high).
- Precompute everything that does not move (skylines, star positions, meshes) in `init`.
- Each function gets a one-line comment that explains the *idea* in plain words, e.g.
  `// a firefly wanders on slow noise and never quite stops` — the code panel shows them.

## Engine rules
- Change `engine/` only when a scene genuinely needs a new capability that 2+ scenes will use.
  Log each engine change in the **Engine changelog** below.
- Keep the grid API backward compatible: never break an existing scene.
- Hot loops: no allocation per cell or per frame (no `[]`, `{}`, closures, string building).
  Reuse module-level arrays / `Float32Array`s. Cache glyph indices (`grid.glyph()` in `init`).

## Performance budget
- **≤ 8 ms/frame at 200×120 cells** (`npm run perf`). 8–14 ms = TIGHT, fix before moving on.
- Prefer analytical shapes, lookup tables and per-column precomputation over per-cell noise
  when possible. Raymarching (phase 3): cap steps (≤ 96), early-out on sky, consider
  rendering at half resolution then upscaling cell colours if over budget.

## Art direction
- Dark backgrounds, **coloured light sources** (moon, lamp, window, bioluminescence).
  Never plain white-on-black ASCII: every scene has a palette and at least one light.
- Brightness drives the character (ramp), light colour drives the RGB. Use `RAMPS.fine` for
  smooth 3D shading, `short` for punchy contrast, `soft` for haze/halos, `leaf` for foliage.
- Glow (bloom) between 0.4 and 0.9. Bright cores should be small; let the bloom spread them.
- Motion: slow, organic, continuous (noise, sines with different periods). Nothing jitters
  unless intended. A scene should loop pleasantly for 4–6 s in a GIF.
- Depth cues: farther = darker, bluer, smaller characters/less contrast.

## Mandatory visual check loop
After **any** visual change:
1. `npm run shot -- <id>` (add `--t` to look at a later moment).
2. Read `out/shots/<id>.png` and compare with the intent stated by the user / roadmap.
3. Fix what is off (composition, contrast, readability, colours), repeat.
4. Console errors or perf "TOO SLOW" = not done. Stop after ~5 iterations and ask the user
   with a short description of what still bothers you.

## Definition of done (per scene)
- [ ] registered in `scenes/index.js`, follows the contract, no console errors
- [ ] `npm run perf -- <id>` OK (≤ 8 ms)
- [ ] screenshot reviewed at two different times (`--t 2` and `--t 6`)
- [ ] `npm run gif -- <id>` → `showroom/<id>.gif` under ~8 MB (use `--scale`, shorter clip)
- [ ] README showroom mosaic updated, 3 scenes per row (see `/showroom` command)
- [ ] `docs/OVERVIEW.md` + `docs/OVERVIEW.fr.md` "Current state" updated
- [ ] roadmap checkbox below ticked, then one commit: `scene: <id> — <one line>`

## Roadmap — work strictly in order
**Gate rule: do not start a phase until every scene of the previous phase is `[x]`.**
If the user asks for a later scene early, say which earlier scenes it depends on and offer
to do them first (the user may still override).
Status: `[ ]` todo · `[~]` in progress · `[x]` done.

### Phase 0 — Engine ✅
- [x] grid + glyph atlas + bloom, runner, seeded noise, tools (shot / gif / perf), gallery, code panel

### Phase 1 — 2D foundations (no depth, no projection)
Goal: master ramps, colour, noise motion, particles, trails, curves.
- [x] `fireflies` — stars, moon + halo, hills, swaying grass, fireflies lighting the grass
- [x] `matrix-rain` — glyph streams, head brighter than tail, trails with `persist` + `grid.fade`
- [x] `campfire` — classic heat-buffer fire, embers rising on noise, warm light on the ground
- [x] `aurora` — layered noise curtains, vertical streaks, slow colour shifts, reflection in a lake
- [x] `string-lights` — `hang()` catenary between posts, bulbs flicker, light pools under them
- [x] `fireworks` — bonus (user request): shells over a sleeping city, closed-form ballistic sparks with drag,
      trails sampled from the past, flashes lighting smoke and façades, rippled river reflection
- [x] `lightning-storm` — second wave (user request): branching bolts grown as a random tree, each flash lighting
      the clouds from inside and the plain below, wind-driven rain sheets
- [x] `lava-lamp` — second wave: wax blobs as a 2D metaball field merging and splitting, orange/magenta glow on a dark desk
- [x] `koi-pond` — second wave: koi gliding under the surface, a simulated ripple height field disturbed by their
      wakes, floating lanterns reflected and wobbling in the water

### Phase 2 — 2.5D (layers, parallax, depth buffer, composition)
Goal: fake depth with layers and `putZ`, compose complex illustrated scenes.
- [x] `night-forest` — 4+ parallax layers of trees, fog between layers, slow camera pan
- [x] `underwater` — caustics on the sea floor, god rays, drifting particles (prepares `whales`)
- [x] `treehouse` ★ — big cherry tree in bloom (pink sakura palette, dense foliage from noise blobs,
      lit from above, letter-drawn trunk that forks), a wooden cabin with a lit window nested in the
      branches, ladder, string lights, fireflies, full moon, falling petals, a disc of petals on the
      ground. Reference: user's screenshot (pink ASCII cherry tree).
- [x] `night-train` — bonus (user request): a night train window, five parallax layers (moon, mountains, hills with
      villages, trees, telegraph poles + wires), lamp-lit compartment with curtain and steaming cup
- [x] `neon-city` — bonus (user request): rainy street, three parallax planes of buildings, flickering neon signs
      lighting the walls, rain at three depths, streaked reflections on the wet asphalt; street lamps whose cones light
      the rain, pedestrians under umbrellas, a passing car, fire escapes, rooftop tanks, manhole steam
- [x] `lighthouse` — bonus (user request): a lighthouse on a cliff, two rotating beams scattering in air and fog,
      moon glitter path on the sea, silver horizon, passing boat, waves bursting on foreground rocks
- [x] `lantern-festival` — second wave: hundreds of sky lanterns rising at many depths over a lake and a temple,
      warm reflections in the water
- [x] `volcano` — second wave: a night eruption, red lava rivers, ash layers lit from below, a village in front
- [ ] `desert-caravan` — second wave: parallax dunes under a huge moon, camel silhouettes, a camp fire, blowing sand

### Phase 3 — true 3D
Goal: projection, z-buffer, lighting, then raymarched SDF scenes.
- [x] `shaded-sphere` — camera(), lambert + specular, ramp from normals, rotating light
- [x] `mesh` — triangle rasteriser in cell space with `putZ`, flat → smooth shading (engine addition)
- [x] `whales` ★ — procedural whale meshes swimming (body wave), blue bioluminescent palette,
      particle trails, depth fog. Reference: user's screenshot.
- [x] `sdf-room` — raymarched SDF scene, soft shadows, ambient occlusion, warm lamp
- [x] `turntable` ★ — SDF vinyl turntable (replaces the planned gramophone, user's choice), spinning
      record with anisotropic sheen, grooves drawn with the characters of its own source code
      (`codeGroove`), a shiny mirror disco ball turning in the distance, its light spots sweeping the room.
- [x] `disco-ball` — bonus (user request): a mirror ball alone on black, tiled mirror facets reflecting
      pink and white lights, star glints, spots drifting across the room.
- [ ] `terrain-flyover` — second wave: heightfield raymarch over mountains, valley fog, the moon mirrored in a lake
- [ ] `black-hole` — second wave: an accretion disk around a black hole, light bent into the ring above and below
- [ ] `cancer` — second wave (user request): the Cancer constellation with its stars at their real distances
      (Acubens, Al Tarf, Asellus Borealis/Australis, Iota, the Beehive M44); the camera leaves the Earth view,
      the figure falls apart into depth, then comes back together

## Bilingual overview (EN + FR)
`docs/OVERVIEW.md` (English) and `docs/OVERVIEW.fr.md` (French) describe the project for humans.
**Any change that makes them outdated must update both files in the same commit**, e.g.:
a scene finished or started, engine change / new engine API, new or changed command, tool or
URL param, stack or rule change in this file, folder structure change.
- Same sections, same order, same facts in both; translate, never summarise one side.
- Bump the `Last updated` / `Dernière mise à jour` date in both.
- Code identifiers, commands and file names stay in English in the French file.

## Engine changelog
- 0.1.0 — initial engine: AsciiGrid (atlas, bloom, depth buffer), runner, noise, math, math3d, code panel.
- 0.2.0 — `engine/raster.js`: `rasterTriangle()` + `meshNormals()`; `camera().projectTo()` (allocation-free
  projection). Used by `mesh`, next by `whales`.
- 0.3.0 — responsive viewer: `AsciiGrid.setFontSize()`; in live mode `createRunner()` fits the cell size to the
  screen (≥ 100 columns on phones, ≤ 200×120 cells on big monitors; `?font=` still wins, capture mode unchanged),
  debounces resizes and keeps the scene state when the grid size does not change.
- 0.4.0 — `engine/moon.js`: `createMoon()` / `drawMoon()`, one baked moon style (phase, soft terminator, maria,
  earthshine, halo; optional depth, mask and per-column floor). Used by fireflies, night-forest, treehouse, night-train
  and lighthouse, which now share the same moon (each with its own phase and colour).

## Working style
- One scene per session/branch. Plan in 3–6 bullet points before coding a new scene.
- Small commits; never commit `out/` or `node_modules/`.
- If something here is wrong or outdated, propose an edit to this file rather than ignoring it.
