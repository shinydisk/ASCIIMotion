// scenes/koi-pond.js — phase 1 (2D)
// A koi pond seen from above at night. The water is a real ripple simulation: a height field
// stepped with the wave equation, pushed by each fish's head (a V-shaped wake), by drops that fall
// in and by the floating lanterns bobbing. Its slopes catch the moon and bend the lanterns' light;
// the koi glide underneath, their bodies following their heads, tails swaying, lily pads above them.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const DEEP = hex('#06202e');
const WATER = hex('#10506a');
const MOONLIT = hex('#b8d8ff');
const LANTERN = hex('#ffb040');
const PAD = hex('#2f7a3a');
const PAD_DARK = hex('#1a4424');
const LOTUS = hex('#ff8ab8');
const ROCK = hex('#4a4a52');
const MOSS = hex('#3a5a2a');
const WHITE = hex('#f2eee6');
const RED = hex('#e8452c');
const GOLD = hex('#ffb030');
const INK = hex('#20202a');

const STEP = 1 / 40; // the ripple simulation runs at a fixed rate: GIFs stay reproducible
const DAMP = 0.975;
const FISH = 5;
const SEG = 16; // body samples per fish
const LAG = 0.085; // seconds between two body samples
const DROP_EVERY = 1.3;
// each fish: base colour, patch colour, patch amount
const SKIN = [[WHITE, RED, 0.5], [GOLD, GOLD, 0], [WHITE, INK, 0.35], [WHITE, RED, 0.25], [RED, WHITE, 0.4]];

let rampWater, rampFish, rampPad;
let G;
let noise;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let SW = 0, SH = 0; // simulation grid: square cells
let A, B; // height now / height before
let acc = 0, simT = 0, lastDrop = -1, lastBob;
let FP; // per fish: path parameters
const SX = new Float32Array(FISH * (SEG + 4)), SY = new Float32Array(FISH * (SEG + 4));
let pads = [];
let lanterns = [];
let rockMask; // per cell: 0 water, else rock shade
let deepTex; // per cell: static depth tint of the pond bed
let rockN = 0, rockIdx, rockGl, rockR, rockG, rockB; // baked rim stones
let fishZ; // per cell: which fish is drawn there (for lily pad occlusion order we draw pads after)

