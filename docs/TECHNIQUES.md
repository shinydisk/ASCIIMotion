# Techniques

Reference for building scenes, by phase. Read the section of the current phase before coding.

---

## Fundamentals (all phases)

### The pipeline
```
scene.update(t, dt)  →  scene.render(grid)  →  grid.render()
  move things            write cells             cells → pixels (glyph atlas) → bloom
```
A cell = one glyph index + an RGB colour (0..1, may exceed 1 before clamping).
The **glyph encodes brightness/texture**, the **colour encodes the light**.

### Aspect ratio
Cells are about 0.6 as wide as they are tall. For anything round:
```js
const d = Math.hypot((x - cx) * grid.aspect, y - cy); // distance in "row units"
```
And for motion: a speed of 1 cell/s horizontally looks slower than 1 row/s vertically.

### Ramps
```js
const ramp = compileRamp(grid, RAMPS.fine);   // in init()
grid.put(x, y, rampGlyph(ramp, lum), r * lum, g * lum, b * lum);
```
Use a *range* of a ramp to change mood: `rampGlyph(ramp, 0.5 + lum * 0.5)` keeps dense glyphs.

### Seeded randomness
`rand()` for one-off choices in `init`, `hash2(x, y)` for stable per-cell randomness,
`noise.n2/n3/fbm2` for anything that should move smoothly.

---

## Phase 1 — 2D

### Wandering particles (fireflies, dust, embers)
```js
// angle comes from 3D noise: (x, y) gives local flow, t makes it evolve
const a = noise.n3(p.x * 0.03, p.y * 0.06, t * 0.15 + p.seed) * TAU * 2;
p.x += Math.cos(a) * speed * dt;
p.y += Math.sin(a) * speed * 0.5 * dt;   // * ~aspect: vertical cells are taller
```
Blink: `Math.pow(Math.max(0, Math.sin(t * k + phase)), 3)` gives short pulses with dark gaps.

### Light falloff onto surroundings
For each lit cell, sum `intensity * exp(-d² * k)` over nearby lights; add it to the RGB.
Early-out when `d²` is large. With ≤ 100 lights this is fine per frame.

### Swaying stems (grass, reeds, seaweed)
Offset grows with height squared: `sway = wind * q * q * amp` (q = 0 at root, 1 at tip).
Pick the glyph from the local slope: `| / \` (see `slopeChar`).

### Trails (matrix rain, comets)
Set `options.persist = true`, call `grid.fade(0.9)` at the start of `render`, then draw heads.
Faded cells keep their glyph, so occasionally re-randomise glyphs for a "living" trail.

### Fire (heat buffer)
Keep a `Float32Array` heat map. Each frame: inject heat at the bottom with noise, then
`heat[y][x] = avg(heat[y+1][x-1..x+1], heat[y+2][x]) * cooling`. Map heat → ramp + palette
(black → red → orange → yellow → white).

### Hanging curves (string lights, cables)
`hang(ax, ay, bx, by, sag, count, fn)` gives points on a sagging parabola. Draw the wire with
`line()` between points, bulbs at regular `q`, each bulb flickers on its own noise.

---

## Phase 2 — 2.5D

### Layers & parallax
Draw back to front. Each layer has a depth `z` (1 = far … 0 = near):
- horizontal offset `camX * (1 - z)` → parallax,
- colour multiplied toward a fog colour: `mix(col, fog, z * 0.7)`,
- sparser/smaller glyphs when far.

### Depth buffer
`grid.putZ(x, y, z, glyph, r, g, b)` only writes if `z` is closer. Lets you draw objects in
any order (sprites, foliage blobs, characters) and still get correct overlaps.

### Foliage
Union of noisy blobs: for each blob centre, `d = dist / radius + (fbm2(...) - 0.5) * 0.8`.
Inside if `d < 1`. Light = dot of a fake normal `(dx, dy, sqrt(1 - d²))` with the light dir.
Use `RAMPS.leaf`, 3 greens, and let the light colour tint the side facing the moon/lamp.

### Glowing windows / lamps
A warm rectangle with bright glyphs + a radial gradient on neighbouring cells via `grid.add`.
The bloom pass sells the effect; keep the core small and saturated.

### Caustics & god rays (underwater)
Caustics: `abs(sin(n2(...) * 10))` patterns raised to a power, projected on the floor.
God rays: per column, a slowly moving intensity from 1D noise, fading with depth.

---

## Phase 3 — 3D

### Camera & projection
```js
const cam = camera({ eye: [0, 1, -5], target: [0, 0, 0], fov: 45, cols, rows, aspect: grid.aspect });
const p = cam.project([x, y, z]);   // { x, y, z } in cells, or null when behind
```

### Lighting from a normal
`lambert = max(0, dot(n, l))`, `spec = pow(max(0, dot(reflect(-l, n), v)), shininess)`.
`lum = ambient + diffuse * lambert * shadow + spec` → ramp; colour = light colour × albedo.

### Mesh rasterisation in cell space (planned engine addition)
Project the 3 vertices, compute the bounding box in cells, test each cell centre with edge
functions, interpolate `z` (and normal for smooth shading) with barycentrics, write with `putZ`.
Back-face cull with the sign of the 2D cross product.

### Procedural creatures (whales)
Body = a spine of N rings (ellipses) along a curve. Animate the spine with a travelling wave
`y += sin(s * k - t * w) * amp * s` (s = 0 head … 1 tail). Triangulate ring to ring.
Pectoral fins and tail flukes are flat quads attached to rings.

### Raymarching SDFs
For each cell: `cam.ray(x, y, dir)`, `t = raymarch(map, ...eye, ...dir)`, then
`sdfNormal`, lighting, `softShadow`. `map` returns the min of primitive SDFs (`sdBox`,
`sdCylinder`, `sdTorus`, `smin` for soft unions). Return a material id alongside distance
(e.g. via a module-level variable) to colour parts differently.

Budget: 200×120 = 24k rays. ~60 steps each is already 1.4M SDF calls — keep `map` cheap,
bound the scene with a box test, early-out on sky.

### Anisotropic sheen (vinyl record)
On a spinning disc, the highlight follows the tangent direction: use
`spec = pow(1 - abs(dot(tangent, halfVector)), k)` where tangent ⟂ radius. Modulate with
groove rings: `fract(r * grooves)` → thin dark lines.

### Code as texture (`codeGroove`)
Import the scene's source as a string once (`fetch(import.meta.url)` in `init`), then map
`(ring, angle)` → character index so each groove of the record is a line of the file.
