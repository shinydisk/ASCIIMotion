// scenes/treehouse.js — phase 2 (2.5D)
// A cherry tree in bloom at night. The canopy is a union of noisy blobs lit from
// above by the full moon: pale pink on top, deep red underneath where it thins out
// and shows the branches. A wooden cabin sits in the fork with a warm, flickering
// window, a ladder down to the ground and a string of lights. Petals fall and
// settle on a disc of petals; a few fireflies drift around the trunk.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, hang, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const MOON = hex('#f2f0ff');
const HALO = hex('#9a8fc0');
const STAR = hex('#d8d0ff');
const PINK_LIT = hex('#ffe6ef'); // blossoms in full moonlight
const PINK = hex('#e27d9e');
const PINK_DARK = hex('#6a1430'); // the shaded underside
const BARK = hex('#6a5654');
const WOOD = hex('#7a5233');
const WINDOW = hex('#ffb347');
const BULB = hex('#ffd28a');
const FLY = hex('#e6ff8a');

const CANOPY_RAMP = ' .-+=oa&%8$@'; // sparse dashes in the shade, dense $@ in the light
const TRUNK_GLYPHS = 'tfIlH|il1';
const PETALS = 170;
const FLIES = 10;

// canopy blobs: x, y as fractions of the screen, r in rows
const BLOBS = [
  [0.6, 0.15, 0.1], [0.5, 0.19, 0.09], [0.7, 0.2, 0.09], [0.43, 0.29, 0.1], [0.58, 0.28, 0.13],
  [0.73, 0.3, 0.11], [0.3, 0.37, 0.09], [0.22, 0.43, 0.08], [0.4, 0.41, 0.11], [0.57, 0.41, 0.12],
  [0.72, 0.43, 0.11], [0.8, 0.45, 0.07], [0.33, 0.47, 0.07], [0.66, 0.5, 0.08], [0.48, 0.48, 0.08],
];
// trunk and branches: capsules from (x0, y0, half-width) to (x1, y1, half-width), fractions / cells
const LIMBS = [
  [0.52, 0.95, 7.5, 0.52, 0.86, 4.2], // root flare
  [0.52, 0.88, 4.4, 0.53, 0.62, 3.0], // trunk
  [0.53, 0.63, 2.4, 0.38, 0.44, 0.9],
  [0.53, 0.63, 2.6, 0.67, 0.4, 1.0],
  [0.53, 0.63, 1.8, 0.55, 0.32, 0.6],
  [0.45, 0.53, 1.1, 0.26, 0.47, 0.5],
  [0.61, 0.51, 1.1, 0.8, 0.45, 0.5],
  [0.52, 0.7, 1.8, 0.24, 0.6, 0.7], // the branch the cabin rests on
];

let noise, rand;
let rampCanopy, rampSoft;
let G, TG;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let stars = [];
let moonX = 0, moonY = 0, moonR = 0;
// canopy, precomputed: one entry per covered cell
let cCount = 0;
let cIdx, cLum, cWarm, cTex;
// trunk, precomputed
let tCount = 0;
let tIdx, tGlyph, tLit, tWarm;
// ground disc of petals
let gCount = 0;
let gIdx, gDen, gWarm;
let groundY, groundCX, groundRX, groundRY;
// cabin
let cabX0, cabX1, cabTop, cabFloor, winX0, winX1, winY0, winY1;
let lightAx, lightAy, lightBx, lightBy;
let flicker = 1;
// petals
const px = new Float32Array(PETALS);
const py = new Float32Array(PETALS);
const pv = new Float32Array(PETALS);
const pPh = new Float32Array(PETALS);
const pLand = new Float32Array(PETALS); // > 0 while resting on the ground (seconds left)
const flyX = new Float32Array(FLIES);
const flyY = new Float32Array(FLIES);
const flyPh = new Float32Array(FLIES);
let drawGrid = null, bulbK = 0;