export default {
  id: 'koi-pond',
  title: 'Koi Pond',
  phase: 1,
  options: { bg: [0.01, 0.03, 0.045], glow: 0.6, fontSize: 10, captureCols: 130, captureRows: 52 },

  // the pond: an empty ripple field, five fish paths, lily pads, lanterns and the rocks on the rim
  init({ grid, rand, noise: n }) {
    noise = n;
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampWater = compileRamp(grid, ' .-~=*');
    rampFish = compileRamp(grid, ' .:ooO@');
    rampPad = compileRamp(grid, ' .:;%#');
    G = { mid: grid.glyph('·'), dot: grid.glyph('.'), colon: grid.glyph(':'), fwd: grid.glyph('/'), back: grid.glyph('\\'), bar: grid.glyph('|'), dash: grid.glyph('-'), lb: grid.glyph('['), rb: grid.glyph(']'), at: grid.glyph('@'), hat: grid.glyph('^'), star: grid.glyph('*'), o: grid.glyph('o'), under: grid.glyph('_') };

    SW = COLS;
    SH = Math.round(ROWS / ASPECT);
    A = new Float32Array(SW * SH);
    B = new Float32Array(SW * SH);
    acc = 0;
    simT = 0;
    lastDrop = -1;

    // a fish swims a slow closed loop (two sines of different periods per axis)
    FP = new Float32Array(FISH * 8);
    for (let f = 0; f < FISH; f++) {
      const o = f * 8;
      FP[o] = 0.5 + (rand() - 0.5) * 0.15; // centre x (fraction of width)
      FP[o + 1] = 0.5 + (rand() - 0.5) * 0.2; // centre y
      FP[o + 2] = 0.26 + rand() * 0.1; // amplitude x
      FP[o + 3] = 0.24 + rand() * 0.1; // amplitude y
      FP[o + 4] = (0.24 + rand() * 0.1) * (rand() < 0.5 ? -1 : 1); // angular speed
      FP[o + 5] = rand() * TAU;
      FP[o + 6] = rand() * TAU;
      FP[o + 7] = 0.85 + rand() * 0.35; // body size
    }

    pads = [];
    const spots = [[0.2, 0.3], [0.78, 0.68], [0.62, 0.2], [0.3, 0.75], [0.88, 0.35], [0.1, 0.55], [0.5, 0.88]];
    for (let k = 0; k < spots.length; k++) {
      pads.push({ x: spots[k][0] * COLS, y: spots[k][1] * ROWS, r: ROWS * (0.06 + rand() * 0.05), notch: rand() * TAU, flower: k === 0 || k === 1 });
    }
    lanterns = [];
    for (let k = 0; k < 3; k++) lanterns.push({ x: 0, y: 0, cx: COLS * (0.25 + k * 0.25), cy: ROWS * (0.35 + (k % 2) * 0.3), ph: rand() * TAU });
    lastBob = new Int32Array(3).fill(-1);

    rockMask = new Float32Array(COLS * ROWS);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        // rocks heaped on the pond's rim: thicker in the corners
        const ex = Math.min(x, COLS - 1 - x) * ASPECT, ey = Math.min(y, ROWS - 1 - y);
        const e = Math.min(ex, ey);
        const corner = Math.exp(-(ex * ex + ey * ey) / (ROWS * ROWS * 0.06)); // only where both edges are near
        const rim = 0.8 + corner * ROWS * 0.16 + (noise.fbm2(x * 0.12, y * 0.2, 3) - 0.5) * 2.5;
        if (e < rim) rockMask[y * COLS + x] = 0.3 + noise.fbm2(x * 0.3, y * 0.5 + 5, 3) * 0.7;
      }
    }
    fishZ = new Uint8Array(COLS * ROWS);
    deepTex = new Float32Array(COLS * ROWS);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) deepTex[y * COLS + x] = 0.25 + 0.1 * noise.n2(x * 0.05, y * 0.08);
    // the stones never move: bake their glyphs and colours, lit where water lies up-left
    rockIdx = new Int32Array(COLS * ROWS);
    rockGl = new Uint16Array(COLS * ROWS);
    rockR = new Float32Array(COLS * ROWS);
    rockG = new Float32Array(COLS * ROWS);
    rockB = new Float32Array(COLS * ROWS);
    rockN = 0;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const r = rockMask[y * COLS + x];
        if (r <= 0) continue;
        const up = y > 0 && x > 0 ? rockMask[(y - 1) * COLS + x - 1] : 1;
        const lit = up <= 0 ? 0.8 : r * 0.5;
        if (up > 0 && r < 0.5) continue; // dark cracks between the stones
        const c = r > 0.78 ? MOSS : ROCK;
        const k = rockN++;
        rockIdx[k] = y * COLS + x;
        rockGl[k] = rampGlyph(rampPad, clamp(0.3 + lit * 0.6));
        rockR[k] = c[0] * (0.35 + lit);
        rockG[k] = c[1] * (0.35 + lit);
        rockB[k] = c[2] * (0.4 + lit);
      }
    }
  },

  // step the ripple field at a fixed rate: fish wakes, drops and lanterns push the water
  update(t, dt) {
    acc += Math.min(dt, 0.1);
    while (acc >= STEP) {
      acc -= STEP;
      simT += STEP;
      // each fish's head pushes the surface down a little: a V wake trails behind it
      for (let f = 0; f < FISH; f++) {
        fishAt(f, simT);
        poke(px, py, -0.3, 1);
      }
      // a drop (a petal, an insect) falls in now and then
      const k = Math.floor(simT / DROP_EVERY);
      if (k !== lastDrop) {
        lastDrop = k;
        poke(COLS * (0.15 + hash2(k, 1, 3) * 0.7), ROWS * (0.15 + hash2(k, 2, 3) * 0.7), 3, 2);
      }
      for (let j = 0; j < 3; j++) {
        const L = lanterns[j];
        lanternAt(L, simT);
        const b = Math.floor((simT + L.ph) / 1.9);
        if (b !== lastBob[j]) {
          lastBob[j] = b;
          poke(L.x, L.y + 1, 1.2, 1);
        }
      }
      // the wave equation on square cells, slowly losing energy
      for (let y = 1; y < SH - 1; y++) {
        for (let x = 1; x < SW - 1; x++) {
          const i = y * SW + x;
          B[i] = ((A[i - 1] + A[i + 1] + A[i - SW] + A[i + SW]) * 0.5 - B[i]) * DAMP;
        }
      }
      const tmp = A;
      A = B;
      B = tmp;
    }
  },

  // water shaded from its slopes → koi under the surface → light on top → pads → lanterns → rocks
  render(grid, t) {
    for (let j = 0; j < 3; j++) lanternAt(lanterns[j], t);

    // ---- the water: deep where flat, moonlit where its slopes face the moon, warm near lanterns ----
    for (let y = 0; y < ROWS; y++) {
      const sy = Math.min(SH - 2, Math.max(1, Math.round(y / ASPECT)));
      for (let x = 0; x < COLS; x++) {
        const ci = y * COLS + x;
        fishZ[ci] = 0;
        if (rockMask[ci] > 0) continue;
        const sx = Math.min(SW - 2, Math.max(1, x));
        const i = sy * SW + sx;
        const gx = A[i + 1] - A[i - 1], gy = A[i + SW] - A[i - SW];
        const spec = clamp((-gx * 0.6 - gy * 0.8) * 0.6); // slopes tilted toward the moon (upper left)
        let warm = 0;
        for (let j = 0; j < 3; j++) {
          // the lantern's light pool, bent by the slopes underneath
          const L = lanterns[j];
          const dy = y + gy * 3 - L.y;
          if (dy > 12 || dy < -12) continue;
          const dx = (x + gx * 3 - L.x) * ASPECT;
          if (dx > 12 || dx < -12) continue;
          warm += Math.exp(-(dx * dx + dy * dy) / 30);
        }
        const deep = deepTex[ci];
        const lum = deep * 0.4 + spec * 0.8 + warm * 0.5;
        if (lum < 0.16) continue;
        // the glyph follows the wave crest (perpendicular to the slope), so rings read as rings
        const slope = Math.abs(gx) + Math.abs(gy);
        let gl;
        if (slope < 0.12) {
          if (lum < 0.3 && hash2(x, y, 6) < 0.75) continue; // calm water: sparse dots
          gl = lum > 0.5 ? G.colon : lum > 0.3 ? G.mid : G.dot;
        } else {
          const ax = Math.abs(gx), ay = Math.abs(gy);
          gl = ay > ax * 2.2 ? G.dash : ax > ay * 2.2 ? G.bar : gx * gy > 0 ? G.fwd : G.back;
          if (lum > 0.75) gl = G.star;
        }
        grid.put(x, y, gl,
          DEEP[0] + WATER[0] * deep + MOONLIT[0] * spec * 0.7 + LANTERN[0] * warm * 0.5,
          DEEP[1] + WATER[1] * deep + MOONLIT[1] * spec * 0.7 + LANTERN[1] * warm * 0.38,
          DEEP[2] + WATER[2] * deep + MOONLIT[2] * spec * 0.75 + LANTERN[2] * warm * 0.18);
      }
    }

    // ---- the koi: a body of discs along the head's recent path, swaying more toward the tail ----
    for (let f = 0; f < FISH; f++) drawFish(grid, f, t);

    // ---- lily pads: round leaves with a notch and veins, two of them with a lotus ----
    for (const p of pads) {
      const ry = p.r, rx = p.r / ASPECT;
      for (let y = Math.floor(p.y - ry); y <= p.y + ry; y++) {
        for (let x = Math.floor(p.x - rx); x <= p.x + rx; x++) {
          if (x < 0 || y < 0 || x >= COLS || y >= ROWS || rockMask[y * COLS + x] > 0) continue;
          const dx = (x - p.x) * ASPECT, dy = y - p.y;
          const d = Math.sqrt(dx * dx + dy * dy) / p.r;
          if (d > 1) continue;
          const a = Math.atan2(dy, dx);
          let da = a - p.notch;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          if (Math.abs(da) < 0.28 && d > 0.15) continue; // the notch
          const vein = Math.abs(Math.sin(a * 5)) < 0.18 && d > 0.2;
          const lit = 0.45 + 0.35 * (1 - d) + (dx < 0 && dy < 0 ? 0.15 : 0);
          const c = d > 0.85 ? PAD_DARK : PAD;
          grid.put(x, y, vein ? G.colon : d > 0.85 ? G.o : rampGlyph(rampPad, clamp(0.4 + lit * 0.5)), c[0] * lit * 1.3, c[1] * lit * 1.3, c[2] * lit * 1.3);
        }
      }
      if (p.flower) {
        const fx = Math.round(p.x + (p.r * 0.2) / ASPECT), fy = Math.round(p.y - p.r * 0.2);
        grid.put(fx - 1, fy, G.star, LOTUS[0] * 0.8, LOTUS[1] * 0.8, LOTUS[2] * 0.8);
        grid.put(fx + 1, fy, G.star, LOTUS[0] * 0.8, LOTUS[1] * 0.8, LOTUS[2] * 0.8);
        grid.put(fx, fy - 1, G.hat, LOTUS[0], LOTUS[1], LOTUS[2]);
        grid.put(fx, fy, G.at, 1, 0.85, 0.5);
        grid.put(fx, fy + 1, G.under, LOTUS[0] * 0.6, LOTUS[1] * 0.6, LOTUS[2] * 0.6);
      }
    }

    // ---- lanterns: little paper boxes with a candle, bobbing as they drift ----
    for (let j = 0; j < 3; j++) {
      const L = lanterns[j];
      const x = Math.round(L.x), y = Math.round(L.y);
      const fl = 0.85 + 0.15 * Math.sin(t * 9 + L.ph) * Math.sin(t * 4.3 + L.ph);
      grid.put(x - 1, y - 1, G.fwd, LANTERN[0] * 0.6, LANTERN[1] * 0.45, LANTERN[2] * 0.3);
      grid.put(x, y - 1, G.hat, LANTERN[0] * 0.7, LANTERN[1] * 0.5, LANTERN[2] * 0.3);
      grid.put(x + 1, y - 1, G.back, LANTERN[0] * 0.6, LANTERN[1] * 0.45, LANTERN[2] * 0.3);
      grid.put(x - 1, y, G.lb, LANTERN[0] * 0.8 * fl, LANTERN[1] * 0.6 * fl, LANTERN[2] * 0.35 * fl);
      grid.put(x, y, G.at, 1.2 * fl, 0.95 * fl, 0.55 * fl);
      grid.put(x + 1, y, G.rb, LANTERN[0] * 0.8 * fl, LANTERN[1] * 0.6 * fl, LANTERN[2] * 0.35 * fl);
    }

    // ---- rocks on the rim: grey stone with moss (baked in init) ----
    for (let k = 0; k < rockN; k++) {
      const i = rockIdx[k];
      grid.put(i % COLS, (i / COLS) | 0, rockGl[k], rockR[k], rockG[k], rockB[k]);
    }
  },
};

