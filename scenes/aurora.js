// scenes/aurora.js — phase 1 (2D)
// Northern lights over a still lake: curtains of light with a sharp lower hem,
// vertical streaks drifting along them and colours sliding from green to violet.
// Dark mountains catch the glow on their snow, and the lake mirrors everything.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const SKY_TOP = hex('#02040c');
const SKY_LOW = hex('#0a1630');
const STAR = hex('#c8d4ff');
const MOUNT = hex('#0b1220');
const SNOW = hex('#9fb4d8');
// the curtain colour: green at the hem, teal above, violet at the top
const GREEN = hex('#3dff8a');
const TEAL = hex('#2ad6c8');
const VIOLET = hex('#b04cff');
const PINK = hex('#ff5fa8');

const CURTAIN = " .':!|"; // thin vertical strokes read as rays (serifed 'I' would join into blocks)
const CURTAINS = 3;

let noise;
let rampCurtain, rampSoft;
let G;
let COLS = 0, ROWS = 0;
let shore; // lake starts at this row
let stars = [];
let ridge, snowLine; // per column: mountain top, how far down the snow goes
// per frame, per curtain, per column: hem row, streak intensity, curtain height
let hem, streak, height;
let hueShift = 0;
// per sky cell: aurora light, so the mountains and the lake can reuse it
let lightR, lightG, lightB;

export default {
  id: 'aurora',
  title: 'Aurora',
  phase: 1,
  options: { bg: [0.006, 0.01, 0.025], glow: 0.7, fontSize: 10, captureCols: 130, captureRows: 52 },

  init({ grid, rand, noise: n }) {
    noise = n;
    rampCurtain = compileRamp(grid, CURTAIN);
    rampSoft = compileRamp(grid, RAMPS.soft);
    G = {
      dot: grid.glyph('.'), plus: grid.glyph('+'), mid: grid.glyph('·'), tilde: grid.glyph('~'), fwd: grid.glyph('/'), back: grid.glyph('\\'),
      dash: grid.glyph('-'), eq: grid.glyph('='), caret: grid.glyph('^'), hash: grid.glyph('#'),
    };
    COLS = grid.cols;
    ROWS = grid.rows;
    shore = Math.round(ROWS * 0.68);

    stars = [];
    const count = Math.round(COLS * shore * 0.012);
    for (let i = 0; i < count; i++) {
      stars.push({ x: (rand() * COLS) | 0, y: (rand() * shore) | 0, ph: rand() * TAU, sp: 0.4 + rand() * 1.4 });
    }

    // two overlapping ranges, the far one higher and paler
    ridge = new Float32Array(COLS);
    snowLine = new Float32Array(COLS);
    for (let x = 0; x < COLS; x++) {
      const far = shore - 2 - Math.max(0, noise.fbm2(x * 0.02, 1.7, 4) - 0.32) * ROWS * 0.7;
      const near = shore - 1 - Math.max(0, noise.fbm2(x * 0.035 + 20, 8.1, 4) - 0.38) * ROWS * 0.5;
      ridge[x] = Math.min(far, near);
      snowLine[x] = 1.5 + noise.n1(x * 0.3) * 3 + hash2(x, 4) * 1.5;
    }

    hem = new Float32Array(CURTAINS * COLS);
    streak = new Float32Array(CURTAINS * COLS);
    height = new Float32Array(CURTAINS * COLS);
    lightR = new Float32Array(COLS * shore);
    lightG = new Float32Array(COLS * shore);
    lightB = new Float32Array(COLS * shore);
  },

  // the curtains sway on slow noise; streaks slide along them; colours drift
  update(t) {
    hueShift = 0.5 + 0.5 * Math.sin(t * 0.21);
    for (let c = 0; c < CURTAINS; c++) {
      const base = ROWS * (0.2 + c * 0.1);
      const amp = ROWS * (0.12 - c * 0.025);
      const o = c * 37.1;
      for (let x = 0; x < COLS; x++) {
        const i = c * COLS + x;
        hem[i] = base + (noise.fbm2(x * 0.03 + t * 0.05 + o, t * 0.08 + o, 3) - 0.5) * amp * 3;
        const s = noise.n2(x * 0.22 + t * (0.6 + c * 0.2) + o, t * 0.35 + o);
        const env = smoothstep(0.15, 0.55, noise.n2(x * 0.03 - t * 0.07 + o, 3.3 + o)); // where the curtain is lit at all
        streak[i] = env * (0.15 + 0.85 * s * s * s) * 1.7;
        height[i] = ROWS * (0.1 + 0.16 * noise.n1(x * 0.05 + t * 0.1 + o));
      }
    }
  },

  render(grid, t) {
    drawSky(grid, t);
    drawMountains(grid);
    drawLake(grid, t);
  },
};

