// scenes/lightning-storm.js — phase 1 (2D)
// A thunderstorm over a plain at night. Bolts grow from the cloud base as random walks that fork
// into fainter branches; each strike flickers two or three times, lights the clouds from inside
// and floods the plain, then leaves an afterglow. Wind-driven rain falls in sheets that sweep past,
// and a farmhouse window keeps its small warm light through it all.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const CLOUD = hex('#262446');
const CLOUD_LIT = hex('#d8d0ff');
const BOLT = hex('#e8e2ff');
const BOLT_EDGE = hex('#8a7cff');
const PLAIN = hex('#1c3a34');
const HILLS = hex('#1a1d38');
const RAIN = hex('#7d8cc8');
const WINDOW = hex('#ffb050');

const PERIOD = 2.1; // seconds between two strikes, on average
const LIFE = 1.1; // how long one strike lasts, afterglow included
const WIND = 0.45; // rain slant: columns drifted per row
const MAXC = 1400; // bolt cells per strike

let noise;
let rampCloud, rampGround, rampGlow;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let cloudTex, CW; // precomputed cloud density, twice as wide so it can drift
let cloudBase; // per column: bottom row of the cloud deck
let horizon; // per column: top row of the far hills
let ground; // per column: top row of the plain
let treeMask; // per cell: 1 = the lone tree / farmhouse silhouette
let houseX0, houseX1, houseTop, houseBase;
let grassPhase; // per column: a fixed offset so the wind does not comb the grass in straight lines
let sheetOf; // per rain lane, this frame: how heavy the rain is
// one strike's cells, rebuilt from its seed each frame (no allocation)
const BX = new Int16Array(MAXC), BY = new Int16Array(MAXC), BG = new Uint16Array(MAXC), BK = new Float32Array(MAXC);
let bN = 0;
const QX = new Float32Array(64), QY = new Float32Array(64), QD = new Float32Array(64), QL = new Int16Array(64), QK = new Float32Array(64);