let px = 0, py = 0; // fishAt() writes here: no allocation

// where fish f's head is at time t: a slow closed loop
function fishAt(f, t) {
  const o = f * 8;
  const w = FP[o + 4];
  const a = t * w + FP[o + 5];
  px = COLS * (FP[o] + FP[o + 2] * Math.sin(a) + 0.06 * Math.sin(a * 2.3 + FP[o + 6]));
  py = ROWS * (FP[o + 1] + FP[o + 3] * Math.sin(a * 1.5 + FP[o + 6]));
}

// a lantern drifts on a small slow circle around its spot
function lanternAt(L, t) {
  L.x = L.cx + Math.sin(t * 0.13 + L.ph) * COLS * 0.06;
  L.y = L.cy + Math.cos(t * 0.11 + L.ph * 1.3) * ROWS * 0.05;
}

// push the water at a cell position: a small bump (or dip) of the given strength and radius
function poke(cx, cy, amount, rad) {
  const sx = Math.round(cx), sy = Math.round(cy / ASPECT);
  for (let y = sy - rad; y <= sy + rad; y++) {
    for (let x = sx - rad; x <= sx + rad; x++) {
      if (x < 1 || y < 1 || x >= SW - 1 || y >= SH - 1) continue;
      const d2 = (x - sx) * (x - sx) + (y - sy) * (y - sy);
      if (d2 <= rad * rad) A[y * SW + x] += amount * (1 - d2 / (rad * rad + 1));
    }
  }
}

