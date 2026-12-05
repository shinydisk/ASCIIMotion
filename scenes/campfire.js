// scenes/campfire.js — phase 1 (2D)
// A campfire in a clearing at night: a heat-buffer fire on crossed logs inside a
// ring of stones, embers rising on noise, smoke drifting up, and a flickering
// pool of warm light on the ground. A dark treeline and stars close the scene.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const STAR = hex('#c8d4ff');
const TREE = hex('#0d1a2c');
const GROUND = hex('#1b2233');
const FIRELIGHT = hex('#ff9a3c');
const BARK = hex('#5a3a22');
const STONE = hex('#6c6a72');
const SMOKE = hex('#7d8496');

// heat → colour: black, deep red, orange, yellow, warm white
const HEAT_STOPS = [
  [0.0, hex('#000000')],
  [0.18, hex('#5a0d02')],
  [0.4, hex('#c4321a')],
  [0.62, hex('#ff7a1a')],
  [0.82, hex('#ffc04a')],
  [1.0, hex('#fff2c0')],
];
const LUT_N = 64;
const HEAT_R = new Float32Array(LUT_N);
const HEAT_G = new Float32Array(LUT_N);
const HEAT_B = new Float32Array(LUT_N);

const SIM_DT = 1 / 60; // the fire simulates at a fixed rate, whatever the display does
const EMBERS = 140;

let noise, rand;
let rampShort, rampSoft, rampLeaf;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let horizon, fx, fy; // horizon row, fire centre column, fire base row
let FW = 0, FH = 0; // heat buffer size (cells)
let heat, heatNext;
let simAcc = 0, simT = 0;
let flicker = 1;
let stars = [];
let treeTop; // per column: first row of the treeline
let groundTex, groundLight; // per ground cell: texture amount and firelight falloff
let stones = [];
// embers live in flat typed arrays: no allocation while the fire burns
const ex = new Float32Array(EMBERS);
const ey = new Float32Array(EMBERS);
const ev = new Float32Array(EMBERS);
const eLife = new Float32Array(EMBERS);
const eMax = new Float32Array(EMBERS);
const eSeed = new Float32Array(EMBERS);
let emberAcc = 0, emberNext = 0;

