// scenes/night-train.js — phase 2 (2.5D)
// The window of a night train. Inside: a panelled compartment lit by a warm wall lamp,
// a curtain, a steaming cup on the little table. Outside, the night slides past in layers:
// fixed stars and moon, mountains crawling in the fog, hills with sleeping villages,
// a row of trees, and telegraph poles whipping by with their sagging wires.

import { RAMPS, compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { clamp, smoothstep, slopeChar, TAU } from '../engine/math.js';
import { hash2 } from '../engine/noise.js';

const SKY_TOP = hex('#03050f');
const SKY_LOW = hex('#13234a');
const STAR = hex('#c8d4ff');
const MOON = hex('#f4f0dc');
const FOG = hex('#3d5a8c');
const HILL = hex('#0d1730');
const RIM = hex('#8fa8e0'); // moonlight on edges
const HOUSE_LIGHT = hex('#ffbe5c');
const WIRE = hex('#8a9ac8');
const LAMP = hex('#ffb35a');
const WOOD = hex('#5a3418');
const CURTAIN = hex('#8a1c2c');
const METAL = hex('#2a2a34');
const STEAM = hex('#e8e0d8');

const SPEED = 70; // train speed: cells per second for something right against the glass (z = 0)
const POLE_GAP = 46; // cells between telegraph poles
const STEAM_N = 14;

let noise;
let rampLeaf, rampSoft, rampFine;
let G;
let COLS = 0, ROWS = 0, ASPECT = 0.6;
let region; // per cell: 0 window, 1 frame, 2 wall, 3 curtain, 4 table
let wallLight; // per cell: static lamp light on the interior
let frameD; // per cell: distance into the frame (for its bevel)
let wl, wr, wt, wb; // window bounds
let lampX, lampY;
let moonX, moonY, moonR;
let stars = [];
let cupX, cupY;
let mtn, hill, ground; // per column: surface rows for this frame

// world-space ground heights: one fbm per layer, sampled at the scrolled position
function heights(t) {
  const span = wb - wt;
  for (let x = wl; x <= wr; x++) {
    const wm = x + t * SPEED * 0.07;
    const wh = x + t * SPEED * 0.22;
    const wg = x + t * SPEED * 0.45;
    mtn[x] = wt + span * (0.46 - (noise.fbm2(wm * 0.02, 3.1, 4) - 0.5) * 1.3);
    hill[x] = wt + span * (0.66 - (noise.fbm2(wh * 0.014, 7.7, 3) - 0.5) * 0.7);
    ground[x] = wt + span * (0.84 - (noise.n2(wg * 0.02, 1.3) - 0.5) * 0.06);
  }
}

// villages come every VILLAGE_GAP cells along the hills, each a little off-beat and of its own size
const VILLAGE_GAP = 80;
function villageAt(w) {
  const c = Math.round(w / VILLAGE_GAP);
  const centre = c * VILLAGE_GAP + (hash2(c, 0, 21) - 0.5) * 24;
  const half = 11 + hash2(c, 1, 21) * 9;
  return clamp((half - Math.abs(w - centre)) / 4);
}

export default {
  id: 'night-train',
  title: 'Night Train',
  phase: 2,
  options: { bg: [0.012, 0.01, 0.014], glow: 0.7, fontSize: 10, captureCols: 130, captureRows: 52 },

  // lay out the compartment once: window, frame, wall, curtain, table, and the lamp light on them
  init({ grid, rand, noise: n }) {
    noise = n;
    COLS = grid.cols;
    ROWS = grid.rows;
    ASPECT = grid.aspect;
    rampLeaf = compileRamp(grid, RAMPS.leaf);
    rampSoft = compileRamp(grid, RAMPS.soft);
    rampFine = compileRamp(grid, RAMPS.short);
    G = {
      dot: grid.glyph('.'), plus: grid.glyph('+'), at: grid.glyph('@'), bar: grid.glyph('|'), dash: grid.glyph('-'),
      eq: grid.glyph('='), under: grid.glyph('_'), win: grid.glyph('▪') || grid.glyph('o'), block: grid.glyph('█'),
      dark: grid.glyph('▓'), mid: grid.glyph('▒'), light: grid.glyph('░'), roof: grid.glyph('^'), house: grid.glyph('#'),
      fwd: grid.glyph('/'), back: grid.glyph('\\'), tilde: grid.glyph('~'), bullet: grid.glyph('•'), paren: grid.glyph(')'), lparen: grid.glyph('('),
      cup: grid.glyph('_'), comma: grid.glyph(','), hook: grid.glyph('D'), sconce: grid.glyph('●'), colon: grid.glyph(':'),
    };
    if (G.win === 0) G.win = grid.glyph('o');

    wl = Math.round(COLS * 0.11);
    wr = Math.round(COLS * 0.8);
    wt = Math.round(ROWS * 0.08);
    wb = Math.round(ROWS * 0.74);
    lampX = Math.round(COLS * 0.06);
    lampY = Math.round(ROWS * 0.3);
    cupX = Math.round(COLS * 0.3);
    cupY = Math.round(ROWS * 0.8);

    const N = COLS * ROWS;
    region = new Uint8Array(N);
    wallLight = new Float32Array(N);
    frameD = new Float32Array(N);
    const cx = (wl + wr) / 2, cy = (wt + wb) / 2;
    const hw = ((wr - wl) / 2) * ASPECT, hh = (wb - wt) / 2;
    const rad = Math.min(hh, hw) * 0.28;
    const curtainL = wr - 3, curtainR = Math.min(COLS - 1, wr + 9);
    const tableY = Math.round(ROWS * 0.83);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        // rounded rectangle distance, in row units
        const qx = Math.max(Math.abs(x - cx) * ASPECT - hw + rad, 0);
        const qy = Math.max(Math.abs(y - cy) - hh + rad, 0);
        const d = Math.hypot(qx, qy) - rad;
        let reg = d < 0 ? 0 : d < 1.6 ? 1 : 2;
        frameD[i] = d;
        if (y >= tableY) reg = 4;
        // the curtain hangs from the top, gathered on the right of the window
        const fold = curtainL - Math.max(0, (y - wt) * 0.08);
        if (y < tableY && x >= fold && x <= curtainR) reg = 3;
        region[i] = reg;
        const ldx = (x - lampX) * ASPECT, ldy = y - lampY;
        wallLight[i] = 0.08 + 0.9 * Math.exp(-(ldx * ldx + ldy * ldy) / (ROWS * ROWS * 0.06)) + 0.25 * Math.exp(-(ldx * ldx + ldy * ldy) / (ROWS * ROWS * 0.6));
      }
    }

    moonX = wl + (wr - wl) * 0.78;
    moonY = wt + (wb - wt) * 0.2;
    moonR = (wb - wt) * 0.16;
    stars = [];
    const count = Math.round((wr - wl) * (wb - wt) * 0.02);
    for (let i = 0; i < count; i++) stars.push({ x: wl + ((rand() * (wr - wl)) | 0), y: wt + ((rand() * (wb - wt) * 0.6) | 0), ph: rand() * TAU, sp: 0.4 + rand() * 1.4 });

    mtn = new Float32Array(COLS);
    hill = new Float32Array(COLS);
    ground = new Float32Array(COLS);
  },

  // nothing to simulate: every layer is a function of the clock and its depth
  update() {},

  // outside first (back to front), then the compartment wraps around the window
  render(grid, t) {
    heights(t);
    const { chars } = grid;
    const span = wb - wt;

    // ---- outside: sky, moon, mountains, hills + villages, trees, poles, ballast ----
    for (let x = wl; x <= wr; x++) {
      const wh = x + t * SPEED * 0.22;
      const wg = x + t * SPEED * 0.45;
      const village = villageAt(wh);
      for (let y = wt; y <= wb; y++) {
        const i = y * COLS + x;
        if (region[i] !== 0) continue;
        const v = (y - wt) / span;
        if (y < mtn[x]) {
          // sky: a faint gradient made of sparse dots near the horizon
          const glow = smoothstep(0.15, 0.6, v) * 0.5 + village * smoothstep(0.35, 0.65, v) * 0.6;
          if (hash2(x, y, 3) < glow * 0.8) {
            const k = 0.5 + glow;
            const wr_ = village * 0.6;
            grid.put(x, y, G.dot, (SKY_LOW[0] + HOUSE_LIGHT[0] * wr_ * 0.25) * k, (SKY_LOW[1] + HOUSE_LIGHT[1] * wr_ * 0.15) * k, SKY_LOW[2] * k);
          }
        } else if (y < hill[x]) {
          // far mountains: moonlit fog, a crisp crest that follows the slope, thinning dots below
          const below = y - mtn[x];
          if (below < 1) {
            const c = slopeChar(1, (mtn[x + 1] ?? mtn[x]) - mtn[x - 1 >= 0 ? x - 1 : x]);
            const g = c === '-' ? G.under : c === '/' ? G.fwd : c === '\\' ? G.back : G.bar;
            grid.putZ(x, y, 0.9, g, FOG[0] * 0.9, FOG[1] * 0.9, FOG[2]);
          } else {
            // moonlit snow near the crest, fading into fog lower down
            const k = clamp(1 - below / (span * 0.35));
            grid.putZ(x, y, 0.9, rampGlyph(rampSoft, 0.2 + k * 0.6), FOG[0] * (0.25 + k * 0.5), FOG[1] * (0.25 + k * 0.5), FOG[2] * (0.3 + k * 0.55));
          }
        } else if (y < ground[x]) {
          // hills: darker, a dim crest, sparse dark texture
          const below = y - hill[x];
          // hills: black against the fog, only their crest catches the moon
          if (below < 1) grid.putZ(x, y, 0.75, G.under, HILL[0] * 3.5, HILL[1] * 3.5, HILL[2] * 4);
          else grid.putZ(x, y, 0.75, 0, 0, 0, 0); // occupy the depth so nothing far shows through
        } else {
          // the trackside grass, swept by the light of the carriage windows rushing along
          const wn = x + t * SPEED * 0.6;
          const pane = smoothstep(0.2, 0.45, 0.5 + 0.5 * Math.sin(wn * 0.32)) * smoothstep(ground[x], ground[x] + 3, y);
          const grass = hash2((wn * 0.5) | 0, y, 9);
          if (grass < 0.25 + pane * 0.5) {
            const k = 0.05 + pane * 0.5;
            grid.putZ(x, y, 0.4, pane > 0.3 ? rampGlyph(rampLeaf, 0.3 + grass) : G.dash, LAMP[0] * k * 0.8, LAMP[1] * k * 0.6, LAMP[2] * k * 0.35 + 0.03);
          }
        }
      }

      // villages: houses crowding the hill crest, most windows still lit, a steeple in the middle
      if (village > 0.05) {
        const cell = Math.floor(wh / 3);
        const top = hill[x] | 0;
        if (hash2(cell, 1, 5) < 0.3 + village * 0.7) {
          const h = 1 + ((hash2(cell, 2, 5) * (1 + village * 2.5)) | 0);
          for (let y = top - h; y < top; y++) {
            if (y < wt || region[y * COLS + x] !== 0) continue;
            if (hash2(Math.floor(wh), y, 6) < 0.72) {
              const fl = 0.75 + 0.25 * noise.n2(cell * 0.7 + y, t * 0.6);
              grid.putZ(x, y, 0.72, G.bullet, HOUSE_LIGHT[0] * fl * 1.2, HOUSE_LIGHT[1] * fl, HOUSE_LIGHT[2] * fl * 0.7);
            } else grid.putZ(x, y, 0.72, G.house, HILL[0] * 2, HILL[1] * 2, HILL[2] * 2.2);
          }
          const ry = top - h - 1;
          if (ry >= wt && region[ry * COLS + x] === 0) grid.putZ(x, ry, 0.72, hash2(cell, 3, 5) < 0.5 ? G.roof : G.under, HILL[0] * 3, HILL[1] * 3, HILL[2] * 3.4);
        }
        // the village's own warm haze on the hill just above the roofs
        for (let k = 1; k <= 3; k++) {
          const y = top - k - 2;
          if (y >= wt && region[y * COLS + x] === 0) {
            const h = village * (0.12 - k * 0.03);
            grid.add(x, y, G.dot, HOUSE_LIGHT[0] * h, HOUSE_LIGHT[1] * h * 0.7, HOUSE_LIGHT[2] * h * 0.4);
          }
        }
        // the steeple: a thin spire with a cross, at the heart of the village
        const c = Math.round(wh / VILLAGE_GAP);
        if (Math.floor(wh) === Math.round(c * VILLAGE_GAP + (hash2(c, 0, 21) - 0.5) * 24)) {
          for (let k = 2; k <= 6; k++) {
            const y = top - k;
            if (y >= wt && region[y * COLS + x] === 0) grid.putZ(x, y, 0.71, k === 6 ? G.plus : k === 4 ? G.bullet : G.bar, k === 4 ? HOUSE_LIGHT[0] : HILL[0] * 3.5, k === 4 ? HOUSE_LIGHT[1] * 0.8 : HILL[1] * 3.5, k === 4 ? HOUSE_LIGHT[2] * 0.5 : HILL[2] * 4);
          }
        }
      }

      // a row of trees along the field: round crowns, rimmed by the moon
      const tc = Math.floor(wg / 7);
      if (hash2(tc, 7, 2) < 0.55) {
        const tx = tc * 7 + 3.5 - wg; // offset from the tree centre, in cells
        const r = 2.8 + hash2(tc, 8, 2) * 2.6;
        const base = ground[x] | 0;
        const cyT = base - r * 1.5;
        for (let y = Math.floor(cyT - r); y <= base; y++) {
          if (y < wt || region[y * COLS + x] !== 0) continue;
          const dx = tx * ASPECT, dy = y - cyT;
          const d = Math.hypot(dx, dy) / r + (noise.n2(wg * 0.4, y * 0.5) - 0.5) * 0.5;
          if (d < 1) {
            // lit from above-right by the moon: a fake normal from the crown's shape
            const nz = Math.sqrt(Math.max(0, 1 - d * d));
            const lit = clamp(-dy / r * 0.7 + dx / r * 0.35 + nz * 0.3);
            const k = 0.25 + lit * 0.75;
            grid.putZ(x, y, 0.45, rampGlyph(rampLeaf, 0.3 + lit * 0.6), 0.04 + RIM[0] * k * 0.3, 0.07 + RIM[1] * k * 0.34, 0.1 + RIM[2] * k * 0.4);
          } else if (y > cyT + r * 0.7 && Math.abs(tx) < 0.7) {
            grid.putZ(x, y, 0.45, G.bar, 0.05, 0.06, 0.1); // the trunk, short and dark
          }
        }
      }
    }

    // stars and the moon sit at infinity: they do not move
    for (const s of stars) {
      const i = s.y * COLS + s.x;
      if (region[i] !== 0 || chars[i] !== 0 || s.y >= mtn[s.x]) continue;
      const tw = 0.5 + 0.5 * Math.sin(t * s.sp + s.ph);
      grid.put(s.x, s.y, tw > 0.85 ? G.plus : G.dot, STAR[0] * (0.25 + 0.4 * tw), STAR[1] * (0.25 + 0.4 * tw), STAR[2] * (0.3 + 0.4 * tw));
    }
    for (let y = Math.floor(moonY - moonR * 3); y <= moonY + moonR * 3; y++) {
      for (let x = Math.floor(moonX - (moonR * 3) / ASPECT); x <= moonX + (moonR * 3) / ASPECT; x++) {
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS || region[y * COLS + x] !== 0 || y >= mtn[x]) continue;
        const dx = (x - moonX) * ASPECT, dy = y - moonY;
        const d = Math.hypot(dx, dy) / moonR;
        // a crescent: the disc minus a shifted disc
        const d2 = Math.hypot(dx + moonR * 0.45, dy - moonR * 0.15) / moonR;
        if (d < 1 && d2 > 1) {
          const lum = (0.45 + 0.55 * clamp((d2 - 1) * 2.5)) * (1 - d * d * 0.25);
          grid.put(x, y, rampGlyph(rampFine, 0.62 + lum * 0.38), MOON[0] * (0.5 + lum * 0.6), MOON[1] * (0.5 + lum * 0.6), MOON[2] * (0.55 + lum * 0.5));
        } else if (d < 1) {
          grid.put(x, y, G.dot, 0.06, 0.08, 0.14); // earthshine on the dark side
        } else if (d < 3) {
          const h = Math.pow(1 - d / 3, 2) * 0.35;
          if (h > 0.03) grid.add(x, y, rampGlyph(rampSoft, h * 2), MOON[0] * h * 0.4, MOON[1] * h * 0.45, MOON[2] * h * 0.6);
        }
      }
    }

    // telegraph poles rush past; their wires sag from crossarm to crossarm
    const off = (t * SPEED * 0.95) % POLE_GAP;
    const armY = wt + span * 0.12;
    for (let p = -1; p * POLE_GAP - off < wr - wl + POLE_GAP; p++) {
      const px = wl + p * POLE_GAP - off + 6;
      const nx = px + POLE_GAP;
      // three wires, each a sagging parabola, drawn with slope glyphs
      for (let w = 0; w < 2; w++) {
        const ay = armY + w * 2;
        // the same sagging parabola as hang(), inlined: no closure per frame
        const sag = span * 0.16;
        let lx = px, ly = ay;
        for (let q = 1; q <= 90; q++) {
          const u = q / 90;
          const x = px + (nx - px) * u;
          const y = ay + sag * 4 * u * (1 - u);
          const cx = Math.round(x), cy = Math.floor(y);
          if (cx >= wl && cx <= wr && cy >= wt && region[cy * COLS + cx] === 0) {
            const c = slopeChar(x - lx, (y - ly) * 0.5);
            const flat = c === "-" ? (y - Math.floor(y) > 0.5 ? G.under : G.dash) : 0;
            grid.putZ(cx, cy, 0.1, flat || (c === "/" ? G.fwd : c === "|" ? G.bar : G.back), WIRE[0] * 0.4, WIRE[1] * 0.4, WIRE[2] * 0.45);
          }
          lx = x;
          ly = y;
        }
      }
      // the pole: two cells wide, a crossarm, blurred by speed
      const x0 = Math.round(px);
      for (let y = Math.round(armY) - 2; y <= wb; y++) {
        for (let k = -1; k <= 1; k++) {
          const x = x0 + k;
          if (x < wl || x > wr || region[y * COLS + x] !== 0) continue;
          const core = k === 0;
          if (k === 1) continue;
          grid.putZ(x, y, 0.05, core ? G.block : G.light, core ? 0.1 : 0.05, core ? 0.065 : 0.04, core ? 0.04 : 0.04);
        }
      }
      for (let k = -4; k <= 4; k++) {
        const x = x0 + k, y = Math.round(armY) - 1;
        if (x >= wl && x <= wr && region[y * COLS + x] === 0) grid.putZ(x, y, 0.05, G.eq, 0.22, 0.15, 0.09);
      }
    }

    // ballast and sleepers right under the window, pure motion blur
    for (let x = wl; x <= wr; x++) {
      for (let y = Math.round(wb - 2); y <= wb; y++) {
        const i = y * COLS + x;
        if (region[i] !== 0) continue;
        const w = x + t * SPEED;
        const g = hash2((w * 0.25) | 0, y, 4) < 0.5 ? G.dash : G.eq;
        grid.putZ(x, y, 0.02, g, 0.07, 0.07, 0.09);
      }
    }

    // ---- the glass: a faint reflection of the lamp ----
    const rx = wl + (wr - wl) * 0.18, ry = wt + span * 0.35;
    for (let y = wt; y <= wb; y++) {
      for (let x = wl; x < wl + (wr - wl) * 0.4; x++) {
        if (region[y * COLS + x] !== 0) continue;
        const dx = (x - rx) * ASPECT, dy = y - ry;
        const h = Math.exp(-(dx * dx + dy * dy) / 6) * 0.5;
        if (h > 0.03) grid.add(x, y, rampGlyph(rampSoft, h * 1.4), LAMP[0] * h * 0.5, LAMP[1] * h * 0.4, LAMP[2] * h * 0.25);
      }
    }

    // ---- the compartment ----
    const flick = 0.95 + 0.05 * noise.n2(t * 3, 0.5);
    const sway = Math.sin(t * 1.3) * 0.4; // the curtain sways with the carriage
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x;
        const reg = region[i];
        if (reg === 0) continue;
        const L = wallLight[i] * flick;
        if (reg === 1) {
          // the frame: dark metal, a bright bevel on the inner lip
          const lip = frameD[i] < 0.6;
          const k = lip ? 0.5 : 0.18;
          grid.put(x, y, lip ? G.mid : G.dark, METAL[0] * k + LAMP[0] * L * 0.18 * k * 2, METAL[1] * k + LAMP[1] * L * 0.14 * k * 2, METAL[2] * k + LAMP[2] * L * 0.08 * k * 2);
        } else if (reg === 2) {
          // the wall: wood panels, a groove every few columns
          // the wall: wood panels; grain gets denser where the lamp hits
          const groove = x % 11 === 0;
          const grain = hash2(x, y, 11);
          const k = L * 0.9;
          if (groove) grid.put(x, y, G.bar, WOOD[0] * k * 0.6, WOOD[1] * k * 0.55, WOOD[2] * k * 0.5);
          else if (grain < 0.15 + L * 0.45) grid.put(x, y, grain < 0.12 ? G.colon : G.dot, WOOD[0] * k * 1.4, WOOD[1] * k * 1.25, WOOD[2] * k);
        } else if (reg === 3) {
          // the curtain: soft folds, lit on their crests
          // the curtain: vertical folds; crests catch the lamp, each flank leans its own way
          const p = (x + sway * ((y - wt) / span) * 3) * 0.95;
          const f = Math.cos(p);
          const k = (0.3 + L) * (0.2 + 0.8 * (f * 0.5 + 0.5));
          const g = f > 0.7 ? G.bar : f < -0.75 ? G.dot : Math.sin(p) > 0 ? G.lparen : G.paren;
          grid.put(x, y, g, CURTAIN[0] * k * 1.3, CURTAIN[1] * k, CURTAIN[2] * k);
        } else {
          // the table: a lit edge, then shadow
          const top = y === Math.round(ROWS * 0.83);
          const k = (L + 0.25) * (top ? 2 : 0.45);
          if (top || hash2(x, y, 14) < 0.3) grid.put(x, y, top ? G.eq : G.dash, WOOD[0] * k * 1.4, WOOD[1] * k * 1.25, WOOD[2] * k);
        }
      }
    }

    // the lamp itself, small and hot
    grid.put(lampX, lampY, G.sconce, 1.3, 1.0, 0.6);
    grid.put(lampX, lampY + 1, G.bar, WOOD[0] * 2, WOOD[1] * 2, WOOD[2] * 2);
    grid.put(lampX - 1, lampY, G.lparen, 0.9, 0.6, 0.3);
    grid.put(lampX + 1, lampY, G.paren, 0.9, 0.6, 0.3);

    // the cup on the table, and its steam curling up
    const ty = Math.round(ROWS * 0.83) - 1;
    grid.text(cupX - 1, ty - 1, '| |', 0.75, 0.6, 0.45);
    grid.text(cupX - 1, ty, '\\_/', 0.85, 0.7, 0.5);
    grid.put(cupX + 2, ty - 1, G.paren, 0.6, 0.48, 0.35);
    for (let s = 0; s < STEAM_N; s++) {
      const age = (t * 0.6 + s / STEAM_N) % 1;
      const y = ty - 2 - age * ROWS * 0.14;
      const x = cupX + Math.sin(age * 7 + t * 1.5 + s) * 1.6 * age + (noise.n2(s * 3.1, t * 0.5) - 0.5) * 3 * age;
      const k = (1 - age) * 0.55;
      const cx = Math.round(x), cy = Math.round(y);
      if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS || region[cy * COLS + cx] !== 2) continue;
      const i = cy * COLS + cx;
      grid.put(cx, cy, age < 0.3 ? G.paren : age < 0.6 ? G.lparen : G.dot, grid.r[i] + STEAM[0] * k, grid.g[i] + STEAM[1] * k, grid.b[i] + STEAM[2] * k);
    }
  },
};
