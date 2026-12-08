// scenes/lantern-festival.js — phase 2 (2.5D)
// A lantern festival over a mountain lake. Hundreds of paper lanterns rise from the water at every
// depth: the near ones are big, bright and fast, the far ones a dust of warm dots. A pagoda and a
// shore of sleeping houses sit between misty mountains and the lake, the camera drifts slowly so the
// layers slide at their own speeds, and the lake mirrors it all in long, rippled streaks.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, slopeChar, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';
import { createMoon, drawMoon } from '../engine/moon.js';

const SKY_TOP = hex('#070a22');
const SKY_LOW = hex('#3a1e3e');
const HORIZON_GLOW = hex('#ff8a4a');
const STAR = hex('#d0d6ff');
const MOON = hex('#ffeacc');
const MTN_FAR = hex('#2a2346');
const MTN_NEAR = hex('#1a1630');
const SHORE = hex('#0e0c18');
const PAGODA = hex('#4a1e22');
const ROOF = hex('#2a1a24');
const WINDOW = hex('#ffb050');
const LANTERN = hex('#ff9a3a');
const LANTERN_HOT = hex('#ffe08a');
const WATER = hex('#141a3a');

const COUNT = 460;
const CYCLE = 26; // seconds for a lantern to rise out of sight; then it starts again
const LZ = new Float32Array(COUNT), LX = new Float32Array(COUNT), LP = new Float32Array(COUNT), LS = new Float32Array(COUNT), LW = new Float32Array(COUNT);
// this frame's lantern positions, so the reflection pass and the near pass agree
const PX = new Float32Array(COUNT), PY = new Float32Array(COUNT), PB = new Float32Array(COUNT);
const ORDER = new Int16Array(COUNT); // far to near

let rampSoft, rampFine;
let G;
let noise;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let horizon;
let WW; // world width: wider than the screen so the camera can drift
let mtnFar, mtnNear, shore; // per world column: top row of each layer
let pagoda = []; // baked pagoda cells: { x, y, g, r, g, b }
let houses = []; // windows on the far shore
let stars = [];
let moon;

