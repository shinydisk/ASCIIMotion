// scenes/fireworks.js — phase 1 (2D)
// Fireworks over a sleeping city. Every shell is a pure function of time: a rocket climbs,
// bursts, and each spark follows a closed-form ballistic path with air drag and gravity.
// Trails are the same path sampled a little in the past, so nothing is stored between frames.
// The flashes light the drifting smoke and the façades, and the river mirrors it all.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const SKY_TOP = hex('#03030c');
const SKY_LOW = hex('#0d0a24');
const STAR = hex('#b8c0ff');
const WALL = hex('#05060c');
const WINDOW = hex('#ffb85c');
const BEACON = hex('#ff3030');
const WATER = [0.55, 0.7, 1.05]; // the river cools and dims what it reflects

// spark colours, picked in pairs: the second one is what a spark turns into as it ages
const COLORS = [hex('#ff4fa3'), hex('#3fe0ff'), hex('#ffd26b'), hex('#b86bff'), hex('#7dff8a'), hex('#ff7a3c'), hex('#ff5050')];
const GOLD = hex('#ffc35c');

const PERIOD = 0.62; // a new shell every PERIOD seconds
const LIFE = 5.2; // a shell is over LIFE seconds after its launch
const MAX_BURSTS = 8;
const SPARK = " .·:+*#"; // small glyphs: colour and bloom carry the brightness
const WAVES = ' .-~=';

let noise;
let rampSpark, rampSmoke, rampWave;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let shore; // first river row
let Lr, Lg, Lb; // light accumulated this frame, per cell
let smoke; // precomputed smoke density, twice as wide as the screen so it can drift
let skyline; // per column: roof row
let panes; // per cell: 1 where a dark window pane sits (glass reflects the flashes)
let windows = []; // lit windows: x, y, phase
let beacons = [];
let stars = [];
// bursts flashing this frame (for lighting smoke and façades)
const fx = new Float32Array(MAX_BURSTS), fy = new Float32Array(MAX_BURSTS), ff = new Float32Array(MAX_BURSTS);
const fr = new Float32Array(MAX_BURSTS), fg = new Float32Array(MAX_BURSTS), fb = new Float32Array(MAX_BURSTS);
let nFlash = 0;

// a shell is described by hashes of its index: where, how high, what kind, which colours
function shellRand(k, j) {
  return hash2(k, j, 911);
}

// add light to one cell of the sky
function splat(x, y, lum, c) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= COLS || y >= shore) return;
  const i = y * COLS + x;
  Lr[i] += c[0] * lum;
  Lg[i] += c[1] * lum;
  Lb[i] += c[2] * lum;
}

