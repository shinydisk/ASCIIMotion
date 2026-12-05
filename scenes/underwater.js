// scenes/underwater.js — phase 2 (2.5D)
// Light under the sea: a rippling surface far above, slanted god rays fading with
// depth, caustics dancing on the sandy floor, rocks and swaying seaweed at several
// depths, marine snow drifting by, a small school of fish and a few bioluminescent motes.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const SHALLOW = hex('#0e4a6e'); // water colour near the surface
const DEEP = hex('#020a1c'); // water colour at the bottom
const SURFACE = hex('#bdf4ff');
const RAY = hex('#7fd8f0');
const SAND = hex('#8a7a5c');
const CAUSTIC = hex('#c8fbff');
const ROCK = hex('#1c2a3a');
const WEED = hex('#1f6a4a');
const FISH = hex('#9fc4d8');
const GLOW = hex('#3dffe0'); // bioluminescence
const SNOW = hex('#a8c8e0');

const SLANT = 0.6; // god rays lean: columns shift by this much per row
const SNOWS = 120;
const FISHES = 9;
const WEEDS = 14;

let noise, rand;
let rampSoft, rampShort;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let floorY; // per column: first row of sand
let rayI; // per (shifted) column: god ray intensity this frame
let rocks = []; // { x, y, rx, ry, z }
let weeds = []; // { x, base, h, z, ph }
const sx = new Float32Array(SNOWS);
const sy = new Float32Array(SNOWS);
const sz = new Float32Array(SNOWS);
const sglow = new Uint8Array(SNOWS);
const fishX = new Float32Array(FISHES);
const fishY = new Float32Array(FISHES);
const fishPh = new Float32Array(FISHES);
let schoolX = 0, schoolY = 0;

export default {
  id: 'underwater',
  title: 'Underwater Light',
  phase: 2,
  options: { bg: [0.008, 0.02, 0.045], glow: 0.7, fontSize: 10, captureCols: 130, captureRows: 52 },

  init({ grid, rand: r, noise: n }) {
    noise = n;
    rand = r;
    rampSoft = compileRamp(grid, RAMPS.soft);
    rampShort = compileRamp(grid, RAMPS.short);
    G = {
      dot: grid.glyph('.'), mid: grid.glyph('·'), tilde: grid.glyph('~'), dash: grid.glyph('-'),
      lt: grid.glyph('<'), gt: grid.glyph('>'), core: grid.glyph('•'), o: grid.glyph('o'),
      bar: grid.glyph('|'), fwd: grid.glyph('/'), back: grid.glyph('\\'), paren: grid.glyph(')'), lparen: grid.glyph('('),
      at: grid.glyph('@'), hash: grid.glyph('#'), comma: grid.glyph(','), under: grid.glyph('_'),
    };
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;

    // soft dunes
    floorY = new Float32Array(COLS);
    for (let x = 0; x < COLS; x++) floorY[x] = ROWS * 0.8 - (noise.fbm2(x * 0.02, 4.4, 3) - 0.5) * ROWS * 0.14;
    rayI = new Float32Array(COLS + ROWS);

    // rocks: a few at the back (smaller, bluer), a couple in front
    rocks = [];
    for (let i = 0; i < 7; i++) {
      const z = i < 4 ? 0.7 : 0.25;
      const x = rand() * COLS;
      const rx = (z > 0.5 ? 4 + rand() * 4 : 7 + rand() * 6) / ASPECT;
      const ry = z > 0.5 ? 2 + rand() * 2 : 3 + rand() * 3;
      rocks.push({ x, y: floorY[Math.min(COLS - 1, Math.max(0, x | 0))] + (z > 0.5 ? -0.5 : 2), rx, ry, z });
    }
    weeds = [];
    for (let i = 0; i < WEEDS; i++) {
      const x = rand() * COLS;
      const z = 0.2 + rand() * 0.5;
      weeds.push({ x, base: floorY[x | 0] + 1 + (0.5 - z) * 4, h: ROWS * (0.12 + rand() * 0.18) * (1.2 - z), z, ph: rand() * TAU });
    }

    for (let i = 0; i < SNOWS; i++) {
      sx[i] = rand() * COLS;
      sy[i] = rand() * ROWS;
      sz[i] = rand();
      sglow[i] = rand() < 0.08 ? 1 : 0;
    }
    schoolX = COLS * 0.2;
    schoolY = ROWS * 0.42;
    for (let i = 0; i < FISHES; i++) {
      fishX[i] = (rand() - 0.5) * 18;
      fishY[i] = (rand() - 0.5) * 7;
      fishPh[i] = rand() * TAU;
    }
  },

  // rays shimmer, snow drifts down and sideways, the school cruises across
  update(t, dt) {
    for (let i = 0; i < rayI.length; i++) {
      // narrow shafts: sharpened noise, with a faster shimmer on top
      const n = noise.n2(i * 0.13, t * 0.22);
      const m = noise.n2(i * 0.31 + 50, t * 0.7);
      rayI[i] = Math.pow(clamp(n * 1.6 - 0.62), 1.6) * (0.55 + 0.45 * m);
    }
    for (let i = 0; i < SNOWS; i++) {
      const z = sz[i];
      sy[i] += (0.6 + (1 - z) * 1.4) * dt;
      sx[i] += ((noise.n2(sy[i] * 0.05, t * 0.2 + i) - 0.5) * 3 - (1 - z) * 1.5) * dt;
      if (sy[i] > ROWS + 1) sy[i] -= ROWS + 2;
      if (sx[i] < -1) sx[i] += COLS + 2;
    }
    schoolX = COLS * 0.15 + ((t * 3.2) % (COLS * 1.2));
    schoolY = ROWS * 0.42 + Math.sin(t * 0.4) * ROWS * 0.05;
  },

  render(grid, t) {
    drawWater(grid, t);
    drawFloor(grid, t);
    drawRocks(grid);
    drawWeeds(grid, t);
    drawFish(grid, t);
    drawSnow(grid, t);
  },
};

