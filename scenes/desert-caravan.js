// scenes/desert-caravan.js — phase 2 (2.5D)
// A caravan crossing the desert under a huge rising moon. Four rows of dunes stand between us and
// the horizon, backlit: their faces stay dark and only the sharp crests catch silver. The camels walk
// along the big dune's crest and pass in front of the moon as black cut-outs. Wind tears sand off the
// crests, and down in front a small camp keeps a fire going beside a tent.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';
import { createMoon, drawMoon } from '../engine/moon.js';

const SKY_TOP = hex('#040818');
const SKY_LOW = hex('#1a2448');
const STAR = hex('#d8deff');
const MOON = hex('#fff2d8');
const MOONLIGHT = hex('#c8d2f0');
const DUNE = [hex('#2a3048'), hex('#3a3040'), hex('#4a3a34'), hex('#5a4530')]; // far → near: bluer → warmer
const FIRE = hex('#ff8a2a');
const FIRE_HOT = hex('#ffe08a');
const TENT = hex('#6a4a34');

// one dromedary walking right, as a solid mask (# = camel); two strides for the legs
const BODY = [
  '                    ### ',
  '                   #####',
  '         ###       ##   ',
  '       #######     ##   ',
  '      #########   ##    ',
  '    ############ ##     ',
  '   ################     ',
  '   ###############      ',
  '    ############        ',
];
const LEGS = [
  ['    ##  #      #  ##    ', '    #   #      #   #    ', '   #     #    #     #   ', '   #     #    #     #   '],
  ['    ##  #      #  ##    ', '     # #        # #     ', '     ##          ##     ', '     ##          ##     '],
];
const LEG_ROWS = 4;
const RIDER = ['         ##             ', '        ####            '];
const CW = 24;
const CAMELS = 4;
const GAP = 29; // columns between two camels
const SAND = 140;

let rampSoft, rampSand, rampFire;
let G;
let noise;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let dunes; // dunes[k] = Float32Array of crest rows, k = 0 far … 3 near
let moon, moonX, moonY, moonR;
let stars = [];
let skyX, skyY, skyC, skyN = 0;
let campX, campY, fireX, fireY;

