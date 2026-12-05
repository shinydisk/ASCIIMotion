// scenes/night-forest.js — phase 2 (2.5D)
// A slow pan through a pine forest at night. Five layers of trees slide at
// different speeds (parallax); far layers fade into blue fog, near ones are
// black silhouettes rimmed by the moon. Fog banks and fireflies sit between
// the layers, and the depth buffer (putZ) sorts everything out.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const MOON = hex('#e8f0ff');
const HALO = hex('#8fa6d8');
const STAR = hex('#c8d4ff');
const TREE = hex('#0a1a16'); // near trees: almost black green
const FOG = hex('#3a5078'); // what distance fades toward
const RIM = hex('#b8ccff'); // moonlight on the edges
const FLY = hex('#f4ff8a');

// depth layers: z = 1 far … 0 near. Each has its own tree spacing and size.
// fog: share of the colour taken by the fog; lum: overall brightness of the layer
const LAYERS = [
  { z: 0.85, spacing: 6, height: 0.2, base: 0.6, fog: 0.95, lum: 0.55 },
  { z: 0.65, spacing: 9, height: 0.28, base: 0.68, fog: 0.75, lum: 0.42 },
  { z: 0.45, spacing: 13, height: 0.38, base: 0.78, fog: 0.5, lum: 0.32 },
  { z: 0.28, spacing: 19, height: 0.5, base: 0.9, fog: 0.25, lum: 0.24 },
  { z: 0.1, spacing: 34, height: 0.66, base: 1.04, fog: 0.05, lum: 0.18 },
];
const PAN = 5; // camera speed, cells per second (at z = 0)
const FLIES = 48;

let noise;
let rampLeaf, rampSoft, rampFine, rampMist;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let camX = 0;
let moonX = 0, moonY = 0, moonR = 0;
let stars = [];
const fx = new Float32Array(FLIES);
const fy = new Float32Array(FLIES);
const fz = new Float32Array(FLIES);
const fph = new Float32Array(FLIES);
const fb = new Float32Array(FLIES);

export default {
  id: 'night-forest',
  title: 'Night Forest',
  phase: 2,
  options: { bg: [0.01, 0.016, 0.035], glow: 0.65, fontSize: 10, captureCols: 130, captureRows: 52 },

  init({ grid, rand, noise: n }) {
    noise = n;
    rampLeaf = compileRamp(grid, RAMPS.leaf);
    rampSoft = compileRamp(grid, RAMPS.soft);
    rampMist = compileRamp(grid, ' .·:'); // fog stays light: no = or + streaks
    rampFine = compileRamp(grid, RAMPS.short);
    G = { disc: grid.glyph('@'), dot: grid.glyph('.'), mid: grid.glyph('·'), fwd: grid.glyph('/'), back: grid.glyph('\\'), caret: grid.glyph('^'), under: grid.glyph('_'), plus: grid.glyph('+'), core: grid.glyph('●'), bullet: grid.glyph('•'), bar: grid.glyph('|'), hash: grid.glyph('#') };
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    moonX = COLS * 0.7;
    moonY = ROWS * 0.2;
    moonR = ROWS * 0.08;

    stars = [];
    const count = Math.round(COLS * ROWS * 0.008);
    for (let i = 0; i < count; i++) stars.push({ x: (rand() * COLS) | 0, y: (rand() * ROWS * 0.5) | 0, ph: rand() * TAU, sp: 0.5 + rand() * 1.5 });

    for (let i = 0; i < FLIES; i++) {
      fz[i] = 0.12 + rand() * 0.3; // between the nearest layer and the middle ones
      fx[i] = rand() * (COLS + 20);
      fy[i] = ROWS * (0.55 + rand() * 0.35);
      fph[i] = rand() * 100;
    }
  },

  // the camera drifts right; fireflies wander and blink
  update(t, dt) {
    camX = t * PAN;
    for (let i = 0; i < FLIES; i++) {
      const a = noise.n3(fx[i] * 0.05, fy[i] * 0.08, t * 0.2 + fph[i]) * TAU * 2;
      fx[i] += Math.cos(a) * 2.5 * dt;
      fy[i] += Math.sin(a) * 1.2 * dt;
      if (fy[i] < ROWS * 0.5) fy[i] += (ROWS * 0.5 - fy[i]) * dt;
      if (fy[i] > ROWS * 0.95) fy[i] -= (fy[i] - ROWS * 0.95) * dt;
      fb[i] = Math.pow(Math.max(0, Math.sin(t * (0.9 + (fph[i] % 1) * 0.8) + fph[i])), 2);
    }
  },

  render(grid, t) {
    drawSky(grid, t);
    for (let l = 0; l < LAYERS.length; l++) {
      drawLayer(grid, LAYERS[l], l);
      if (l < LAYERS.length - 1) drawFog(grid, LAYERS[l], t);
    }
    drawFlies(grid);
  },
};

