// scenes/neon-city.js — phase 2 (2.5D)
// A rainy street at night. Three planes of buildings slide past at their own speeds while
// the camera drifts sideways: misty towers far away, tall blocks with vertical neon signs,
// and storefronts with buzzing signs and striped awnings. The wet asphalt mirrors it all
// in long streaks, and rain falls at three depths, splashing on the street.
// Street life: lamps whose cones light up the rain, people under coloured umbrellas,
// a car hissing past with its headlights on the wet road, steam from a manhole.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const SKY_TOP = hex('#05030c');
const SKY_GLOW = hex('#5a1a52'); // the city's pink glow on the low clouds
const NEONS = [hex('#ff3fa4'), hex('#3ff0ff'), hex('#a65cff'), hex('#ffb040'), hex('#4dff9a'), hex('#ff4848')];
const WARM = hex('#ffc070');
const COOL = hex('#9fd0ff');
const RAIN = hex('#9fb0d8');
const BEACON = hex('#ff3030');
const WORDS = ['RAMEN', 'BAR', 'HOTEL', '24H', 'NOODLES', 'KARAOKE', 'OPEN', 'CAFE', 'ARCADE', 'SUSHI', 'JAZZ', 'MOTEL', 'TAXI', 'LIVE'];

const PERIOD = 900; // each plane is a loop of this many world cells
const PAN = 4; // camera drift, cells per second at z = 0
// planes far → near: depth, fog (share of the colour lost to haze), roof heights (fractions of the screen)
const PLANES = [
  { z: 0.85, fog: 0.6, top: [0.12, 0.42], w: [5, 12], lit: 0.18, signs: 0, gap: 0.3 },
  { z: 0.55, fog: 0.25, top: [0.22, 0.48], w: [8, 16], lit: 0.3, signs: 0.7, gap: 0.15 },
  { z: 0.25, fog: 0, top: [0.5, 0.6], w: [12, 22], lit: 0.4, signs: 1, gap: 0 },
];
const RAIN_LAYERS = [
  { z: 0.7, density: 0.0025, vy: 22, len: 1, k: 0.16 },
  { z: 0.4, density: 0.002, vy: 38, len: 2, k: 0.28 },
  { z: 0.1, density: 0.0012, vy: 60, len: 4, k: 0.5 },
];
const SLANT = 0.18; // wind: horizontal cells per row of fall
const SPLASHES = 40;
const LAMP = hex('#ffe2b0');
const LAMP_GAP = 38; // street lamps, every LAMP_GAP cells of the near plane
const MAX_LAMPS = 8;
const STEAM_GAP = 170; // a steaming manhole every STEAM_GAP cells
const CAR = [
  '    ________     ',
  ' __/__|___|_\\___ ',
  '(__(o)_____(o)__)',
];

let noise;
let rampRefl, rampHaze;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let street; // first row of the street (the curb)
let planes = []; // per plane: { bid: Int16Array(PERIOD), list: buildings[] }
let drops = []; // per rain layer: Float32Array of x0, y0 pairs
let skyHash; // per screen cell of the sky: a fixed random threshold
let skyK; // precomputed haze + cloud brightness, twice as wide as the screen so it can drift
let peds; // pedestrians: x0, speed, umbrella colour, step phase
let carGlyphs; // the car, one glyph row per line
// lamps visible this frame (screen x of the head, head row)
const lampX = new Float32Array(MAX_LAMPS);
let lampN = 0, lampY = 0;

// a building: where it starts, how wide and tall, its window pattern, and maybe a sign
function makeBuilding(rand, grid, p, x0, w) {
  const top = Math.round(ROWS * (p.top[0] + rand() * (p.top[1] - p.top[0])));
  const b = { x0, w, top, seed: (rand() * 1e6) | 0, sign: null, beacon: p.z > 0.8 && rand() < 0.25, awning: -1 };
  if (rand() < p.signs) {
    const word = WORDS[(rand() * WORDS.length) | 0];
    const col = NEONS[(rand() * NEONS.length) | 0];
    const vertical = p.z > 0.3 || word.length > w - 4;
    b.sign = {
      glyphs: grid.glyphs(word),
      col,
      vertical,
      // vertical signs hang off one edge; horizontal ones sit above the shop window
      x: vertical ? (rand() < 0.5 ? 1 : w - 2) : Math.max(1, ((w - word.length) / 2) | 0),
      y: vertical ? top + 2 + ((rand() * 3) | 0) : street - 7,
      broken: rand() < 0.25, // buzzes and drops out now and then
      ph: rand() * 100,
    };
  }
  if (p.z < 0.3) b.awning = (rand() * NEONS.length) | 0;
  // the middle plane gets roof clutter and fire escapes
  b.tank = b.antenna = b.escape = -1;
  if (p.z > 0.5 && p.z < 0.6) {
    if (w >= 8 && rand() < 0.4) b.tank = 2 + ((rand() * (w - 7)) | 0);
    if (rand() < 0.4) b.antenna = w - 3;
    if (w >= 10 && rand() < 0.4) b.escape = b.sign && b.sign.x < w / 2 ? w - 7 : 2;
  }
  return b;
}