export default {
  id: 'treehouse',
  title: 'Treehouse',
  phase: 2,
  options: { bg: [0.012, 0.008, 0.02], glow: 0.7, fontSize: 10, captureCols: 130, captureRows: 52 },

  init({ grid, rand: r, noise: n }) {
    noise = n;
    rand = r;
    rampCanopy = compileRamp(grid, CANOPY_RAMP);
    rampSoft = compileRamp(grid, RAMPS.soft);
    TG = grid.glyphs(TRUNK_GLYPHS);
    G = {
      dot: grid.glyph('.'), mid: grid.glyph('·'), plus: grid.glyph('+'), dash: grid.glyph('-'), colon: grid.glyph(':'),
      o: grid.glyph('o'), a: grid.glyph('a'), amp: grid.glyph('&'), at: grid.glyph('@'), comma: grid.glyph(','), tick: grid.glyph('`'),
      fwd: grid.glyph('/'), back: grid.glyph('\\'), bar: grid.glyph('|'), eq: grid.glyph('='), hash: grid.glyph('#'), H: grid.glyph('H'),
      under: grid.glyph('_'), lp: grid.glyph('['), rp: grid.glyph(']'), block: grid.glyph('▓'), shade: grid.glyph('▒'),
      core: grid.glyph('●'), star: grid.glyph('*'),
    };
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;

    moonX = COLS * 0.13;
    moonY = ROWS * 0.15;
    moonR = ROWS * 0.075;
    stars = [];
    for (let i = 0, n2 = Math.round(COLS * ROWS * 0.006); i < n2; i++) stars.push({ x: (rand() * COLS) | 0, y: (rand() * ROWS * 0.7) | 0, ph: rand() * TAU, sp: 0.4 + rand() * 1.2 });

    // the cabin sits on the left branch, just under the blossoms
    const cw = Math.round(ROWS * 0.2 / ASPECT);
    cabX0 = Math.round(COLS * 0.33 - cw / 2);
    cabX1 = cabX0 + cw;
    cabFloor = Math.round(ROWS * 0.6);
    cabTop = cabFloor - Math.round(ROWS * 0.09);
    winX0 = cabX0 + Math.round(cw * 0.5);
    winX1 = winX0 + Math.max(3, Math.round(cw * 0.3));
    winY0 = cabTop + 2;
    winY1 = winY0 + Math.max(1, Math.round(ROWS * 0.03));
    const wx = (winX0 + winX1) / 2;
    const wy = (winY0 + winY1) / 2;
    lightAx = cabX1 + 1;
    lightAy = cabTop - 1;
    lightBx = COLS * 0.72;
    lightBy = ROWS * 0.5;

    // warm light of the window on something at (x, y)
    const warmAt = (x, y) => {
      const d = Math.hypot((x - wx) * ASPECT, y - wy) / (ROWS * 0.22);
      return Math.exp(-d * d);
    };

    buildCanopy(warmAt);
    buildTrunk(warmAt);
    buildGround(warmAt);

    for (let i = 0; i < PETALS; i++) spawnPetal(i, true);
    for (let i = 0; i < FLIES; i++) {
      flyX[i] = COLS * (0.3 + rand() * 0.4);
      flyY[i] = ROWS * (0.65 + rand() * 0.25);
      flyPh[i] = rand() * 100;
    }
  },

  // petals fall and settle, fireflies wander, the window flickers like a candle
  update(t, dt) {
    flicker = 0.85 + 0.1 * noise.n1(t * 4) + 0.05 * Math.sin(t * 13.7);
    for (let i = 0; i < PETALS; i++) {
      if (pLand[i] > 0) {
        pLand[i] -= dt;
        if (pLand[i] <= 0) spawnPetal(i, false);
        continue;
      }
      py[i] += pv[i] * dt;
      px[i] += (Math.sin(t * 1.6 + pPh[i]) * 1.6 + (noise.n2(px[i] * 0.05, t * 0.3) - 0.5) * 4 + 0.8) * dt;
      const gy = groundY + (hash2(px[i] | 0, 1) - 0.5) * groundRY * 1.4;
      const inside = Math.abs(px[i] - groundCX) < groundRX;
      if (py[i] >= gy && inside) pLand[i] = 1.5 + hash2(i, 9) * 3;
      else if (py[i] > ROWS + 1) spawnPetal(i, false);
    }
    for (let i = 0; i < FLIES; i++) {
      const a = noise.n3(flyX[i] * 0.05, flyY[i] * 0.08, t * 0.2 + flyPh[i]) * TAU * 2;
      flyX[i] += Math.cos(a) * 2.5 * dt;
      flyY[i] += Math.sin(a) * 1.2 * dt;
      if (flyY[i] < ROWS * 0.6) flyY[i] += dt * 2;
      if (flyY[i] > ROWS * 0.95) flyY[i] -= dt * 2;
    }
  },

  render(grid, t) {
    drawSky(grid, t);
    drawGround(grid);
    drawTrunk(grid);
    drawCanopy(grid, t);
    drawCabin(grid);
    drawLadder(grid);
    drawLights(grid, t);
    drawPetals(grid);
    drawFlies(grid, t);
  },
};

