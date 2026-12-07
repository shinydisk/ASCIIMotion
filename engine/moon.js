// engine/moon.js
// One moon for every night scene. The moon never moves, so createMoon() lights a little
// sphere once (phase, limb, maria, earthshine, halo) and stores the resulting cells;
// drawMoon() then only copies them into the grid each frame.

import { RAMPS, compileRamp, rampGlyph } from './shading.js';
import { clamp, smoothstep } from './math.js';

const EARTHSHINE = [0.06, 0.08, 0.14];

/**
 * Bake a moon. Call in init().
 * @param grid   the AsciiGrid (for cols, rows, aspect and glyphs)
 * @param noise  the scene's seeded noise (maria)
 * @param o      { x, y, r: centre and radius in cells (r in rows),
 *                 phase: 0 new … 0.5 half … 1 full (default 1),
 *                 light: angle of the sunlit side in radians, 0 = right, PI = left (default 0),
 *                 color, halo: [r, g, b] in 0..1, haloReach: in radii (default 3.2), haloK: halo strength (default 0.3),
 *                 ramp: disc ramp (default RAMPS.short, of which only the bright end is used) }
 */
export function createMoon(grid, noise, o) {
  const { x: mx, y: my, r: R, phase = 1, light = 0, color, halo = color, haloReach = 3.2, haloK = 0.3, ramp = RAMPS.short } = o;
  const cols = grid.cols, rows = grid.rows, aspect = grid.aspect;
  const disc = compileRamp(grid, ramp);
  const soft = compileRamp(grid, RAMPS.soft);
  const dot = grid.glyph('.');
  // the sun's direction: phase 1 = behind us (full), 0 = behind the moon (new)
  const phi = Math.PI * (1 - phase);
  const lx = Math.sin(phi) * Math.cos(light), ly = -Math.sin(phi) * Math.sin(light), lz = Math.cos(phi);
  const glow = 0.35 + 0.65 * phase; // a thin crescent wears a smaller halo

  const x0 = Math.max(0, Math.floor(mx - (R * haloReach) / aspect)), x1 = Math.min(cols - 1, Math.ceil(mx + (R * haloReach) / aspect));
  const y0 = Math.max(0, Math.floor(my - R * haloReach)), y1 = Math.min(rows - 1, Math.ceil(my + R * haloReach));
  const max = (x1 - x0 + 1) * (y1 - y0 + 1);
  const m = { n: 0, idx: new Int32Array(max), gl: new Uint16Array(max), r: new Float32Array(max), g: new Float32Array(max), b: new Float32Array(max), disc: new Uint8Array(max) };
  const push = (i, g, r, gg, b, disc) => {
    const k = m.n++;
    m.idx[k] = i; m.gl[k] = g; m.r[k] = r; m.g[k] = gg; m.b[k] = b; m.disc[k] = disc;
  };
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const nx = ((x - mx) * aspect) / R, ny = (y - my) / R;
      const d = Math.sqrt(nx * nx + ny * ny);
      const i = y * cols + x;
      if (d < 1) {
        const nz = Math.sqrt(1 - d * d);
        const sun = nx * lx + ny * ly + nz * lz; // how squarely the sun hits this point
        if (sun > 0) {
          // a soft terminator, a gently darker limb, and grey maria in the moon's own coordinates
          const maria = noise.fbm2(nx * 2.2 + 40, ny * 2.2 + 40, 3);
          const lum = clamp(smoothstep(0, 0.18, sun) * (0.72 + 0.28 * nz) - (maria - 0.45) * 0.75);
          // only the bright end of the ramp: the disc reads as one solid shape
          push(i, rampGlyph(disc, 0.55 + lum * 0.45), color[0] * (0.4 + lum * 0.5), color[1] * (0.4 + lum * 0.5), color[2] * (0.45 + lum * 0.5), 1);
        } else {
          push(i, dot, EARTHSHINE[0], EARTHSHINE[1], EARTHSHINE[2], 1); // earthshine on the dark side
        }
      } else if (d < haloReach) {
        const h = haloK * glow * Math.pow(1 - (d - 1) / (haloReach - 1), 2.2);
        if (h < 0.025) continue;
        const g = rampGlyph(soft, h * 2.2);
        if (g) push(i, g, halo[0] * h, halo[1] * h, halo[2] * h, 0);
      }
    }
  }
  return m;
}

/**
 * Draw a baked moon. The disc replaces what is there (with putZ at depth z when z > 0);
 * the halo adds light on top of the sky. Cells where mask[i] !== 0 are skipped, and so are
 * cells at or below floor[x] (a per-column horizon: hills, mountains, the sea).
 */
export function drawMoon(grid, m, z = 0, mask = null, floor = null) {
  const cols = grid.cols;
  const depth = grid.depth;
  for (let k = 0; k < m.n; k++) {
    const i = m.idx[k];
    if (mask !== null && mask[i] !== 0) continue;
    const x = i % cols, y = (i / cols) | 0;
    if (floor !== null && y >= floor[x]) continue;
    if (m.disc[k]) {
      if (z > 0) grid.putZ(x, y, z, m.gl[k], m.r[k], m.g[k], m.b[k]);
      else grid.put(x, y, m.gl[k], m.r[k], m.g[k], m.b[k]);
    } else if (z <= 0 || depth[i] > z) {
      grid.add(x, y, m.gl[k], m.r[k], m.g[k], m.b[k]);
    }
  }
}
