// scenes/lava-lamp.js — phase 1 (2D)
// A lava lamp glowing on a desk at night. The wax is a metaball field: every blob adds r²/d² to
// the field and the wax is wherever the sum passes 1, so blobs that come close melt into one shape
// and tear apart again as they drift. Each blob rises from the hot pool at the bottom, cools near
// the top and sinks back, on its own clock. The lamp tints the wall, the desk and its own reflection.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const WAX_DEEP = hex('#e8402a');
const WAX_HOT = hex('#ffc848');
const LIQUID = hex('#9a1a6c');
const GLOW = hex('#ff5a8a');
const STEEL = hex('#7a7f94');
const WALL = hex('#2a1838');
const WOOD = hex('#4a2c1e');
const BOOKS = [hex('#7a2f3a'), hex('#2f5a6a'), hex('#6a5a2a')];

const BLOBS = 7;
const GLASS_H = 0.6; // glass height, in lamp heights
const BX = new Float32Array(BLOBS), BR = new Float32Array(BLOBS), BP = new Float32Array(BLOBS), BPH = new Float32Array(BLOBS), BW = new Float32Array(BLOBS);
// this frame's blob centres and stretch (filled once per frame, no allocation)
const CX = new Float32Array(BLOBS), CY = new Float32Array(BLOBS), CE = new Float32Array(BLOBS);

let rampWax, rampSoft, rampMetal, rampWood;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let H, cx, lampTop, glassTop, glassBot, deskY;
let woodGl, woodLum; // baked desk grain
let wallN = 0, wallIdx, wallGl, wallR, wallG, wallB; // baked wall glow: only the cells that show
let books = [];

// half-width of the glass (in lamp heights) at depth v ∈ [0, 1] from its top
const glassW = (v) => 0.1 + 0.15 * Math.sin(v * Math.PI * 0.78);

