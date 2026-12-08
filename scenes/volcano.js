// scenes/volcano.js — phase 2 (2.5D)
// A volcano erupting at night above a sleeping village. A column of ash billows up and leans in the
// wind, lit red from underneath; lava bombs arc out of the crater; three lava rivers wind down the
// cone, pulses of brighter melt sliding along them. A wooded ridge and the village sit in front,
// their roofs and edges catching the glow, while embers drift down at three depths.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const SKY = hex('#0a0610');
const STAR = hex('#c8c0e0');
const ASH = hex('#3a2c30');
const ASH_LIT = hex('#ff5a28');
const LAVA = hex('#ff4a10');
const LAVA_HOT = hex('#ffd25a');
const ROCK = hex('#2a1a1c');
const RIDGE = hex('#140c10');
const HOUSE = hex('#1a1216');
const WINDOW = hex('#ffb85a');
const EMBER = hex('#ff7a2a');

const BOMB_RATE = 0.045; // seconds between two lava bombs
const BOMB_LIFE = 1.7;
const EMBERS = 120;

let rampAsh, rampRock, rampLava;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let WW; // world width (the camera drifts)
let craterX, craterY, horizon, groundY;
let cone; // per world column: top row of the volcano
let riverD; // per world cell: horizontal distance to the nearest lava river (negative = in the lava)
let riverP; // per world cell: which river (for the pulse phase)
let ridge; // per world column: top row of the wooded ridge
let plumeTex, PT_H; // precomputed billow texture, scrolled upward
let houses = [];
let stars = [];

