// scenes/disco-ball.js
// A mirror ball alone in the dark. The sphere is solved once (ray/sphere per cell, normals cached);
// every frame each cell finds which mirror tile it belongs to on the turning, slightly tilted ball,
// reflects the view on that tile's flat normal and looks up a ring of pink and white lights.
// Tiles that send a light straight back to us flare into star glints; the spots the ball throws
// drift across the black room behind it.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep } from '../engine/math.js';

const TAU = 6.283185307;
const TILES_U = 48, TILES_V = 24;
const SPIN = 0.42; // rad/s
const TILT = 0.38; // the axis leans toward us, so the top cap shows
const PINK = hex('#ff3fa8');
const ROSE = hex('#ffa6d6');
const WHITE = [1, 0.96, 1];
const LIGHT_COLS = [WHITE, PINK, ROSE, PINK, WHITE, ROSE, PINK, WHITE, PINK, ROSE, WHITE, PINK, WHITE,
  PINK, WHITE, ROSE, PINK, WHITE, ROSE];
// club lights around the ball, as directions (y up, z toward the viewer is negative)
const LIGHT_DIRS = [
  [0.0, 0.9, -0.45], [-0.75, 0.35, -0.55], [0.7, 0.45, -0.55], [-0.35, -0.2, -0.9], [0.4, -0.35, -0.85],
  [-0.9, -0.3, -0.3], [0.95, -0.1, -0.3], [0.15, 0.3, -0.95], [-0.5, 0.75, -0.4], [0.55, 0.8, -0.2], [-0.1, -0.7, -0.7],
  [-0.6, -0.75, -0.3], [0.65, -0.7, -0.4],
  // behind and beside the ball: what the tiles near the silhouette reflect
  [-0.95, 0.1, 0.3], [0.95, 0.25, 0.25], [0.1, 0.95, 0.3], [0.2, -0.95, 0.25], [-0.6, 0.6, 0.5], [0.6, -0.5, 0.6],
];
const NL = LIGHT_DIRS.length;
const SPOTS = 230;
const GLINT_MAX = 64;

let cols, rows, cx, cy, R, ry;
let cells, cellN; // indices of the cells covered by the ball
let nX, nY, nZ, limb; // cached sphere normals (world) and limb factor per covered cell
let tileGlyph, starGlyph, dashGlyph, barGlyph, slashGlyph, backGlyph, dotGlyph, plusGlyph, chainGlyph, linkGlyph;
const LD = new Float32Array(NL * 3);
const TN = new Float32Array(TILES_U * TILES_V * 3); // tile centre normals in the ball frame
const TPHASE = new Float32Array(TILES_U * TILES_V); // twinkle phase per tile
const TVAR = new Float32Array(TILES_U * TILES_V); // tiny brightness variation per tile
const TLV = new Float32Array(TILES_U * TILES_V * 4); // this frame: r, g, b, flash per tile
const GLINT = new Float32Array(GLINT_MAX * 4);
const SP = new Float32Array(SPOTS * 4); // spot direction (ball frame) + colour index
const cT = Math.cos(TILT), sT = Math.sin(TILT);

// light every tile once per frame: rotate its normal to the world, reflect the view, look up the lights
function lightTiles(t) {
  const a = t * SPIN, ca = Math.cos(a), sa = Math.sin(a);
  for (let k = 0; k < TILES_U * TILES_V; k++) {
    const bx = TN[k * 3], by = TN[k * 3 + 1], bz = TN[k * 3 + 2];
    // spin about the ball axis, then tilt the axis toward the viewer
    const x1 = bx * ca + bz * sa, z1 = -bx * sa + bz * ca;
    const nx = x1, ny = by * cT - z1 * sT, nz = by * sT + z1 * cT;
    if (nz > 0.15) { TLV[k * 4 + 3] = -1; continue; } // facing away
    // view direction is (0,0,-1): reflection R = 2(N·V)N - V
    const ndv = -nz;
    const rx = 2 * ndv * nx, ry2 = 2 * ndv * ny, rz = 2 * ndv * nz + 1;
    let r = 0.025, g = 0.012, b = 0.025, flash = 0, fr = 0, fg = 0, fb = 0;
    const tw = 0.55 + 0.45 * Math.sin(t * 5 + TPHASE[k]);
    for (let l = 0; l < NL; l++) {
      const d = rx * LD[l * 3] + ry2 * LD[l * 3 + 1] + rz * LD[l * 3 + 2];
      if (d <= 0) continue;
      const c = LIGHT_COLS[l];
      const d2 = d * d, d4 = d2 * d2, wide = d4 * d4 * 0.13;
      const sharp = Math.pow(d, 70) * 2.8 * tw;
      r += c[0] * wide; g += c[1] * wide; b += c[2] * wide;
      if (sharp > 0.01) { flash += sharp; fr += c[0] * sharp; fg += c[1] * sharp; fb += c[2] * sharp; }
    }
    const v = TVAR[k];
    TLV[k * 4] = (r + fr) * v;
    TLV[k * 4 + 1] = (g + fg) * v;
    TLV[k * 4 + 2] = (b + fb) * v;
    TLV[k * 4 + 3] = flash;
  }
}