// how much street-lamp light reaches a cell: a cone widening under each lamp head
function lampLight(x, y) {
  if (y <= lampY || y >= street) return 0;
  const dy = y - lampY;
  const hw = 0.8 + dy * 0.55;
  let f = 0;
  for (let i = 0; i < lampN; i++) {
    const dx = Math.abs(x - lampX[i]);
    if (dx < hw) f += Math.pow(1 - dx / hw, 1.5) * (1 - dy / (street - lampY + 2));
  }
  return f;
}

// how bright a sign is right now: steady with a soft hum, or a broken tube that stutters
function signLevel(s, t) {
  const hum = 0.9 + 0.1 * Math.sin(t * 9 + s.ph);
  if (!s.broken) return hum;
  const tick = Math.floor(t * 14 + s.ph);
  const burst = hash2(tick >> 3, 1, s.ph | 0) < 0.35; // some seconds it misbehaves
  return burst && hash2(tick, 2, s.ph | 0) < 0.5 ? 0.12 : hum;
}

export default {
  id: 'neon-city',
  title: 'Neon City',
  phase: 2,
  options: { bg: [0.02, 0.012, 0.035], glow: 0.75, fontSize: 10, captureCols: 130, captureRows: 52 },

  // build the three looping planes of buildings and scatter the raindrops
  init({ grid, rand, noise: n }) {
    noise = n;
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    street = Math.round(ROWS * 0.7);
    rampRefl = compileRamp(grid, ' .:|');
    rampHaze = compileRamp(grid, ' .·:');
    G = {
      dot: grid.glyph('.'), colon: grid.glyph(':'), bar: grid.glyph('|'), under: grid.glyph('_'), win: grid.glyph('▄'),
      dim: grid.glyph('·'), dash: grid.glyph('-'), fwd: grid.glyph('/'), comma: grid.glyph(','), plus: grid.glyph('+'), eq: grid.glyph('='),
      hat: grid.glyph('^'), back: grid.glyph('\\'), lb: grid.glyph('['), rb: grid.glyph(']'), Y: grid.glyph('Y'), head: grid.glyph('●'), coat: grid.glyph('█'), tail: grid.glyph('▄'), tilde: grid.glyph('~'), lp: grid.glyph('('), rp: grid.glyph(')'), lhalf: grid.glyph('▀'), shop: grid.glyph('▒'), door: grid.glyph('▌'), o: grid.glyph('o'), quote: grid.glyph("'"),
    };

    planes = PLANES.map((p) => {
      const bid = new Int16Array(PERIOD).fill(-1);
      const list = [];
      let x = 0;
      while (x < PERIOD - p.w[0]) {
        const w = Math.min(PERIOD - x, p.w[0] + ((rand() * (p.w[1] - p.w[0])) | 0));
        const b = makeBuilding(rand, grid, p, x, w);
        for (let i = x; i < x + w; i++) bid[i] = list.length;
        list.push(b);
        x += w + (rand() < p.gap ? 1 + ((rand() * 3) | 0) : 0);
      }
      return { bid, list };
    });

    // sky haze and clouds do not change: precompute them once, they just drift sideways
    const CW = COLS * 2;
    skyK = new Float32Array(CW * street);
    for (let y = 0; y < street; y++) {
      const glow = smoothstep(0.25, 1, y / street);
      for (let x = 0; x < CW; x++) {
        const cloud = noise.n2(x * 0.03, y * 0.12);
        skyK[y * CW + x] = glow * 0.5 + clamp((cloud - 0.55) * 2) * (0.2 + glow * 0.6);
      }
    }

    skyHash = new Float32Array(COLS * street);
    for (let i = 0; i < skyHash.length; i++) skyHash[i] = hash2(i % COLS, (i / COLS) | 0, 3) / 0.7;

    const NP = Math.max(4, Math.round(COLS / 20));
    peds = new Float32Array(NP * 4);
    for (let i = 0; i < NP; i++) {
      peds[i * 4] = rand() * (COLS + 30);
      peds[i * 4 + 1] = (rand() < 0.5 ? -1 : 1) * (2.5 + rand() * 2.5);
      peds[i * 4 + 2] = (rand() * NEONS.length) | 0;
      peds[i * 4 + 3] = rand() * 10;
    }
    carGlyphs = CAR.map((row) => grid.glyphs(row));
    lampY = street - 11;

    drops = RAIN_LAYERS.map((r) => {
      const n2 = Math.round(COLS * ROWS * r.density * 8);
      const a = new Float32Array(n2 * 2);
      for (let i = 0; i < n2; i++) {
        a[i * 2] = rand() * COLS;
        a[i * 2 + 1] = rand() * ROWS;
      }
      return a;
    });
  },

  // nothing to simulate: the pan, the rain and the signs are all functions of time
  update() {},

  // sky → planes of buildings (depth-sorted) → sign glow → wet street mirror → rain → splashes
  render(grid, t) {
    const camX = t * PAN;
    const { chars, r, g, b } = grid;

    // sky: dark, with a pink haze rising from the streets and slow low clouds
    for (let y = 0; y < street; y++) {
      const CW = COLS * 2;
      const row = y * CW;
      const drift = (camX * 0.08 + t * 0.3) | 0;
      for (let x = 0; x < COLS; x++) {
        const k = skyK[row + ((x + drift) % CW)];
        if (skyHash[y * COLS + x] < k) {
          grid.put(x, y, rampGlyph(rampHaze, 0.3 + k * 0.7), SKY_TOP[0] + SKY_GLOW[0] * k * 0.6, SKY_TOP[1] + SKY_GLOW[1] * k * 0.6, SKY_TOP[2] + SKY_GLOW[2] * k * 0.6);
        }
      }
    }

    // the three planes, each scrolled by its own share of the camera drift
    for (let pi = 0; pi < PLANES.length; pi++) {
      const P = PLANES[pi];
      const { bid, list } = planes[pi];
      const shift = camX * (1 - P.z);
      const fog = P.fog;
      for (let x = 0; x < COLS; x++) {
        let wx = Math.floor(x + shift) % PERIOD;
        const id = bid[wx];
        if (id < 0) continue;
        const B = list[id];
        const lx = wx - B.x0;
        const edge = lx === 0 || lx === B.w - 1;
        // roof clutter: a water tank on legs, an antenna
        let roofG = 0, roofY = 0, roofH = 0;
        if (B.tank >= 0 && lx >= B.tank && lx < B.tank + 4) roofH = 3;
        if (B.antenna === lx) roofH = 5;
        for (let k = 1; k <= roofH; k++) {
          const y = B.top - k;
          if (y < 0) break;
          if (roofH === 5) roofG = k === 5 ? G.Y : G.bar;
          else {
            const q = lx - B.tank;
            roofG = k === 3 ? (q === 0 ? G.lb : q === 3 ? G.rb : G.eq) : k === 2 ? (q === 0 || q === 3 ? G.bar : 0) : q === 0 ? G.fwd : q === 3 ? G.back : 0;
          }
          const fk = 1 - fog;
          grid.putZ(x, y, P.z, roofG, 0.09 * fk + SKY_GLOW[0] * fog * 0.35, 0.07 * fk + SKY_GLOW[1] * fog * 0.35, 0.14 * fk + SKY_GLOW[2] * fog * 0.35);
        }
        const inEscape = B.escape >= 0 && lx >= B.escape && lx < B.escape + 5;
        for (let y = B.top; y < street; y++) {
          const ly = y - B.top;
          let gl = 0, cr = 0, cg = 0, cb = 0;
          if (ly === 0) {
            gl = G.under;
            cr = 0.1; cg = 0.08; cb = 0.16;
          } else if (edge) {
            gl = G.bar;
            cr = 0.06; cg = 0.05; cb = 0.1;
          } else if (P.z < 0.3 && y >= street - 4) {
            // storefront: a glowing shop window and a door
            const door = lx === B.w - 3;
            const mull = lx % 5 === 0;
            const shop = NEONS[(B.seed >> 3) % NEONS.length];
            const k = door ? 0.5 : 0.12 + (street - y) * 0.04;
            gl = door ? G.door : mull ? G.bar : hash2(lx, y, B.seed & 255) < 0.55 ? G.dot : G.colon;
            const m = mull ? 0.4 : 1;
            cr = (WARM[0] * k + shop[0] * 0.06) * m; cg = (WARM[1] * k + shop[1] * 0.06) * m; cb = (WARM[2] * k + shop[2] * 0.06) * m;
          } else if (inEscape && ly >= 2 && y < street - 2) {
            // a fire escape: landings every four rows, a ladder slanting between them
            const q = (ly - 2) % 4;
            const e = lx - B.escape;
            if (q === 0) gl = G.eq;
            else if (e === q || e === q + 1) gl = G.fwd;
            cr = 0.1; cg = 0.08; cb = 0.15;
          } else if (B.awning >= 0 && y === street - 5) {
            // a striped awning over the shop
            const c = NEONS[B.awning];
            const stripe = (lx & 1) === 0;
            gl = stripe ? G.eq : G.hat;
            const k = stripe ? 0.4 : 0.2;
            cr = c[0] * k; cg = c[1] * k; cb = c[2] * k;
          } else if ((lx % 3) !== 0 && (ly % 2) === 1) {
            // windows: a grid of panes, some lit warm or cool, the rest dark
            const h = hash2(B.seed + (lx >> 1), ly, 7);
            if (h < P.lit) {
              const c = h < P.lit * 0.6 ? WARM : COOL;
              const k = 0.35 + hash2(B.seed, ly, 8) * 0.4;
              gl = G.win;
              cr = c[0] * k; cg = c[1] * k; cb = c[2] * k;
            } else if (fog < 0.5) {
              gl = G.dim; // dark panes; lost in the haze on the far plane, so not drawn there
              cr = 0.035; cg = 0.03; cb = 0.06;
            }
          }
          // far planes melt into the pink haze
          if (fog > 0) {
            cr = cr * (1 - fog) + SKY_GLOW[0] * fog * 0.35;
            cg = cg * (1 - fog) + SKY_GLOW[1] * fog * 0.35;
            cb = cb * (1 - fog) + SKY_GLOW[2] * fog * 0.35;
          }
          grid.putZ(x, y, P.z, gl, cr, cg, cb); // gl may be 0: an empty wall still hides what is behind
        }
        if (B.beacon && lx === (B.w >> 1) && B.top > 0) {
          const p = Math.pow(Math.max(0, Math.sin(t * 2.2 + B.seed)), 10);
          grid.putZ(x, B.top - 1, P.z, G.plus, BEACON[0] * (0.2 + p), BEACON[1] * (0.2 + p), BEACON[2] * (0.2 + p));
        }
      }
    }

    // signs: bright letters, and their light spilling on the walls around them
    for (let pi = 1; pi < PLANES.length; pi++) {
      const P = PLANES[pi];
      const { list } = planes[pi];
      const shift = camX * (1 - P.z);
      for (let k = 0; k < list.length; k++) {
        const B = list[k];
        const s = B.sign;
        if (!s) continue;
        let sx = B.x0 + s.x - shift;
        sx = ((sx % PERIOD) + PERIOD) % PERIOD;
        if (sx > COLS + 10) sx -= PERIOD;
        if (sx < -12 || sx > COLS + 12) continue;
        const lvl = signLevel(s, t);
        const c = s.col;
        const n = s.glyphs.length;
        const w = s.vertical ? 1 : n;
        const h = s.vertical ? n : 1;
        // glow first, so the letters land on top
        const R = 5;
        for (let y = s.y - R; y < s.y + h + R; y++) {
          for (let x = Math.floor(sx) - R * 2; x < sx + w + R * 2; x++) {
            if (x < 0 || y < 0 || x >= COLS || y >= street) continue;
            const dx = Math.max(0, Math.max(sx - x, x - (sx + w - 1))) * ASPECT;
            const dy = Math.max(0, Math.max(s.y - y, y - (s.y + h - 1)));
            const f = Math.exp(-(dx * dx + dy * dy) / 7) * 0.5 * lvl;
            if (f < 0.02) continue;
            const i = y * COLS + x;
            if (grid.depth[i] < P.z - 0.01) continue; // something nearer hides this wall
            if (chars[i] === 0) chars[i] = f > 0.12 ? G.colon : G.dot;
            r[i] += c[0] * f;
            g[i] += c[1] * f;
            b[i] += c[2] * f;
          }
        }
        if (!s.vertical) {
          const fk = 0.6 * lvl;
          for (let j = -2; j <= n + 1; j++) {
            const x = Math.floor(sx) + j;
            grid.putZ(x, s.y - 1, P.z - 0.02, G.dash, c[0] * fk, c[1] * fk, c[2] * fk);
            grid.putZ(x, s.y + 1, P.z - 0.02, G.dash, c[0] * fk, c[1] * fk, c[2] * fk);
          }
          grid.putZ(Math.floor(sx) - 2, s.y, P.z - 0.02, G.bar, c[0] * fk, c[1] * fk, c[2] * fk);
          grid.putZ(Math.floor(sx) + n + 1, s.y, P.z - 0.02, G.bar, c[0] * fk, c[1] * fk, c[2] * fk);
        }
        for (let j = 0; j < n; j++) {
          const x = Math.floor(sx) + (s.vertical ? 0 : j);
          const y = s.y + (s.vertical ? j : 0);
          grid.putZ(x, y, P.z - 0.02, s.glyphs[j], c[0] * (0.25 + lvl), c[1] * (0.25 + lvl), c[2] * (0.25 + lvl));
        }
      }
    }

    // street lamps: posts with an arm, a hot head, and a cone of light full of rain haze
    const nearShift = camX * (1 - PLANES[2].z);
    lampN = 0;
    for (let k = Math.floor((nearShift - 10) / LAMP_GAP); lampN < MAX_LAMPS; k++) {
      const sx = Math.round(k * LAMP_GAP + 9 - nearShift);
      if (sx > COLS + 4) break;
      if (sx < -4) continue;
      lampX[lampN++] = sx + 3;
      for (let y = lampY; y < street; y++) grid.putZ(sx, y, 0.18, G.bar, 0.16, 0.14, 0.15);
      for (let j = 1; j <= 3; j++) grid.putZ(sx + j, lampY, 0.18, G.dash, 0.22, 0.19, 0.18);
      grid.putZ(sx + 3, lampY + 1, 0.17, G.head, LAMP[0] * 1.4, LAMP[1] * 1.3, LAMP[2] * 1.1);
    }
    for (let y = lampY + 2; y < street; y++) {
      for (let i = 0; i < lampN; i++) {
        const hw = 0.8 + (y - lampY) * 0.55;
        for (let x = Math.floor(lampX[i] - hw); x <= lampX[i] + hw; x++) {
          if (x < 0 || x >= COLS) continue;
          const dy = y - lampY;
          const f = Math.pow(1 - Math.abs(x - lampX[i]) / hw, 1.5) * (1 - dy / (street - lampY + 2)) * 0.55;
          if (f < 0.015) continue;
          const c = y * COLS + x;
          if (chars[c] === 0 && hash2(x, y, (t * 4) | 0) < 0.35) chars[c] = G.dot;
          r[c] += LAMP[0] * f;
          g[c] += LAMP[1] * f;
          b[c] += LAMP[2] * f;
        }
      }
    }

    // people under umbrellas walk both ways in front of the shops
    for (let i = 0; i < peds.length; i += 4) {
      const v = peds[i + 1];
      const span = COLS + 30;
      const sx = Math.round((((peds[i] + v * t - nearShift * 0.15) % span) + span) % span) - 15;
      const u = NEONS[peds[i + 2]];
      const step = Math.floor(t * Math.abs(v) * 1.2 + peds[i + 3]) & 1;
      const lit = 0.06 + lampLight(sx, street - 3) * 0.12;
      const z = 0.15;
      grid.putZ(sx - 1, street - 4, z, v > 0 ? G.fwd : G.lb, u[0] * 0.55, u[1] * 0.55, u[2] * 0.55);
      grid.putZ(sx, street - 4, z, G.hat, u[0] * 0.7, u[1] * 0.7, u[2] * 0.7);
      grid.putZ(sx + 1, street - 4, z, v > 0 ? G.rb : G.back, u[0] * 0.55, u[1] * 0.55, u[2] * 0.55);
      grid.putZ(sx, street - 3, z, G.o, lit * 1.4, lit * 1.1, lit);
      grid.putZ(sx, street - 2, z, G.coat, 0.035, 0.03, 0.05);
      if (step) {
        grid.putZ(sx, street - 1, z, G.fwd, 0.08, 0.07, 0.1);
        grid.putZ(sx + 1, street - 1, z, G.back, 0.08, 0.07, 0.1);
      } else grid.putZ(sx, street - 1, z, G.bar, 0.08, 0.07, 0.1);
    }

    // the curb
    for (let x = 0; x < COLS; x++) grid.put(x, street, G.under, 0.12, 0.1, 0.16);

    // wet asphalt: each row mirrors a row above, stretched into streaks and rippled by the rain
    const depthRows = ROWS - street - 1;
    for (let y = street + 1; y < ROWS; y++) {
      const d = y - street;
      const src = street - 1 - Math.floor(d * 1.4);
      if (src < 0) break;
      const fade = 0.85 * (1 - (d / depthRows) * 0.5);
      const ripple = Math.round((noise.n2(y * 0.4, t * 1.5) - 0.5) * (1 + d * 0.15));
      for (let x = 0; x < COLS; x++) {
        const sx = x + ripple;
        if (sx < 0 || sx >= COLS) continue;
        const si = src * COLS + sx;
        const si2 = si - COLS; // smear two rows together: reflections stretch downward
        const cr = (r[si] + (si2 >= 0 ? r[si2] : 0) * 0.5) * fade * 0.8;
        const cg = (g[si] + (si2 >= 0 ? g[si2] : 0) * 0.5) * fade * 0.8;
        const cb = (b[si] + (si2 >= 0 ? b[si2] : 0) * 0.5) * fade * 0.9;
        const lum = Math.max(cr, cg, cb);
        if (lum < 0.045 || hash2(x, y, (t * 6) | 0) < 0.3) continue; // faint reflections cost cells and show nothing
        grid.put(x, y, rampGlyph(rampRefl, clamp(0.3 + lum * 2)), cr, cg, cb + 0.01);
      }
    }

    // pools of lamp light on the wet road
    for (let i = 0; i < lampN; i++) {
      for (let y = street + 1; y <= street + 4 && y < ROWS; y++) {
        const hw = 7 - (y - street);
        for (let x = Math.floor(lampX[i] - hw); x <= lampX[i] + hw; x++) {
          if (x < 0 || x >= COLS) continue;
          const f = (1 - Math.abs(x - lampX[i]) / hw) * 0.18;
          const c = y * COLS + x;
          if (chars[c] === 0) chars[c] = G.dash;
          r[c] += LAMP[0] * f;
          g[c] += LAMP[1] * f;
          b[c] += LAMP[2] * f;
        }
      }
    }

    // a car hisses past: dark body catching the neon, headlights throwing a beam ahead
    const carW = CAR[0].length;
    const cx = Math.round((((t * 28 - 90) % (COLS + 120)) + (COLS + 120)) % (COLS + 120)) - 20;
    const cy = street + 2;
    if (cx > -carW - 30 && cx < COLS) {
      // headlight beam on the road and in the rain
      for (let y = cy; y <= cy + 3 && y < ROWS; y++) {
        for (let d = 1; d < 30; d++) {
          const x = cx + carW + d;
          if (x < 0 || x >= COLS) continue;
          const spread = 0.6 + d * 0.12;
          const f = (1 - d / 30) * Math.exp(-((y - cy - 1) * (y - cy - 1)) / (spread * spread)) * 0.35;
          if (f < 0.02) continue;
          const c = y * COLS + x;
          if (chars[c] === 0 || hash2(x, y, 5) < 0.3) chars[c] = f > 0.15 ? G.dash : G.dot;
          r[c] += LAMP[0] * f;
          g[c] += LAMP[1] * f;
          b[c] += LAMP[2] * f;
        }
      }
      for (let row = 0; row < 3; row++) {
        const gs = carGlyphs[row];
        for (let j = 0; j < gs.length; j++) {
          const x = cx + j, y = cy + row;
          if (gs[j] === 0 || x < 0 || x >= COLS || y >= ROWS) continue;
          const top = row === 0 ? 0.5 : row === 1 ? 0.28 : 0.18; // the roof catches the pink of the signs
          const glass = row === 1 && (gs[j] === G.bar || gs[j] === G.under) && j > 3 && j < 12;
          const c = glass ? NEONS[1] : NEONS[0];
          grid.put(x, y, gs[j], c[0] * top + 0.08, c[1] * top + 0.07, c[2] * top + 0.12);
        }
      }
      // lights, and their long reflections on the wet asphalt
      const hx = cx + carW - 2, tx = cx + 1;
      if (hx >= 0 && hx < COLS) grid.put(hx, cy + 1, G.head, 1.5, 1.4, 1.1);
      if (tx >= 0 && tx < COLS) grid.put(tx, cy + 1, G.tail, 1.2, 0.1, 0.1);
      for (let y = cy + 3; y < Math.min(ROWS, cy + 10); y++) {
        const k = (1 - (y - cy - 3) / 7) * 0.5;
        if (hx >= 0 && hx < COLS && hash2(hx, y, (t * 8) | 0) > 0.2) grid.put(hx, y, G.bar, k * 1.1, k, k * 0.8);
        if (tx >= 0 && tx < COLS && hash2(tx, y, (t * 8) | 0) > 0.2) grid.put(tx, y, G.bar, k, k * 0.08, k * 0.08);
      }
    }

    // steam curling up from a manhole, tinted by the signs
    for (let k = Math.floor(nearShift / STEAM_GAP); ; k++) {
      const sx = Math.round(k * STEAM_GAP + 70 - nearShift);
      if (sx > COLS + 6) break;
      if (sx < -6) continue;
      for (let j = -2; j <= 2; j++) if (sx + j >= 0 && sx + j < COLS) grid.put(sx + j, street + 2, G.eq, 0.1, 0.09, 0.12);
      for (let p = 0; p < 16; p++) {
        const age = (t * 0.45 + p / 16) % 1;
        const y = Math.round(street + 1 - age * 13);
        const x = Math.round(sx + Math.sin(age * 6 + p * 1.7 + t) * age * 3 + (noise.n2(p, t * 0.4) - 0.5) * 4 * age);
        if (x < 0 || x >= COLS || y < 0) continue;
        const kk = (1 - age) * 0.28;
        const c = y * COLS + x;
        grid.put(x, y, age < 0.3 ? G.tilde : age < 0.65 ? (p & 1 ? G.lp : G.rp) : G.dot, r[c] + 0.9 * kk, g[c] + 0.75 * kk, b[c] + 0.95 * kk);
      }
    }

    // rain at three depths: every drop is its start position plus time, wrapped around the screen
    for (let li = 0; li < RAIN_LAYERS.length; li++) {
      const L = RAIN_LAYERS[li];
      const a = drops[li];
      const span = ROWS + L.len;
      const gl = L.len === 1 ? G.quote : L.len === 2 ? G.bar : G.fwd;
      for (let i = 0; i < a.length; i += 2) {
        const yy = (a[i + 1] + t * L.vy) % span;
        const xx = (((a[i] - yy * SLANT - camX * (1 - L.z)) % COLS) + COLS) % COLS;
        for (let k = 0; k < L.len; k++) {
          const y = Math.floor(yy) - k;
          const x = Math.floor(xx + k * SLANT);
          if (y < 0 || y >= ROWS || x >= COLS) continue;
          const f = L.k * (1 - k / (L.len + 1));
          const lamp = lampLight(x, y) * 1.4; // drops flash as they cross a lamp's cone
          grid.putZ(x, y, L.z, gl, RAIN[0] * f + LAMP[0] * lamp * f, RAIN[1] * f + LAMP[1] * lamp * f, RAIN[2] * f * 1.1 + LAMP[2] * lamp * f);
        }
      }
    }

    // splashes: tiny crowns that pop on the street and vanish
    for (let s = 0; s < SPLASHES; s++) {
      const ph = hash2(s, 0, 31);
      const u = t * 3 + ph;
      const slot = Math.floor(u);
      const f = u - slot;
      const x = Math.floor(hash2(s, slot, 32) * COLS);
      const y = street + 1 + Math.floor(hash2(s, slot, 33) * (ROWS - street - 1));
      const k = (1 - f) * 0.5;
      if (f < 0.4) grid.put(x, y, G.dot, RAIN[0] * k, RAIN[1] * k, RAIN[2] * k);
      else {
        grid.put(x - 1, y, G.comma, RAIN[0] * k, RAIN[1] * k, RAIN[2] * k);
        grid.put(x + 1, y, G.quote, RAIN[0] * k, RAIN[1] * k, RAIN[2] * k);
      }
    }
  },
};
