// scenes/matrix-rain.js — phase 1 (2D)
// Digital rain: glyph streams fall at three depths. Each stream has a bright,
// flickering head (the light source) that leaves a green trail fading behind it.
// Trails come for free: the grid is never cleared, only faded a little each frame.

import { hex } from '../engine/shading.js';

const GLYPHS = '0123456789$+-*/=%"\'#&_(),.;:?!|{}[]<>^~ZXCVBNMLKJHGFDSAQWERTYUIOPzxcvbnm';
const HEAD_GLYPHS = '0123456789$#&%@ZXCVBNMKHGFDSAQWERTYUP'; // dense glyphs read well as bright heads

// three depth layers: far streams are slow, dim and bluish; near ones fast and vivid
const LAYERS = [
  { speed: [5, 9], trail: hex('#0e5a52'), head: hex('#6fd8c0'), lum: 0.5 },
  { speed: [10, 16], trail: hex('#14a04a'), head: hex('#b8ffd0'), lum: 0.8 },
  { speed: [18, 28], trail: hex('#2cff6c'), head: hex('#e8fff0'), lum: 1.1 },
];
const LAYER_ODDS = [0.45, 0.8, 1]; // cumulative chances: far, mid, near
const FADE_RATE = 2.4; // trail brightness decay per second (e-folds)
const MUTATE = 0.004; // share of cells that change glyph each frame

let rand;
let G; // glyph indices for the rain alphabet
let H; // glyph indices for the heads
let drops = [];
let fadeK = 1;
let COLS = 0, ROWS = 0;

export default {
  id: 'matrix-rain',
  title: 'Matrix Rain',
  phase: 1,
  options: { bg: [0.004, 0.018, 0.012], glow: 0.7, fontSize: 10, captureCols: 130, captureRows: 52, persist: true },

  init({ grid, rand: r }) {
    rand = r;
    G = grid.glyphs(GLYPHS);
    H = grid.glyphs(HEAD_GLYPHS);
    COLS = grid.cols;
    ROWS = grid.rows;
    grid.clear();
    drops = [];
    // one drop per column, most columns get a second one later in the cycle
    for (let x = 0; x < COLS; x++) {
      drops.push(spawn({ x }, -rand() * ROWS * 1.5));
      if (rand() < 0.35) drops.push(spawn({ x }, -ROWS * (1 + rand() * 1.5)));
    }
  },

  // heads fall at their own speed; past the bottom they restart above the screen
  update(t, dt) {
    fadeK = Math.exp(-dt * FADE_RATE);
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      d.y += d.speed * dt;
      d.swap -= dt;
      if (d.y - ROWS > 4) spawn(d, -rand() * ROWS * 0.8 - 2);
    }
  },

  render(grid) {
    grid.fade(fadeK);
    mutateTrails(grid);
    for (let i = 0; i < drops.length; i++) drawDrop(grid, drops[i]);
  },
};

// (re)start a drop above the screen with a fresh depth layer and speed
function spawn(d, y) {
  const roll = rand();
  const layer = roll < LAYER_ODDS[0] ? 0 : roll < LAYER_ODDS[1] ? 1 : 2;
  const L = LAYERS[layer];
  d.layer = layer;
  d.y = y;
  d.cy = Math.floor(y);
  d.speed = L.speed[0] + rand() * (L.speed[1] - L.speed[0]);
  d.glyph = H[(rand() * H.length) | 0];
  d.swap = 0;
  return d;
}

// a random glyph from the rain alphabet
function pick() {
  return G[(rand() * G.length) | 0];
}

// the head paints every cell it crossed; the cell it left turns into trail colour
function drawDrop(grid, d) {
  const L = LAYERS[d.layer];
  const head = Math.floor(d.y);
  if (head < 0) {
    d.cy = head;
    return;
  }
  const k = L.lum;
  for (let y = Math.max(0, d.cy); y < head; y++) {
    // the cell right behind the head is still half white: a soft neck into the trail
    const w = y === head - 1 ? 0.45 : 0;
    const r = (L.trail[0] + (L.head[0] - L.trail[0]) * w) * k;
    const g = (L.trail[1] + (L.head[1] - L.trail[1]) * w) * k;
    const b = (L.trail[2] + (L.head[2] - L.trail[2]) * w) * k;
    grid.put(d.x, y, y === d.cy ? d.glyph : pick(), r, g, b);
  }
  if (head !== d.cy || d.swap <= 0) {
    d.glyph = H[(rand() * H.length) | 0];
    d.swap = 0.06 + rand() * 0.1;
  }
  d.cy = head;
  if (head >= ROWS) return;
  // the head flickers slightly, like a phosphor refresh
  const f = k * (1.05 + 0.25 * rand());
  grid.put(d.x, head, d.glyph, L.head[0] * f, L.head[1] * f, L.head[2] * f);
}

// a few lit cells change glyph every frame, so trails feel alive
function mutateTrails(grid) {
  const n = grid.cols * grid.rows;
  const count = (n * MUTATE) | 0;
  const { chars, g } = grid;
  for (let i = 0; i < count; i++) {
    const c = (rand() * n) | 0;
    if (chars[c] !== 0 && g[c] > 0.03) chars[c] = pick();
  }
}
