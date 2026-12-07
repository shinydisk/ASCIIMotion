// scenes/lighthouse.js — phase 2 (2.5D)
// A lighthouse on a cliff at night. Its lamp turns: two opposite beams sweep the sky,
// shortening as they swing toward us and flashing when they face us; the air scatters them
// and the fog banks catch them brightest. The moon lays a path of light on the sea,
// a little boat crosses toward the cliff, and waves burst on the black rocks up front.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';
import { createMoon, drawMoon } from '../engine/moon.js';

const SKY_TOP = hex('#02040c');
const SKY_LOW = hex('#13284a');
const STAR = hex('#c8d4ff');
const MOON = hex('#eef2ff');
const MOONLIGHT = hex('#8fa8d8');
const SEA = hex('#1d6a9c');
const FOAM = hex('#d6ecff');
const BEAM = hex('#ffd98a');
const RED = hex('#d8363a');
const WHITE = hex('#dfe3ec');
const GRASS = hex('#2c4a3a');
const ROCK = hex('#5e4c40'); // warm grey-brown: the land must never read as water
const ROCK_LIT = hex('#b8aa98'); // the same rock in full moonlight
const PORT = hex('#ff3a3a');
const STARBOARD = hex('#3aff7a');
const WARM = hex('#ffc070');

const SPIN = 0.6; // lamp turns, radians per second
const CRASH = 3.2; // seconds between two breaking waves
const SPRAY = 110;
const HULL = '\\_____/';

let noise;
let rampHaze, rampSea, rampFoam, rampRock;
let G, hullGlyphs;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let horizon; // first sea row
let cliffTop; // per column: top row of the cliff (ROWS when there is none)
let cliffLeft; // per row: first cliff column (COLS when the row has no cliff)
let rockTop; // per column: top row of the foreground rocks
let headland; // per column: top row of the far headland
let cliffLit; // per cell: static moonlight on the cliff's rock (-1 = empty)
let cliffGl; // per cell: baked rock glyph
let fogTex; // precomputed fog density, twice as wide so it can drift
let moon; // baked once in init
let stars = [];
let moonX, moonY, moonR;
let LX, LY; // the lamp
let towerX, towerBase, towerTop;