// a sky that brightens toward the horizon (so black trees stand out), stars and
// a moon with its halo; at z = 1 they never move with the camera
function drawSky(grid, t) {
  for (let y = 0; y < ROWS * 0.8; y++) {
    const glow = smoothstep(ROWS * 0.15, ROWS * 0.62, y) * 0.55;
    for (let x = 0; x < COLS; x++) {
      const h = hash2(x, y, 21);
      if (h > glow) continue; // dithered: denser dots lower down
      const c = 0.25 + glow * 0.6;
      grid.putZ(x, y, 1, h < glow * 0.35 ? G.mid : G.dot, FOG[0] * c, FOG[1] * c, FOG[2] * c);
    }
  }
  for (const s of stars) {
    const lum = 0.12 + 0.3 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
    grid.putZ(s.x, s.y, 1, lum > 0.35 ? G.plus : G.dot, STAR[0] * lum, STAR[1] * lum, STAR[2] * lum);
  }
  const reach = moonR * 3.5;
  for (let y = Math.floor(moonY - reach); y <= moonY + reach; y++) {
    for (let x = Math.floor(moonX - reach / ASPECT); x <= moonX + reach / ASPECT; x++) {
      const d = Math.hypot((x - moonX) * ASPECT, y - moonY) / moonR;
      if (d < 1) {
        const lum = 0.55 + 0.3 * Math.sqrt(1 - d * d) - (noise.fbm2(x * 0.3 * ASPECT, y * 0.3, 3) - 0.45) * 0.6;
        // one glyph everywhere, the maria live in the colour: reads as a smooth disc
        grid.putZ(x, y, 0.99, G.disc, MOON[0] * lum * 0.75, MOON[1] * lum * 0.75, MOON[2] * lum * 0.8);
      } else {
        const h = 0.28 * Math.exp(-(d - 1) * 1.3);
        if (h < 0.03) continue;
        const g = rampGlyph(rampSoft, h * 2.4);
        if (g) grid.putZ(x, y, 0.995, g, HALO[0] * h, HALO[1] * h, HALO[2] * h);
      }
    }
  }
}