export default {
  id: 'volcano',
  title: 'Volcano',
  phase: 2,
  options: { bg: [0.02, 0.01, 0.02], glow: 0.8, fontSize: 10, captureCols: 130, captureRows: 52 },

  // carve the cone and its three lava rivers, the ridge and the village; bake the plume's billows
  init({ grid, rand, noise }) {
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampAsh = compileRamp(grid, ' .:;+*%#');
    rampRock = compileRamp(grid, ' .,:;');
    rampLava = compileRamp(grid, ' ~=*%#@');
    G = { dot: grid.glyph('.'), plus: grid.glyph('+'), hat: grid.glyph('^'), fwd: grid.glyph('/'), back: grid.glyph('\\'), under: grid.glyph('_'), bar: grid.glyph('|'), lower: grid.glyph('▄'), o: grid.glyph('o'), mid: grid.glyph('·'), star: grid.glyph('*'), quote: grid.glyph("'"), eq: grid.glyph('=') };

    WW = COLS + 40;
    horizon = Math.round(ROWS * 0.72);
    groundY = Math.round(ROWS * 0.86);
    craterX = Math.round(WW * 0.5);
    craterY = Math.round(ROWS * 0.3);

    // the cone: straight flanks roughened by noise, a notch for the crater
    cone = new Float32Array(WW);
    for (let x = 0; x < WW; x++) {
      const d = Math.abs(x - craterX) * ASPECT;
      const notch = d < 3 ? 1.2 * (1 - d / 3) : 0;
      cone[x] = craterY + notch + Math.pow(d / (ROWS * 0.62), 0.8) * (horizon - craterY) + (noise.fbm2(x * 0.08, 3.3, 3) - 0.5) * 2; // steep summit, long gentle foot
    }

    // three lava rivers meander down from the crater rim, wider toward the foot
    riverD = new Float32Array(WW * ROWS).fill(99);
    riverP = new Uint8Array(WW * ROWS);
    const dirs = [-0.75, 0.2, 0.95];
    for (let y = craterY; y < horizon + 2; y++) {
      const q = (y - craterY) / (horizon - craterY);
      for (let r = 0; r < 3; r++) {
        const rx = craterX + (r - 1) * 2 + dirs[r] * Math.pow(q, 1.3) * ROWS * 0.5 / ASPECT * 0.75 + Math.sin(y * (0.16 + r * 0.05) + r * 2.3) * 5 * q + (noise.n2(y * 0.1, r * 7.7) - 0.5) * 16 * q;
        if (r === 1 && q > 0.62) continue; // the middle flow stops halfway, already crusting over
        const w = (0.35 + q * 1.3) * (0.7 + noise.n2(y * 0.2, r * 3.1) * 0.6); // pinches and swells as it goes
        for (let x = Math.max(0, Math.floor(rx - 12)); x < Math.min(WW, rx + 12); x++) {
          if (y < cone[x]) continue;
          const d = Math.abs(x - rx) - w;
          const i = y * WW + x;
          if (d < riverD[i]) {
            riverD[i] = d;
            riverP[i] = r;
          }
        }
      }
    }

    ridge = new Float32Array(WW);
    for (let x = 0; x < WW; x++) ridge[x] = ROWS * 0.76 - noise.fbm2(x * 0.05, 6.1, 3) * ROWS * 0.06 - (hash2(x, 1, 3) < 0.3 ? 1 : 0);

    PT_H = ROWS * 2;
    plumeTex = new Float32Array(COLS * PT_H);
    for (let y = 0; y < PT_H; y++) {
      for (let x = 0; x < COLS; x++) {
        // tileable in y: blend the texture with itself one period up
        const a = noise.fbm2(x * 0.07, y * 0.12, 4), b = noise.fbm2(x * 0.07, (y + PT_H) * 0.12, 4);
        const k = y / PT_H;
        plumeTex[y * COLS + x] = a * (1 - k) + b * k;
      }
    }

    // the village: a row of houses and a church, standing on the ground line
    houses = [];
    let x = 4;
    while (x < WW - 8) {
      const w = 6 + ((rand() * 6) | 0);
      const h = 3 + ((rand() * 3) | 0);
      houses.push({ x0: x, x1: x + w, h, church: houses.length === 5, ph: rand() * TAU });
      x += w + 2 + ((rand() * 6) | 0);
    }

    stars = [];
    for (let i = 0; i < 70; i++) stars.push({ x: (rand() * COLS) | 0, y: (rand() * ROWS * 0.5) | 0, ph: rand() * TAU });
  },

  // nothing to simulate: bombs, pulses, ash and embers are all functions of time
  update() {},

  // sky → plume → cone with lava → bombs → ridge → village → embers
  render(grid, t) {
    const cam = 20 + Math.sin(t * 0.08) * 14;
    const flick = 0.82 + 0.18 * Math.sin(t * 5.3) * Math.sin(t * 2.2 + 1); // the eruption's light breathes
    const cxScreen = craterX - cam * 0.75;

    // ---- stars in the clear part of the sky ----
    for (const s of stars) {
      const tw = 0.5 + 0.5 * Math.sin(t * 1.3 + s.ph);
      grid.putZ(s.x, s.y, 1, tw > 0.85 ? G.plus : G.dot, STAR[0] * (0.2 + 0.3 * tw), STAR[1] * (0.2 + 0.3 * tw), STAR[2] * (0.25 + 0.3 * tw));
    }

    // ---- the plume: billows rising out of the crater, bent by the wind, lit from below ----
    const scroll = (t * 4) % PT_H;
    for (let y = 0; y < craterY + 1; y++) {
      const h = (craterY - y) / craterY; // 0 at the crater → 1 at the top
      const xc = cxScreen + Math.pow(h, 1.6) * COLS * 0.3; // the wind pushes it to the right as it rises
      const w = 4 + Math.pow(h, 0.8) * COLS * 0.26; // half-width in columns
      const lit = Math.exp(-h * 3) * flick; // the glow of the vent fades with height
      let ty = Math.floor(y + scroll) % PT_H;
      if (ty < 0) ty += PT_H;
      for (let x = Math.max(0, Math.floor(xc - w * 1.3)); x < Math.min(COLS, xc + w * 1.3); x++) {
        const u = Math.abs(x - xc) / w;
        const edge = 1 - smoothstep(0.55, 1.25, u + (plumeTex[ty * COLS + x] - 0.5) * 0.6);
        const den = clamp((plumeTex[ty * COLS + x] - 0.22) * 2.4) * edge;
        if (den < 0.08) continue;
        const l = den * (0.25 + lit * 1.2);
        grid.putZ(x, y, 0.95, rampGlyph(rampAsh, clamp(0.2 + l)), ASH[0] * (0.5 + den) + ASH_LIT[0] * lit * den * 0.8, ASH[1] * (0.5 + den) + ASH_LIT[1] * lit * den * 0.6, ASH[2] * (0.5 + den) + ASH_LIT[2] * lit * den * 0.4);
      }
    }

    // ---- the cone: dark rock, rivers of lava with pulses sliding down, glow spilling around them ----
    for (let x = 0; x < COLS; x++) {
      const wx = Math.round(x + cam * 0.75);
      if (wx < 0 || wx >= WW) continue;
      const top = Math.floor(cone[wx]);
      for (let y = Math.max(0, top); y < horizon + 2; y++) {
        const i = y * WW + wx;
        const d = riverD[i];
        const q = (y - craterY) / (horizon - craterY);
        if (d < 0) {
          // molten: brighter where a pulse passes, hottest near the crater
          const pulse = 0.5 + 0.5 * Math.sin(y * 0.7 - t * 3 + riverP[i] * 2.1);
          const heat = clamp(0.45 + pulse * 0.4 + (1 - q) * 0.3 - (-d < 0.6 ? 0.2 : 0)) * flick;
          if (q > 0.55 && hash2(wx, y, 23) < (q - 0.55) * 1.2) {
            // a dark crust floating on the cooling lava near the foot
            grid.putZ(x, y, 0.8, G.dot, LAVA[0] * 0.3, LAVA[1] * 0.08, 0);
            continue;
          }
          grid.putZ(x, y, 0.8, rampGlyph(rampLava, clamp(0.35 + heat * 0.65)), LAVA[0] + (LAVA_HOT[0] - LAVA[0]) * heat, (LAVA[1] + (LAVA_HOT[1] - LAVA[1]) * heat) * (0.6 + heat * 0.5), (LAVA[2] + (LAVA_HOT[2] - LAVA[2]) * heat) * heat);
          continue;
        }
        const glow = Math.exp(-d * 0.7) * flick * 0.8 + (y - top < 1 ? 0.15 : 0) + Math.exp(-(y - craterY) * 0.3) * 0.5 * flick;
        const h = hash2(wx, y, 21);
        const lum = 0.12 + glow * 0.8;
        if (h > 0.25 + glow * 1.2 && y - top >= 1) {
          grid.putZ(x, y, 0.8, 0, 0, 0, 0); // the dark bulk still hides the plume behind
          continue;
        }
        grid.putZ(x, y, 0.8, y === top ? (cone[wx + 1] > cone[wx - 1] ? G.back : G.fwd) : rampGlyph(rampRock, clamp(0.3 + lum)), ROCK[0] * (0.8 + lum) + LAVA[0] * glow * 0.45, ROCK[1] * (0.8 + lum) + LAVA[1] * glow * 0.25, ROCK[2] * (0.8 + lum) + LAVA[2] * glow * 0.1);
      }
    }

    // ---- lava bombs: thrown out of the crater, arcing and cooling as they fall ----
    const kNow = Math.floor(t / BOMB_RATE);
    const kOld = Math.floor((t - BOMB_LIFE) / BOMB_RATE);
    for (let k = kOld; k <= kNow; k++) {
      const a = t - k * BOMB_RATE;
      if (a < 0 || a > BOMB_LIFE) continue;
      const vx = (hash2(k, 1, 31) - 0.5) * 22;
      const vy = 10 + hash2(k, 2, 31) * 14;
      const x = cxScreen + vx * a / 1, y = craterY - 1 - vy * a + 11 * a * a;
      const cool = a / BOMB_LIFE;
      if (y > ROWS || cool > 0.95) continue;
      const k2 = (1 - cool) * flick;
      grid.putZ(x, y, 0.7, cool < 0.3 ? G.star : G.o, LAVA_HOT[0] * k2 + LAVA[0] * cool, LAVA_HOT[1] * k2 * 0.9, LAVA_HOT[2] * k2 * 0.4);
      // a short glowing trail behind
      const ta = a - 0.05;
      grid.putZ(cxScreen + vx * ta, craterY - 1 - vy * ta + 11 * ta * ta, 0.71, G.dot, LAVA[0] * k2 * 0.6, LAVA[1] * k2 * 0.3, 0);
    }

    // ---- the wooded ridge: black, its tree tips rimmed by the glow ----
    for (let x = 0; x < COLS; x++) {
      const wx = Math.round(x + cam * 0.9);
      if (wx < 0 || wx >= WW) continue;
      const top = Math.floor(ridge[wx]);
      for (let y = top; y < groundY; y++) {
        const rim = y === top ? 0.5 * flick : 0;
        grid.putZ(x, y, 0.5, y === top ? (hash2(wx, 2, 3) < 0.5 ? G.hat : G.quote) : 0, RIDGE[0] + LAVA[0] * rim * 0.5, RIDGE[1] + LAVA[1] * rim * 0.25, RIDGE[2] + LAVA[2] * rim * 0.1);
      }
    }

    // ---- the village: houses with lit windows, roofs catching the red light ----
    for (const hs of houses) {
      const x0 = Math.round(hs.x0 - cam), x1 = Math.round(hs.x1 - cam);
      if (x1 < -4 || x0 > COLS + 4) continue;
      const base = groundY, top = base - hs.h;
      const mid = (x0 + x1) / 2, half = (x1 - x0) / 2 + 1;
      const roofH = Math.ceil(half * 0.55);
      for (let y = top - roofH; y < base; y++) {
        for (let x = x0 - 1; x <= x1 + 1; x++) {
          if (y < top) {
            const reach = ((y - (top - roofH)) / roofH) * half;
            if (Math.abs(x - mid) > reach + 0.5) continue;
            const edge = Math.abs(x - mid) > reach - 0.7;
            const lit = (x < mid ? 0.7 : 0.35) * flick; // the side facing the volcano glows
            grid.putZ(x, y, 0.3, edge ? (x < mid ? G.fwd : G.back) : 0, HOUSE[0] + LAVA[0] * lit * 0.5, HOUSE[1] + LAVA[1] * lit * 0.2, HOUSE[2] + LAVA[2] * lit * 0.08);
          } else if (x >= x0 && x <= x1) {
            const win = y === top + 1 && (x - x0) % 3 === 1 && x < x1 - 0.5;
            const fl = 0.8 + 0.2 * Math.sin(t * 2.3 + hs.ph + x);
            if (win) grid.putZ(x, y, 0.3, G.lower, WINDOW[0] * fl, WINDOW[1] * fl * 0.75, WINDOW[2] * fl * 0.4);
            else grid.putZ(x, y, 0.3, x === x0 || x === x1 ? G.bar : 0, HOUSE[0] * 2 + LAVA[0] * 0.1 * flick, HOUSE[1] * 2, HOUSE[2] * 2);
          }
        }
      }
      if (hs.church) {
        // a steeple with a cross
        const sx = Math.round(mid);
        for (let y = top - roofH - 5; y < top - roofH; y++) grid.putZ(sx, y, 0.29, G.bar, HOUSE[0] * 2 + LAVA[0] * 0.3 * flick, HOUSE[1] * 2 + LAVA[1] * 0.1, HOUSE[2] * 2);
        grid.putZ(sx, top - roofH - 6, 0.29, G.plus, LAVA[0] * 0.6 * flick, LAVA[1] * 0.3, 0.05);
      }
    }
    // the ground in front: a lane lit by the windows and the eruption
    for (let y = groundY; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const h = hash2(x + Math.round(cam), y, 41);
        if (h > 0.35) continue;
        const k = 0.12 + 0.15 * flick * (1 - (y - groundY) / (ROWS - groundY));
        grid.putZ(x, y, 0.2, h < 0.1 ? G.quote : G.dot, ROCK[0] * 2 + LAVA[0] * k * 0.4, ROCK[1] * 2 + LAVA[1] * k * 0.15, ROCK[2] * 2);
      }
    }

    // ---- embers drifting down at three depths: the near ones bigger, faster, brighter ----
    for (let i = 0; i < EMBERS; i++) {
      const layer = i % 3; // 0 far, 2 near
      const z = 0.85 - layer * 0.35;
      const sp = 2 + layer * 3;
      const x = ((hash2(i, 1, 51) * (COLS + 20) - cam * (0.4 + layer * 0.3) + Math.sin(t * 0.7 + i) * 3) % (COLS + 20) + COLS + 20) % (COLS + 20) - 10;
      const y = (hash2(i, 2, 51) * ROWS + t * sp) % ROWS;
      const k = (0.3 + layer * 0.3) * (0.6 + 0.4 * Math.sin(t * 6 + i * 1.7)) * flick;
      grid.putZ(x, y, z, layer === 2 ? G.star : layer === 1 ? G.o : G.mid, EMBER[0] * k, EMBER[1] * k, EMBER[2] * k);
    }
  },
};
