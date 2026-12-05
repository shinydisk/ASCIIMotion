// scenes/string-lights.js — phase 1 (2D)
// A garden at night: strings of bulbs hang between wooden posts, swaying a little
// in the wind. Each bulb flickers on its own, lights the hedge behind it and leaves
// a warm pool on the lawn. A farther, smaller string adds depth; moths circle the bulbs.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, hang, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const STAR = hex('#c8d4ff');
const HEDGE = hex('#10261f');
const LAWN = hex('#1d3a22');
const WOOD = hex('#5a3d26');
const WIRE = hex('#3a3540');
// bulb colours: mostly warm, a few playful ones
const BULB_COLORS = [hex('#ffd28a'), hex('#ffad4d'), hex('#ffd28a'), hex('#ff7a6b'), hex('#ffe9b8'), hex('#8affd0')];
const MAX_BULBS = 96;
const MOTHS = 4;

let noise, rand;
let rampSoft, rampLeaf;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let groundTop;
let stars = [];
let hedgeTop; // per column
let lawnTex; // per ground cell
let posts = []; // { x, top, w }
let spans = []; // { a, b, sag, phase, far }
// bulbs in flat typed arrays (position is recomputed each frame from their span)
let bulbCount = 0;
const bSpan = new Uint8Array(MAX_BULBS);
const bQ = new Float32Array(MAX_BULBS);
const bCol = new Uint8Array(MAX_BULBS);
const bSeed = new Float32Array(MAX_BULBS);
const bTired = new Uint8Array(MAX_BULBS);
const bX = new Float32Array(MAX_BULBS);
const bY = new Float32Array(MAX_BULBS);
const bLum = new Float32Array(MAX_BULBS);
const mothBulb = new Uint8Array(MOTHS);
const mothPh = new Float32Array(MOTHS);
let lightR, lightG, lightB; // per cell, rebuilt every frame
let sagNow; // per span, this frame's sag
// state shared with the hang() callback, so no closure is created per frame
let drawGrid = null, wireLum = 1, wirePrevY = 0, wireFirst = true, wireAy = 0, wireBy = 0, wireDx = 1, wireSag = 0;