export default {
  id: 'campfire',
  title: 'Campfire',
  phase: 1,
  options: { bg: [0.008, 0.01, 0.022], glow: 0.8, fontSize: 10, captureCols: 130, captureRows: 52 },

  init({ grid, rand: r, noise: n }) {
    noise = n;
    rand = r;
    rampShort = compileRamp(grid, RAMPS.short);
    rampSoft = compileRamp(grid, RAMPS.soft);
    rampLeaf = compileRamp(grid, RAMPS.leaf);
    G = {
      dot: grid.glyph('.'), mid: grid.glyph('·'), star: grid.glyph('*'), plus: grid.glyph('+'),
      caret: grid.glyph('^'), eq: grid.glyph('='), hash: grid.glyph('#'), dash: grid.glyph('-'),
      o: grid.glyph('o'), O: grid.glyph('O'), at: grid.glyph('@'), lp: grid.glyph('('), rp: grid.glyph(')'),
      tick: grid.glyph("'"), comma: grid.glyph(','), back: grid.glyph('`'), quote: grid.glyph('"'),
    };
    buildHeatLut();

    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    horizon = Math.round(ROWS * 0.56);
    fx = COLS * 0.5;
    fy = Math.round(ROWS * 0.8);
    FH = Math.round(ROWS * 0.46);
    FW = Math.round((ROWS * 0.34) / ASPECT);
    heat = new Float32Array(FW * (FH + 2));
    heatNext = new Float32Array(FW * (FH + 2));
    simAcc = 0;
    simT = 0;

    // stars only in the sky band, the treeline hides the rest
    stars = [];
    const count = Math.round(COLS * horizon * 0.01);
    for (let i = 0; i < count; i++) {
      stars.push({ x: (rand() * COLS) | 0, y: (rand() * horizon * 0.8) | 0, ph: rand() * TAU, sp: 0.5 + rand() * 1.5 });
    }

    // a jagged line of pines: smooth hills plus a spike per tree
    treeTop = new Float32Array(COLS);
    for (let x = 0; x < COLS; x++) {
      const base = horizon - 2 - noise.fbm2(x * 0.03, 5.3, 3) * ROWS * 0.12;
      const k = x % 5;
      const spike = (2 - Math.abs(k - 2)) * (1.2 + hash2((x / 5) | 0, 3) * 1.6);
      treeTop[x] = base - spike;
    }

    // ground: a sparse texture, and how much firelight reaches each cell (perspective-flattened)
    const gh = ROWS - horizon;
    groundTex = new Float32Array(COLS * gh);
    groundLight = new Float32Array(COLS * gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        const yy = horizon + y;
        const near = (yy - horizon) / gh; // 0 at horizon, 1 at the bottom
        groundTex[i] = clamp((noise.fbm2(x * 0.08 / (0.3 + near), yy * 0.35, 3) - 0.4) * 2.2 + (hash2(x, yy, 9) - 0.5) * 0.6);
        const dx = (x - fx) * ASPECT;
        const dy = (yy - fy) * 2.6;
        const d = Math.hypot(dx, dy) / (ROWS * 0.55);
        groundLight[i] = Math.exp(-d * d * 4.5);
      }
    }

    // a ring of stones around the fire base, a flat ellipse
    stones = [];
    const ns = 14;
    const rx = (FW * 0.55 * ASPECT + 1.2) / ASPECT;
    const ry = 1.8;
    for (let i = 0; i < ns; i++) {
      const a = (i / ns) * TAU + 0.15;
      stones.push({ x: fx + Math.cos(a) * rx, y: fy + 0.5 + Math.sin(a) * ry, front: Math.sin(a) > 0, size: 0.7 + rand() * 0.6 });
    }

    eLife.fill(0);
    emberAcc = 0;
    emberNext = 0;
  },

  // the fire and its embers advance in fixed steps; the flicker follows the noise
  update(t, dt) {
    simAcc += dt;
    let steps = 0;
    while (simAcc >= SIM_DT && steps < 4) {
      stepFire();
      simAcc -= SIM_DT;
      simT += SIM_DT;
      steps++;
    }
    if (steps === 4) simAcc = 0;
    flicker = 0.78 + 0.3 * noise.n1(t * 5.5) + 0.07 * Math.sin(t * 17.3) + 0.05 * Math.sin(t * 29.1);
    updateEmbers(t, dt);
  },

  render(grid, t) {
    drawSky(grid, t);
    drawTrees(grid);
    drawGround(grid);
    drawSmoke(grid, t);
    drawStones(grid, false);
    drawLogs(grid);
    drawFire(grid);
    drawStones(grid, true);
    drawEmbers(grid);
  },
};

// precompute the heat → colour gradient once
function buildHeatLut() {
  for (let i = 0; i < LUT_N; i++) {
    const h = i / (LUT_N - 1);
    let k = 1;
    while (k < HEAT_STOPS.length - 1 && HEAT_STOPS[k][0] < h) k++;
    const [h0, c0] = HEAT_STOPS[k - 1];
    const [h1, c1] = HEAT_STOPS[k];
    const q = clamp((h - h0) / (h1 - h0));
    HEAT_R[i] = c0[0] + (c1[0] - c0[0]) * q;
    HEAT_G[i] = c0[1] + (c1[1] - c0[1]) * q;
    HEAT_B[i] = c0[2] + (c1[2] - c0[2]) * q;
  }
}

// classic fire: feed heat at the bottom, each cell averages the cells below it and cools
function stepFire() {
  const W = FW;
  const H = FH;
  // two source rows, hottest in the middle, pulsing on noise
  for (let j = H; j < H + 2; j++) {
    for (let x = 0; x < W; x++) {
      const u = (x - (W - 1) / 2) / (W * 0.36);
      const profile = Math.exp(-u * u * 0.8);
      const pulse = 0.35 + 0.6 * noise.n2(x * 0.35, simT * 2.2 + j) + 0.45 * rand();
      heat[j * W + x] = clamp(profile * pulse * 1.3, 0, 1.3);
    }
  }
  const scroll = simT * 9;
  const baseCool = 1.55 / H;
  for (let y = 0; y < H; y++) {
    const below = (y + 1) * W;
    const below2 = (y + 2) * W;
    for (let x = 0; x < W; x++) {
      const xl = x > 0 ? x - 1 : x;
      const xr = x < W - 1 ? x + 1 : x;
      const avg = (heat[below + xl] + heat[below + x] + heat[below + xr] + heat[below2 + x]) * 0.25;
      // the cooling map scrolls upward: tongues of flame break off where it is strong
      // and the sides cool faster, so the fire tapers into a flame shape
      const n = noise.n2(x * 0.45, (y + scroll) * 0.3);
      const u = (x - (W - 1) / 2) / (W / 2);
      const cool = baseCool * (0.35 + 2.6 * n * n + 2.0 * u * u * u * u);
      const v = avg - cool;
      heatNext[y * W + x] = v > 0 ? v : 0;
    }
  }
  for (let i = 0; i < H * W; i++) heat[i] = heatNext[i];
}