export default {
  id: 'lightning-storm',
  title: 'Lightning Storm',
  phase: 1,
  options: { bg: [0.01, 0.01, 0.025], glow: 0.85, fontSize: 10, captureCols: 130, captureRows: 52 },

  // shape the clouds, the hills, the plain, a lone tree and a farmhouse; all static
  init({ grid, noise: n }) {
    noise = n;
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampCloud = compileRamp(grid, ' .:;+*%#');
    rampGround = compileRamp(grid, ' .,;:"');
    rampGlow = compileRamp(grid, ' .·:;+');
    G = {
      bar: grid.glyph('|'), fwd: grid.glyph('/'), back: grid.glyph('\\'), under: grid.glyph('_'), dot: grid.glyph('.'),
      hash: grid.glyph('#'), lb: grid.glyph('['), rb: grid.glyph(']'), block: grid.glyph('▄'), hat: grid.glyph('^'),
      quote: grid.glyph("'"), star: grid.glyph('*'),
    };

    CW = COLS * 2;
    const deck = Math.ceil(ROWS * 0.5);
    cloudTex = new Float32Array(CW * deck);
    for (let y = 0; y < deck; y++) {
      for (let x = 0; x < CW; x++) {
        // billows: fbm stretched sideways, thicker near the top of the sky
        const f = noise.fbm2(x * 0.045, y * 0.12, 5);
        const billow = noise.fbm2(x * 0.11, y * 0.22 + 9, 3); // small puffs inside the big masses
        cloudTex[y * CW + x] = clamp((f - 0.3) * 2 + (billow - 0.5) * 0.5) * (1 - smoothstep(deck * 0.5, deck, y) * 0.5);
      }
    }
    cloudBase = new Float32Array(CW);
    for (let x = 0; x < CW; x++) cloudBase[x] = ROWS * 0.36 + (noise.fbm2(x * 0.04, 7.3, 3) - 0.5) * ROWS * 0.14;

    horizon = new Float32Array(COLS);
    ground = new Float32Array(COLS);
    for (let x = 0; x < COLS; x++) {
      horizon[x] = ROWS * 0.66 - noise.fbm2(x * 0.03, 2.2, 3) * ROWS * 0.08;
      ground[x] = ROWS * 0.72 - noise.fbm2(x * 0.02, 5.1, 3) * ROWS * 0.04;
    }

    // a lone tree on the right and a farmhouse on the left, black against the flashes
    treeMask = new Uint8Array(COLS * ROWS);
    const tx = Math.round(COLS * 0.8), tBase = Math.round(ground[tx]) + 2;
    const crownR = ROWS * 0.11, crownY = tBase - ROWS * 0.2;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const dx = (x - tx) * ASPECT, dy = y - crownY;
        const wob = (noise.fbm2(x * 0.2, y * 0.25, 3) - 0.5) * crownR * 0.9;
        const crown = Math.sqrt(dx * dx * 0.7 + dy * dy * 1.3) < crownR + wob;
        const trunk = y > crownY && y < tBase && Math.abs(x - tx) <= (y > tBase - 3 ? 2 : 1);
        if (crown || trunk) treeMask[y * COLS + x] = 1;
      }
    }
    grassPhase = new Float32Array(COLS);
    for (let x = 0; x < COLS; x++) grassPhase[x] = noise.n1(x * 0.05) * 3;
    sheetOf = new Float32Array(COLS + Math.ceil(ROWS * WIND) + 2);
    houseX0 = Math.round(COLS * 0.12);
    houseX1 = houseX0 + Math.round(COLS * 0.1);
    houseBase = Math.round(ground[houseX0]) + 3;
    houseTop = houseBase - Math.round(ROWS * 0.08);
  },

  // nothing to simulate: every strike, every drop is a function of time
  update() {},

  // clouds lit from inside → bolt → hills and plain → rain → silhouettes and the warm window
  render(grid, t) {
    // ---- the strikes alive now: their flash level and where they come down ----
    let flash = 0, fx = COLS * 0.5, strikeK = -1, strikeA = 0;
    for (let k = Math.floor(t / PERIOD) - 1; k <= Math.floor(t / PERIOD); k++) {
      const start = k * PERIOD + hash2(k, 1, 7) * PERIOD * 0.55;
      const a = t - start;
      if (a < 0 || a > LIFE) continue;
      const f = strikeFlash(k, a);
      if (f > flash) {
        flash = f;
        strikeK = k;
        strikeA = a;
        fx = COLS * (0.2 + hash2(k, 2, 7) * 0.6);
      }
    }
    const drift = (t * 1.2) | 0;

    // ---- clouds: dark billows, lit from inside around the strike ----
    for (let y = 0; y < cloudTex.length / CW; y++) {
      for (let x = 0; x < COLS; x++) {
        const cx = (x + drift) % CW;
        const base = cloudBase[cx];
        if (y > base) continue;
        const d = cloudTex[y * CW + cx];
        const edge = smoothstep(base, base - 3, y); // the ragged underside thins out
        const den = d * edge;
        const ddx = (x - fx) * ASPECT;
        const inner = flash * (Math.exp(-(ddx * ddx) / (ROWS * ROWS * 0.12)) * 0.85 + 0.22); // brightest around the bolt
        const lum = den * (0.2 + inner) + (1 - edge) * inner * 0.25;
        if (lum < 0.05) continue;
        const m = clamp(inner * 0.8); // stays violet: only the bolt is white
        const k = 0.45 + lum * 0.8;
        grid.put(x, y, rampGlyph(rampCloud, clamp(lum * 1.3)), (CLOUD[0] + (CLOUD_LIT[0] - CLOUD[0]) * m) * k, (CLOUD[1] + (CLOUD_LIT[1] - CLOUD[1]) * m) * k, (CLOUD[2] + (CLOUD_LIT[2] - CLOUD[2]) * m) * k);
      }
    }

    // ---- the band of sky under the clouds: paler toward the horizon, white during a flash ----
    for (let x = 0; x < COLS; x++) {
      const cb = cloudBase[(x + drift) % CW], hz = horizon[x];
      const ddx = (x - fx) * ASPECT;
      const fl = flash * (Math.exp(-(ddx * ddx) / (ROWS * ROWS * 0.2)) * 0.9 + 0.4);
      for (let y = Math.max(0, Math.floor(cb - 2)); y < hz; y++) {
        if (grid.chars[y * COLS + x] !== 0) continue;
        const v = smoothstep(cb, hz, y);
        const lum = 0.05 + v * 0.12 + fl * (0.25 + v * 0.3);
        if (hash2(x, y, 41) > lum * 2.2) continue;
        grid.put(x, y, lum > 0.3 ? G.dot : G.dot, CLOUD[0] * 2 * (0.5 + lum) + CLOUD_LIT[0] * fl * 0.3, CLOUD[1] * 2 * (0.5 + lum) + CLOUD_LIT[1] * fl * 0.3, CLOUD[2] * 2 * (0.5 + lum) + CLOUD_LIT[2] * fl * 0.35);
      }
    }

    // ---- far hills and the plain, flooded by each flash ----
    for (let x = 0; x < COLS; x++) {
      const ddx = (x - fx) * ASPECT;
      const near = flash * (Math.exp(-(ddx * ddx) / (ROWS * ROWS * 0.3)) * 0.8 + 0.3);
      const hTop = Math.floor(horizon[x]), gTop = Math.floor(ground[x]);
      for (let y = hTop; y < gTop; y++) {
        const k = 0.12 + near * 0.6;
        grid.put(x, y, y === hTop ? G.under : 0, HILLS[0] * k * 3 + CLOUD_LIT[0] * near * 0.25, HILLS[1] * k * 3 + CLOUD_LIT[1] * near * 0.25, HILLS[2] * k * 3 + CLOUD_LIT[2] * near * 0.3);
      }
      for (let y = gTop; y < ROWS; y++) {
        const depth = (y - gTop) / (ROWS - gTop); // 0 far → 1 near
        const h = hash2(x, y, 31);
        const wave = 0.5 + 0.5 * Math.sin(x * 0.18 - t * 1.6 + y * 0.7 + grassPhase[x]); // wind combing the grass
        const lum = 0.1 + depth * 0.12 + wave * 0.06 + near * (0.75 - depth * 0.3);
        if (h > 0.35 + lum) continue;
        const k = 0.45 + lum;
        grid.put(x, y, rampGlyph(rampGround, clamp(0.2 + lum + h * 0.3)), PLAIN[0] * k + CLOUD_LIT[0] * near * 0.35, PLAIN[1] * k + CLOUD_LIT[1] * near * 0.35, PLAIN[2] * k + CLOUD_LIT[2] * near * 0.4);
      }
    }
    // ---- the bolt itself, rebuilt from the strike's seed ----
    if (strikeK >= 0 && flash > 0.12) {
      buildBolt(strikeK, fx, drift);
      const lit = Math.min(1, flash * 1.4);
      for (let i = 0; i < bN; i++) {
        const k = BK[i] * lit;
        if (k < 0.08) continue;
        const core = k > 0.55;
        const c = core ? BOLT : BOLT_EDGE;
        grid.put(BX[i], BY[i], BG[i], c[0] * (0.6 + k * 1.9), c[1] * (0.6 + k * 1.9), c[2] * (0.7 + k * 1.8));
        if (core) {
          // a violet glow hugging the main channel
          grid.add(BX[i] - 1, BY[i], 0, BOLT_EDGE[0] * k * 0.25, BOLT_EDGE[1] * k * 0.25, BOLT_EDGE[2] * k * 0.35);
          grid.add(BX[i] + 1, BY[i], 0, BOLT_EDGE[0] * k * 0.25, BOLT_EDGE[1] * k * 0.25, BOLT_EDGE[2] * k * 0.35);
        }
      }
    }

    // where the bolt touches the ground: a brief glow on the plain
    if (strikeK >= 0 && flash > 0.12) {
      const gy = horizon[Math.round(fx)] | 0;
      for (let y = gy - 3; y <= gy + 2; y++) {
        for (let x = Math.round(fx - 8); x <= fx + 8; x++) {
          const dx = (x - fx) * ASPECT, dy = (y - gy) * 1.6;
          const g = flash * Math.exp(-(dx * dx + dy * dy) / 6);
          if (g > 0.05) grid.add(x, y, rampGlyph(rampGlow, g), BOLT[0] * g * 0.5, BOLT[1] * g * 0.5, BOLT[2] * g * 0.6);
        }
      }
    }

    // ---- rain: slanted streaks in sheets that sweep across with the wind ----
    const fall = t * 26;
    const lane0 = Math.floor(t * 6);
    for (let j = 0; j < sheetOf.length; j++) sheetOf[j] = noise.n2((lane0 + j) * 0.02 - t * 0.35, 1.7); // sheets of heavier rain drift by
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const u = x + y * WIND + t * 6; // follow the slant so a streak stays in one lane
        const lane = Math.floor(u);
        const v = (y - fall - hash2(lane, 3, 5) * 40) / 3; // drops three rows long
        const cell = Math.floor(v);
        const sheet = sheetOf[lane - lane0];
        if (hash2(lane, cell, 9) > 0.03 + sheet * sheet * 0.22) continue;
        if (v - cell > 0.55) continue;
        const k = 0.18 + sheet * 0.25 + flash * 0.6;
        grid.put(x, y, G.fwd, RAIN[0] * k, RAIN[1] * k, RAIN[2] * k);
      }
    }

    // ---- silhouettes: the lone tree and the farmhouse, rimmed by the flash ----
    const rim = flash * 0.9;
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        if (!treeMask[i]) continue;
        const edge = y === 0 || !treeMask[i - COLS] || (x > 0 && !treeMask[i - 1]) || (x < COLS - 1 && !treeMask[i + 1]);
        if (edge && rim > 0.05) grid.put(x, y, hash2(x, y, 3) < 0.5 ? G.quote : G.dot, CLOUD_LIT[0] * rim * 0.5, CLOUD_LIT[1] * rim * 0.5, CLOUD_LIT[2] * rim * 0.6);
        else grid.put(x, y, 0, 0, 0, 0);
      }
    }
    const roofH = Math.round((houseX1 - houseX0) * 0.35);
    for (let y = houseTop - roofH; y < ROWS; y++) {
      for (let x = houseX0 - 1; x <= houseX1 + 1; x++) {
        if (y < houseTop) {
          // a pitched roof, its two slopes drawn with slashes
          const mid = (houseX0 + houseX1) / 2, half = ((y - (houseTop - roofH)) / roofH) * ((houseX1 - houseX0) / 2 + 1);
          if (Math.abs(x - mid) > half) continue;
          const slope = Math.abs(x - mid) > half - 1;
          grid.put(x, y, slope ? (x < mid ? G.fwd : G.back) : 0, CLOUD_LIT[0] * (0.08 + rim * 0.4), CLOUD_LIT[1] * (0.08 + rim * 0.4), CLOUD_LIT[2] * (0.1 + rim * 0.45));
        } else if (y < houseBase && x >= houseX0 && x <= houseX1) {
          grid.put(x, y, x === houseX0 || x === houseX1 ? G.bar : 0, 0.1 + rim * 0.3, 0.1 + rim * 0.3, 0.14 + rim * 0.35);
        }
      }
    }
    // the window: a warm square that flickers like a lamp inside
    const wy = houseTop + 1, wx = Math.round(houseX0 + (houseX1 - houseX0) * 0.3);
    const lamp = 0.85 + 0.15 * Math.sin(t * 7.3) * Math.sin(t * 3.1);
    for (let y = wy; y < Math.min(wy + 2, houseBase - 1); y++) {
      for (let x = wx; x < wx + 3; x++) grid.put(x, y, G.block, WINDOW[0] * lamp, WINDOW[1] * lamp * 0.85, WINDOW[2] * lamp * 0.6);
    }
    for (let x = wx - 2; x < wx + 5; x++) {
      // its light spills onto the wet grass in front
      const y = houseBase;
      if (y < ROWS) grid.add(x, y, G.dot, WINDOW[0] * 0.25 * lamp, WINDOW[1] * 0.18 * lamp, WINDOW[2] * 0.08 * lamp);
    }
  },
};