export default {
  id: 'lantern-festival',
  title: 'Lantern Festival',
  phase: 2,
  options: { bg: [0.02, 0.02, 0.06], glow: 0.8, fontSize: 10, captureCols: 130, captureRows: 52 },

  // mountains, shore and pagoda in world space; every lantern gets a depth, a lane and a clock
  init({ grid, rand, noise: n }) {
    noise = n;
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampSoft = compileRamp(grid, RAMPS.soft);
    rampFine = compileRamp(grid, ' .:;+=*#%');
    G = {
      dot: grid.glyph('.'), mid: grid.glyph('·'), plus: grid.glyph('+'), o: grid.glyph('o'), at: grid.glyph('@'), bullet: grid.glyph('•'),
      lp: grid.glyph('('), rp: grid.glyph(')'), tick: grid.glyph("'"), under: grid.glyph('_'), fwd: grid.glyph('/'), back: grid.glyph('\\'),
      bar: grid.glyph('|'), lower: grid.glyph('▄'), hat: grid.glyph('^'), eq: grid.glyph('='), dash: grid.glyph('-'),
    };
    horizon = Math.round(ROWS * 0.6);
    WW = COLS + 60;

    mtnFar = new Float32Array(WW);
    mtnNear = new Float32Array(WW);
    shore = new Float32Array(WW);
    for (let x = 0; x < WW; x++) {
      mtnFar[x] = horizon - ROWS * (0.05 + Math.pow(noise.fbm2(x * 0.02, 1.3, 4), 1.6) * 0.75);
      mtnNear[x] = horizon - ROWS * (0.02 + Math.pow(noise.fbm2(x * 0.035 + 9, 4.1, 3), 1.5) * 0.3);
      shore[x] = horizon - 1 - noise.fbm2(x * 0.15, 8.8, 2) * 2.2; // tree line along the far shore
    }

    // the pagoda: five tiers, each roof wider than the one above, eaves turned up at the tips
    pagoda = [];
    const pcx = Math.round(WW * 0.62);
    let y = horizon - 1;
    const tiers = 4;
    for (let k = 0; k < tiers; k++) {
      const w = Math.round((5.2 - k * 1.1) / ASPECT / 1.6); // body half-width in columns
      const bodyH = 1;
      for (let r = 0; r < bodyH; r++, y--) {
        for (let x = pcx - w; x <= pcx + w; x++) {
          const win = r === 0 && (x - pcx) % 2 === 0 && Math.abs(x - pcx) < w - 1;
          pagoda.push({ x, y, g: win ? G.lower : x === pcx - w || x === pcx + w ? G.bar : 0, k: win ? 2 : 1 });
        }
      }
      const roofW = w + 2;
      for (let x = pcx - roofW; x <= pcx + roofW; x++) pagoda.push({ x, y, g: x === pcx - roofW ? G.fwd : x === pcx + roofW ? G.back : G.under, k: 0 });
      pagoda.push({ x: pcx - roofW - 1, y: y - 1, g: G.fwd, k: 0 });
      pagoda.push({ x: pcx + roofW + 1, y: y - 1, g: G.back, k: 0 });
      y -= 1;
    }
    for (let r = 0; r < 2; r++) pagoda.push({ x: pcx, y: y - r, g: r === 1 ? G.hat : G.bar, k: 0 }); // the spire

    houses = [];
    for (let k = 0; k < 14; k++) houses.push({ x: (rand() * WW) | 0, ph: rand() * TAU });

    stars = [];
    for (let i = 0; i < Math.round(COLS * horizon * 0.01); i++) stars.push({ x: (rand() * COLS) | 0, y: (rand() * horizon * 0.65) | 0, ph: rand() * TAU, sp: 0.5 + rand() * 1.5 });
    moon = createMoon(grid, noise, { x: COLS * 0.14, y: ROWS * 0.12, r: ROWS * 0.05, phase: 0.35, light: 0.4, color: MOON, halo: [0.5, 0.4, 0.45], haloK: 0.35 });

    // lanterns: most of them far away, a handful close; each with its own lane, clock and sway
    for (let i = 0; i < COUNT; i++) {
      LZ[i] = Math.pow(rand(), 0.6); // 0 = near, 1 = far
      LX[i] = rand() * (WW + 40) - 20;
      LP[i] = rand() * CYCLE;
      LS[i] = 0.7 + rand() * 0.6;
      LW[i] = rand() * TAU;
    }
    for (let i = 0; i < COUNT; i++) ORDER[i] = i;
    ORDER.sort((a, b) => LZ[b] - LZ[a]);
  },

  // nothing to simulate: lanterns rise along closed-form paths, the camera drifts on a sine
  update() {},

  // sky → stars, moon → mountains → shore, pagoda → far lanterns → lake mirror → near lanterns
  render(grid, t) {
    const cam = 30 + Math.sin(t * 0.07) * 24; // world column at the left edge of the screen

    // ---- the sky: indigo above, plum then lantern-orange toward the horizon ----
    for (let y = 0; y < horizon; y++) {
      const v = y / horizon;
      const glow = smoothstep(0.45, 1, v);
      for (let x = 0; x < COLS; x++) {
        if (hash2(x, y, 3) > 0.12 + glow * 0.7) continue;
        const k = 0.4 + glow * 0.9;
        grid.putZ(x, y, 1, glow > 0.55 ? G.mid : G.dot, (SKY_TOP[0] + (SKY_LOW[0] - SKY_TOP[0]) * v + HORIZON_GLOW[0] * glow * 0.3) * k * 2, (SKY_TOP[1] + (SKY_LOW[1] - SKY_TOP[1]) * v + HORIZON_GLOW[1] * glow * 0.15) * k * 2, (SKY_TOP[2] + (SKY_LOW[2] - SKY_TOP[2]) * v + HORIZON_GLOW[2] * glow * 0.06) * k * 2);
      }
    }
    for (const s of stars) {
      const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      grid.putZ(s.x, s.y, 0.99, tw > 0.85 ? G.plus : G.dot, STAR[0] * (0.25 + 0.4 * tw), STAR[1] * (0.25 + 0.4 * tw), STAR[2] * (0.3 + 0.4 * tw));
    }
    drawMoon(grid, moon, 0.98);

    // ---- mountains: two misty ranges, the far one barely moving ----
    for (let x = 0; x < COLS; x++) {
      const wf = clampIdx(x + cam * 0.15), wn = clampIdx(x + cam * 0.35);
      for (let y = Math.floor(mtnFar[wf]); y < horizon; y++) {
        const d = (y - mtnFar[wf]) / (horizon - mtnFar[wf]);
        const mist = smoothstep(0.3, 1, d); // fog pools at their feet
        grid.putZ(x, y, 0.9, y === Math.floor(mtnFar[wf]) ? crest(mtnFar[clampIdx(wf + 1)] - mtnFar[clampIdx(wf - 1)]) : hash2(x, y, 9) < 0.15 + mist * 0.5 ? G.mid : 0, MTN_FAR[0] * (1.8 + mist * 1.5) + HORIZON_GLOW[0] * mist * 0.15, MTN_FAR[1] * (1.8 + mist * 1.5) + HORIZON_GLOW[1] * mist * 0.07, MTN_FAR[2] * (1.8 + mist * 1.5));
      }
      for (let y = Math.floor(mtnNear[wn]); y < horizon; y++) {
        const d = (y - mtnNear[wn]) / Math.max(1, horizon - mtnNear[wn]);
        grid.putZ(x, y, 0.8, y === Math.floor(mtnNear[wn]) ? crest(mtnNear[clampIdx(wn + 1)] - mtnNear[clampIdx(wn - 1)]) : hash2(x, y, 11) < d * 0.35 ? G.dot : 0, MTN_NEAR[0] * (2 + d) + HORIZON_GLOW[0] * d * 0.08, MTN_NEAR[1] * (2 + d), MTN_NEAR[2] * (2 + d));
      }
    }

    // ---- the far shore: a black tree line with warm windows, and the pagoda ----
    const shoreShift = cam * 0.6;
    for (let x = 0; x < COLS; x++) {
      const w = clampIdx(x + shoreShift);
      for (let y = Math.floor(shore[w]); y < horizon; y++) grid.putZ(x, y, 0.6, y === Math.floor(shore[w]) && hash2(w, 1, 5) < 0.5 ? G.hat : 0, SHORE[0] * 2, SHORE[1] * 2, SHORE[2] * 2.4);
    }
    for (const h of houses) {
      const x = Math.round(h.x - shoreShift);
      if (x < 0 || x >= COLS) continue;
      const fl = 0.75 + 0.25 * Math.sin(t * 2 + h.ph);
      grid.putZ(x, horizon - 1, 0.59, G.lower, WINDOW[0] * fl, WINDOW[1] * fl * 0.75, WINDOW[2] * fl * 0.4);
    }
    for (const p of pagoda) {
      const x = Math.round(p.x - shoreShift);
      if (x < 0 || x >= COLS || p.y < 0) continue;
      if (p.k === 2) {
        const fl = 0.8 + 0.2 * Math.sin(t * 3 + p.x);
        grid.putZ(x, p.y, 0.55, p.g, WINDOW[0] * fl, WINDOW[1] * fl * 0.7, WINDOW[2] * fl * 0.35);
      } else {
        const c = p.k === 0 ? ROOF : PAGODA;
        const rim = p.k === 0 ? 0.35 : 0; // roof edges catch the lanterns' glow
        grid.putZ(x, p.y, 0.55, p.g, c[0] * 1.4 + LANTERN[0] * rim, c[1] * 1.4 + LANTERN[1] * rim * 0.6, c[2] * 1.4 + LANTERN[2] * rim * 0.3);
      }
    }

    // ---- lanterns: where each one is now ----
    for (let i = 0; i < COUNT; i++) {
      const z = LZ[i];
      const age = (t * LS[i] + LP[i]) % CYCLE;
      const speed = 0.9 + (1 - z) * 2.2; // the near ones rise faster on screen
      const startY = horizon + (1 - z) * (ROWS - horizon) * 0.7;
      PY[i] = startY - age * speed;
      PX[i] = LX[i] - cam * (1 - z * 0.85) + Math.sin(t * 0.4 + LW[i]) * (1.5 - z); // parallax, and a slow sway
      PB[i] = (0.75 + 0.25 * Math.sin(t * (3 + LS[i] * 3) + LW[i] * 3)) * smoothstep(0, 1.5, age); // flicker, and a soft birth
    }
    // the far half and every lantern above the lake: drawn before the mirror so the water reflects them
    for (let k = 0; k < COUNT; k++) {
      const i = ORDER[k];
      if (PY[i] < horizon) drawLantern(grid, i, t);
    }

    // ---- the lake: a stretched, rippled mirror of everything above the horizon ----
    for (let y = horizon; y < ROWS; y++) {
      const d = y - horizon;
      const near = d / (ROWS - horizon);
      const src = horizon - 1 - Math.floor(d * 0.75);
      if (src < 0) continue;
      for (let x = 0; x < COLS; x++) {
        const wob = Math.round(Math.sin(y * 1.3 + t * 2 + x * 0.05) * (0.6 + near * 1.6)); // ripples bend it more up close
        const sx = Math.min(COLS - 1, Math.max(0, x + wob));
        const j = src * COLS + sx;
        const ch = grid.chars[j];
        const band = 0.5 + 0.5 * Math.sin(y * 2.1 + x * 0.12 - t * 1.4);
        let r = WATER[0] * (0.6 + band * 0.4), g = WATER[1] * (0.6 + band * 0.4), b = WATER[2] * (0.6 + band * 0.4);
        let gl = band > 0.85 && hash2(x, y, 13) < 0.3 ? G.dash : 0;
        if (ch !== 0 && hash2(x, y, 17) < 0.92 - near * 0.2) {
          const k = 0.8 - near * 0.25;
          r += grid.r[j] * k;
          g += grid.g[j] * k * 0.9;
          b += grid.b[j] * k * 0.85;
          gl = grid.r[j] > 0.5 ? G.bar : G.dash; // bright lights smear into vertical streaks
        }
        if (gl === 0) continue;
        grid.putZ(x, y, 0.5, gl, r, g, b);
      }
    }

    // ---- the near lanterns still low over the water: in front of everything ----
    for (let k = 0; k < COUNT; k++) {
      const i = ORDER[k];
      if (PY[i] >= horizon) drawLantern(grid, i, t);
    }
  },
};