// the canopy is computed once: which cells are covered, how lit they are, how warm
function buildCanopy(warmAt) {
  const n = COLS * ROWS;
  const idx = new Int32Array(n), lum = new Float32Array(n), warm = new Float32Array(n), tex = new Float32Array(n);
  // moonlight comes from the upper left, a little toward the viewer
  const lx = -0.45, ly = -0.8, lz = 0.4;
  const ll = Math.hypot(lx, ly, lz);
  let k = 0;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      let best = 0, nx = 0, ny = 0, nz = 0;
      for (let b = 0; b < BLOBS.length; b++) {
        const [bx, by, br] = BLOBS[b];
        const R = br * ROWS * 1.15;
        const dx = (x - bx * COLS) * ASPECT / R;
        const dy = (y - by * ROWS) / R;
        const d = Math.hypot(dx, dy) + (noise.fbm2(x * 0.16, y * 0.3, 3) - 0.5) * 1.0;
        const v = 1 - d;
        if (v > best) {
          best = v;
          nx = dx;
          ny = dy;
          nz = Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
        }
      }
      if (best <= 0) continue;
      // the underside thins out into gaps where the branches show through
      const under = clamp((y / ROWS - 0.38) / 0.2);
      if (hash2(x, y, 4) < under * 0.75 * (1 - best)) continue;
      const lambert = Math.max(0, (nx * lx + ny * ly + nz * lz) / ll);
      const height = 1 - clamp((y / ROWS - 0.1) / 0.5); // the top of the crown gets the most light
      idx[k] = y * COLS + x;
      lum[k] = clamp(0.15 + lambert * 0.55 + height * 0.35 - under * 0.2);
      warm[k] = warmAt(x, y);
      tex[k] = hash2(x, y, 8);
      k++;
    }
  }
  cCount = k;
  cIdx = idx.slice(0, k);
  cLum = lum.slice(0, k);
  cWarm = warm.slice(0, k);
  cTex = tex.slice(0, k);
}

// trunk and branches: capsules that taper, drawn with letters like bark
function buildTrunk(warmAt) {
  const n = COLS * ROWS;
  const idx = new Int32Array(n), gl = new Uint16Array(n), lit = new Float32Array(n), warm = new Float32Array(n);
  let k = 0;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      for (let s = 0; s < LIMBS.length; s++) {
        const [ax, ay, aw, bx, by, bw] = LIMBS[s];
        const x0 = ax * COLS, y0 = ay * ROWS, x1 = bx * COLS, y1 = by * ROWS;
        const vx = x1 - x0, vy = y1 - y0;
        const q = clamp(((x - x0) * vx + (y - y0) * vy) / (vx * vx + vy * vy));
        const cx = x0 + vx * q, cy = y0 + vy * q;
        const w = aw + (bw - aw) * q + (noise.n2(x * 0.3, y * 0.3) - 0.5) * 0.8;
        const dx = x - cx;
        if (Math.abs(dx) > w || Math.abs(y - cy) > 0.6) continue;
        // steep limbs read as letters, leaning ones as / and \
        const lean = vx / Math.abs(vy || 1);
        let g;
        if (lean > 0.6) g = G.fwd;
        else if (lean < -0.6) g = G.back;
        else g = TG[(hash2(x, y, 6) * TG.length) | 0];
        if (s > 0 && hash2(x, y, 7) < 0.25) g = lean > 0 ? G.fwd : G.back;
        idx[k] = y * COLS + x;
        gl[k] = g;
        lit[k] = 0.45 + 0.4 * clamp(-dx / w) + hash2(x, y, 3) * 0.15; // moon on the left side
        warm[k] = warmAt(x, y);
        k++;
        break;
      }
    }
  }
  tCount = k;
  tIdx = idx.slice(0, k);
  tGlyph = gl.slice(0, k);
  tLit = lit.slice(0, k);
  tWarm = warm.slice(0, k);
}