// water gradient, the surface line, and slanted god rays fading with depth
function drawWater(grid, t) {
  for (let y = 0; y < ROWS; y++) {
    const q = y / ROWS;
    const fade = 1 - smoothstep(0, 0.85, q); // rays die out with depth
    const wr = SHALLOW[0] + (DEEP[0] - SHALLOW[0]) * q;
    const wg = SHALLOW[1] + (DEEP[1] - SHALLOW[1]) * q;
    const wb = SHALLOW[2] + (DEEP[2] - SHALLOW[2]) * q;
    for (let x = 0; x < COLS; x++) {
      if (y >= floorY[x]) break;
      const ray = rayI[(x + Math.round(y * SLANT)) % rayI.length] * fade;
      const haze = 0.25 + ray;
      if (y < 2) {
        // the surface seen from below: a broken, rippling band of light
        const w = noise.n2(x * 0.18, t * 0.7 + y * 3);
        if (w < 0.35 + y * 0.15) continue;
        const s = (w - 0.3) * (y === 0 ? 1.4 : 0.8);
        grid.putZ(x, y, 0.95, w > 0.6 ? G.tilde : G.dash, SURFACE[0] * s + wr, SURFACE[1] * s + wg, SURFACE[2] * s + wb);
        continue;
      }
      const lum = ray * 0.9 + hash2(x, y, 7) * 0.08;
      if (lum < 0.06) {
        // empty water: a sparse dither so the gradient shows
        if (hash2(x, y, 3) < 0.06) grid.putZ(x, y, 1, G.dot, wr * 1.8, wg * 1.8, wb * 1.8);
        continue;
      }
      const g = rampGlyph(rampSoft, clamp(lum * 1.6));
      if (g === 0) continue;
      grid.putZ(x, y, 1, g, wr * haze * 2 + RAY[0] * ray * 0.7, wg * haze * 2 + RAY[1] * ray * 0.7, wb * haze * 2 + RAY[2] * ray * 0.7);
    }
  }
}

// sand with caustics: a moving net of light, brightest where the rays land
function drawFloor(grid, t) {
  for (let x = 0; x < COLS; x++) {
    const top = Math.ceil(floorY[x]);
    for (let y = top; y < ROWS; y++) {
      const d = (y - top) / (ROWS - top + 1); // 0 at the crest, 1 at the bottom of the screen
      const ray = rayI[(x + Math.round(y * SLANT)) % rayI.length];
      // the caustic net: two families of wavy lines crossing, warped by noise.
      // Bright where either family passes through zero.
      const u = x * ASPECT * 0.55;
      const warp = noise.n2(x * 0.08, y * 0.25 + t * 0.15) * 3;
      const w1 = Math.sin(u * 1.3 + 1.6 * Math.sin(y * 0.8 + t * 0.9) + warp);
      const w2 = Math.sin(y * 0.95 + 1.6 * Math.sin(u * 1.1 - t * 0.7) - warp);
      const l1 = 1 - Math.abs(w1);
      const l2 = 1 - Math.abs(w2);
      const web = Math.max(l1 * l1 * l1 * l1 * l1 * l1, l2 * l2 * l2 * l2 * l2 * l2);
      const c = web * (0.7 + ray * 1.8) * (1 - d * 0.5);
      const sand = 0.3 + hash2(x, y, 5) * 0.15 - d * 0.15;
      // sand is quiet texture; the caustic web gets the denser, brighter glyphs
      const g = c > 0.22 ? (c > 0.55 ? G.tilde : rampGlyph(rampSoft, 0.45 + c * 0.6)) : hash2(x, y, 6) < 0.5 ? G.dot : G.comma;
      const k = sand * 0.9;
      grid.putZ(x, y, 0.5, g, SAND[0] * k + CAUSTIC[0] * c * 0.9, SAND[1] * k + CAUSTIC[1] * c * 0.9, SAND[2] * k * 1.1 + CAUSTIC[2] * c * 0.9);
    }
  }
}