export default {
  id: 'string-lights',
  title: 'String Lights',
  phase: 1,
  options: { bg: [0.012, 0.012, 0.035], glow: 0.75, fontSize: 10, captureCols: 130, captureRows: 52 },

  init({ grid, rand: r, noise: n }) {
    noise = n;
    rand = r;
    rampSoft = compileRamp(grid, RAMPS.soft);
    rampLeaf = compileRamp(grid, RAMPS.leaf);
    G = {
      dot: grid.glyph('.'), plus: grid.glyph('+'), dash: grid.glyph('-'), fwd: grid.glyph('/'), back: grid.glyph('\\'),
      bar: grid.glyph('|'), vline: grid.glyph('│'), under: grid.glyph('_'), o: grid.glyph('o'), O: grid.glyph('O'), core: grid.glyph('●'),
      tick: grid.glyph("'"), comma: grid.glyph(','), quote: grid.glyph('"'), caret: grid.glyph('^'), v: grid.glyph('v'),
      cap: grid.glyph('▄'), post: grid.glyph('▐'), back2: grid.glyph('`'),
    };
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    groundTop = Math.round(ROWS * 0.8);

    stars = [];
    const count = Math.round(COLS * ROWS * 0.006);
    for (let i = 0; i < count; i++) stars.push({ x: (rand() * COLS) | 0, y: (rand() * ROWS * 0.45) | 0, ph: rand() * TAU, sp: 0.4 + rand() * 1.2 });

    // a soft, bumpy hedge behind the posts
    hedgeTop = new Float32Array(COLS);
    for (let x = 0; x < COLS; x++) hedgeTop[x] = ROWS * 0.62 - noise.fbm2(x * 0.05, 2.2, 3) * ROWS * 0.1;

    const gh = ROWS - groundTop;
    lawnTex = new Float32Array(COLS * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < COLS; x++) lawnTex[y * COLS + x] = clamp(0.25 + noise.fbm2(x * 0.15, y * 0.5, 2) * 0.6 + (hash2(x, y, 3) - 0.5) * 0.6);

    // four near posts, two far ones; spans join neighbours
    posts = [];
    const near = [0.06, 0.37, 0.65, 0.94];
    const tops = [0.12, 0.2, 0.14, 0.22];
    for (let i = 0; i < near.length; i++) posts.push({ x: Math.round(COLS * near[i]), top: Math.round(ROWS * tops[i]), far: false });
    posts.push({ x: Math.round(COLS * 0.16), top: Math.round(ROWS * 0.46), far: true });
    posts.push({ x: Math.round(COLS * 0.84), top: Math.round(ROWS * 0.45), far: true });
    spans = [];
    for (let i = 0; i < 3; i++) spans.push({ a: i, b: i + 1, sag: ROWS * 0.1, phase: rand() * TAU, far: false });
    spans.push({ a: 4, b: 5, sag: ROWS * 0.04, phase: rand() * TAU, far: true });
    sagNow = new Float32Array(spans.length);

    // bulbs spaced along each span
    bulbCount = 0;
    for (let s = 0; s < spans.length; s++) {
      const sp = spans[s];
      const len = Math.abs(posts[sp.b].x - posts[sp.a].x);
      const n = Math.max(3, Math.round(len / (sp.far ? 5 : 9)));
      for (let k = 0; k < n && bulbCount < MAX_BULBS; k++) {
        const i = bulbCount++;
        bSpan[i] = s;
        bQ[i] = (k + 0.5) / n;
        bCol[i] = (rand() * BULB_COLORS.length) | 0;
        bSeed[i] = rand() * 100;
        bTired[i] = rand() < 0.06 ? 1 : 0;
      }
    }
    for (let m = 0; m < MOTHS; m++) {
      mothBulb[m] = (rand() * bulbCount) | 0;
      mothPh[m] = rand() * TAU;
    }
    lightR = new Float32Array(COLS * ROWS);
    lightG = new Float32Array(COLS * ROWS);
    lightB = new Float32Array(COLS * ROWS);
  },

  // the wind changes the sag of each span; bulbs follow their wire and flicker
  update(t) {
    for (let s = 0; s < spans.length; s++) {
      const sp = spans[s];
      sagNow[s] = sp.sag * (1 + 0.08 * Math.sin(t * 0.8 + sp.phase) + 0.05 * (noise.n1(t * 0.4 + s * 7) - 0.5));
    }
    for (let i = 0; i < bulbCount; i++) {
      const sp = spans[bSpan[i]];
      const A = posts[sp.a];
      const B = posts[sp.b];
      const q = bQ[i];
      bX[i] = A.x + (B.x - A.x) * q;
      bY[i] = A.top + (B.top - A.top) * q + sagNow[bSpan[i]] * 4 * q * (1 - q) + 1;
      let l = 0.86 + 0.14 * noise.n1(t * 3 + bSeed[i]);
      // a tired bulb sometimes drops out for a moment
      if (bTired[i] && noise.n1(t * 1.7 + bSeed[i]) < 0.4) l *= 0.15 + 0.3 * noise.n1(t * 25 + bSeed[i]);
      bLum[i] = l;
    }
  },

  render(grid, t) {
    buildLight();
    drawSky(grid, t);
    drawHedge(grid);
    drawLawn(grid);
    // far string first, then posts and near strings
    drawSpan(grid, 3);
    drawBulbs(grid, true);
    for (let i = 0; i < posts.length; i++) drawPost(grid, posts[i]);
    for (let s = 0; s < 3; s++) drawSpan(grid, s);
    drawBulbs(grid, false);
    drawMoths(grid, t);
  },
};