// one layer of pines: each tree is rasterised row by row, branches in saw-tooth tiers
function drawLayer(grid, L, li) {
  const z = L.z;
  const scroll = camX * (1 - z);
  const base = ROWS * L.base;
  const fog = L.fog; // how much of the tree colour is replaced by fog
  const LL = L.lum;
  const first = Math.floor((scroll - L.spacing * 2) / L.spacing);
  const last = Math.ceil((scroll + COLS + L.spacing * 2) / L.spacing);
  // moon direction, for the rim light: trees catch it on the side facing the moon
  for (let i = first; i <= last; i++) {
    const r1 = hash2(i, li * 17 + 1);
    const r2 = hash2(i, li * 17 + 2);
    const cx = i * L.spacing + (r1 - 0.5) * L.spacing * 0.8 - scroll;
    const h = ROWS * L.height * (0.6 + r2 * 0.7);
    const top = base - h;
    const halfMax = (h * 0.17) / ASPECT; // canopy half-width at the bottom, in cells
    const trunkTop = base - h * 0.15;
    const rimSide = cx < moonX ? 1 : -1; // which edge faces the moon
    const tiers = 4 + ((r1 * 3) | 0);
    const tierH = (h * 0.85) / tiers;
    for (let y = Math.max(0, Math.floor(top)); y < Math.min(ROWS, base); y++) {
      const d = y - top;
      let half;
      if (y >= trunkTop) half = Math.max(0.5, halfMax * 0.07);
      else {
        // the cone widens downwards, and each tier flares then tucks in
        const k = d / (h * 0.85);
        const tier = (d % tierH) / tierH;
        half = halfMax * Math.sqrt(k) * k * (0.3 + 0.7 * tier) + 0.3;
      }
      const x0 = Math.round(cx - half);
      const x1 = Math.round(cx + half);
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= COLS) continue;
        const u = half > 0 ? (x - cx) / half : 0; // -1 … 1 across the tree
        const tex = noise.n2((x + scroll) * 0.5, y * 0.7 + li * 9);
        // a faint moonlit edge on the side facing the moon, stronger on near layers
        const edge = clamp(u * rimSide);
        const rim = edge > 0.7 && half > 1.5 ? (edge - 0.7) * 3.3 * (1 - fog) * 0.25 : 0;
        // near layers use dense glyphs, far ones lighter: density is a depth cue too
        // ASCII pines read best with an outline: / on the left, \ on the right, ^ on top
        const isTrunk = y >= trunkTop;
        const isEdge = !isTrunk && (x === x0 || x === x1);
        let g;
        if (isTrunk) g = G.bar;
        else if (x0 === x1) g = G.caret;
        else if (isEdge) g = x === x0 ? G.fwd : G.back;
        else g = rampGlyph(rampLeaf, 0.4 + (1 - fog) * 0.45 + (tex - 0.5) * 0.2);
        // fog flattens contrast: far outlines barely stand out, near ones catch the moon
        const pop = 1 - fog * 0.75;
        const lit = isEdge || x0 === x1 ? 1 + ((x === x0) === (rimSide < 0) ? 2.2 : 0.9) * pop : 1;
        const shade = (0.85 + (tex - 0.5) * 0.35) * LL * lit;
        const r = (TREE[0] * (1 - fog) + FOG[0] * fog) * shade * 2 + RIM[0] * rim;
        const gg = (TREE[1] * (1 - fog) + FOG[1] * fog) * shade * 2 + RIM[1] * rim;
        const b = (TREE[2] * (1 - fog) + FOG[2] * fog) * shade * 2 + RIM[2] * rim;
        grid.putZ(x, y, z, g, r, gg, b);
      }
    }
  }
  // the ground strip of this layer, so gaps between trees are not empty sky
  for (let x = 0; x < COLS; x++) {
    const y0 = Math.floor(base - 1 - noise.n1((x + scroll) * 0.1 + li * 5) * 2);
    for (let y = y0; y < Math.min(ROWS, base + 2); y++) {
      const tex = noise.n2((x + scroll) * 0.3, y * 0.5 + li);
      const c = (0.85 + (tex - 0.5) * 0.3) * LL * 2;
      grid.putZ(x, y, z, rampGlyph(rampLeaf, 0.4 + (1 - fog) * 0.45), (TREE[0] * (1 - fog) + FOG[0] * fog) * c, (TREE[1] * (1 - fog) + FOG[1] * fog) * c, (TREE[2] * (1 - fog) + FOG[2] * fog) * c);
    }
  }
}

// a drifting fog bank just in front of a layer, near its ground
function drawFog(grid, L, t) {
  const z = L.z - 0.06;
  const scroll = camX * (1 - z);
  const base = ROWS * L.base;
  const thick = ROWS * 0.07;
  for (let y = Math.max(0, Math.floor(base - thick * 2)); y < Math.min(ROWS, base + 1); y++) {
    const v = 1 - Math.abs(y - (base - thick)) / thick; // densest in the middle of the bank
    if (v <= 0) continue;
    for (let x = 0; x < COLS; x++) {
      const n = noise.fbm2((x + scroll) * 0.04 + t * 0.15, y * 0.25 + L.z * 10, 3);
      const lum = (n - 0.35) * v * 1.6;
      if (lum < 0.05) continue;
      const g = rampGlyph(rampMist, lum * 2.2);
      if (g === 0) continue;
      const c = 0.45 + lum * 1.2;
      grid.putZ(x, y, z, g, FOG[0] * c, FOG[1] * c, FOG[2] * c);
    }
  }
}

// fireflies live at their own depth, hidden by nearer trunks
function drawFlies(grid) {
  for (let i = 0; i < FLIES; i++) {
    if (fb[i] < 0.05) continue;
    const span = COLS + 20;
    let sx = (fx[i] - camX * (1 - fz[i])) % span;
    if (sx < 0) sx += span;
    sx -= 10;
    const b = fb[i] * (1.5 - fz[i]);
    if (!grid.putZ(sx, fy[i], fz[i], fb[i] > 0.5 ? G.core : fb[i] > 0.2 ? G.bullet : G.dot, FLY[0] * b, FLY[1] * b, FLY[2] * b * 0.6)) continue;
    // a warm halo on what lies behind the firefly (never on nearer trees)
    const cx = Math.round(sx), cy = Math.round(fy[i]);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (dx === 0 && dy === 0) continue;
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
        if (grid.depth[y * COLS + x] < fz[i]) continue;
        const d = Math.hypot(dx * ASPECT, dy);
        const k = b * 0.3 * Math.max(0, 1 - d / 2.6);
        if (k > 0) grid.add(x, y, G.dot, FLY[0] * k, FLY[1] * k * 0.9, FLY[2] * k * 0.3);
      }
    }
  }
}