// the gradient sky, the stars, then the aurora light summed over curtains
function drawSky(grid, t) {
  lightR.fill(0);
  lightG.fill(0);
  lightB.fill(0);
  for (let c = 0; c < CURTAINS; c++) {
    const fade = 1 - c * 0.22; // farther curtains are dimmer
    for (let x = 0; x < COLS; x++) {
      const i = c * COLS + x;
      const h0 = hem[i];
      const H = height[i];
      const s = streak[i] * fade;
      if (s < 0.02) continue;
      const yTop = Math.max(0, Math.floor(h0 - H * 3));
      const yBot = Math.min(shore - 1, Math.ceil(h0 + 1));
      for (let y = yTop; y <= yBot; y++) {
        const up = h0 - y; // rows above the hem
        // sharp hem below, long soft fade above
        const hemEdge = smoothstep(-1.2, 0.6, up);
        const tail = Math.exp(-Math.max(0, up) / H);
        // the hem itself is a thin, brighter line
        const v = s * hemEdge * tail * (1 + 1.4 * Math.exp(-up * up * 0.6));
        if (v < 0.01) continue;
        // colour by height above the hem, nudged by the slow hue shift
        const q = clamp(up / (H * 1.3));
        let r, g, b;
        if (q < 0.45) {
          const k = q / 0.45;
          r = GREEN[0] + (TEAL[0] - GREEN[0]) * k * hueShift;
          g = GREEN[1] + (TEAL[1] - GREEN[1]) * k * hueShift;
          b = GREEN[2] + (TEAL[2] - GREEN[2]) * k * hueShift;
        } else {
          const k = (q - 0.45) / 0.55;
          const top0 = VIOLET[0] + (PINK[0] - VIOLET[0]) * hueShift;
          const top1 = VIOLET[1] + (PINK[1] - VIOLET[1]) * hueShift;
          const top2 = VIOLET[2] + (PINK[2] - VIOLET[2]) * hueShift;
          // violet tops are faint in reality; boost them so they read
          const boost = 1 + k * 1.2;
          r = (TEAL[0] + (top0 - TEAL[0]) * k) * boost;
          g = (TEAL[1] + (top1 - TEAL[1]) * k) * boost;
          b = (TEAL[2] + (top2 - TEAL[2]) * k) * boost;
        }
        const j = y * COLS + x;
        lightR[j] += r * v;
        lightG[j] += g * v;
        lightB[j] += b * v;
      }
    }
  }

  for (let y = 0; y < shore; y++) {
    const q = y / shore;
    const sr = SKY_TOP[0] + (SKY_LOW[0] - SKY_TOP[0]) * q;
    const sg = SKY_TOP[1] + (SKY_LOW[1] - SKY_TOP[1]) * q;
    const sb = SKY_TOP[2] + (SKY_LOW[2] - SKY_TOP[2]) * q;
    for (let x = 0; x < COLS; x++) {
      const j = y * COLS + x;
      const lr = lightR[j], lg = lightG[j], lb = lightB[j];
      const lum = lr * 0.3 + lg * 0.55 + lb * 0.15;
      if (lum > 0.1) {
        grid.put(x, y, rampGlyph(rampCurtain, clamp((lum - 0.1) * 1.6)), sr + lr, sg + lg, sb + lb);
      } else {
        // the empty sky still has a faint haze near the horizon
        if (hash2(x, y, 5) < 0.9 - q * 0.15) continue;
        grid.put(x, y, G.dot, sr * 2, sg * 2, sb * 2);
      }
    }
  }

  for (const s of stars) {
    if (s.y >= ridge[s.x]) continue;
    const j = s.y * COLS + s.x;
    if (lightG[j] > 0.25) continue; // the aurora outshines them
    const lum = 0.15 + 0.35 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
    grid.put(s.x, s.y, lum > 0.4 ? G.plus : G.dot, STAR[0] * lum, STAR[1] * lum, STAR[2] * lum);
  }
}