export default {
  id: 'desert-caravan',
  title: 'Desert Caravan',
  phase: 2,
  options: { bg: [0.012, 0.02, 0.05], glow: 0.7, fontSize: 10, captureCols: 130, captureRows: 52 },

  // four ridged dune lines, a big moon, stars along the Milky Way, the camp's place
  init({ grid, rand, noise: n }) {
    noise = n;
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampSoft = compileRamp(grid, ' .·:;+');
    rampSand = compileRamp(grid, ' .,-~:;');
    rampFire = compileRamp(grid, ' .,:*^#');
    G = { dot: grid.glyph('.'), mid: grid.glyph('·'), plus: grid.glyph('+'), star: grid.glyph('*'), under: grid.glyph('_'), fwd: grid.glyph('/'), back: grid.glyph('\\'), tilde: grid.glyph('~'), dash: grid.glyph('-'), hat: grid.glyph('^'), quote: grid.glyph("'"), bar: grid.glyph('|') };
    G.top = grid.glyph('▀'); // the moonlit upper edge of a silhouette

    moonX = COLS * 0.6;
    moonY = ROWS * 0.42;
    moonR = ROWS * 0.29;
    moon = createMoon(grid, noise, { x: moonX, y: moonY, r: moonR, phase: 1, color: MOON, halo: [0.55, 0.5, 0.45], haloReach: 1.4, haloK: 0.5 });

    // wind-built dunes: a long gentle windward slope, a sharp crest, a steep slip face on the lee side
    const base = [0.62, 0.67, 0.78, 0.88], amp = [0.03, 0.045, 0.055, 0.06], freq = [0.022, 0.014, 0.017, 0.021];
    dunes = [];
    for (let k = 0; k < 4; k++) {
      const d = new Float32Array(COLS);
      for (let x = 0; x < COLS; x++) {
        const p = x * freq[k] + noise.n2(x * 0.02, k * 5.1) * 0.8 + k * 0.37;
        const u = p - Math.floor(p);
        const h = u < 0.72 ? Math.pow(u / 0.72, 1.6) : Math.pow((1 - u) / 0.28, 0.8);
        const big = 0.5 + noise.n2(x * 0.015 + k * 9, 2.2) * 0.9;
        d[x] = ROWS * (base[k] - amp[k] * h * big * 1.6);
      }
      dunes.push(d);
    }
    // the big dune rises behind the moon's foot so the caravan walks across the disc
    for (let x = 0; x < COLS; x++) {
      const dx = (x - moonX) / (COLS * 0.3);
      dunes[1][x] = Math.min(dunes[1][x], ROWS * (0.7 - 0.1 * Math.exp(-dx * dx * 1.4)));
    }

    // the sky never changes: keep only the dotted cells and their colours
    skyX = new Int16Array(COLS * ROWS); skyY = new Int16Array(COLS * ROWS); skyC = new Float32Array(COLS * ROWS * 3); skyN = 0;
    for (let y = 0; y < ROWS * 0.85; y++) {
      const v = y / ROWS;
      for (let x = 0; x < COLS; x++) {
        const dx = (x - moonX) * ASPECT, dy = y - moonY;
        const near = Math.exp(-(dx * dx + dy * dy) / (moonR * moonR * 12));
        const glow = smoothstep(0.25, 0.65, v) * 0.5 + near * 0.4;
        if (hash2(x, y, 3) > glow * 0.6) continue;
        const k = 0.5 + glow;
        skyX[skyN] = x; skyY[skyN] = y;
        for (let ch = 0; ch < 3; ch++) skyC[skyN * 3 + ch] = (SKY_TOP[ch] + SKY_LOW[ch] * glow * 1.5) * k;
        skyN++;
      }
    }

    stars = [];
    for (let i = 0; i < Math.round(COLS * ROWS * 0.02); i++) {
      // denser along a diagonal band: the Milky Way
      const x = rand() * COLS, y = rand() * ROWS * 0.62;
      const band = Math.exp(-Math.pow((y - (ROWS * 0.05 + x * 0.3)) / (ROWS * 0.12), 2));
      if (rand() > 0.25 + band * 0.75) continue;
      stars.push({ x: x | 0, y: y | 0, ph: rand() * TAU, sp: 0.4 + rand() * 1.6, b: 0.4 + rand() * 0.6 });
    }

    campX = Math.round(COLS * 0.16);
    campY = Math.round(dunes[3][campX]);
    fireX = campX + 13;
    fireY = Math.round(dunes[3][fireX]) - 1;
  },

  // nothing to simulate: the caravan's place, the fire and the sand are functions of time
  update() {},

  // sky → stars → moon → far dunes → big dune → caravan → near dunes → camp → blowing sand
  render(grid, t) {
    // ---- the sky: a baked gradient of sparse dots, paler toward the horizon and the moon ----
    for (let n = 0; n < skyN; n++) grid.putZ(skyX[n], skyY[n], 1, G.dot, skyC[n * 3], skyC[n * 3 + 1], skyC[n * 3 + 2]);
    for (const s of stars) {
      const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      const l = s.b * (0.25 + 0.5 * tw);
      grid.putZ(s.x, s.y, 0.99, tw > 0.9 && s.b > 0.8 ? G.plus : G.dot, STAR[0] * l, STAR[1] * l, STAR[2] * l);
    }
    // a shooting star every few seconds
    const sk = Math.floor(t / 3.7), sa = t - sk * 3.7;
    if (sa < 0.6) {
      const sx = COLS * (0.1 + hash2(sk, 1, 9) * 0.5) + sa * 60, sy = ROWS * (0.05 + hash2(sk, 2, 9) * 0.2) + sa * 14;
      for (let j = 0; j < 6; j++) grid.putZ(sx - j * 1.6, sy - j * 0.4, 0.98, j === 0 ? G.star : G.dash, 0.9 * (1 - j / 6), 0.9 * (1 - j / 6), 1 * (1 - j / 6));
    }
    drawMoon(grid, moon, 0.97);

    // ---- the dunes, far to near: lit windward slopes, slip faces in shadow, a continuous silver crest ----
    const zs = [0.8, 0.6, 0.4, 0.2];
    for (let k = 0; k < 4; k++) {
      const d = dunes[k], c = DUNE[k], z = zs[k];
      const haze = (3 - k) * 0.12; // the far ones fade into the sky
      const near = 0.55 + k * 0.15;
      for (let x = 0; x < COLS; x++) {
        const dl = x > 0 ? d[x - 1] : d[x], dr = x < COLS - 1 ? d[x + 1] : d[x];
        const slope = (dr - dl) * 0.5; // > 0: the sand goes down to the right, this face looks at the moon side
        const face = slope > 0 ? 0.12 + clamp(slope * 2.5) * 0.5 : 0.04 + clamp(0.3 + slope * 2) * 0.06; // windward lit, slip face dark
        // the crest is drawn from this column's height up to its neighbours' so it never breaks
        const top = Math.floor(Math.min(d[x], (d[x] + dl) * 0.5, (d[x] + dr) * 0.5));
        const crestEnd = Math.floor(d[x]);
        const cg = Math.abs(slope) < 0.25 ? G.under : slope < 0 ? G.fwd : G.back;
        const rim = (0.35 + face * 0.6 - haze) * near;
        const ph = noise.n1(x * 0.08 + k * 7) * 5; // ripple phase, per column
        const stop = k < 3 ? Math.min(ROWS, Math.floor(dunes[k + 1][x]) + 1) : ROWS; // the nearer dune hides the rest
        for (let y = Math.max(0, top); y < stop; y++) {
          if (y <= crestEnd) {
            grid.putZ(x, y, z, cg, MOONLIGHT[0] * rim, MOONLIGHT[1] * rim, MOONLIGHT[2] * rim);
            continue;
          }
          const below = y - d[x];
          const ripple = Math.sin(y * 1.9 - x * 0.18 + ph) > 0.8 ? 0.05 : 0; // wind ripples on the sand
          const lum = (face * Math.exp(-below * 0.3) + ripple * Math.exp(-below * 0.15)) * near + Math.exp(-below * 0.9) * 0.1; // only the band under the crest catches light
          const h = hash2(x, y, 31 + k);
          const gl = h < 0.1 + lum * 2.5 ? rampGlyph(rampSand, clamp(0.15 + lum * 1.6)) : 0;
          const m = 0.5 + lum * 2.2;
          grid.putZ(x, y, z, gl, c[0] * m + SKY_LOW[0] * haze, c[1] * m + SKY_LOW[1] * haze, c[2] * m + SKY_LOW[2] * haze);
        }
      }
      if (k === 1) drawCaravan(grid, t);
    }

    // ---- the camp: a tent and a fire on the near dune, a pool of warm light on the sand ----
    const fl = 0.75 + 0.25 * Math.sin(t * 11) * Math.sin(t * 6.3 + 1);
    for (let y = fireY - 10; y < ROWS; y++) {
      for (let x = fireX - 22; x <= fireX + 22; x++) {
        if (x < 0 || x >= COLS || y < 0) continue;
        const i = y * COLS + x;
        if (grid.depth[i] > 0.25 || grid.chars[i] === 0) continue; // only light the near sand that shows
        const dx = (x - fireX) * ASPECT, dy = (y - fireY) * 1.4;
        const w = Math.exp(-(dx * dx + dy * dy) / 60) * fl * 1.4;
        if (w < 0.03) continue;
        grid.r[i] += FIRE[0] * w * 0.7;
        grid.g[i] += FIRE[1] * w * 0.45;
        grid.b[i] += FIRE[2] * w * 0.2;
      }
    }
    // the tent: a dark triangle, its right flank lit by the fire
    const th = 7;
    for (let r = 0; r < th; r++) {
      const y = campY - th + r;
      const half = r + 1;
      for (let x = campX - half; x <= campX + half; x++) {
        const edgeL = x === campX - half, edgeR = x === campX + half;
        const lit = (x > campX ? 0.5 : 0.15) * fl;
        grid.putZ(x, y, 0.15, edgeL ? G.fwd : edgeR ? G.back : r === th - 1 && Math.abs(x - campX) <= 1 ? 0 : G.quote, TENT[0] * (0.3 + lit) + FIRE[0] * lit * 0.4, TENT[1] * (0.3 + lit) + FIRE[1] * lit * 0.2, TENT[2] * (0.3 + lit));
      }
    }
    // the fire: a few flickering tongues and sparks going up
    for (let x = fireX - 2; x <= fireX + 2; x++) {
      const dx = Math.abs(x - fireX);
      const tall = (6.5 - dx * 1.8) * (0.7 + 0.3 * Math.sin(t * (7 + dx * 3) + x * 1.7)); // each tongue licks up on its own rhythm
      for (let j = 0; j < tall; j++) {
        const heat = (1 - (j / tall) * 0.6) * (0.75 + 0.25 * fl);
        const c = j < tall * 0.45 ? FIRE_HOT : FIRE;
        grid.putZ(x, fireY - j, 0.14, rampGlyph(rampFire, clamp(heat)), c[0] * heat * 1.3, c[1] * heat * 1.1, c[2] * heat * 0.8);
      }
    }
    grid.putZ(fireX - 1, fireY + 1, 0.14, G.fwd, 0.35, 0.2, 0.1);
    grid.putZ(fireX + 1, fireY + 1, 0.14, G.back, 0.35, 0.2, 0.1);
    for (let j = 0; j < 5; j++) {
      const a = (t * 0.9 + j * 0.37) % 1.6;
      grid.putZ(fireX + Math.sin(t * 2 + j * 3) * 1.5 + a * 2, fireY - 3 - a * 5, 0.14, G.dot, FIRE[0] * (1 - a / 1.6), FIRE[1] * (1 - a / 1.6) * 0.6, 0.1);
    }

    // ---- blowing sand: grains torn off the crests and carried right by the wind ----
    for (let i = 0; i < SAND; i++) {
      const k = 1 + (i % 3);
      const life = 2.5;
      const a = (t + hash2(i, 1, 61) * life) % life;
      const x0 = hash2(i, 2, 61) * COLS;
      const x = x0 + a * (6 + k * 4);
      const xi = Math.round(x0);
      const y = dunes[k][xi < 0 ? 0 : xi >= COLS ? COLS - 1 : xi] - a * 1.2 + a * a * 0.35;
      const f = Math.sin((a / life) * Math.PI) * (0.25 + k * 0.1);
      grid.putZ(x, y, zs[k] - 0.01, k === 3 ? G.mid : G.dot, MOONLIGHT[0] * f, MOONLIGHT[1] * f, MOONLIGHT[2] * f * 0.95);
    }
  },
};