// the ground is a flat disc of fallen petals, denser near the trunk
function buildGround(warmAt) {
  groundCX = COLS * 0.5;
  groundY = ROWS * 0.9;
  groundRX = COLS * 0.4;
  groundRY = ROWS * 0.085;
  const n = COLS * ROWS;
  const idx = new Int32Array(n), den = new Float32Array(n), warm = new Float32Array(n);
  let k = 0;
  for (let y = Math.floor(groundY - groundRY); y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const dx = (x - groundCX) / groundRX;
      const dy = (y - groundY) / groundRY;
      const d = Math.hypot(dx, dy) + (noise.n2(x * 0.15, y * 0.4) - 0.5) * 0.35;
      if (d > 1) continue;
      const density = (1 - d) * (0.55 + 0.45 * noise.n2(x * 0.3, y * 0.7));
      if (hash2(x, y, 12) > density * 1.6) continue;
      idx[k] = y * COLS + x;
      den[k] = density;
      warm[k] = warmAt(x, y);
      k++;
    }
  }
  gCount = k;
  gIdx = idx.slice(0, k);
  gDen = den.slice(0, k);
  gWarm = warm.slice(0, k);
}

// a petal starts somewhere under the canopy (or anywhere, the first time)
function spawnPetal(i, anywhere) {
  const j = cIdx[(rand() * cCount) | 0];
  px[i] = j % COLS;
  py[i] = anywhere ? ROWS * (0.3 + rand() * 0.6) : ((j / COLS) | 0);
  pv[i] = 1.5 + rand() * 2.5;
  pPh[i] = rand() * TAU;
  pLand[i] = 0;
}

// stars, and the full moon with its halo
function drawSky(grid, t) {
  for (const s of stars) {
    const lum = 0.1 + 0.25 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
    grid.putZ(s.x, s.y, 1, lum > 0.3 ? G.plus : G.dot, STAR[0] * lum, STAR[1] * lum, STAR[2] * lum);
  }
  const reach = moonR * 3.2;
  for (let y = Math.floor(moonY - reach); y <= moonY + reach; y++) {
    for (let x = Math.floor(moonX - reach / ASPECT); x <= moonX + reach / ASPECT; x++) {
      const d = Math.hypot((x - moonX) * ASPECT, y - moonY) / moonR;
      if (d < 1) {
        const lum = 0.6 + 0.25 * Math.sqrt(1 - d * d) - (noise.fbm2(x * 0.3 * ASPECT, y * 0.3, 3) - 0.45) * 0.5;
        grid.putZ(x, y, 0.99, G.at, MOON[0] * lum * 0.85, MOON[1] * lum * 0.85, MOON[2] * lum * 0.9);
      } else {
        const h = 0.26 * Math.exp(-(d - 1) * 1.4);
        if (h < 0.03) continue;
        const g = rampGlyph(rampSoft, h * 2.4);
        if (g) grid.putZ(x, y, 0.995, g, HALO[0] * h, HALO[1] * h, HALO[2] * h);
      }
    }
  }
}

// the petal carpet: pink, warmer where the window light reaches
function drawGround(grid) {
  const z = 0.6;
  for (let k = 0; k < gCount; k++) {
    const j = gIdx[k];
    const den = gDen[k];
    const w = gWarm[k] * flicker * 0.6;
    const g = den > 0.55 ? (j & 1 ? G.o : G.a) : den > 0.35 ? (j & 1 ? G.plus : G.dash) : j & 1 ? G.colon : G.dot;
    const b = 0.35 + den * 0.65;
    grid.putZ(j % COLS, (j / COLS) | 0, z, g, PINK[0] * b + WINDOW[0] * w * 0.5, PINK[1] * b * 0.85 + WINDOW[1] * w * 0.35, PINK[2] * b * 0.9 + WINDOW[2] * w * 0.15);
  }
}

