<div align="center">

# ASCII Motion

**Animated ASCII art, rendered character by character.**
Coloured glyphs, real lighting, a touch of bloom — from 2D meadows to raymarched 3D.

![vanilla js](https://img.shields.io/badge/vanilla-JS-f7df1e?style=flat-square&labelColor=0b0d12)
![no build](https://img.shields.io/badge/build-none-9be04a?style=flat-square&labelColor=0b0d12)
![60 fps](https://img.shields.io/badge/target-60%20fps-82aaff?style=flat-square&labelColor=0b0d12)
![license MIT](https://img.shields.io/badge/license-MIT-c792ea?style=flat-square&labelColor=0b0d12)

</div>

---

## Showroom

Every finished scene gets a GIF here, recorded with `npm run gif -- <scene>`.

### Phase 1 · 2D

<p align="center">
  <img src="showroom/fireflies.gif" alt="Fireflies" width="820" />
</p>
<p align="center">
  <b>Fireflies</b><br />
  <sub>Moonlit meadow — swaying grass lit by wandering fireflies.</sub>
</p>
<br />
<p align="center">
  <img src="showroom/matrix-rain.gif" alt="Matrix Rain" width="820" />
</p>
<p align="center">
  <b>Matrix Rain</b><br />
  <sub>Glyph streams at three depths — bright heads, living green trails.</sub>
</p>
<br />
<p align="center">
  <img src="showroom/campfire.gif" alt="Campfire" width="820" />
</p>
<p align="center">
  <b>Campfire</b><br />
  <sub>Heat-buffer flames, rising embers and a flickering pool of warm light.</sub>
</p>
<br />
<p align="center">
  <img src="showroom/aurora.gif" alt="Aurora" width="820" />
</p>
<p align="center">
  <b>Aurora</b><br />
  <sub>Drifting curtains of light over mountains, mirrored in a still lake.</sub>
</p>
<br />
<p align="center">
  <img src="showroom/string-lights.gif" alt="String Lights" width="820" />
</p>
<p align="center">
  <b>String Lights</b><br />
  <sub>Flickering bulbs on swaying wires, warm pools of light on the lawn.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/fireworks.gif" alt="Fireworks" width="820" />
</p>
<p align="center">
  <b>Fireworks</b><br />
  <sub>Shells bursting over a sleeping city — falling trails, lit smoke, a river full of reflections.</sub>
</p>
<br />

### Phase 2 · 2.5D

<p align="center">
  <img src="showroom/night-forest.gif" alt="Night Forest" width="820" />
</p>
<p align="center">
  <b>Night Forest</b><br />
  <sub>Five parallax layers of pines, fog banks and fireflies sorted by a depth buffer.</sub>
</p>
<br />
<p align="center">
  <img src="showroom/underwater.gif" alt="Underwater Light" width="820" />
</p>
<p align="center">
  <b>Underwater Light</b><br />
  <sub>Slanted god rays, a rippling surface, caustics, seaweed and a passing school of fish.</sub>
</p>
<br />
<p align="center">
  <img src="showroom/treehouse.gif" alt="Treehouse" width="820" />
</p>
<p align="center">
  <b>Treehouse</b><br />
  <sub>A cherry tree in bloom with a lit cabin, a ladder, string lights and falling petals.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/night-train.gif" alt="Night Train" width="820" />
</p>
<p align="center">
  <b>Night Train</b><br />
  <sub>The window of a night train: hills, sleeping villages and telegraph poles sliding past at their own speeds.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/neon-city.gif" alt="Neon City" width="820" />
</p>
<p align="center">
  <b>Neon City</b><br />
  <sub>A rainy street at night: buzzing neon, umbrellas under the street lamps, a car hissing past, all mirrored on the wet asphalt.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/lighthouse.gif" alt="Lighthouse" width="820" />
</p>
<p align="center">
  <b>Lighthouse</b><br />
  <sub>A lighthouse on a cliff: two beams sweeping through the fog, the moon glittering on the sea, waves bursting on the rocks.</sub>
</p>
<br />

### Phase 3 · 3D

<p align="center">
  <img src="showroom/shaded-sphere.gif" alt="Shaded Sphere" width="820" />
</p>
<p align="center">
  <b>Shaded Sphere</b><br />
  <sub>A pinhole camera, per-cell normals, a warm orbiting lamp, specular and a soft shadow.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/mesh.gif" alt="Mesh" width="820" />
</p>
<p align="center">
  <b>Mesh</b><br />
  <sub>A torus knot rasterised triangle by triangle, breathing between flat and smooth shading.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/whales.gif" alt="Whales" width="820" />
</p>
<p align="center">
  <b>Whales</b><br />
  <sub>Procedural humpbacks in deep blue: a mother and her calf, long pale fins, glowing grooves and trails.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/sdf-room.gif" alt="SDF Room" width="820" />
</p>
<p align="center">
  <b>SDF Room</b><br />
  <sub>A raymarched room: a swinging bulb, soft shadows, ambient occlusion and moonlight through the window.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/turntable.gif" alt="Turntable" width="820" />
</p>
<p align="center">
  <b>Turntable</b><br />
  <sub>A raymarched turntable whose record is engraved with its own source code, a disco ball spinning far away.</sub>
</p>
<br />

<p align="center">
  <img src="showroom/disco-ball.gif" alt="Disco Ball" width="820" />
</p>
<p align="center">
  <b>Disco Ball</b><br />
  <sub>A mirror ball alone in the dark, every tile a tiny mirror flashing pink and white.</sub>
</p>
<br />

<p align="center"><sub><i>All three phases are complete — from flat 2D ramps to raymarched 3D.</i></sub></p>

---

## Quick start

```bash
git clone https://github.com/shinydisk/ascii-motion.git
cd ascii-motion
npm run setup        # installs Playwright + gifenc (dev only) and Chromium
npm run dev          # → http://localhost:5173
```

Open the gallery, pick a scene. In the viewer:

| Key | Action |
|---|---|
| `space` | pause / resume |
| `g` | toggle glow |
| `c` | show the scene's source code beside / under it |
| `r` | restart |
| `s` | save a PNG |
| `f` | fullscreen |
| `←` `→` | previous / next scene |

On a phone, every key has an on-screen button; swipe left / right to change scene, tap to show or hide the controls.

URL parameters: `?scene=fireflies&cols=160&rows=60&font=8&glow=0.8&seed=3&code=1`

## Tools

| Command | Output |
|---|---|
| `npm run shot -- <id> [--t 3]` | one frame → `out/shots/<id>.png`, with ms/frame and console errors |
| `npm run gif -- <id> [--seconds 4 --fps 20 --scale 1]` | deterministic GIF → `showroom/<id>.gif` |
| `npm run perf [-- <id>]` | CPU cost per frame at 200×120 cells (budget: 8 ms) |

## How it works

```
scene.update(t, dt)  →  scene.render(grid)  →  grid.render()
  move things            write cells             glyph atlas → pixels → bloom
```

1. **A grid of cells**: each cell stores a glyph index and an RGB colour in typed arrays.
2. **Brightness picks the character**, from a ramp like ` .:-=+*#%@`; **light picks the colour**.
3. **Glyph atlas**: every character is rasterised once; each frame only copies masks into an
   `ImageData` buffer, no `fillText` per cell.
4. **Bloom**: the frame is downscaled twice and added back on top (`lighter`), so bright cells glow.
5. **Deterministic time**: scenes use seeded noise and fixed steps in capture mode, so screenshots
   and GIFs are reproducible.

Techniques per phase (particles, parallax, depth buffer, projection, raymarching…) are in
[`docs/TECHNIQUES.md`](docs/TECHNIQUES.md).
A full project overview is available in [English](docs/OVERVIEW.md) and [French](docs/OVERVIEW.fr.md).

## Project structure

```
ascii-motion/
├── CLAUDE.md            rules + roadmap for Claude Code
├── .claude/commands/    /new-scene · /showroom · /check
├── index.html           gallery
├── view.html            scene viewer (+ code panel)
├── engine/              grid, loop, shading, noise, math, math3d, raster, codepanel
├── scenes/              one file per scene + registry + template
├── tools/               serve, shot, gif, perf
├── docker/ + Dockerfile + docker-compose.yml   self-hosting (nginx, port 3002)
├── docs/TECHNIQUES.md   how each effect is built
├── docs/OVERVIEW*.md    project overview, EN + FR
└── showroom/            the GIFs above
```

## Built with Claude Code

This repo is set up to be grown with [Claude Code](https://claude.com/claude-code):

- `CLAUDE.md` holds the stack, the scene contract, the performance budget, the art direction and
  a **phased roadmap** (2D → 2.5D → 3D) with a gate rule between phases.
- Claude checks its own work: after every visual change it runs `npm run shot`, looks at the PNG
  and iterates.
- Slash commands:
  - `/new-scene [id]` — next scene of the roadmap: plan, build, visual check loop
  - `/check <id>` — review a scene against the rules
  - `/showroom <id>` — record the GIF, update this README, tick the roadmap, commit

## Self-host with Docker

The image is a small unprivileged nginx serving only the static site (engine, scenes, GIFs):
no Node, no `node_modules`, no tools. It listens on **TCP 3002** on the host.

```bash
git clone https://github.com/shinydisk/ascii-motion.git
cd ascii-motion
docker compose up -d --build     # → http://<your-server>:3002/
```

- Update after a `git pull`: `docker compose up -d --build`
- Another port: `HOST_PORT=8080 docker compose up -d`
- Health check: `curl http://<your-server>:3002/healthz` → `ok`
- Files: `Dockerfile`, `docker-compose.yml`, `docker/nginx.conf`, `.dockerignore`

## Publish on GitHub Pages

No build step, so: *Settings → Pages → Deploy from branch → `main` / root*.
The gallery will be live at `https://shinydisk.github.io/shinydisk/ASCIIMotion/`.

## License

[MIT](LICENSE)