export default {
  id: 'lighthouse',
  title: 'Lighthouse',
  phase: 2,
  options: { bg: [0.008, 0.014, 0.03], glow: 0.75, fontSize: 10, captureCols: 130, captureRows: 52 },

  // carve the cliff, the rocks and the far headland, place the tower and the moon, precompute fog
  init({ grid, rand, noise: n }) {
    noise = n;
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampHaze = compileRamp(grid, ' .·:;+');
    rampSea = compileRamp(grid, ' .-~=≈'.replace('≈', '~'));
    rampFoam = compileRamp(grid, ' .·:*o');
    rampRock = compileRamp(grid, ' .,:;=%#');
    G = {
      dot: grid.glyph('.'), plus: grid.glyph('+'), bar: grid.glyph('|'), under: grid.glyph('_'), dash: grid.glyph('-'),
      eq: grid.glyph('='), lb: grid.glyph('['), rb: grid.glyph(']'), hat: grid.glyph('^'), fwd: grid.glyph('/'),
      back: grid.glyph('\\'), head: grid.glyph('●'), block: grid.glyph('█'), mid: grid.glyph('▓'), quote: grid.glyph('"'),
      comma: grid.glyph(','), tilde: grid.glyph('~'),
    };
    hullGlyphs = grid.glyphs(HULL);

    horizon = Math.round(ROWS * 0.6);
    towerX = Math.round(COLS * 0.8);
    cliffTop = new Float32Array(COLS);
    rockTop = new Float32Array(COLS);
    headland = new Float32Array(COLS);
    for (let x = 0; x < COLS; x++) {
      // the cliff rises on the right, with a shoulder under the tower
      const u = (x - COLS * 0.6) / (COLS * 0.4);
      const shoulder = 1 - Math.min(1, Math.abs(x - towerX) / (COLS * 0.1));
      const rough = (noise.fbm2(x * 0.09, 2.2, 3) - 0.5) * 3;
      cliffTop[x] = u > 0 ? ROWS * 0.66 - smoothstep(0, 0.45, u) * ROWS * 0.2 - shoulder * 1.5 + rough : ROWS;
      // black rocks bottom left, where the waves break
      const rk = 1 - smoothstep(0, COLS * 0.34, x);
      rockTop[x] = rk > 0.03 ? ROWS - 1 - rk * ROWS * 0.22 - (noise.fbm2(x * 0.15, 5.5, 3) - 0.5) * 6 * rk : ROWS;
      // a low headland far away on the left, sitting on the horizon
      const hd = 1 - smoothstep(COLS * 0.02, COLS * 0.3, x);
      headland[x] = horizon - hd * (1.5 + noise.fbm2(x * 0.06, 9.1, 3) * 3.5);
    }
    cliffLeft = new Int16Array(ROWS).fill(COLS);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (cliffTop[x] <= y) {
          cliffLeft[y] = x;
          break;
        }
      }
    }
    // the cliff never moves: bake its strata and moonlight once
    cliffLit = new Float32Array(COLS * ROWS).fill(-1);
    cliffGl = new Uint16Array(COLS * ROWS);
    for (let x = 0; x < COLS; x++) {
      for (let y = Math.ceil(cliffTop[x]); y < ROWS; y++) {
        const i = y * COLS + x;
        const from = x - cliffLeft[y];
        const face = Math.exp(-from / 3.5); // the face toward the moon catches it, fading inward
        const strata = 0.5 + 0.5 * Math.sin(y * 1.7 + noise.n2(x * 0.15, y * 0.2) * 3);
        const crack = strata > 0.93; // thin horizontal seams between the layers
        const h = hash2(x, y, 51);
        if (!crack && face < 0.3 && h > 0.55 + strata * 0.4) continue; // a few holes keep it textured
        const lit = 0.1 + strata * 0.12 + face * 0.75 + (h - 0.5) * 0.08;
        cliffLit[i] = clamp(lit);
        cliffGl[i] = crack ? G.under : rampGlyph(rampRock, clamp(0.35 + lit * 0.8));
      }
    }
    towerBase = Math.round(cliffTop[towerX]);
    towerTop = towerBase - Math.round(ROWS * 0.22);
    LX = towerX;
    LY = towerTop - 1;

    moonX = Math.round(COLS * 0.2);
    moonY = Math.round(ROWS * 0.11);
    moonR = ROWS * 0.075;
    moon = createMoon(grid, noise, { x: moonX, y: moonY, r: moonR, phase: 1, color: MOON, halo: MOONLIGHT, haloK: 0.3 });

    const CW = COLS * 2;
    fogTex = new Float32Array(CW * horizon);
    for (let y = 0; y < horizon; y++) {
      for (let x = 0; x < CW; x++) {
        const band = smoothstep(horizon * 0.15, horizon * 0.6, y) * (1 - smoothstep(horizon * 0.85, horizon, y) * 0.5);
        fogTex[y * CW + x] = clamp((noise.fbm2(x * 0.03, y * 0.14 + 3, 4) - 0.4) * 2.2) * band;
      }
    }

    stars = [];
    const count = Math.round(COLS * horizon * 0.012);
    for (let i = 0; i < count; i++) stars.push({ x: (rand() * COLS) | 0, y: (rand() * horizon * 0.8) | 0, ph: rand() * TAU, sp: 0.4 + rand() * 1.4 });
  },

  // nothing to simulate: the lamp, the sea, the boat and the spray are all functions of time
  update() {},

  // sky, moon, beams in the air and fog → headland → sea → boat → cliff + tower → rocks + spray
  render(grid, t) {
    const CW = COLS * 2;
    const phi = t * SPIN;
    const s1 = Math.sin(phi), c1 = Math.cos(phi);
    const glare = Math.pow(Math.abs(c1), 14); // one of the two beams faces us
    const len = Math.abs(s1) * COLS * 1.1; // beams shorten as they swing toward or away from us
    const fogDrift = (t * 2.5) | 0;

    // ---- sky: haze near the horizon, fog banks, and the two beams scattering in them ----
    for (let y = 0; y < horizon; y++) {
      const v = y / horizon;
      for (let x = 0; x < COLS; x++) {
        const fog = fogTex[y * CW + ((x + fogDrift) % CW)];
        const ax = x - LX;
        const along = Math.abs(ax);
        let beam = 0;
        if (along > 1 && along < len) {
          const width = 0.7 + along * ASPECT * 0.12;
          const cross = Math.abs(y - LY + along * 0.02);
          if (cross < width * 2.2) {
            beam = Math.exp(-(cross * cross) / (width * width)) * Math.pow(1 - along / len, 0.7) * (0.4 + 0.6 * Math.abs(s1));
            if ((ax > 0) !== (s1 > 0)) beam *= 0.75; // the beam on the far side of the lamp is a touch dimmer
          }
        }
        const dx = ax * ASPECT, dy = y - LY;
        const r2 = (dx * dx + dy * dy) / (ROWS * ROWS);
        const halo = r2 < 0.15 ? glare * Math.exp(-r2 * 30) * 0.8 + Math.exp(-r2 * 140) * 0.3 : 0;
        const light = beam + halo;
        const haze = smoothstep(0.6, 1, v) * 0.55; // the sky pales toward the horizon
        const lum = light * (0.45 + fog * 1.3) + fog * 0.1 + haze * 0.3;
        if (lum < 0.075) continue;
        const k = light * (0.6 + fog * 1.2);
        grid.put(x, y, rampGlyph(rampHaze, clamp(lum * 1.4)), SKY_LOW[0] * (fog + haze) + BEAM[0] * k, SKY_LOW[1] * (fog + haze) + BEAM[1] * k * 0.95, SKY_LOW[2] * (fog + haze) * 1.2 + BEAM[2] * k * 0.8);
      }
    }
    for (const s of stars) {
      const i = s.y * COLS + s.x;
      if (grid.chars[i] !== 0) continue;
      const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      grid.put(s.x, s.y, tw > 0.85 ? G.plus : G.dot, STAR[0] * (0.2 + 0.4 * tw), STAR[1] * (0.2 + 0.4 * tw), STAR[2] * (0.25 + 0.4 * tw));
    }

    // ---- the moon and its halo ----
    drawMoon(grid, moon);

    // ---- the far headland: a dark line on the horizon with a few windows ----
    for (let x = 0; x < COLS; x++) {
      const top = Math.floor(headland[x]);
      for (let y = top; y < horizon; y++) grid.putZ(x, y, 0.85, y === top ? G.under : 0, 0.07, 0.09, 0.14);
      if (headland[x] < horizon - 1.5 && hash2(x, 3, 41) < 0.08) {
        const fl = 0.6 + 0.4 * Math.sin(t * 0.7 + x);
        grid.putZ(x, horizon - 1, 0.84, G.dot, WARM[0] * fl * 0.8, WARM[1] * fl * 0.65, WARM[2] * fl * 0.4);
      }
    }

    // ---- the sea: wave rows tightening toward the horizon, the moon's path, the lamp's glitter ----
    for (let y = horizon; y < ROWS; y++) {
      const d = y - horizon + 1;
      const near = 1 - 1 / d; // 0 at the horizon → 1 up close
      const fx = 0.5 / d + 0.12;
      const pathW = 2 + d * 1.25; // reflections widen toward us
      const tick = (t * 7) | 0;
      // the horizon itself: a thin silver line, brightest under the moon
      if (y === horizon) {
        for (let x = 0; x < Math.min(COLS, cliffLeft[y]); x++) {
          const m = Math.exp(-((x - moonX) * (x - moonX)) / 30);
          const k = 0.42 + m * 0.6;
          grid.putZ(x, y, 0.6, m > 0.3 ? G.eq : G.dash, MOONLIGHT[0] * k, MOONLIGHT[1] * k, MOONLIGHT[2] * k * 1.1);
        }
        continue;
      }
      const right = cliffLeft[y];
      for (let x = 0; x < Math.min(COLS, right); x++) {
        const w = Math.sin(x * fx + t * 1.4 + y * 2.1) + 0.6 * Math.sin(x * fx * 2.3 - t * 2.1 + y * 0.7) + 0.4 * Math.sin(x * fx * 0.45 + t * 0.7 + y * 3.3);
        const crest = clamp((w - 0.3) / 1.6);
        const mx = (x - moonX) / pathW;
        // the moon's glitter: a column of silver dashes that shimmer as waves tilt toward us
        let moonPath = 0;
        if (mx > -2.5 && mx < 2.5) moonPath = Math.exp(-mx * mx) * (hash2(x, y, tick + (x >> 2)) < 0.3 ? 0.25 : 0.6 + 0.4 * crest);
        const lx = (x - LX) / (pathW * 0.6);
        const lampPath = glare > 0.02 && lx > -2.5 && lx < 2.5 ? Math.exp(-lx * lx) * glare * (crest > 0.3 ? 1 : 0.1) : 0;
        const lum = 0.12 + crest * 0.35 + moonPath * 0.8 + lampPath;
        if (lum < 0.2 && moonPath < 0.1 && hash2(x, y, 17) < 0.45) continue; // dark troughs stay sparse: they cost cells and show nothing
        const k = lum * (0.55 + near * 0.45);
        grid.putZ(x, y, 0.6, moonPath > 0.35 ? (moonPath > 0.7 ? G.eq : G.dash) : rampGlyph(rampSea, clamp(0.25 + lum * 0.9)),
          SEA[0] * k + MOON[0] * moonPath * 0.9 + BEAM[0] * lampPath * 0.8,
          SEA[1] * k + MOON[1] * moonPath * 0.95 + BEAM[1] * lampPath * 0.7,
          SEA[2] * k * 1.25 + MOON[2] * moonPath * 1.05 + BEAM[2] * lampPath * 0.5);
      }
      // surf where the sea meets the foot of the cliff
      if (right < COLS) {
        const f = 0.5 + 0.4 * (0.5 + 0.5 * Math.sin(t * 2.2 + y * 1.3));
        for (let k = 1; k <= 2; k++) {
          if (right - k >= 0 && (k === 1 || hash2(right - k, y, (t * 5) | 0) < 0.6)) grid.putZ(right - k, y, 0.55, rampGlyph(rampFoam, clamp(f / k)), FOAM[0] * f / k, FOAM[1] * f / k, FOAM[2] * f / k);
        }
      }
    }

    // ---- a small boat heading for the cliff, its lights and their reflections ----
    const bx = Math.round(COLS * 0.6 - ((t * 2 + 30) % (COLS * 0.7)));
    const by = horizon + 2;
    if (bx > -6) {
      for (let j = 0; j < hullGlyphs.length; j++) grid.putZ(bx + j - 3, by, 0.58, hullGlyphs[j], 0.16, 0.18, 0.24);
      grid.putZ(bx, by - 1, 0.58, G.bar, 0.14, 0.14, 0.18);
      grid.putZ(bx, by - 2, 0.58, G.dot, 1, 0.95, 0.8);
      grid.putZ(bx - 2, by - 1, 0.58, G.dot, PORT[0], PORT[1], PORT[2]);
      grid.putZ(bx + 2, by - 1, 0.58, G.dot, STARBOARD[0], STARBOARD[1], STARBOARD[2]);
      for (let k = 1; k <= 3; k++) {
        const f = 0.4 / k;
        grid.putZ(bx - 2, by + k, 0.57, G.bar, PORT[0] * f, PORT[1] * f, PORT[2] * f);
        grid.putZ(bx + 2, by + k, 0.57, G.bar, STARBOARD[0] * f, STARBOARD[1] * f, STARBOARD[2] * f);
      }
    }

    // ---- the cliff: grass on top, layered rock below, lit by the moon on its left face ----
    for (let x = 0; x < COLS; x++) {
      const top = cliffTop[x];
      if (top >= ROWS) continue;
      const slope = cliffTop[Math.min(COLS - 1, x + 1)] - cliffTop[Math.max(0, x - 1)];
      const face = slope > 0.6 ? 1 : 0; // the steep face looks toward the moon
      for (let y = Math.floor(top); y < ROWS; y++) {
        const ly = y - top;
        if (ly < 1) {
          grid.putZ(x, y, 0.5, face ? G.fwd : hash2(x, 1, 9) < 0.5 ? G.quote : G.comma, GRASS[0] * 1.6 + MOONLIGHT[0] * 0.3, GRASS[1] * 1.6 + MOONLIGHT[1] * 0.3, GRASS[2] * 1.6 + MOONLIGHT[2] * 0.34);
          continue;
        }
        // strata baked in init: horizontal bands broken by noise, brighter near the edge facing the moon
        const lit = cliffLit[y * COLS + x];
        if (lit < 0) {
          grid.putZ(x, y, 0.5, 0, 0, 0, 0);
          continue;
        }
        const m = clamp((lit - 0.3) * 1.6); // shadowed brown → moonlit pale grey
        const k = 0.35 + lit * 0.9;
        grid.putZ(x, y, 0.5, cliffGl[y * COLS + x], (ROCK[0] + (ROCK_LIT[0] - ROCK[0]) * m) * k, (ROCK[1] + (ROCK_LIT[1] - ROCK[1]) * m) * k, (ROCK[2] + (ROCK_LIT[2] - ROCK[2]) * m) * k);
      }
    }

    // ---- the tower: tapering, red and white bands, a gallery and the lantern room ----
    for (let y = towerTop; y < towerBase; y++) {
      const q = (y - towerTop) / (towerBase - towerTop);
      const half = 1.2 + q * 1.4;
      const col = ((y - towerTop) >> 2) & 1 ? RED : WHITE;
      for (let x = Math.round(towerX - half); x <= Math.round(towerX + half); x++) {
        const u = (x - (towerX - half)) / (2 * half); // 0 = moonlit left edge, 1 = shadowed right edge
        const k = 0.18 + 0.45 * (1 - u) + glare * 0.25;
        grid.putZ(x, y, 0.45, u < 0.12 ? G.lb : u > 0.88 ? G.rb : G.block, col[0] * k, col[1] * k, col[2] * k);
      }
      if ((y - towerTop) % 6 === 4) grid.putZ(towerX, y, 0.44, G.dot, WARM[0] * 0.7, WARM[1] * 0.55, WARM[2] * 0.3);
    }
    for (let x = towerX - 3; x <= towerX + 3; x++) grid.putZ(x, towerTop, 0.44, G.eq, 0.3, 0.3, 0.36);
    grid.putZ(towerX - 2, LY, 0.44, G.bar, 0.3, 0.3, 0.36);
    grid.putZ(towerX + 2, LY, 0.44, G.bar, 0.3, 0.3, 0.36);
    grid.putZ(towerX - 1, LY - 1, 0.44, G.fwd, 0.35, 0.3, 0.3);
    grid.putZ(towerX, LY - 1, 0.44, G.hat, 0.4, 0.35, 0.35);
    grid.putZ(towerX + 1, LY - 1, 0.44, G.back, 0.35, 0.3, 0.3);
    const lampK = 1 + glare * 1.5;
    grid.putZ(towerX - 1, LY, 0.43, G.mid, BEAM[0] * lampK * 0.6, BEAM[1] * lampK * 0.5, BEAM[2] * lampK * 0.3);
    grid.putZ(towerX, LY, 0.43, G.head, BEAM[0] * lampK, BEAM[1] * lampK, BEAM[2] * lampK);
    grid.putZ(towerX + 1, LY, 0.43, G.mid, BEAM[0] * lampK * 0.6, BEAM[1] * lampK * 0.5, BEAM[2] * lampK * 0.3);

    // ---- foreground rocks: dark brown boulders, a moonlit rim ----
    for (let x = 0; x < COLS; x++) {
      const top = rockTop[x];
      if (top >= ROWS) continue;
      for (let y = Math.floor(top); y < ROWS; y++) {
        const ly = y - top;
        const rim = ly < 1;
        const h = hash2(x, y, 61);
        if (rim) {
          grid.putZ(x, y, 0.1, h < 0.5 ? G.under : G.dash, ROCK_LIT[0] * 0.8, ROCK_LIT[1] * 0.8, ROCK_LIT[2] * 0.8);
          continue;
        }
        const lit = 0.18 + 0.3 * Math.exp(-ly / 2.5) + h * 0.1; // the top of each boulder still catches some moon
        grid.putZ(x, y, 0.1, h < 0.12 ? 0 : rampGlyph(rampRock, 0.3 + lit), ROCK[0] * (0.3 + lit), ROCK[1] * (0.3 + lit), ROCK[2] * (0.3 + lit));
      }
    }
    // a wave bursts on the rocks: spray flies up in arcs and falls back
    const cycle = t / CRASH;
    const wave = Math.floor(cycle);
    const age = (cycle - wave) * CRASH;
    for (let i = 0; i < SPRAY; i++) {
      const h1 = hash2(wave, i, 71), h2 = hash2(wave, i, 72), h3 = hash2(wave, i, 73);
      const x0 = COLS * (0.2 + h1 * 0.14);
      const y0 = rockTop[Math.min(COLS - 1, Math.round(x0))];
      const a = age - h2 * 0.3;
      if (a < 0 || a > 1.8) continue;
      const vy = -ROWS * (0.18 + h2 * 0.32);
      const vx = (h3 - 0.5) * 9;
      const x = Math.round(x0 + vx * a);
      const y = Math.round(y0 + vy * a + ROWS * 0.55 * a * a);
      if (y < 0 || y >= ROWS || x < 0 || x >= COLS) continue;
      const k = (1 - a / 1.8) * 1.2;
      grid.putZ(x, y, 0.08, rampGlyph(rampFoam, clamp(0.35 + k * 0.6)), FOAM[0] * k, FOAM[1] * k, FOAM[2] * k);
    }
    // foam seething along the rocks' edge, swelling after each burst
    const swell = Math.exp(-age * 1.4);
    for (let x = 0; x < COLS; x++) {
      const top = rockTop[x];
      if (top >= ROWS) continue;
      const y = Math.floor(top) - 1;
      if (y < horizon) continue;
      const f = 0.25 + swell * 0.7 * (0.5 + 0.5 * Math.sin(x * 0.7 + t * 3));
      if (hash2(x, (t * 6) | 0, 81) < 0.35 + swell * 0.5) grid.putZ(x, y, 0.09, rampGlyph(rampFoam, clamp(0.2 + f * 0.8)), FOAM[0] * f, FOAM[1] * f, FOAM[2] * f);
    }
  },
};