// one strike flickers: a main stroke, then one or two return strokes, then a fading afterglow
function strikeFlash(k, a) {
  let f = Math.exp(-a * 9);
  const n = 1 + (hash2(k, 4, 7) * 2.5) | 0;
  for (let j = 1; j <= n; j++) {
    const at = 0.09 * j + hash2(k, 10 + j, 7) * 0.12;
    if (a >= at) f = Math.max(f, Math.exp(-(a - at) * 11) * (0.9 - j * 0.15));
  }
  return f;
}

// grow the bolt: the main channel walks down to the ground, forking into ever fainter branches
function buildBolt(k, x0, drift) {
  bN = 0;
  let qn = 0;
  const top = Math.max(1, cloudBase[(Math.round(x0) + drift) % CW] - 7); // born inside the cloud
  QX[0] = x0; QY[0] = top; QD[0] = (hash2(k, 5, 7) - 0.5) * 0.6; QL[0] = 999; QK[0] = 1;
  qn = 1;
  let step = 0;
  for (let q = 0; q < qn; q++) {
    let x = QX[q], y = QY[q];
    const lean = QD[q], len = QL[q], kq = QK[q];
    const main = q === 0;
    for (let s = 0; s < len; s++) {
      step++;
      const r = hash2(k, step, 13);
      const dx = r < 0.3 - lean * 0.5 ? -1 : r > 0.7 - lean * 0.5 ? 1 : 0;
      // now and then the channel kinks sideways: a short horizontal run before it drops again
      const kink = hash2(k, step, 31) < 0.07 ? (dx === 0 ? (r < 0.5 ? -1 : 1) : dx) * (2 + ((hash2(k, step, 37) * 2) | 0)) : 0;
      const fade = main ? 1 : kq * (1 - s / len); // fainter toward the tip of a branch
      if (kink !== 0) {
        const dir = kink > 0 ? 1 : -1;
        for (let j = 0; j < Math.abs(kink) && bN < MAXC; j++) {
          x += dir;
          const xi = Math.round(x), yi = Math.round(y);
          if (xi < 0 || xi >= COLS || yi < 0) break;
          BX[bN] = xi; BY[bN] = yi; BG[bN] = G.under; BK[bN] = fade;
          bN++;
        }
      }
      x += dx;
      y += 1;
      const xi = Math.round(x), yi = Math.round(y);
      if (xi < 0 || xi >= COLS || yi >= ROWS) break;
      if (yi >= horizon[xi]) break; // it has reached the hills
      if (bN >= MAXC) return;
      BX[bN] = xi; BY[bN] = yi; BG[bN] = dx === 0 ? G.bar : dx > 0 ? G.back : G.fwd; BK[bN] = fade;
      bN++;
      // fork: a branch leaves sideways and dies after a while
      if (qn < 64 && hash2(k, step, 17) < (main ? 0.17 : 0.09) && kq > 0.2) {
        const side = hash2(k, step, 19) < 0.5 ? -1 : 1;
        QX[qn] = x; QY[qn] = y; QD[qn] = side * (0.35 + hash2(k, step, 23) * 0.3);
        QL[qn] = 6 + ((hash2(k, step, 29) * (main ? 26 : 12)) | 0);
        QK[qn] = (main ? 0.8 : kq * 0.7);
        qn++;
      }
    }
  }
}