// the caravan walks along the big dune's crest; against the moon each camel is a black cut-out
// whose upper edge alone catches a thin line of moonlight
function drawCaravan(grid, t) {
  const span = COLS + CAMELS * GAP + 40;
  const head = ((t * 1.6 + 245) % span) - CAMELS * GAP; // screen column of the leading camel: crossing the moon early on
  const d = dunes[1];
  for (let c = 0; c < CAMELS; c++) {
    const x0 = Math.round(head - c * GAP);
    if (x0 > COLS || x0 + CW < 0) continue;
    const mid = Math.min(COLS - 1, Math.max(0, x0 + 10));
    const feet = Math.round(d[mid]);
    const step = Math.floor(t * 2.4 + c * 0.6) & 1;
    const rider = c === 0 || c === 2;
    const rows = BODY.length + LEG_ROWS + (rider ? 2 : 0);
    for (let r = 0; r < rows; r++) {
      const line = lineAt(r, rider, step);
      const legRow = r >= rows - LEG_ROWS;
      const y = feet - (rows - 1 - r) - (legRow ? 0 : step); // the body rises a little between strides
      for (let j = 0; j < CW; j++) {
        if (line.charCodeAt(j) === 32) continue;
        const rim = !legRow && (r === 0 || lineAt(r - 1, rider, step).charCodeAt(j) === 32);
        // only the edge seen against the moon glows; elsewhere the camel is a plain black shape
        const mx = (x0 + j - moonX) * ASPECT, my = y - moonY;
        const onMoon = mx * mx + my * my < moonR * moonR * 1.3;
        grid.putZ(x0 + j, y, 0.55, rim && onMoon ? G.top : 0, MOONLIGHT[0] * 0.55, MOONLIGHT[1] * 0.55, MOONLIGHT[2] * 0.6);
      }
    }
  }
}

// row r of a camel sprite: an optional rider on top, the body, then the legs in one of two strides
function lineAt(r, rider, step) {
  if (rider) {
    if (r < 2) return RIDER[r];
    r -= 2;
  }
  if (r < BODY.length) return BODY[r];
  return LEGS[step][r - BODY.length];
}