export default {
  id: 'disco-ball',
  title: 'Disco Ball',
  phase: 3,
  options: {
    bg: [0, 0, 0],
    glow: 0.85,
    fontSize: 10,
    captureCols: 160,
    captureRows: 64,
    persist: false,
    seed: 7,
  },

  // solve the sphere once, build the tile mosaic, scatter the light spots
  init({ grid, rand }) {
    cols = grid.cols;
    rows = grid.rows;
    cx = cols / 2;
    cy = rows * 0.54;
    ry = rows * 0.36; // radius in rows
    R = ry;
    tileGlyph = compileRamp(grid, ' .:-+*oO#%@');
    starGlyph = grid.glyph('*');
    dashGlyph = grid.glyph('-');
    barGlyph = grid.glyph('|');
    slashGlyph = grid.glyph('/');
    backGlyph = grid.glyph('\\');
    dotGlyph = grid.glyph('.');
    plusGlyph = grid.glyph('+');
    chainGlyph = grid.glyph(':');
    linkGlyph = grid.glyph('8');
    // covered cells and their normals (orthographic: the ball is far and big)
    const list = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const u = ((x + 0.5 - cx) * grid.aspect) / R, v = (y + 0.5 - cy) / R;
        if (u * u + v * v < 1) list.push(y * cols + x);
      }
    }
    cellN = list.length;
    cells = Uint32Array.from(list);
    nX = new Float32Array(cellN); nY = new Float32Array(cellN); nZ = new Float32Array(cellN); limb = new Float32Array(cellN);
    for (let i = 0; i < cellN; i++) {
      const x = cells[i] % cols, y = (cells[i] / cols) | 0;
      const u = ((x + 0.5 - cx) * grid.aspect) / R, v = (y + 0.5 - cy) / R;
      const q = 1 - u * u - v * v;
      nX[i] = u; nY[i] = -v; nZ[i] = -Math.sqrt(q);
      limb[i] = smoothstep(0, 0.35, q);
    }
    for (let l = 0; l < NL; l++) {
      const d = LIGHT_DIRS[l], k = Math.hypot(d[0], d[1], d[2]);
      LD[l * 3] = d[0] / k; LD[l * 3 + 1] = d[1] / k; LD[l * 3 + 2] = d[2] / k;
    }
    for (let iv = 0; iv < TILES_V; iv++) {
      const la = ((iv + 0.5) / TILES_V - 0.5) * Math.PI;
      for (let iu = 0; iu < TILES_U; iu++) {
        const lo = ((iu + 0.5) / TILES_U) * TAU;
        const k = iv * TILES_U + iu;
        TN[k * 3] = Math.cos(la) * Math.cos(lo);
        TN[k * 3 + 1] = Math.sin(la);
        TN[k * 3 + 2] = Math.cos(la) * Math.sin(lo);
        TPHASE[k] = rand() * TAU;
        TVAR[k] = 0.75 + rand() * 0.5;
      }
    }
    for (let s = 0; s < SPOTS; s++) {
      const u = rand() * 1.6 - 0.8, a = rand() * TAU, q = Math.sqrt(1 - u * u);
      SP[s * 4] = q * Math.cos(a); SP[s * 4 + 1] = u; SP[s * 4 + 2] = q * Math.sin(a);
      SP[s * 4 + 3] = rand() < 0.55 ? 1 : 0; // pink or white
    }
  },

  // nothing to simulate: the spin is a function of t
  update() {},

  // room spots, the chain, the tiled ball, then the glints on top
  render(grid, t) {
    const a = t * SPIN, ca = Math.cos(a), sa = Math.sin(a);
    const asp = grid.aspect;
    // spots thrown on the far walls: rotate with the ball, fade toward the edges of the room
    for (let s = 0; s < SPOTS; s++) {
      const bx = SP[s * 4], by = SP[s * 4 + 1], bz = SP[s * 4 + 2];
      const x1 = bx * ca + bz * sa, z1 = -bx * sa + bz * ca;
      const dx = x1, dy = by * cT - z1 * sT, dz = by * sT + z1 * cT;
      if (dz < 0.2) continue; // only the ones heading to the back wall
      const sx = cx + (dx / dz) * R * 1.1 / asp, sy = cy - (dy / dz) * R * 1.1;
      const xi = sx | 0, yi = sy | 0;
      if (xi < 1 || yi < 1 || xi >= cols - 1 || yi >= rows - 1) continue;
      const k = 0.7 * smoothstep(0.2, 0.6, dz) * (0.7 + 0.3 * Math.sin(t * 3 + s));
      const c = SP[s * 4 + 3] ? PINK : WHITE;
      grid.put(xi, yi, k > 0.3 ? plusGlyph : dotGlyph, c[0] * k, c[1] * k, c[2] * k);
      grid.add(xi - 1, yi, dotGlyph, c[0] * k * 0.2, c[1] * k * 0.2, c[2] * k * 0.2);
      grid.add(xi + 1, yi, dotGlyph, c[0] * k * 0.2, c[1] * k * 0.2, c[2] * k * 0.2);
    }
    // the chain it hangs from, catching a little pink
    const top = Math.floor(cy - ry);
    for (let y = 0; y < top; y++) {
      const k = 0.12 + 0.2 * (y / top);
      grid.put(cx | 0, y, y % 2 ? chainGlyph : linkGlyph, k * 1.3, k * 0.8, k * 1.1);
    }
    lightTiles(t);
    // the ball: each cell takes its tile's light; grout lines between tiles stay dark
    let glintN = 0;
    for (let i = 0; i < cellN; i++) {
      // world normal -> ball frame (undo the tilt, then the spin)
      const wx = nX[i], wy = nY[i], wz = nZ[i];
      const by = wy * cT + wz * sT, z1 = -wy * sT + wz * cT;
      const bx = wx * ca - z1 * sa, bz = wx * sa + z1 * ca;
      let lo = Math.atan2(bz, bx);
      if (lo < 0) lo += TAU;
      const tu = (lo / TAU) * TILES_U, tv = (Math.asin(clamp(by, -1, 1)) / Math.PI + 0.5) * TILES_V;
      const iu = Math.floor(tu) % TILES_U, iv = Math.min(TILES_V - 1, Math.floor(tv));
      const fu = tu - Math.floor(tu), fv = tv - iv;
      const k = iv * TILES_U + iu;
      const x = cells[i] % cols, y = (cells[i] / cols) | 0;
      const flash = TLV[k * 4 + 3];
      const lm = limb[i];
      // a soft key light from above so the sphere reads even between flashes
      const key = 0.03 + 0.08 * Math.max(0, wy * 0.7 - wz * 0.5);
      // pink bounce from the floor on the lower half, a pale rim on the silhouette
      const fill = Math.max(0, -wy) * 0.1 * TVAR[k];
      const rim = (1 + wz) * (1 + wz) * 0.5 * TVAR[k];
      let r = TLV[k * 4] + key * 1.1 + PINK[0] * fill + rim, g = TLV[k * 4 + 1] + key * 0.8 + PINK[1] * fill + rim * 0.75, b = TLV[k * 4 + 2] + key * 1.05 + PINK[2] * fill + rim;
      if (flash < 0) { r = key + rim; g = key * 0.7 + rim * 0.75; b = key + rim; }
      const grout = fu < 0.1 || fv < 0.12;
      if (grout) continue; // black seams between the mirrors
      r *= 0.85 + 0.15 * lm; g *= 0.85 + 0.15 * lm; b *= 0.85 + 0.15 * lm;
      const lv = clamp(1 - Math.exp(-(r * 0.4 + g * 0.4 + b * 0.2) * 2.2), 0, 1);
      grid.put(x, y, rampGlyph(tileGlyph, lv), r, g, b);
      // the brightest cell of a flaring tile becomes a glint (tile centre only, once per tile)
      if (flash > 1.0 && fu > 0.4 && fu < 0.6 && fv > 0.35 && fv < 0.65 && glintN < GLINT_MAX) {
        GLINT[glintN * 4] = x; GLINT[glintN * 4 + 1] = y;
        GLINT[glintN * 4 + 2] = Math.min(flash, 3) * lm;
        GLINT[glintN * 4 + 3] = TLV[k * 4 + 1] < TLV[k * 4] * 0.8 ? 1 : 0; // pink-ish or white
        glintN++;
      }
    }
    // glints: a white core, pink or white arms, diagonals on the strongest
    for (let j = 0; j < glintN; j++) {
      const gx = GLINT[j * 4], gy = GLINT[j * 4 + 1], f = GLINT[j * 4 + 2];
      const c = GLINT[j * 4 + 3] ? PINK : ROSE;
      grid.put(gx, gy, starGlyph, 1.6 + f * 0.5, 1.5 + f * 0.5, 1.6 + f * 0.5);
      const arm = f > 1.8 ? 7 : 5;
      for (let s = 1; s <= arm; s++) {
        const e = (0.6 + f * 0.4) * (1 - s / (arm + 1));
        const w = s <= 2 ? 0.6 : 0; // arms start white and turn pink
        grid.put(gx - s, gy, dashGlyph, c[0] * e + w, c[1] * e + w, c[2] * e + w);
        grid.put(gx + s, gy, dashGlyph, c[0] * e + w, c[1] * e + w, c[2] * e + w);
        if (s <= arm >> 1) {
          grid.put(gx, gy - s, barGlyph, c[0] * e + w, c[1] * e + w, c[2] * e + w);
          grid.put(gx, gy + s, barGlyph, c[0] * e + w, c[1] * e + w, c[2] * e + w);
        }
      }
      if (f > 1.5) {
        const e = f * 0.4;
        grid.put(gx - 1, gy - 1, backGlyph, c[0] * e, c[1] * e, c[2] * e);
        grid.put(gx + 1, gy + 1, backGlyph, c[0] * e, c[1] * e, c[2] * e);
        grid.put(gx + 1, gy - 1, slashGlyph, c[0] * e, c[1] * e, c[2] * e);
        grid.put(gx - 1, gy + 1, slashGlyph, c[0] * e, c[1] * e, c[2] * e);
      }
    }
  },
};
