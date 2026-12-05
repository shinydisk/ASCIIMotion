// scenes/fireflies.js — phase 1 (2D)
// A meadow at night: twinkling stars, a glowing moon, two layers of hills,
// grass swaying in the wind and fireflies that light up the blades around them.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const MOON = hex('#fff1c4');
const HALO = hex('#b7a878');
const STAR = hex('#c8d4ff');
const HILL_FAR = hex('#3d5f73');
const HILL_NEAR = hex('#1f4a2e');
const GRASS = hex('#4fa83a');
const FLY = hex('#f4ff8a');
const FLY_LIGHT = hex('#b8e04a');

let noise, rampFine, rampSoft, rampLeaf;
let G; // glyph cache
let stars = [];
let flies = [];
let horizonFar, horizonNear, bladeH, bladeGap;
let COLS = 0, ROWS = 0;

export default {
  id: 'fireflies',
  title: 'Fireflies',
  phase: 1,
  options: { bg: [0.012, 0.016, 0.035], glow: 0.75, fontSize: 10, captureCols: 130, captureRows: 52 },

  init({ grid, rand, noise: n }) {
    noise = n;
    rampFine = compileRamp(grid, RAMPS.fine);
    rampSoft = compileRamp(grid, RAMPS.soft);
    rampLeaf = compileRamp(grid, RAMPS.leaf);
    G = {
      dot: grid.glyph('.'), mid: grid.glyph('·'), plus: grid.glyph('+'), star: grid.glyph('*'),
      bar: grid.glyph('|'), fwd: grid.glyph('/'), back: grid.glyph('\\'), tip: grid.glyph("'"),
      core: grid.glyph('●'), bullet: grid.glyph('•'), comma: grid.glyph(','),
    };
    const { cols, rows } = grid;
    COLS = cols;
    ROWS = rows;

    // the skyline is computed once per resize, not per frame
    horizonFar = new Float32Array(cols);
    horizonNear = new Float32Array(cols);
    bladeH = new Float32Array(cols);
    bladeGap = new Uint8Array(cols);
    for (let x = 0; x < cols; x++) {
      horizonFar[x] = rows * 0.6 - noise.fbm2(x * 0.022, 3.1, 4) * rows * 0.22;
      horizonNear[x] = rows * 0.8 - noise.fbm2(x * 0.035 + 10, 7.7, 3) * rows * 0.16;
      bladeH[x] = rows * 0.1 + noise.n1(x * 0.23) * rows * 0.16 + hash2(x, 1) * rows * 0.06;
      bladeGap[x] = hash2(x, 2) < 0.12 ? 1 : 0;
    }

    // stars only live above the far hills
    stars = [];
    const count = Math.round(cols * rows * 0.012);
    for (let i = 0; i < count; i++) {
      const x = (rand() * cols) | 0;
      const y = (rand() * rows * 0.6) | 0;
      if (y >= horizonFar[x] - 1) continue;
      stars.push({ x, y, ph: rand() * TAU, sp: 0.6 + rand() * 2, big: rand() < 0.08 });
    }

    flies = [];
    const flyCount = clamp(Math.round((cols * rows) / 260), 14, 90);
    for (let i = 0; i < flyCount; i++) {
      flies.push({
        x: rand() * cols,
        y: rows * (0.45 + rand() * 0.5),
        ph: rand() * 100,
        sp: 2 + rand() * 4,
        blink: 0.5 + rand() * 1.1,
        b: 0,
      });
    }
  },

  // a firefly wanders on slow noise and never quite stops
  update(t, dt) {
    for (const f of flies) {
      const a = noise.n3(f.x * 0.03, f.y * 0.06, t * 0.15 + f.ph) * TAU * 2;
      f.x += Math.cos(a) * f.sp * dt;
      f.y += Math.sin(a) * f.sp * 0.5 * dt;
      // soft walls: drift back toward the meadow instead of bouncing
      if (f.y < ROWS * 0.4) f.y += (ROWS * 0.4 - f.y) * dt;
      if (f.y > ROWS - 3) f.y -= (f.y - ROWS + 3) * dt * 2;
      if (f.x < -2) f.x += COLS + 4;
      if (f.x > COLS + 2) f.x -= COLS + 4;
      f.b = Math.pow(Math.max(0, Math.sin(t * f.blink * 2 + f.ph)), 3);
    }
  },

  render(grid, t) {
    const { cols, rows, aspect } = grid;
    drawStars(grid, t);
    drawMoon(grid, cols * 0.78, rows * 0.24, rows * 0.13, aspect);
    drawHills(grid);
    drawGrass(grid, t);
    drawFlies(grid, aspect);
  },
};

// stars twinkle on their own clocks, a few are bigger than the rest
function drawStars(grid, t) {
  for (const s of stars) {
    const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
    const lum = s.big ? 0.55 + 0.45 * tw : 0.15 + 0.35 * tw;
    const g = s.big ? (tw > 0.6 ? G.star : G.plus) : tw > 0.7 ? G.mid : G.dot;
    grid.put(s.x, s.y, g, STAR[0] * lum, STAR[1] * lum, STAR[2] * lum);
  }
}

