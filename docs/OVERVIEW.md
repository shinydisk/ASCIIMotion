# ASCII Motion — Project overview

> 🇫🇷 French version: [OVERVIEW.fr.md](OVERVIEW.fr.md) — both files must stay in sync.

## What it is

**ASCII Motion** renders **animated ASCII art scenes** character by character on a `<canvas>`:
each glyph has its own colour, scenes have coloured light sources, and a bloom pass makes
bright cells glow. The project grows **from 2D to full 3D, one phase at a time**, up to
ambitious scenes such as `treehouse`, `whales` and `turntable`.

## Stack

- Vanilla JavaScript (ES modules), no framework, no bundler, no runtime dependency.
- Dev-only dependencies: `playwright` (screenshots / perf) and `gifenc` (GIF export).
- Runs by opening `view.html?scene=<id>` through the static server (`npm run dev`).

## How it works

```
scene.update(t, dt)  →  scene.render(grid)  →  grid.render()
  move things            write cells             glyph atlas → pixels → bloom
```

- **Brightness picks the character** (a *ramp* such as ` .:-=+*#%@`), **light picks the colour**.
- Each character is rasterised once into a **glyph atlas**; every frame only copies masks into a
  pixel buffer, then a cheap bloom is added on top.
- Randomness and noise are **seeded**, so screenshots and GIFs are reproducible.

## Engine (`engine/`)

| File | Role |
|---|---|
| `grid.js` | `AsciiGrid`: typed arrays (glyph, R, G, B, depth), glyph atlas, bloom |
| `loop.js` | `createRunner()`: sizing (live mode fits the cell size to the screen, debounced resize), time, update/render, capture stepping, stats |
| `shading.js` | ramps (`RAMPS`, `compileRamp`, `rampGlyph`), `shade`, palettes, `hex()` |
| `noise.js` | seeded `rng`, `hash2`, `createNoise` → `n1/n2/n3/fbm2` |
| `math.js` | `clamp/mix/smoothstep`, `hang()` (sagging curve), `line()`, `slopeChar()` |
| `math3d.js` | vectors, `camera()` (`project`, allocation-free `projectTo`, `ray`), SDFs, `raymarch()`, `sdfNormal()`, `softShadow()` (phase 3) |
| `raster.js` | `rasterTriangle()`: triangles drawn in cell space with barycentric weights and back-face culling; `meshNormals()` (phase 3) |
| `moon.js` | `createMoon()` bakes a moon once (phase, soft terminator, maria, earthshine, halo); `drawMoon()` copies it into the grid each frame. Shared by every night scene |
| `codepanel.js` | editor-style panel showing the scene's own source (`code=1`) |

## Scenes (`scenes/`)

One file per scene, `scenes/<id>.js`, exporting `id, title, phase, options, init, update, render`,
registered in `scenes/index.js` in roadmap order with a one-line `blurb` (shown in the gallery
and the README showroom). Rules: never `Math.random()` (use the seeded
`rand` / `noise`), no drawing in `update`, no canvas access, horizontal distances multiplied by
`grid.aspect`, no allocation in hot loops, a one-line "idea" comment above each function.
Start from `scenes/_template.js`.

## Tools

| Command | Output |
|---|---|
| `npm run dev` | static server on http://localhost:5173 (gallery grouped by phase + viewer) |
| `npm run shot -- <id> [--t 3]` | one frame → `out/shots/<id>.png`, ms/frame, console errors |
| `npm run gif -- <id> [--seconds 4 --fps 20 --scale 1]` | deterministic GIF → `showroom/<id>.gif` |
| `npm run perf [-- <id>]` | CPU cost per frame at 200×120 cells (budget: **≤ 8 ms**) |

Viewer keys: `space` pause · `g` glow · `c` code panel · `r` restart · `s` save PNG · `f` fullscreen · `←` `→` previous / next scene.
The viewer works on phones too: on-screen buttons for every key, swipe left / right to change scene, tap to
show or hide the controls (they fade out after 3 s). The code panel sits beside the scene on wide screens.

Self-hosting: `docker compose up -d --build` serves the site with nginx on **TCP 3002**
(`HOST_PORT` to change it, `/healthz` for the health check). The image holds only the static
files (`index.html`, `view.html`, `styles.css`, `engine/`, `scenes/`, `showroom/`); see
`Dockerfile`, `docker-compose.yml` and `docker/nginx.conf`.

## Workflow with Claude Code

- `CLAUDE.md` is the source of truth: rules, performance budget, art direction, roadmap.
- Slash commands: `/new-scene [id]` (plan + build + visual check loop), `/check <id>`
  (review against the rules), `/showroom <id>` (GIF, README, roadmap tick, commit).
- After every visual change: `npm run shot`, look at the PNG, iterate.
- Gate rule: a phase starts only when every scene of the previous phase is done.

## Current state

_Last updated: 2026-12-08_

| Phase | Done | Next |
|---|---|---|
| 0 · Engine | ✅ grid, atlas, bloom, runner, noise, tools, gallery, code panel | — |
| 1 · 2D | ✅ `fireflies`, `matrix-rain`, `campfire`, `aurora`, `string-lights`, `fireworks`, `lightning-storm`, `lava-lamp`, `koi-pond` | — |
| 2 · 2.5D | ✅ `night-forest`, `underwater`, `treehouse` ★, `night-train`, `neon-city`, `lighthouse`, `lantern-festival`, `volcano`, `desert-caravan` | — |
| 3 · 3D | ✅ `shaded-sphere`, `mesh`, `whales` ★, `sdf-room`, `turntable` ★, `disco-ball` | `terrain-flyover`, `black-hole`, `cancer` |

Engine version: **0.4.0** (see the changelog in `CLAUDE.md`).