// spawn embers from the flames, let them rise, drift and cool
function updateEmbers(t, dt) {
  emberAcc += dt;
  while (emberAcc >= emberNext) {
    emberAcc -= emberNext;
    emberNext = 0.02 + rand() * 0.07;
    for (let i = 0; i < EMBERS; i++) {
      if (eLife[i] > 0) continue;
      ex[i] = fx + (rand() - 0.5) * FW * 0.5;
      ey[i] = fy - FH * (0.25 + rand() * 0.35);
      ev[i] = 5 + rand() * 9;
      eMax[i] = 1.2 + rand() * 2.4;
      eLife[i] = eMax[i];
      eSeed[i] = rand() * 50;
      break;
    }
  }
  for (let i = 0; i < EMBERS; i++) {
    if (eLife[i] <= 0) continue;
    eLife[i] -= dt;
    const a = (noise.n3(ex[i] * 0.06, ey[i] * 0.08, t * 0.6 + eSeed[i]) - 0.5) * 2.2;
    ex[i] += a * 6 * dt;
    ey[i] -= ev[i] * dt;
    ev[i] *= 1 - 0.35 * dt;
  }
}

// faint stars twinkling above the trees
function drawSky(grid, t) {
  for (const s of stars) {
    if (s.y >= treeTop[s.x] - 1) continue;
    const lum = 0.12 + 0.3 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
    grid.put(s.x, s.y, lum > 0.32 ? G.plus : G.dot, STAR[0] * lum, STAR[1] * lum, STAR[2] * lum);
  }
}

// the treeline is a dark mass; columns near the fire catch a little warm light
function drawTrees(grid) {
  for (let x = 0; x < COLS; x++) {
    const top = Math.ceil(treeTop[x]);
    const u = ((x - fx) * ASPECT) / (ROWS * 0.6);
    const warm = Math.exp(-u * u) * 0.22 * flicker;
    for (let y = top; y < horizon; y++) {
      const lum = 0.2 + 0.2 * noise.n2(x * 0.4, y * 0.5);
      const g = y === top ? G.caret : rampGlyph(rampLeaf, 0.55 + lum * 0.45);
      const w = warm * (0.3 + (y - top) / (horizon - top + 1));
      grid.put(x, y, g, TREE[0] * lum + FIRELIGHT[0] * w * 0.3, TREE[1] * lum + FIRELIGHT[1] * w * 0.22, TREE[2] * lum + FIRELIGHT[2] * w * 0.12);
    }
  }
}

// the ground is only visible where the firelight reveals its texture
function drawGround(grid) {
  const gh = ROWS - horizon;
  for (let y = 0; y < gh; y++) {
    const yy = horizon + y;
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x;
      const light = groundLight[i] * flicker;
      const amb = 0.06;
      const lum = groundTex[i] * (amb + light * 1.25);
      if (lum < 0.03) continue;
      const g = rampGlyph(rampSoft, clamp(lum * 1.6));
      if (g === 0) continue;
      const k = groundTex[i];
      grid.put(x, yy, g, GROUND[0] * k * amb * 3 + FIRELIGHT[0] * lum, GROUND[1] * k * amb * 3 + FIRELIGHT[1] * lum * 0.85, GROUND[2] * k * amb * 3 + FIRELIGHT[2] * lum * 0.6);
    }
  }
}