// bark: grey-brown, lit by the moon on the left and by the window nearby
function drawTrunk(grid) {
  for (let k = 0; k < tCount; k++) {
    const j = tIdx[k];
    const l = tLit[k] * 0.95;
    const w = tWarm[k] * flicker * 0.8;
    grid.putZ(j % COLS, (j / COLS) | 0, 0.55, tGlyph[k], BARK[0] * l + WINDOW[0] * w * 0.45, BARK[1] * l + WINDOW[1] * w * 0.3, BARK[2] * l + WINDOW[2] * w * 0.12);
  }
}

// blossoms: brightness picks the glyph, from sparse red dashes to dense pale $@
function drawCanopy(grid, t) {
  for (let k = 0; k < cCount; k++) {
    const j = cIdx[k];
    const x = j % COLS, y = (j / COLS) | 0;
    // a light breeze makes the crown shimmer
    const l = clamp(cLum[k] + (noise.n2(x * 0.12 + t * 0.4, y * 0.2 - t * 0.15) - 0.5) * 0.18 + (cTex[k] - 0.5) * 0.3);
    const g = rampGlyph(rampCanopy, 0.12 + l * 0.88);
    if (g === 0) continue;
    // colour: dark red in the shade, pink, then almost white in full moonlight
    let r, gg, b;
    if (l < 0.5) {
      const q = l / 0.5;
      r = PINK_DARK[0] + (PINK[0] - PINK_DARK[0]) * q;
      gg = PINK_DARK[1] + (PINK[1] - PINK_DARK[1]) * q;
      b = PINK_DARK[2] + (PINK[2] - PINK_DARK[2]) * q;
    } else {
      const q = (l - 0.5) / 0.5;
      r = PINK[0] + (PINK_LIT[0] - PINK[0]) * q;
      gg = PINK[1] + (PINK_LIT[1] - PINK[1]) * q;
      b = PINK[2] + (PINK_LIT[2] - PINK[2]) * q;
    }
    const k2 = 0.35 + l * 0.75;
    const w = cWarm[k] * flicker * 0.5;
    grid.putZ(x, y, 0.5, g, r * k2 + WINDOW[0] * w * 0.6, gg * k2 + WINDOW[1] * w * 0.35, b * k2 + WINDOW[2] * w * 0.1);
  }
}

// the cabin: plank walls, a pitched roof, a door, and a warm window
function drawCabin(grid) {
  const z = 0.45;
  const W = WOOD;
  // roof: / \ rising to a ridge above the middle
  const mid = (cabX0 + cabX1) / 2;
  const roofH = Math.round((cabX1 - cabX0 + 4) * ASPECT * 0.35);
  for (let r = 0; r <= roofH; r++) {
    const y = cabTop - r;
    const half = ((cabX1 - cabX0) / 2 + 2) * (1 - r / (roofH + 1));
    const xa = Math.round(mid - half), xb = Math.round(mid + half);
    for (let x = xa; x <= xb; x++) {
      const isEdge = x === xa || x === xb;
      const edge = x === xa ? G.fwd : x === xb ? G.back : r === 0 ? G.under : G.hash;
      // dark shingles with a moonlit left slope: the roof must read against the pink
      const k = isEdge ? (x === xa ? 1.5 : 0.9) : 0.3 + 0.15 * hash2(x, y, 2);
      grid.putZ(x, y, z, edge, W[0] * k * 0.9, W[1] * k * 0.75, W[2] * k * 0.8);
    }
  }
  // walls: horizontal planks
  for (let y = cabTop + 1; y <= cabFloor; y++) {
    for (let x = cabX0; x <= cabX1; x++) {
      const side = x === cabX0 || x === cabX1;
      const g = side ? G.bar : y === cabFloor ? G.eq : G.dash;
      const k = side ? 0.8 : 0.45 + 0.25 * hash2(x, y, 5);
      grid.putZ(x, y, z, g, W[0] * k, W[1] * k, W[2] * k);
    }
  }
  // door on the left
  const dx0 = cabX0 + 2, dx1 = dx0 + 2;
  for (let y = cabTop + 2; y < cabFloor; y++) for (let x = dx0; x <= dx1; x++) grid.putZ(x, y, z - 0.01, x === dx0 || x === dx1 ? G.bar : G.colon, W[0] * 0.35, W[1] * 0.28, W[2] * 0.25);
  // the window glows warm, with a cross frame
  const wm = Math.round((winX0 + winX1) / 2);
  for (let y = winY0; y <= winY1; y++) {
    for (let x = winX0; x <= winX1; x++) {
      const frame = x === winX0 || x === winX1 || x === wm;
      const f = flicker * (frame ? 0.5 : 1.25);
      grid.putZ(x, y, z - 0.01, frame ? G.bar : G.block, WINDOW[0] * f, WINDOW[1] * f, WINDOW[2] * f * 0.9);
    }
  }
}