// sum every bulb's light into a per-cell buffer: a round glow around it and a flat pool on the lawn
function buildLight() {
  lightR.fill(0);
  lightG.fill(0);
  lightB.fill(0);
  const gh = ROWS - groundTop;
  for (let i = 0; i < bulbCount; i++) {
    const far = spans[bSpan[i]].far;
    const c = BULB_COLORS[bCol[i]];
    const L = bLum[i] * (far ? 0.6 : 1);
    // air glow (lights the hedge)
    const R = far ? 7 : 8;
    const x0 = Math.max(0, Math.floor(bX[i] - R / ASPECT)), x1 = Math.min(COLS - 1, Math.ceil(bX[i] + R / ASPECT));
    const y0 = Math.max(0, Math.floor(bY[i] - R)), y1 = Math.min(groundTop - 1, Math.ceil(bY[i] + R));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = (x - bX[i]) * ASPECT, dy = y - bY[i];
        const k = L * Math.exp(-(dx * dx + dy * dy) / (R * R * 0.18));
        if (k < 0.01) continue;
        const j = y * COLS + x;
        lightR[j] += c[0] * k;
        lightG[j] += c[1] * k;
        lightB[j] += c[2] * k;
      }
    }
    if (far) continue;
    // ground pool: wide and flat, right under the bulb, fainter the higher the bulb
    const hgt = (groundTop - bY[i]) / ROWS; // higher bulbs leave a fainter pool
    const P = L * (1.1 - hgt * 0.6);
    const w = ROWS * 0.08;
    const gy = groundTop + gh * 0.35;
    const px0 = Math.max(0, Math.floor(bX[i] - (w * 2) / ASPECT)), px1 = Math.min(COLS - 1, Math.ceil(bX[i] + (w * 2) / ASPECT));
    for (let y = groundTop; y < ROWS; y++) {
      const dy = (y - gy) * 1.6;
      for (let x = px0; x <= px1; x++) {
        const dx = (x - bX[i]) * ASPECT;
        const k = P * Math.exp(-(dx * dx + dy * dy) / (w * w));
        if (k < 0.01) continue;
        const j = y * COLS + x;
        lightR[j] += c[0] * k;
        lightG[j] += c[1] * k;
        lightB[j] += c[2] * k;
      }
    }
  }
}

// a few quiet stars above the hedge
function drawSky(grid, t) {
  for (const s of stars) {
    if (s.y >= hedgeTop[s.x] - 1) continue;
    const lum = 0.12 + 0.28 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
    grid.put(s.x, s.y, lum > 0.33 ? G.plus : G.dot, STAR[0] * lum, STAR[1] * lum, STAR[2] * lum);
  }
}

// the hedge is almost black, except where the bulbs light its leaves
function drawHedge(grid) {
  for (let x = 0; x < COLS; x++) {
    for (let y = Math.ceil(hedgeTop[x]); y < groundTop; y++) {
      const j = y * COLS + x;
      const tex = noise.n2(x * 0.35, y * 0.6);
      const l = lightR[j] * 0.3 + lightG[j] * 0.55 + lightB[j] * 0.15;
      const lum = clamp((tex - 0.45) * 0.5 + l * 1.4);
      if (lum < 0.08) continue;
      grid.put(x, y, rampGlyph(rampLeaf, lum), HEDGE[0] * (0.5 + tex) + lightR[j] * 0.45 * tex, HEDGE[1] * (0.5 + tex) + lightG[j] * 0.45 * tex, HEDGE[2] * (0.5 + tex) + lightB[j] * 0.35 * tex);
    }
  }
}

// grass tufts only show where the light pools reveal them
function drawLawn(grid) {
  for (let y = groundTop; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const j = y * COLS + x;
      const tex = lawnTex[(y - groundTop) * COLS + x];
      const l = lightR[j] * 0.3 + lightG[j] * 0.55 + lightB[j] * 0.15;
      const lum = tex * (0.05 + l * 1.1);
      if (lum < 0.05) continue;
      const h = hash2(x, y, 11);
      const g = lum > 0.3 ? (h < 0.5 ? G.quote : G.tick) : h < 0.5 ? G.comma : G.dot;
      grid.put(x, y, g, LAWN[0] * tex * 0.8 + lightR[j] * tex * 0.7, LAWN[1] * tex * 0.8 + lightG[j] * tex * 0.7, LAWN[2] * tex * 0.8 + lightB[j] * tex * 0.5);
    }
  }
}