// rocks: rounded humps, lit on top from the surface, bluer when far
function drawRocks(grid) {
  for (const r of rocks) {
    const fog = r.z;
    for (let y = Math.floor(r.y - r.ry); y <= r.y + 1; y++) {
      const v = (r.y - y) / r.ry; // 1 at the top
      if (v > 1) continue;
      const half = r.rx * Math.sqrt(Math.max(0, 1 - Math.max(0, v) * Math.max(0, v)));
      for (let x = Math.floor(r.x - half); x <= r.x + half; x++) {
        const tex = noise.n2(x * 0.5, y * 0.7);
        const rim = v > 0.75 ? (v - 0.75) * 4 : 0; // light from the surface catches the top
        const k = (0.35 + tex * 0.3) * (1 - fog * 0.5);
        const g = rim > 0.5 ? G.under : rampGlyph(rampShort, 0.65 + tex * 0.35);
        grid.putZ(x, y, r.z, g, ROCK[0] * k * 1.6 + RAY[0] * rim * 0.35 * (1 - fog), ROCK[1] * k * 1.6 + RAY[1] * rim * 0.35 * (1 - fog), ROCK[2] * k * 1.6 + RAY[2] * rim * 0.35 * (1 - fog));
      }
    }
  }
}

// seaweed sways with the swell: the tip moves more than the root
function drawWeeds(grid, t) {
  for (const w of weeds) {
    const fog = w.z;
    const sway = Math.sin(t * 0.9 + w.ph) * 2 + (noise.n2(w.x * 0.1, t * 0.3) - 0.5) * 3;
    let px = w.x;
    for (let j = 0; j < w.h; j++) {
      const q = j / w.h;
      const x = w.x + sway * q * q * 2 + Math.sin(q * 6 + t * 1.3 + w.ph) * q * 0.8;
      const y = w.base - j;
      const dx = x - px;
      px = x;
      const g = dx > 0.25 ? G.fwd : dx < -0.25 ? G.back : j % 2 ? G.paren : G.lparen;
      const k = (0.5 + 0.5 * q) * (1 - fog * 0.6);
      grid.putZ(x, y, w.z, g, WEED[0] * k * 1.4 + DEEP[0] * fog, WEED[1] * k * 1.4 + DEEP[1] * fog, WEED[2] * k * 1.4 + DEEP[2] * fog);
    }
  }
}

// a loose school: each fish follows the group with its own little wobble
function drawFish(grid, t) {
  const z = 0.45;
  for (let i = 0; i < FISHES; i++) {
    const x = schoolX + fishX[i] + Math.sin(t * 1.1 + fishPh[i]) * 1.5;
    const y = schoolY + fishY[i] + Math.sin(t * 0.8 + fishPh[i] * 2) * 0.8;
    // light from above: fish higher up are brighter
    const k = 0.55 + 0.4 * (1 - y / ROWS);
    const tail = Math.sin(t * 6 + fishPh[i]) > 0 ? G.gt : G.lt;
    grid.putZ(x - 1, y, z, tail, FISH[0] * k * 0.7, FISH[1] * k * 0.7, FISH[2] * k * 0.7);
    grid.putZ(x, y, z, G.lt, FISH[0] * k, FISH[1] * k, FISH[2] * k);
    grid.putZ(x + 1, y, z, G.gt, FISH[0] * k, FISH[1] * k, FISH[2] * k);
  }
}

// marine snow at three depths; a few motes pulse with bioluminescence
function drawSnow(grid, t) {
  for (let i = 0; i < SNOWS; i++) {
    const z = sz[i];
    if (sglow[i]) {
      const p = 0.5 + 0.5 * Math.sin(t * 1.7 + i);
      const b = 0.4 + p * 0.9;
      grid.putZ(sx[i], sy[i], z * 0.9, p > 0.6 ? G.core : G.mid, GLOW[0] * b, GLOW[1] * b, GLOW[2] * b);
      continue;
    }
    const b = 0.15 + (1 - z) * 0.35;
    grid.putZ(sx[i], sy[i], z * 0.9, z < 0.3 ? G.mid : G.dot, SNOW[0] * b, SNOW[1] * b, SNOW[2] * b);
  }
}