// a ladder from the cabin floor down to the petals
function drawLadder(grid) {
  const z = 0.42;
  const x0 = cabX0 + 1, x1 = cabX0 + 4;
  for (let y = cabFloor + 1; y < groundY; y++) {
    const rung = (y - cabFloor) % 2 === 0;
    const u = (y - cabFloor) / (ROWS * 0.2);
    const w = Math.exp(-u * u) * flicker;
    for (let x = x0; x <= x1; x++) {
      const rail = x === x0 || x === x1;
      if (!rail && !rung) continue;
      const k = rail ? 0.65 : 0.45;
      grid.putZ(x, y, z, rail ? G.bar : G.eq, WOOD[0] * k + WINDOW[0] * w * 0.2, WOOD[1] * k + WINDOW[1] * w * 0.12, WOOD[2] * k);
    }
  }
}

// a string of bulbs from the roof to a branch
function drawLights(grid, t) {
  drawGrid = grid;
  bulbK = 0;
  const sag = ROWS * 0.06 * (1 + 0.05 * Math.sin(t * 0.8));
  hang(lightAx, lightAy, lightBx, lightBy, sag, Math.round(Math.abs(lightBx - lightAx)), plotLight);
}

// hang() callback: wire everywhere, a bulb every few cells
function plotLight(x, y, q) {
  const z = 0.44;
  bulbK++;
  if (bulbK % 5 === 3) {
    const f = 0.85 + 0.15 * noise.n1(q * 40 + bulbK);
    drawGrid.putZ(x, y + 1, z, G.core, BULB[0] * f * 1.2, BULB[1] * f * 1.1, BULB[2] * f);
  }
  drawGrid.putZ(x, y, z, G.dash, 0.22, 0.17, 0.16);
}

// petals: pink specks that tumble as they fall, then rest on the ground a while
function drawPetals(grid) {
  for (let i = 0; i < PETALS; i++) {
    const landed = pLand[i] > 0;
    const k = landed ? Math.min(1, pLand[i]) * 0.6 : 0.75;
    const spin = Math.sin(py[i] * 1.3 + pPh[i]);
    const g = landed ? G.comma : spin > 0.5 ? G.tick : spin < -0.5 ? G.comma : G.dot;
    grid.putZ(px[i], py[i], landed ? 0.58 : 0.3, g, PINK_LIT[0] * k, PINK_LIT[1] * k * 0.8, PINK_LIT[2] * k * 0.85);
  }
}

// a few fireflies near the ground, blinking
function drawFlies(grid, t) {
  for (let i = 0; i < FLIES; i++) {
    const b = Math.pow(Math.max(0, Math.sin(t * 1.2 + flyPh[i])), 2);
    if (b < 0.05) continue;
    grid.putZ(flyX[i], flyY[i], 0.35, b > 0.5 ? G.core : G.dot, FLY[0] * b, FLY[1] * b, FLY[2] * b * 0.5);
  }
}