// a wooden post: a lit side, a dark side, a small cap
function drawPost(grid, p) {
  // dark wood (a solid block glows easily under bloom); only nearby bulbs warm it up
  const k = p.far ? 0.45 : 0.32;
  for (let y = p.top; y < groundTop + (p.far ? 0 : 1); y++) {
    const j = Math.min(ROWS - 1, y) * COLS + p.x;
    grid.put(p.x, y, p.far ? G.vline : G.post, WOOD[0] * k + lightR[j] * 0.25, WOOD[1] * k + lightG[j] * 0.18, WOOD[2] * k + lightB[j] * 0.1);
  }
  grid.put(p.x, p.top - 1, G.cap, WOOD[0] * 1.2 * k, WOOD[1] * 1.2 * k, WOOD[2] * 1.2 * k);
}

// one wire, sampled along its sag with hang(); the glyph follows the local slope
function drawSpan(grid, s) {
  const sp = spans[s];
  const A = posts[sp.a];
  const B = posts[sp.b];
  drawGrid = grid;
  wireLum = sp.far ? 0.45 : 1;
  wireFirst = true;
  wireAy = A.top;
  wireBy = B.top;
  wireDx = B.x - A.x;
  wireSag = sagNow[s];
  hang(A.x, A.top, B.x, B.top, wireSag, Math.abs(wireDx), plotWire);
}

// hang() callback, one point per column: the glyph comes from the curve's own slope.
// Flat parts use - or _ depending on where the wire sits inside the cell; steep parts
// use / or \ and fill the rows skipped since the previous column.
function plotWire(x, y, q) {
  const cx = Math.round(x);
  const slope = (wireBy - wireAy + wireSag * 4 * (1 - 2 * q)) / wireDx; // rows per column
  const cy = Math.floor(y);
  let g;
  if (Math.abs(slope) < 0.45) g = y - cy < 0.5 ? G.dash : G.under;
  else g = slope > 0 ? G.back : G.fwd;
  const from = wireFirst ? cy : slope > 0 ? Math.min(cy, wirePrevY + 1) : cy;
  const to = wireFirst ? cy : slope < 0 ? Math.max(cy, wirePrevY - 1) : cy;
  wireFirst = false;
  wirePrevY = cy;
  const w = wireLum;
  for (let yy = Math.min(from, to); yy <= Math.max(from, to); yy++) {
    const j = yy * COLS + cx;
    if (j < 0 || j >= lightR.length) continue;
    drawGrid.put(cx, yy, g, (WIRE[0] + lightR[j] * 0.35) * w, (WIRE[1] + lightG[j] * 0.35) * w, (WIRE[2] + lightB[j] * 0.35) * w);
  }
}

// bulbs: a bright core in their colour, a dim socket above, the bloom does the halo
function drawBulbs(grid, far) {
  for (let i = 0; i < bulbCount; i++) {
    if (spans[bSpan[i]].far !== far) continue;
    const c = BULB_COLORS[bCol[i]];
    const l = bLum[i] * (far ? 0.55 : 1.25);
    const g = far ? G.o : l > 0.5 ? G.core : G.o;
    grid.put(bX[i], bY[i], g, c[0] * l, c[1] * l, c[2] * l);
  }
}

// moths circle a bulb on a wobbly orbit, lit by it
function drawMoths(grid, t) {
  for (let m = 0; m < MOTHS; m++) {
    const i = mothBulb[m];
    const a = t * (2.2 + m * 0.4) + mothPh[m];
    const r = 2.2 + noise.n1(t * 0.9 + m * 3) * 2;
    const x = bX[i] + (Math.cos(a) * r) / ASPECT;
    const y = bY[i] + Math.sin(a * 1.3) * r * 0.6;
    const c = BULB_COLORS[bCol[i]];
    const l = 0.5 * bLum[i];
    grid.put(x, y, Math.sin(a * 6) > 0 ? G.v : G.caret, c[0] * l, c[1] * l, c[2] * l);
  }
}