// one koi: sample the head's past positions, sway them sideways, fill a disc at each, add fins and tail
function drawFish(grid, f, t) {
  const o = f * (SEG + 4);
  const size = FP[f * 8 + 7] * ROWS * 0.03;
  for (let j = 0; j < SEG; j++) {
    fishAt(f, t - j * LAG);
    SX[o + j] = px;
    SY[o + j] = py;
  }
  const skin = SKIN[f];
  // the fish is seen through the water: its image shifts with the slope above its middle
  fishAt(f, t - LAG * 4);
  const si = Math.min(SH - 2, Math.max(1, Math.round(py / ASPECT))) * SW + Math.min(SW - 2, Math.max(1, Math.round(px)));
  const shiftX = (A[si + 1] - A[si - 1]) * 1.5, shiftY = (A[si + SW] - A[si - SW]) * 1.5;
  for (let j = 0; j < SEG; j++) {
    const a = Math.max(0, j - 1), b = Math.min(SEG - 1, j + 1);
    let dx = SX[o + a] - SX[o + b], dy = SY[o + a] - SY[o + b];
    dx *= ASPECT;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = -dy / len, ny = dx / len; // across the body
    const q = j / (SEG - 1);
    const sway = Math.sin(t * 5.5 - j * 0.55) * size * 0.9 * q * q;
    const cx = SX[o + j] + (nx * sway) / ASPECT + shiftX, cy = SY[o + j] + ny * sway + shiftY;
    // fattest a third of the way back, tapering to the tail
    const r = size * (q < 0.25 ? 0.75 + q : Math.max(0.22, 1.05 - (q - 0.25) * 1.15));
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r / ASPECT); x <= cx + r / ASPECT; x++) {
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
        const ex = (x - cx) * ASPECT, ey = y - cy;
        const d = Math.sqrt(ex * ex + ey * ey) / r;
        if (d > 1) continue;
        const ci = y * COLS + x;
        if (rockMask[ci] > 0 || (fishZ[ci] === f + 1 && d > 0.5)) continue;
        fishZ[ci] = f + 1;
        // patches: blotches of the second colour along the back
        const patch = skin[2] > 0 && noise.n2(j * 0.45 + f * 7, (ex * nx + ey * ny) * 0.4 + f) < skin[2] ? 1 : 0;
        const c = patch ? skin[1] : skin[0];
        const lum = (0.55 + 0.45 * (1 - d)) * 0.8; // the water dims and tints it
        grid.put(x, y, rampGlyph(rampFish, clamp(0.4 + lum * 0.6)), c[0] * lum * 0.85 + WATER[0] * 0.15, c[1] * lum * 0.85 + WATER[1] * 0.15, c[2] * lum * 0.85 + WATER[2] * 0.2);
      }
    }
    // pectoral fins: two pale fans just behind the head
    if (j === 3) {
      for (let s = -1; s <= 1; s += 2) {
        const fx = cx + (s * nx * (r + 1.2)) / ASPECT, fy = cy + s * ny * (r + 0.8);
        grid.put(fx, fy, G.colon, skin[0][0] * 0.4, skin[0][1] * 0.4, skin[0][2] * 0.45);
      }
    }
    // the tail: a translucent fan that flaps
    if (j === SEG - 1) {
      for (let k = 1; k <= 3; k++) {
        const bx = cx - ((dx / len) * k * 0.6) / ASPECT, by = cy - (dy / len) * k * 0.6; // behind the last sample
        for (let s = -1; s <= 1; s += 2) {
          const spread = k * 0.7 + Math.sin(t * 5.5) * 0.3;
          grid.put(bx + (s * nx * spread) / ASPECT, by + s * ny * spread, s * (nx + ny) > 0 ? G.back : G.fwd, skin[0][0] * 0.35, skin[0][1] * 0.35, skin[0][2] * 0.4);
        }
      }
    }
  }
}
