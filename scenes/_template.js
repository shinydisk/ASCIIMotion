// scenes/_template.js
// Copy this file to start a new scene, then register it in scenes/index.js.
// Contract: export default { id, title, phase, options, init, update, render }.

import { RAMPS, compileRamp, shade, hex } from '../engine/shading.js';
import { TAU } from '../engine/math.js';

// Module-level state, (re)built in init(). Never allocate inside render().
let ramp;
let noise;
const TINT = hex('#9be04a');

export default {
  id: 'template',
  title: 'Template',
  phase: 1,
  options: {
    bg: [0.02, 0.02, 0.035], // background RGB 0..1
    glow: 0.6, // bloom strength, 0 = off
    fontSize: 10, // CSS px per cell row
    captureCols: 120, // size used by `npm run shot` / `npm run gif`
    captureRows: 50,
    persist: false, // true = grid is NOT cleared between frames (trails via grid.fade)
  },

  // called once, and again on every resize. ctx = { grid, rand, noise, t, params }
  init(ctx) {
    ramp = compileRamp(ctx.grid, RAMPS.short);
    noise = ctx.noise;
  },

  // simulation step: move things, no drawing here
  update(t, dt) {},

  // draw the current state into the grid (already cleared unless persist)
  render(grid, t) {
    const cx = grid.cols / 2;
    const cy = grid.rows / 2;
    const R = grid.rows * 0.35;
    for (let y = 0; y < grid.rows; y++) {
      for (let x = 0; x < grid.cols; x++) {
        // multiply x distances by grid.aspect so circles stay round
        const d = Math.hypot((x - cx) * grid.aspect, y - cy) / R;
        const lum = Math.max(0, 1 - d) * (0.6 + 0.4 * Math.sin(t * TAU * 0.25 + noise.n2(x * 0.1, y * 0.1) * 4));
        shade(grid, x, y, ramp, lum, TINT);
      }
    }
  },
};