// the moon: a bright disc with noisy maria, wrapped in a halo that fades out
function drawMoon(grid, mx, my, R, aspect) {
  const reach = R * 3.2;
  const x0 = Math.floor(mx - reach / aspect);
  const x1 = Math.ceil(mx + reach / aspect);
  const y0 = Math.floor(my - reach);
  const y1 = Math.ceil(my + reach);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot((x - mx) * aspect, y - my) / R;
      if (d < 1) {
        const sphere = Math.sqrt(1 - d * d);
        const maria = noise.fbm2(x * 0.18 * aspect + 40, y * 0.18 + 40, 3);
        const lum = clamp(0.55 + 0.45 * sphere - (maria - 0.45) * 0.7);
        grid.put(x, y, rampGlyph(rampFine, 0.55 + lum * 0.45), MOON[0] * lum, MOON[1] * lum, MOON[2] * lum);
      } else if (d < 3.2) {
        const h = 0.32 * Math.exp(-(d - 1) * 1.5);
        if (h < 0.03) continue;
        const g = rampGlyph(rampSoft, h * 2.2);
        if (g) grid.put(x, y, g, HALO[0] * h, HALO[1] * h, HALO[2] * h);
      }
    }
  }
}

// two hill layers: the far one is blue with distance, the near one is dark green.
// Both catch moonlight on their crest and darken toward the bottom.
function drawHills(grid) {
  const { cols, rows } = grid;
  for (let x = 0; x < cols; x++) {
    const top = Math.ceil(horizonFar[x]);
    for (let y = top; y < rows; y++) {
      const depth = (y - horizonFar[x]) / rows;
      const rim = Math.max(0, 1 - (y - horizonFar[x]) / 2.5) * 0.35;
      const lum = clamp(0.42 - depth * 1.2 + (noise.n2(x * 0.35, y * 0.6) - 0.5) * 0.25 + rim, 0.06, 1);
      grid.put(x, y, rampGlyph(rampLeaf, lum), HILL_FAR[0] * lum, HILL_FAR[1] * lum, HILL_FAR[2] * lum);
    }
    const near = Math.ceil(horizonNear[x]);
    for (let y = near; y < rows; y++) {
      const depth = (y - horizonNear[x]) / rows;
      const rim = Math.max(0, 1 - (y - horizonNear[x]) / 2) * 0.3;
      const lum = clamp(0.38 - depth * 1.4 + (noise.n2(x * 0.5 + 9, y * 0.8) - 0.5) * 0.3 + rim, 0.05, 1);
      grid.put(x, y, rampGlyph(rampLeaf, lum), HILL_NEAR[0] * lum * 1.3, HILL_NEAR[1] * lum * 1.3, HILL_NEAR[2] * lum * 1.3);
    }
  }
}

// how much firefly light reaches a cell (warm, falls off quickly)
function flyLight(x, y, aspect) {
  let l = 0;
  for (let i = 0; i < flies.length; i++) {
    const f = flies[i];
    if (f.b < 0.05) continue;
    const dx = (x - f.x) * aspect;
    const dy = y - f.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 30) l += f.b * Math.exp(-d2 * 0.18);
  }
  return l;
}

// each column grows one blade; the wind bends its tip more than its root
function drawGrass(grid, t) {
  const { cols, rows, aspect } = grid;
  for (let x = 0; x < cols; x++) {
    if (bladeGap[x]) continue;
    const h = bladeH[x];
    const wind = Math.sin(t * 1.3 + x * 0.08) * 0.9 + (noise.n2(x * 0.04, t * 0.35) - 0.5) * 2.4;
    for (let j = 0; j <= h; j++) {
      const q = j / h;
      const sway = wind * q * q * 2.2;
      const slope = (wind * 2 * q * 2.2) / h; // d(sway)/d(row)
      const xx = Math.round(x + sway);
      const y = rows - 1 - j;
      const g = j >= h - 0.5 ? G.tip : Math.abs(slope) < 0.22 ? G.bar : slope > 0 ? G.fwd : G.back;
      const base = 0.22 + 0.75 * Math.pow(q, 1.2);
      const lit = flyLight(xx, y, aspect);
      grid.put(
        xx,
        y,
        g,
        GRASS[0] * base + FLY_LIGHT[0] * lit * 0.9,
        GRASS[1] * base + FLY_LIGHT[1] * lit * 0.9,
        GRASS[2] * base + FLY_LIGHT[2] * lit * 0.5,
      );
    }
  }
}

// a bright core and a faint halo; the bloom pass does the rest
function drawFlies(grid, aspect) {
  for (const f of flies) {
    if (f.b < 0.04) continue;
    const r = 2.6;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.hypot(dx * aspect, dy);
        if (d > r || (dx === 0 && dy === 0)) continue;
        const k = f.b * 0.35 * (1 - d / r);
        grid.add(f.x + dx, f.y + dy, G.dot, FLY_LIGHT[0] * k, FLY_LIGHT[1] * k, FLY_LIGHT[2] * k * 0.4);
      }
    }
    const b = f.b * 1.3;
    grid.put(f.x, f.y, f.b > 0.6 ? G.core : f.b > 0.25 ? G.bullet : G.dot, FLY[0] * b, FLY[1] * b, FLY[2] * b);
  }
}