// a soft column of smoke widening as it rises, lit from below by the fire
function drawSmoke(grid, t) {
  const top = Math.max(0, fy - FH - ROWS * 0.45);
  const y0 = fy - FH * 0.6;
  for (let y = Math.floor(top); y < y0; y++) {
    const q = (y0 - y) / (y0 - top); // 0 just above the flames, 1 at the top
    const half = (FW * 0.25 + q * FW * 0.6);
    const cx = fx + (noise.n1(y * 0.05 + t * 0.3) - 0.5) * FW * 0.6 * q;
    for (let x = Math.floor(cx - half); x <= cx + half; x++) {
      const u = (x - cx) / half;
      const n = noise.fbm2(x * 0.12, y * 0.16 + t * 0.9, 3);
      const edge = 1 - u * u;
      const lum = (n - 0.45) * edge * edge * (1 - q) * 0.8;
      if (lum < 0.03) continue;
      const g = rampGlyph(rampSoft, lum * 2.5);
      if (g === 0) continue;
      const warm = (1 - q) * (1 - q) * 0.5 * flicker;
      // additive: smoke veils the trees instead of erasing them
      grid.add(x, y, g, (SMOKE[0] + FIRELIGHT[0] * warm) * lum, (SMOKE[1] + FIRELIGHT[1] * warm * 0.7) * lum, (SMOKE[2] + FIRELIGHT[2] * warm * 0.4) * lum);
    }
  }
}

// stones of the ring; their tops face the fire and glow warm
function drawStones(grid, front) {
  for (const s of stones) {
    if (s.front !== front) continue;
    const near = front ? 1 : 0.7;
    const lit = (0.55 + 0.45 * flicker) * near;
    const y = Math.round(s.y);
    const x = Math.round(s.x);
    const w = s.size > 1 ? 1 : 0;
    // a rounded body, its top edge lit warm by the fire
    grid.put(x - w - 1, y, G.lp, STONE[0] * 0.3, STONE[1] * 0.3, STONE[2] * 0.35);
    for (let k = -w; k <= w; k++) grid.put(x + k, y, G.O, STONE[0] * 0.4 + FIRELIGHT[0] * 0.35 * lit, STONE[1] * 0.4 + FIRELIGHT[1] * 0.22 * lit, STONE[2] * 0.4 + FIRELIGHT[2] * 0.08 * lit);
    grid.put(x + w + 1, y, G.rp, STONE[0] * 0.3, STONE[1] * 0.3, STONE[2] * 0.35);
  }
}

// two crossed logs: bark below, a glowing top edge where the flames lick them
function drawLogs(grid) {
  const half = FW * 0.62;
  for (let side = -1; side <= 1; side += 2) {
    for (let k = -half; k <= half; k++) {
      const x = Math.round(fx + k);
      const q = k / half; // -1 .. 1 along the log
      const y = Math.round(fy - 1 + side * q * 1.6);
      const glow = (1 - Math.abs(q)) * flicker;
      grid.put(x, y, G.hash, BARK[0] * 0.9 + FIRELIGHT[0] * glow * 0.6, BARK[1] * 0.9 + FIRELIGHT[1] * glow * 0.35, BARK[2] * 0.9 + FIRELIGHT[2] * glow * 0.1);
      grid.put(x, y + 1, G.eq, BARK[0] * 0.5, BARK[1] * 0.5, BARK[2] * 0.5);
    }
  }
  // embers glowing between the logs
  for (let k = -FW * 0.25; k <= FW * 0.25; k++) {
    const q = 1 - Math.abs(k) / (FW * 0.25);
    const h = 0.35 + 0.5 * q * flicker;
    const i = Math.round(h * (LUT_N - 1));
    grid.put(fx + k, fy, G.o, HEAT_R[i] * 1.2, HEAT_G[i] * 1.1, HEAT_B[i]);
  }
}

// heat buffer → glyphs: brightness picks the character, heat picks the colour
function drawFire(grid) {
  const x0 = Math.round(fx - FW / 2);
  const y0 = fy - FH;
  for (let y = 0; y < FH; y++) {
    for (let x = 0; x < FW; x++) {
      const h = heat[y * FW + x];
      if (h < 0.06) continue;
      const hc = h > 1 ? 1 : h;
      const i = (hc * (LUT_N - 1)) | 0;
      grid.put(x0 + x, y0 + y, rampGlyph(rampShort, hc * 1.1), HEAT_R[i] * 1.15, HEAT_G[i] * 1.1, HEAT_B[i]);
    }
  }
}

// embers: bright sparks that cool from yellow to red as they rise
function drawEmbers(grid) {
  for (let i = 0; i < EMBERS; i++) {
    if (eLife[i] <= 0) continue;
    const q = eLife[i] / eMax[i];
    const h = 0.3 + 0.65 * q;
    const k = (h * (LUT_N - 1)) | 0;
    const b = 0.6 + 0.8 * q;
    grid.put(ex[i], ey[i], q > 0.88 ? G.star : q > 0.4 ? G.mid : G.dot, HEAT_R[k] * b, HEAT_G[k] * b, HEAT_B[k] * b);
  }
}