// a crest glyph that follows the ridge: _ on flats, / and \ on slopes
function crest(dy) {
  const ch = slopeChar(1, dy);
  return ch === '-' ? G.under : ch === '/' ? G.fwd : ch === '\\' ? G.back : G.bar;
}

const clampIdx = (w) => {
  const i = Math.round(w);
  return i < 0 ? 0 : i >= WW ? WW - 1 : i;
};

// one lantern: big paper body with a flame and a halo up close, a warm dot far away
function drawLantern(grid, i, t) {
  const z = LZ[i];
  const x = Math.round(PX[i]), y = Math.round(PY[i]);
  if (y < -1 || x < -2 || x > COLS + 1) return;
  const b = PB[i] * (1.35 - z * 0.6); // farther = dimmer
  if (b < 0.03) return;
  const zz = 0.05 + z * 0.45; // depth buffer: every lantern floats in front of the far shore (0.55+)
  const haze = z * 0.35; // distance pulls them toward the sky's plum
  const r = LANTERN[0] * b * (1 - haze) + SKY_LOW[0] * haze, g = LANTERN[1] * b * (1 - haze) + SKY_LOW[1] * haze, bl = LANTERN[2] * b * (1 - haze) + SKY_LOW[2] * haze;
  if (z < 0.12) {
    grid.putZ(x - 1, y, zz, G.lp, r * 0.9, g * 0.8, bl * 0.7);
    grid.putZ(x, y, zz, G.at, LANTERN_HOT[0] * b, LANTERN_HOT[1] * b, LANTERN_HOT[2] * b);
    grid.putZ(x + 1, y, zz, G.rp, r * 0.9, g * 0.8, bl * 0.7);
    grid.putZ(x, y + 1, zz, G.tick, LANTERN_HOT[0] * b, LANTERN_HOT[1] * b * 0.8, LANTERN_HOT[2] * b * 0.5);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d2 = dx * dx * ASPECT * ASPECT + dy * dy;
        const h = 0.18 * b * Math.exp(-d2 / 2.5);
        if (h > 0.02) grid.add(x + dx, y + dy, 0, LANTERN[0] * h, LANTERN[1] * h * 0.6, LANTERN[2] * h * 0.3);
      }
    }
  } else if (z < 0.3) {
    grid.putZ(x, y, zz, G.at, r * 1.1, g, bl);
  } else if (z < 0.55) {
    grid.putZ(x, y, zz, G.o, r, g, bl);
  } else if (z < 0.86) {
    grid.putZ(x, y, zz, G.bullet, r, g, bl);
  } else {
    grid.putZ(x, y, zz, G.mid, r, g, bl);
  }
}