const tmp = [0, 0, 0];
// one shell: the rocket climbs on an eased curve, then its sparks fly out, droop and fade
function drawShell(k, t) {
  const t0 = k * PERIOD + shellRand(k, 0) * PERIOD * 0.6;
  const age = t - t0;
  if (age < 0 || age > LIFE) return;

  const x0 = COLS * (0.12 + shellRand(k, 1) * 0.76);
  const apex = ROWS * (0.2 + shellRand(k, 2) * 0.24);
  const rise = 0.9 + shellRand(k, 3) * 0.4;
  const kind = shellRand(k, 4); // < 0.5 peony, < 0.75 ring, else willow
  const c1 = COLORS[(shellRand(k, 5) * COLORS.length) | 0];
  const c2 = COLORS[(shellRand(k, 6) * COLORS.length) | 0];
  const lean = (shellRand(k, 7) - 0.5) * 6;

  // the rocket: a bright head and a short flickering tail
  if (age < rise) {
    const u = age / rise;
    for (let s = 0; s < 6; s++) {
      const us = Math.max(0, u - s * 0.03);
      const e = 1 - (1 - us) * (1 - us);
      const y = shore - (shore - apex) * e;
      const x = x0 + lean * e + (hash2(k, s, (t * 30) | 0) - 0.5) * (s > 0 ? 1 : 0);
      const lum = s === 0 ? 0.9 : 0.35 * (1 - s / 6) * hash2(s, k, (t * 24) | 0);
      splat(x, y, lum, GOLD);
    }
    return;
  }

  const a = age - rise; // time since the burst
  const bx = x0 + lean;
  const willow = kind >= 0.75;
  const ring = kind >= 0.5 && !willow;
  const n = willow ? 46 : ring ? 40 : 64;
  const speed = ROWS * (willow ? 0.32 : 0.42) * (0.8 + shellRand(k, 8) * 0.4);
  const drag = willow ? 1.6 : 1.9;
  const grav = ROWS * (willow ? 0.16 : 0.1);
  const life = willow ? 3.6 : 2.3;
  const trail = willow ? 12 : 6;
  const step = willow ? 0.07 : 0.045;
  const tilt = 0.35 + shellRand(k, 9) * 0.5; // rings are seen at an angle

  // the burst flash, remembered for lighting smoke and walls
  if (a < 0.8 && nFlash < MAX_BURSTS) {
    const f = Math.exp(-a * 4.5);
    const c = willow ? GOLD : c1;
    fx[nFlash] = bx; fy[nFlash] = apex; ff[nFlash] = f;
    fr[nFlash] = c[0]; fg[nFlash] = c[1]; fb[nFlash] = c[2];
    nFlash++;
  }

  for (let i = 0; i < n; i++) {
    const h1 = hash2(k, i, 17);
    const h2 = hash2(k, i, 29);
    const ang = (i / n) * TAU + h1 * 0.25;
    let sp = speed;
    let vx, vy;
    if (ring) {
      sp *= 0.95 + h2 * 0.1;
      vx = Math.cos(ang) * sp;
      vy = Math.sin(ang) * sp * tilt;
    } else {
      // a sphere seen from afar: directions spread over a ball, so the rim is densest
      const r = Math.sqrt(1 - h2 * h2);
      vx = Math.cos(ang) * sp * r;
      vy = Math.sin(ang) * sp * r;
    }
    const lifeI = life * (0.8 + h1 * 0.35);
    const col = willow ? GOLD : null;

    for (let s = 0; s < trail; s++) {
      const as = a - s * step;
      if (as < 0) break;
      const q = as / lifeI;
      if (q >= 1) continue;
      const E = (1 - Math.exp(-drag * as)) / drag;
      const x = bx + (vx * E) / ASPECT;
      const y = apex + vy * E + (grav * (as - E)) / drag;
      let lum = Math.pow(1 - q, 1.4) * (1 - s / trail);
      if (s === 0) lum *= 1.25;
      if (as < 0.1) lum *= 1.5; // the very first instants are blinding
      if (q > 0.55 && hash2(i, s, (t * 18) | 0) < 0.45) lum *= 0.25; // dying sparks crackle
      let c = col;
      if (!c) {
        // peonies and rings change colour halfway through their life
        const m = clamp((q - 0.35) * 3);
        tmp[0] = c1[0] + (c2[0] - c1[0]) * m;
        tmp[1] = c1[1] + (c2[1] - c1[1]) * m;
        tmp[2] = c1[2] + (c2[2] - c1[2]) * m;
        c = tmp;
      }
      splat(x, y, lum, c);
    }
  }
}