// mountains are dark, but their snowy crests pick up the aurora's colour
function drawMountains(grid) {
  for (let x = 0; x < COLS; x++) {
    const top = Math.ceil(ridge[x]);
    // light falling on this column: average of the aurora above it
    let ar = 0, ag = 0, ab = 0;
    for (let y = 0; y < top; y += 3) {
      const j = y * COLS + x;
      ar += lightR[j];
      ag += lightG[j];
      ab += lightB[j];
    }
    const k = 3 / Math.max(1, top);
    ar *= k * 3.5;
    ag *= k * 3.5;
    ab *= k * 3.5;
    for (let y = top; y < shore; y++) {
      grid.put(x, y, 0, 0, 0, 0); // the mountain hides the sky behind it
      const d = y - top;
      const snow = d < snowLine[x] ? 1 - d / snowLine[x] : 0;
      const tex = noise.n2(x * 0.5, y * 0.7);
      if (d === 0) {
        // the crest follows the slope of the ridge
        const dl = ridge[x > 0 ? x - 1 : x] - ridge[x < COLS - 1 ? x + 1 : x];
        const gl = dl > 0.9 ? G.back : dl < -0.9 ? G.fwd : G.caret;
        grid.put(x, y, gl, SNOW[0] * 0.45 + ar, SNOW[1] * 0.45 + ag, SNOW[2] * 0.45 + ab);
      } else if (snow > 0) {
        const lum = (0.2 + 0.5 * tex) * snow;
        grid.put(x, y, rampGlyph(rampSoft, lum * 1.6), SNOW[0] * lum * 0.6 + ar * snow * 0.6, SNOW[1] * lum * 0.6 + ag * snow * 0.6, SNOW[2] * lum * 0.6 + ab * snow * 0.6);
      } else if (tex > 0.66) {
        const lum = (tex - 0.66) * 2;
        grid.put(x, y, rampGlyph(rampSoft, lum), MOUNT[0] * 2.5 + ar * 0.06, MOUNT[1] * 2.5 + ag * 0.06, MOUNT[2] * 2.5 + ab * 0.06);
      }
    }
  }
}

// the lake mirrors the sky above the shore, darker and broken by ripples.
// The mirror is squeezed (seen from a little above) so the aurora shows in the water.
function drawLake(grid, t) {
  const { chars, r, g, b } = grid;
  const squeeze = (shore * 0.85) / (ROWS - shore);
  for (let y = shore; y < ROWS; y++) {
    const d = y - shore; // 0 at the shore
    const src = Math.round(shore - 1 - d * squeeze);
    if (src < 0) break;
    const depth = d / (ROWS - shore);
    const dim = 0.5 - depth * 0.25;
    for (let x = 0; x < COLS; x++) {
      // ripples grow toward the viewer
      const wob = (noise.n2(x * 0.08, y * 0.9 - t * 0.6) - 0.5) * (1 + depth * 5);
      let sx = Math.round(x + wob);
      if (sx < 0) sx = 0;
      else if (sx >= COLS) sx = COLS - 1;
      const j = src * COLS + sx;
      const lum = r[j] * 0.3 + g[j] * 0.55 + b[j] * 0.15;
      if (chars[j] === 0 || lum < 0.01) continue;
      const ripple = noise.n2(x * 0.3, y * 1.3 + t * 0.8);
      const gl = lum * dim > 0.12 ? (ripple > 0.55 ? G.eq : G.tilde) : ripple > 0.5 ? G.dash : G.dot;
      grid.put(x, y, gl, r[j] * dim, g[j] * dim, b[j] * dim * 1.1);
    }
  }
}