export default {
  id: 'lava-lamp',
  title: 'Lava Lamp',
  phase: 1,
  options: { bg: [0.02, 0.012, 0.03], glow: 0.7, fontSize: 10, captureCols: 130, captureRows: 52 },

  // size the lamp, give every blob its own size, lane and clock, bake the desk's wood grain
  init({ grid, rand, noise }) {
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampWax = compileRamp(grid, ' .:+*#%@');
    rampSoft = compileRamp(grid, ' .·:;+');
    rampMetal = compileRamp(grid, RAMPS.blocks); // chrome reads best as smooth blocks
    rampWood = compileRamp(grid, ' .-=~');
    G = { lp: grid.glyph('('), rp: grid.glyph(')'), fwd: grid.glyph('/'), back: grid.glyph('\\'), under: grid.glyph('_'), dot: grid.glyph('.'), mid: grid.glyph('·'), colon: grid.glyph(':'), bar: grid.glyph('|'), eq: grid.glyph('='), lb: grid.glyph('['), rb: grid.glyph(']'), dash: grid.glyph('-') };

    deskY = Math.round(ROWS * 0.84);
    H = ROWS * 0.76;
    cx = COLS * 0.5;
    lampTop = deskY - H;
    glassTop = lampTop + H * 0.12;
    glassBot = glassTop + H * GLASS_H;

    for (let i = 0; i < BLOBS; i++) {
      BR[i] = 0.026 + rand() * 0.02; // radius, in lamp heights
      BX[i] = (rand() - 0.5) * 0.16; // home lane, off-centre
      BW[i] = 0.2 + rand() * 0.4; // how fast it sways sideways
      BP[i] = 9 + rand() * 9; // seconds for a full rise and fall
      BPH[i] = rand() * TAU;
    }

    woodGl = new Uint16Array(COLS * ROWS);
    woodLum = new Float32Array(COLS * ROWS);
    for (let y = deskY + 1; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const g = noise.fbm2(x * 0.03, y * 0.9, 3); // long grain lines along the desk
        woodLum[y * COLS + x] = g;
        woodGl[y * COLS + x] = rampGlyph(rampWood, clamp((g - 0.3) * 1.6));
      }
    }

    // the wall glow never moves: keep only the cells that show, with their colour at full warmth
    const glowCY = glassTop + H * GLASS_H * 0.6;
    wallIdx = new Int32Array(COLS * deskY);
    wallGl = new Uint16Array(COLS * deskY);
    wallR = new Float32Array(COLS * deskY);
    wallG = new Float32Array(COLS * deskY);
    wallB = new Float32Array(COLS * deskY);
    wallN = 0;
    for (let y = 0; y < deskY; y++) {
      for (let x = 0; x < COLS; x++) {
        const dx = (x - cx) * ASPECT, dy = (y - glowCY) * 0.8;
        const r2 = (dx * dx + dy * dy) / (H * H);
        const lum = 0.42 * Math.exp(-r2 * 5) + 0.06;
        if (hash2(x, y, 3) > lum * 1.6) continue;
        const warm = Math.exp(-r2 * 9);
        const k = wallN++;
        wallIdx[k] = y * COLS + x;
        wallGl[k] = rampGlyph(rampSoft, clamp(lum * 1.5));
        wallR[k] = WALL[0] * (0.6 + lum) + GLOW[0] * lum * 0.35 + WAX_DEEP[0] * warm * 0.15;
        wallG[k] = WALL[1] * (0.6 + lum) + GLOW[1] * lum * 0.25;
        wallB[k] = WALL[2] * (0.6 + lum) + GLOW[2] * lum * 0.3;
      }
    }

    // a stack of three books on the left, each a little shorter than the one below
    books = [];
    const bx = Math.round(COLS * 0.16);
    for (let k = 0; k < 3; k++) books.push({ x0: bx + k * 2, x1: bx + Math.round(COLS * (0.16 - k * 0.025)), y: deskY - 1 - k * 2, c: BOOKS[k] });
  },

  // nothing to simulate: each blob's height is a slow cosine of time
  update() {},

  // wall glow → books → lamp (cap, glass with wax and liquid, base) → desk with its reflection
  render(grid, t) {
    const gH = GLASS_H;
    for (let i = 0; i < BLOBS; i++) {
      // up from the hot pool, a pause near the top as it cools, then down again
      const c = Math.cos((TAU * t) / BP[i] + BPH[i]);
      const s = 0.5 - 0.5 * c;
      CY[i] = gH * 0.93 + (gH * 0.08 - gH * 0.93) * s;
      const v = CY[i] / gH;
      const room = glassW(v) - BR[i] - 0.015;
      CX[i] = clamp(BX[i] + Math.sin(t * BW[i] + BPH[i] * 2) * 0.05, -room, room);
      CE[i] = 1 + 0.55 * Math.abs(Math.sin((TAU * t) / BP[i] + BPH[i])); // stretched while it travels
    }
    const breathe = 0.92 + 0.08 * Math.sin(t * 0.7); // the bulb's warmth slowly breathes

    // ---- the wall behind: tinted by the lamp, sparse soft dots (baked, it only breathes) ----
    for (let k = 0; k < wallN; k++) {
      const i = wallIdx[k];
      grid.put(i % COLS, (i / COLS) | 0, wallGl[k], wallR[k] * breathe, wallG[k] * breathe, wallB[k] * breathe);
    }

    // ---- books: covers in muted colours, their spines lit on the side facing the lamp ----
    for (const b of books) {
      for (let x = b.x0; x <= b.x1; x++) {
        const lit = clamp(0.25 + 0.75 * smoothstep(b.x0, b.x1, x)) * breathe;
        const end = x === b.x0 ? G.lb : x === b.x1 ? G.rb : 0;
        grid.put(x, b.y, end || G.eq, b.c[0] * (0.4 + lit) + WAX_DEEP[0] * lit * 0.25, b.c[1] * (0.4 + lit) + WAX_DEEP[1] * lit * 0.12, b.c[2] * (0.4 + lit) + GLOW[2] * lit * 0.1);
        grid.put(x, b.y - 1, G.under, b.c[0] * lit * 0.8, b.c[1] * lit * 0.8, b.c[2] * lit * 0.8);
      }
    }

    // ---- the cap: a small steel cone catching the glow underneath ----
    const capRows = Math.round(glassTop - lampTop);
    for (let r = 0; r < capRows; r++) {
      const y = Math.round(lampTop) + r;
      const q = r / Math.max(1, capRows - 1);
      metalRow(grid, y, 0.05 + (0.11 - 0.05) * q, 0.35 + q * 0.5, r === 0, q, breathe);
    }

    // ---- the glass: wax where the field passes 1, glowing liquid elsewhere ----
    const y0 = Math.round(glassTop), y1 = Math.round(glassBot);
    for (let y = y0; y < y1; y++) {
      const Y = (y - glassTop) / H;
      const v = Y / gH;
      const w = glassW(v);
      const half = (w * H) / ASPECT;
      const heat = 0.35 + 0.65 * v; // the bulb sits under the glass
      // the hot pool on the bottom and a thin cap of cooled wax at the top
      const dB = Math.max(0.004, gH - Y), dT = Math.max(0.003, Y);
      const pool = (0.024 / dB) * (0.024 / dB) + (0.003 / (dT + 0.004)) * (0.003 / (dT + 0.004));
      const xl = Math.round(cx - half), xr = Math.round(cx + half);
      for (let x = xl; x <= xr; x++) {
        if (x === xl || x === xr) {
          // the glass wall, a pink sheen on it
          grid.put(x, y, x === xl ? G.lp : G.rp, GLOW[0] * (0.3 + 0.4 * heat), GLOW[1] * (0.2 + 0.3 * heat), GLOW[2] * (0.3 + 0.4 * heat));
          continue;
        }
        const X = ((x - cx) * ASPECT) / H;
        let f = pool;
        for (let i = 0; i < BLOBS; i++) {
          const dx = X - CX[i], dy = (Y - CY[i]) / CE[i];
          const d2 = dx * dx + dy * dy + 1e-5;
          f += (BR[i] * BR[i]) / d2;
        }
        if (f >= 1) {
          // wax: a hot core, darker toward its rim, which makes each blob read as round
          const core = clamp((f - 1) / 1.6);
          const lum = (0.5 + 0.5 * core) * (0.65 + 0.45 * heat) * breathe;
          const m = clamp(core * 0.6 + heat * 0.5 - 0.2);
          grid.put(x, y, rampGlyph(rampWax, clamp(0.45 + lum * 0.55)), (WAX_DEEP[0] + (WAX_HOT[0] - WAX_DEEP[0]) * m) * lum * 1.2, (WAX_DEEP[1] + (WAX_HOT[1] - WAX_DEEP[1]) * m) * lum * 1.2, (WAX_DEEP[2] + (WAX_HOT[2] - WAX_DEEP[2]) * m) * lum * 1.2);
        } else {
          // liquid: magenta, warmer and brighter around the blobs and toward the bulb
          const halo = smoothstep(0.35, 1, f);
          const lum = (0.2 + heat * 0.25 + halo * 0.35) * breathe;
          const h = hash2(x, y, 7);
          const gl = halo > 0.45 ? G.colon : halo > 0.15 || h < 0.55 + heat * 0.3 ? (h < 0.2 ? G.colon : G.mid) : G.dot;
          grid.put(x, y, gl, LIQUID[0] * lum * 1.6 + WAX_DEEP[0] * halo * 0.35, LIQUID[1] * lum * 1.6 + WAX_DEEP[1] * halo * 0.2, LIQUID[2] * lum * 1.6 + WAX_DEEP[2] * halo * 0.1);
        }
      }
      // a vertical highlight on the left of the glass: it reads as a curved, shiny bottle
      const hx = Math.round(cx - half * 0.62);
      if (v > 0.05 && v < 0.95) grid.add(hx, y, G.bar, 0.18, 0.12, 0.16);
    }

    // ---- the base: a wider steel cone, its top rim lit orange by the bulb ----
    const baseRows = Math.round(deskY - glassBot);
    for (let r = 0; r < baseRows; r++) {
      const q = r / Math.max(1, baseRows - 1);
      metalRow(grid, y1 + r, 0.17 + (0.26 - 0.17) * q, 0.95 - q * 0.6, false, 1 - q, breathe);
    }

    // ---- the desk: lacquered wood, a pool of light, the lamp mirrored in the varnish ----
    for (let x = 0; x < COLS; x++) {
      const dx = ((x - cx) * ASPECT) / H;
      const pool = Math.exp(-dx * dx * 9) * breathe;
      grid.put(x, deskY, G.eq, WOOD[0] * (0.8 + pool * 1.6) + WAX_DEEP[0] * pool * 0.3, WOOD[1] * (0.8 + pool * 1.4) + WAX_DEEP[1] * pool * 0.12, WOOD[2] * (0.8 + pool * 1.2) + GLOW[2] * pool * 0.08);
    }
    for (let y = deskY + 1; y < ROWS; y++) {
      const depth = (y - deskY) / (ROWS - deskY);
      const src = deskY - (y - deskY); // the row of the lamp mirrored here
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        const dx = ((x - cx) * ASPECT) / H;
        const pool = Math.exp(-dx * dx * (7 - depth * 3)) * (1 - depth * 0.5) * breathe;
        const g = woodLum[i];
        const k = 0.35 + g * 0.5 + pool * 1.2;
        let gl = woodGl[i], r = WOOD[0] * k + WAX_DEEP[0] * pool * 0.25, gg = WOOD[1] * k + WAX_DEEP[1] * pool * 0.1, b = WOOD[2] * k + GLOW[2] * pool * 0.06;
        // the reflection: faint copy of the cell above the desk line, fading with distance
        if (src >= 0 && Math.abs(x - cx) < (0.27 * H) / ASPECT) {
          const j = src * COLS + x;
          const ch = grid.chars[j];
          if (ch !== 0 && Math.abs(x - cx) < (0.26 * H) / ASPECT) {
            const f = 0.17 * (1 - depth);
            gl = ch;
            r = r * 0.5 + grid.r[j] * f;
            gg = gg * 0.5 + grid.g[j] * f;
            b = b * 0.5 + grid.b[j] * f;
          }
        }
        if (gl === 0) continue;
        grid.put(x, y, gl, r, gg, b);
      }
    }
  },
};

// one row of a steel cone: a shaded cylinder slice, bright band on the left, warm glow from the glass
function metalRow(grid, y, w, warm, top, q, breathe) {
  const half = (w * H) / ASPECT;
  const xl = Math.round(cx - half), xr = Math.round(cx + half);
  for (let x = xl; x <= xr; x++) {
    const u = (x - (cx - half)) / (2 * half); // 0 left edge → 1 right edge
    const n = Math.sqrt(Math.max(0, 1 - (2 * u - 1) * (2 * u - 1))); // how much the surface faces us
    const spec = Math.exp(-((u - 0.3) * (u - 0.3)) / 0.003); // a sharp highlight band
    const lum = 0.06 + 0.2 * n * n + spec * 0.5;
    const k = warm * breathe;
    const gl = x === xl ? (top ? G.under : G.fwd) : x === xr ? (top ? G.under : G.back) : top ? G.under : rampGlyph(rampMetal, clamp(0.25 + lum * 1.2));
    grid.put(x, y, gl, STEEL[0] * lum + WAX_DEEP[0] * k * 0.12 * n, STEEL[1] * lum + WAX_DEEP[1] * k * 0.04 * n, STEEL[2] * lum + GLOW[2] * k * 0.06 * n);
  }
}