export default {
  id: 'fireworks',
  title: 'Fireworks',
  phase: 1,
  options: { bg: [0.012, 0.01, 0.03], glow: 0.8, fontSize: 10, captureCols: 130, captureRows: 52 },

  // lay out the river, the sleeping skyline, its few lit windows, stars and the smoke field
  init({ grid, rand, noise: n }) {
    noise = n;
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampSpark = compileRamp(grid, SPARK);
    rampSmoke = compileRamp(grid, RAMPS.soft);
    rampWave = compileRamp(grid, WAVES);
    G = { wall: grid.glyph('█'), pane: grid.glyph('▒'), win: grid.glyph('▄'), roof: grid.glyph('▄'), mast: grid.glyph('|'), dot: grid.glyph('.'), plus: grid.glyph('+'), quay: grid.glyph('=') };

    shore = Math.round(ROWS * 0.74);
    const n2 = COLS * ROWS;
    Lr = new Float32Array(n2);
    Lg = new Float32Array(n2);
    Lb = new Float32Array(n2);

    // smoke: soft fbm blobs, thicker low in the sky where old bursts drift
    smoke = new Float32Array(COLS * 2 * shore);
    for (let y = 0; y < shore; y++) {
      for (let x = 0; x < COLS * 2; x++) {
        const d = noise.fbm2(x * 0.03 + noise.n2(x * 0.05, y * 0.1) * 1.5, y * 0.08, 4); // warped so blobs stay round
        const band = 0.5 + 0.5 * (y / shore);
        smoke[y * COLS * 2 + x] = clamp((d - 0.47) * 2) * band * 0.7;
      }
    }

    // skyline: blocks of varying width and height, a few towers
    skyline = new Float32Array(COLS);
    panes = new Uint8Array(COLS * ROWS);
    windows = [];
    beacons = [];
    let x = 0;
    while (x < COLS) {
      const w = 4 + ((rand() * 9) | 0);
      const tower = rand() < 0.15;
      const h = Math.round(ROWS * (tower ? 0.16 + rand() * 0.08 : 0.04 + rand() * 0.1));
      const top = shore - 1 - h;
      for (let i = x; i < Math.min(COLS, x + w); i++) skyline[i] = top;
      // a sleeping city: a grid of dark panes, only a handful still lit
      for (let wy = top + 2; wy < shore - 1; wy += 2) {
        for (let wx = x + 1; wx < Math.min(COLS, x + w - 1); wx += 2) {
          if (rand() < 0.07) windows.push({ x: wx, y: wy, ph: rand() * TAU, warm: 0.5 + rand() * 0.5 });
          else panes[wy * COLS + wx] = 1;
        }
      }
      // towers carry a mast with a red beacon
      if (tower) {
        const mx = x + (w >> 1);
        const mh = 2 + ((rand() * 3) | 0);
        if (mx < COLS) {
          beacons.push({ x: mx, y: top - mh - 1, mast: mh, ph: rand() * TAU });
        }
      }
      x += w + (rand() < 0.3 ? 1 : 0);
    }
    for (let i = 0; i < COLS; i++) if (!skyline[i]) skyline[i] = shore - 1;

    stars = [];
    const count = Math.round(COLS * shore * 0.008);
    for (let i = 0; i < count; i++) stars.push({ x: (rand() * COLS) | 0, y: (rand() * shore * 0.8) | 0, ph: rand() * TAU, sp: 0.5 + rand() * 1.5 });
  },

  // nothing to simulate: every spark is computed from the clock
  update() {},

  // sky light → glyphs, then the city, then the river as a rippled mirror of the rows above
  render(grid, t) {
    Lr.fill(0);
    Lg.fill(0);
    Lb.fill(0);
    nFlash = 0;
    const kNow = Math.floor(t / PERIOD);
    for (let k = kNow - Math.ceil(LIFE / PERIOD) - 1; k <= kNow; k++) drawShell(k, t);

    const { chars, r, g, b } = grid;
    const drift = (t * 1.2) % COLS;

    // sky: gradient-free dark, stars, smoke lit by the flashes, then the sparks themselves
    for (let y = 0; y < shore; y++) {
      const v = y / shore;
      const ar = SKY_TOP[0] + (SKY_LOW[0] - SKY_TOP[0]) * v;
      const ag = SKY_TOP[1] + (SKY_LOW[1] - SKY_TOP[1]) * v;
      const ab = SKY_TOP[2] + (SKY_LOW[2] - SKY_TOP[2]) * v;
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        const lr = Lr[i], lg = Lg[i], lb = Lb[i];
        const lum = Math.max(lr, lg, lb);
        if (lum > 0.06) {
          const gl = rampGlyph(rampSpark, clamp(0.1 + lum * 0.55));
          const k = lum > 1 ? 1 / lum : 1;
          // the hottest cores whiten a little
          const w = clamp(lum - 1.2) * 0.3;
          grid.put(x, y, gl, (lr * k + w) * 1.1, (lg * k + w) * 1.1, (lb * k + w) * 1.1);
          continue;
        }
        if (y >= skyline[x]) continue;
        // smoke catches the light of nearby bursts
        const sd = smoke[y * COLS * 2 + ((x + drift) | 0) % (COLS * 2)];
        if (sd > 0.02) {
          let sr = ar * 0.6, sg = ag * 0.6, sb = ab * 0.6; // unlit smoke is almost invisible
          for (let j = 0; j < nFlash; j++) {
            const dx = (x - fx[j]) * ASPECT, dy = y - fy[j];
            const d2 = (dx * dx + dy * dy) / (ROWS * ROWS * 0.05);
            if (d2 > 6) continue;
            const f = ff[j] * Math.exp(-d2) * 0.9;
            sr += fr[j] * f;
            sg += fg[j] * f;
            sb += fb[j] * f;
          }
          const sl = sd * Math.max(sr, sg, sb) * 2.2;
          if (sl > 0.03) {
            grid.put(x, y, rampGlyph(rampSmoke, clamp(sl * 1.6)), sr * sd * 1.3, sg * sd * 1.3, sb * sd * 1.3);
            continue;
          }
        }
        if (lum > 0.015) grid.put(x, y, G.dot, lr, lg, lb);
      }
    }
    for (const s of stars) {
      const i = s.y * COLS + s.x;
      if (chars[i] !== 0 || s.y >= skyline[s.x]) continue;
      const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      grid.put(s.x, s.y, tw > 0.85 ? G.plus : G.dot, STAR[0] * (0.2 + 0.3 * tw), STAR[1] * (0.2 + 0.3 * tw), STAR[2] * (0.2 + 0.3 * tw));
    }

    // the city: dark walls tinted by the flashes above them
    let flR = 0, flG = 0, flB = 0;
    for (let j = 0; j < nFlash; j++) {
      flR += fr[j] * ff[j];
      flG += fg[j] * ff[j];
      flB += fb[j] * ff[j];
    }
    for (let x = 0; x < COLS; x++) {
      let lr = 0, lg = 0, lb = 0;
      for (let j = 0; j < nFlash; j++) {
        const d = Math.abs(x - fx[j]) / COLS;
        const f = ff[j] * Math.exp(-d * d * 18) * 0.28;
        lr += fr[j] * f;
        lg += fg[j] * f;
        lb += fb[j] * f;
      }
      const top = skyline[x] | 0;
      for (let y = top; y < shore; y++) {
        const fall = 1 - ((y - top) / (shore - top + 1)) * 0.7; // roofs catch more light than the street
        if (y === top) grid.put(x, y, G.roof, WALL[0] * 3 + lr * 2, WALL[1] * 3 + lg * 2, WALL[2] * 3 + lb * 2);
        else if (panes[y * COLS + x]) grid.put(x, y, G.pane, 0.025 + lr * 1.6 * fall, 0.03 + lg * 1.6 * fall, 0.05 + lb * 1.6 * fall);
        else grid.put(x, y, G.wall, WALL[0] + lr * fall * 0.6, WALL[1] + lg * fall * 0.6, WALL[2] + lb * fall * 0.6);
      }
    }
    for (const w of windows) {
      const on = 0.75 + 0.25 * Math.sin(t * 0.7 + w.ph);
      const k = w.warm * on;
      grid.put(w.x, w.y, G.win, WINDOW[0] * k, WINDOW[1] * k, WINDOW[2] * k);
    }
    for (const bc of beacons) {
      const p = Math.pow(Math.max(0, Math.sin(t * 2.4 + bc.ph)), 8);
      for (let m = 1; m <= bc.mast; m++) grid.put(bc.x, bc.y + m, G.mast, 0.1, 0.1, 0.14);
      grid.put(bc.x, bc.y, G.plus, BEACON[0] * (0.25 + p), BEACON[1] * (0.25 + p), BEACON[2] * (0.25 + p));
    }
    // the quay
    for (let x = 0; x < COLS; x++) grid.put(x, shore - 1, G.quay, 0.07 + flR * 0.05, 0.07 + flG * 0.05, 0.1 + flB * 0.05);

    // river: each row mirrors a row above, shifted by a slow ripple, broken by waves
    const mirror = (shore - 2) / (ROWS - shore); // the whole sky folds into the river
    for (let y = shore; y < ROWS; y++) {
      const depth = y - shore; // 0 at the quay
      const src = shore - 2 - Math.round(depth * mirror);
      if (src < 0) break;
      const amp = 0.6 + depth * 0.35;
      const off = Math.round((noise.n2(y * 0.35, t * 0.5) - 0.5) * 2 * amp);
      const fade = 1.0 * (1 - (depth / (ROWS - shore)) * 0.45);
      const tick = (t * 5) | 0;
      for (let x = 0; x < COLS; x++) {
        const sx = x + off;
        if (sx < 0 || sx >= COLS) continue;
        const si = src * COLS + sx;
        if (chars[si] === 0) continue;
        if (hash2(x, y, tick + (x >> 3)) < 0.15) continue; // broken by little waves
        const cr = r[si] * WATER[0] * fade, cg = g[si] * WATER[1] * fade, cb = b[si] * WATER[2] * fade;
        const lum = Math.max(cr, cg, cb);
        if (lum < 0.025) continue;
        grid.put(x, y, rampWave[1 + Math.min(3, (lum * 6) | 0)], cr, cg, cb);
      }
    }
  },
};
