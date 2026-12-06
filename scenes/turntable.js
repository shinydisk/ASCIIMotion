// scenes/turntable.js
// A vinyl turntable in a dark club, raymarched from signed distance functions. The record's grooves
// are written with this very file: every ring is one line of the source, wrapped around the disc
// and turning with it, under an anisotropic sheen that follows the grooves. Far away a mirror
// disco ball spins in a spotlight; its facets sparkle and the light spots it throws sweep across
// the room and over the deck. The deck never moves, so its geometry and base lighting are baked.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { camera, raymarch, sdfNormal, softShadow, sdBox, sdCylinder } from '../engine/math3d.js';
import { clamp, smoothstep } from '../engine/math.js';

// the scene reads its own source before the first frame (top-level await keeps GIFs reproducible)
const SOURCE = await fetch(import.meta.url).then((r) => r.text()).catch(() => 'turntable');

const EYE = [2.0, 1.45, -2.6];
const TARGET = [-0.1, 0.45, 0.55];
const REC_R = 1.0, LABEL_R = 0.33, REC_Y = 0.127, SPIN = 3.46; // 33 rpm
const BALL = [-3.3, 1.3, 8.6], BALL_R = 1.6, BALL_SPIN = 0.5;

const PINK = hex('#ff4fb8');
const CYAN = hex('#3fd8ff');
const VIOLET = hex('#8a5cff');
const WARM = hex('#ffd9a8');
const L1 = [-3, 4.5, 0.5], L2 = [4.5, 3, -1.5]; // pink and cyan club lights
const RAMP = ' .,:;!+*oxaO#%@';
const SPARK_PAL = [PINK, CYAN, VIOLET, WARM];

const M_TABLE = 1, M_PLINTH = 2, M_PLATTER = 3, M_RECORD = 4, M_METAL = 5, M_BALL = 6, M_LED = 7, M_RUBBER = 8;
const ALBEDO = [null, hex('#1c1420'), hex('#3a3646'), hex('#b8bcc8'), hex('#101014'), hex('#d0d4dc'), hex('#ffffff'), hex('#ff2a2a'), hex('#2a2a30')];

let mat = 0;

// capsule distance from p to the segment a-b, radius r
function capsule(x, y, z, ax, ay, az, bx, by, bz, r) {
  const px = x - ax, py = y - ay, pz = z - az, dx = bx - ax, dy = by - ay, dz = bz - az;
  const h = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz), 0, 1);
  return Math.hypot(px - dx * h, py - dy * h, pz - dz * h) - r;
}

// the deck, the table under it and the far disco ball; remembers the closest material in `mat`
function map(wx, y, z) {
  const x = -wx; // the deck is modelled mirrored so the tonearm sits on the right of the frame
  let d = y + 0.42; // table
  mat = M_TABLE;
  let e = sdBox(x - 0.25, y + 0.22, z, 1.75, 0.18, 1.35) - 0.04; // plinth
  if (e < d) { d = e; mat = M_PLINTH; }
  e = sdCylinder(x, y - 0.06, z, 1.08, 0.04) - 0.005; // platter
  if (e < d) { d = e; mat = M_PLATTER; }
  e = sdCylinder(x, y - 0.115, z, REC_R, 0.012); // record
  if (e < d) { d = e; mat = M_RECORD; }
  e = sdCylinder(x, y - 0.15, z, 0.025, 0.05); // spindle
  if (e < d) { d = e; mat = M_METAL; }
  // tonearm: base, pivot, arm, counterweight, headshell resting on the record
  e = sdCylinder(x - 1.38, y - 0.06, z - 0.85, 0.17, 0.05);
  if (e < d) { d = e; mat = M_RUBBER; }
  e = sdCylinder(x - 1.38, y - 0.18, z - 0.85, 0.05, 0.1);
  if (e < d) { d = e; mat = M_METAL; }
  e = capsule(x, y, z, 1.38, 0.27, 0.85, 0.5, 0.21, -0.5, 0.034);
  if (e < d) { d = e; mat = M_METAL; }
  e = capsule(x, y, z, 1.38, 0.27, 0.85, 1.52, 0.27, 1.1, 0.075);
  if (e < d) { d = e; mat = M_RUBBER; }
  e = sdBox(x - 0.45, y - 0.17, z + 0.6, 0.09, 0.03, 0.14) - 0.012;
  if (e < d) { d = e; mat = M_METAL; }
  // start/stop button, LED, pitch slider
  e = sdBox(x + 1.25, y - 0.03, z + 1.05, 0.13, 0.015, 0.08) - 0.01;
  if (e < d) { d = e; mat = M_METAL; }
  e = Math.hypot(x + 1.22, y - 0.04, z + 0.75) - 0.035;
  if (e < d) { d = e; mat = M_LED; }
  e = sdBox(x - 1.6, y - 0.02, z + 0.35, 0.035, 0.01, 0.6);
  if (e < d) { d = e; mat = M_RUBBER; }
  e = sdBox(x - 1.6, y - 0.05, z + 0.2, 0.07, 0.03, 0.05);
  if (e < d) { d = e; mat = M_METAL; }
  // the disco ball, far away
  e = Math.hypot(wx - BALL[0], y - BALL[1], z - BALL[2]) - BALL_R;
  if (e < d) { d = e; mat = M_BALL; }
  return d;
}

// shadows from the club lights: only the deck parts above the plinth can block them
function mapObj(wx, y, z) {
  const x = -wx;
  let d = sdCylinder(x, y - 0.06, z, 1.08, 0.06);
  d = Math.min(d, capsule(x, y, z, 1.38, 0.27, 0.85, 0.5, 0.2, -0.5, 0.03));
  d = Math.min(d, capsule(x, y, z, 1.38, 0.27, 0.85, 1.52, 0.27, 1.1, 0.075));
  return Math.min(d, sdCylinder(x - 1.38, y - 0.18, z - 0.85, 0.05, 0.1));
}

let cols, rows, n, cam, ramp, dotGlyph, starGlyph, plusGlyph, tileGlyph, dashGlyph, barGlyph;
let kind; // 0 empty, 1 baked, 2 record, 3 label, 4 ball, 5 platter rim (strobe dots)
let sg, sr, sgc, sb; // baked glyph and colour
let px, pz; // world x/z of deck cells, for the sweeping light spots
let recR, recA, recS1, recS2; // record polar coords and sheen toward each light
let bnx, bny, bnz; // ball normals
let lines, lineLen, labelGlyphs;
const P = new Float32Array(3);
const SPOTS = 70;
let spX, spY, spZ, spC; // spot directions from the ball (rest pose) and colour index
const V = [0, 0, 0];

// split the source into lines of glyph indices; each groove reads one of them
function loadGrooves(grid) {
  const src = SOURCE.split('\n').map((l) => l.trim()).filter((l) => l.length > 6);
  lines = src.map((l) => Uint16Array.from([...l], (c) => grid.glyph(c)));
  lineLen = Uint16Array.from(lines, (l) => l.length);
  labelGlyphs = grid.glyphs(' ASCII MOTION * 33 RPM * SIDE A *');
}

// light one baked point from a coloured point light, with a soft shadow; returns diffuse, writes spec into out
function pointLight(L, hx, hy, hz, N, vx, vy, vz, shininess, out) {
  let lx = L[0] - hx, ly = L[1] - hy, lz = L[2] - hz;
  const dist = Math.hypot(lx, ly, lz);
  lx /= dist; ly /= dist; lz /= dist;
  const lam = Math.max(0, N[0] * lx + N[1] * ly + N[2] * lz);
  const sh = lam > 0 && hy > -0.1 ? softShadow(mapObj, hx + N[0] * 0.004, hy + N[1] * 0.004, hz + N[2] * 0.004, lx, ly, lz, 14, dist) : lam > 0 ? 1 : 0;
  let hx2 = lx + vx, hy2 = ly + vy, hz2 = lz + vz;
  const ih = 1 / Math.hypot(hx2, hy2, hz2);
  out[0] = Math.pow(Math.max(0, (N[0] * hx2 + N[1] * hy2 + N[2] * hz2) * ih), shininess) * sh;
  out[1] = hx2 * ih; out[2] = hz2 * ih; // half vector x/z, used by the record sheen
  return lam * sh;
}

// raymarch everything once; bake the deck, keep what the record and the ball need per frame
function precompute(grid) {
  cols = grid.cols;
  rows = grid.rows;
  n = cols * rows;
  kind = new Uint8Array(n);
  sg = new Uint16Array(n);
  sr = new Float32Array(n); sgc = new Float32Array(n); sb = new Float32Array(n);
  px = new Float32Array(n); pz = new Float32Array(n);
  recR = new Float32Array(n); recA = new Float32Array(n); recS1 = new Float32Array(n); recS2 = new Float32Array(n);
  bnx = new Float32Array(n); bny = new Float32Array(n); bnz = new Float32Array(n);
  cam = camera({ eye: EYE, target: TARGET, fov: 46, cols, rows, aspect: grid.aspect });
  V[0] = -cam.fwd[0]; V[1] = -cam.fwd[1]; V[2] = -cam.fwd[2];
  const d = [0, 0, 0], N = [0, 0, 0], s1 = [0, 0, 0], s2 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = i % cols, y = (i / cols) | 0;
    cam.ray(x + 0.5, y + 0.5, d);
    const t = raymarch(map, EYE[0], EYE[1], EYE[2], d[0], d[1], d[2], 20, 110);
    if (t < 0) continue;
    const hx = EYE[0] + d[0] * t, hy = EYE[1] + d[1] * t, hz = EYE[2] + d[2] * t;
    map(hx, hy, hz);
    const m = mat;
    sdfNormal(map, hx, hy, hz, N, 0.0015);
    px[i] = hx; pz[i] = hz;
    if (m === M_BALL) {
      bnx[i] = N[0]; bny[i] = N[1]; bnz[i] = N[2];
      kind[i] = 4;
      continue;
    }
    const vx = -d[0], vy = -d[1], vz = -d[2];
    const shin = m === M_METAL || m === M_PLATTER ? 40 : m === M_PLINTH ? 60 : 20;
    const k1 = pointLight(L1, hx, hy, hz, N, vx, vy, vz, shin, s1);
    const k2 = pointLight(L2, hx, hy, hz, N, vx, vy, vz, shin, s2);
    // ambient occlusion along the normal
    let occ = 0, w = 1;
    for (let k = 1; k <= 4; k++) {
      const h = 0.025 * k;
      occ += (h - map(hx + N[0] * h, hy + N[1] * h, hz + N[2] * h)) * w;
      w *= 0.6;
    }
    const ao = clamp(1 - occ * 5, 0.2, 1);
    if (m === M_RECORD) {
      const rx = hx, rz = hz;
      const rr = Math.hypot(rx, rz);
      recR[i] = rr;
      recA[i] = Math.atan2(rz, rx);
      // anisotropic sheen: brightest where the half vector is perpendicular to the groove tangent
      const tx = -rz / rr, tz = rx / rr;
      recS1[i] = Math.pow(1 - Math.abs(tx * s1[1] + tz * s1[2]), 4) * (k1 > 0 ? 1 : 0.2) * ao;
      recS2[i] = Math.pow(1 - Math.abs(tx * s2[1] + tz * s2[2]), 4) * (k2 > 0 ? 1 : 0.2) * ao;
      kind[i] = rr < LABEL_R ? 3 : 2;
      continue;
    }
    const alb = ALBEDO[m];
    const shine = m === M_METAL || m === M_PLATTER ? 1.2 : m === M_PLINTH ? 0.7 : 0.15;
    let r = alb[0] * (PINK[0] * k1 * 0.9 + CYAN[0] * k2 * 0.8 + 0.05) + (PINK[0] * s1[0] + CYAN[0] * s2[0]) * shine;
    let g = alb[1] * (PINK[1] * k1 * 0.9 + CYAN[1] * k2 * 0.8 + 0.04) + (PINK[1] * s1[0] + CYAN[1] * s2[0]) * shine;
    let b = alb[2] * (PINK[2] * k1 * 0.9 + CYAN[2] * k2 * 0.8 + 0.08) + (PINK[2] * s1[0] + CYAN[2] * s2[0]) * shine;
    if (m === M_LED) { r = 1.4; g = 0.15; b = 0.1; }
    if (m === M_TABLE) {
      const fade = smoothstep(9, 3, t);
      r *= fade; g *= fade; b *= fade;
    }
    r *= ao; g *= ao; b *= ao;
    const lum = 1 - Math.exp(-(r * 0.4 + g * 0.45 + b * 0.15) * 2.4);
    sr[i] = r; sgc[i] = g; sb[i] = b;
    sg[i] = rampGlyph(ramp, clamp(lum, 0, 1));
    // the platter rim carries strobe dots; they turn with the record
    kind[i] = m === M_PLATTER && Math.hypot(hx, hz) > 1.02 && hy < 0.1 ? 5 : 1;
    if (kind[i] === 5) recA[i] = Math.atan2(hz, hx);
  }
}

export default {
  id: 'turntable',
  title: 'Turntable',
  phase: 3,
  options: {
    bg: [0.01, 0.006, 0.02],
    glow: 0.8,
    fontSize: 10,
    captureCols: 160,
    captureRows: 64,
    persist: false,
    seed: 33,
  },

  // source grooves, the baked deck, and the light spots thrown by the ball
  init({ grid, rand }) {
    ramp = compileRamp(grid, RAMP);
    dotGlyph = grid.glyph('.');
    starGlyph = grid.glyph('*');
    plusGlyph = grid.glyph('+');
    dashGlyph = grid.glyph('-');
    barGlyph = grid.glyph('|');
    tileGlyph = compileRamp(grid, ' :+=oO#%@');
    loadGrooves(grid);
    precompute(grid);
    buildEnv();
    for (let k = 0; k < 3; k++) BV[k] = EYE[k] - BALL[k];
    norm(BV);
    spX = new Float32Array(SPOTS); spY = new Float32Array(SPOTS); spZ = new Float32Array(SPOTS);
    spC = new Uint8Array(SPOTS);
    for (let i = 0; i < SPOTS; i++) {
      const u = rand() * 2 - 1, a = rand() * 6.283;
      const s = Math.sqrt(1 - u * u);
      spX[i] = s * Math.cos(a); spY[i] = u * 0.7 - 0.25; spZ[i] = s * Math.sin(a);
      spC[i] = (rand() * 4) | 0;
    }
  },

  // nothing to simulate: the record, the ball and its spots are all functions of t
  update() {},

  // baked deck, sweeping spots, the record written with this file, the ball and its glints
  render(grid, t) {
    const TAU = 6.283185307;
    const spin = t * SPIN;
    const bspin = t * BALL_SPIN;
    const cs = Math.cos(bspin), sn = Math.sin(bspin);
    const nLines = lines.length;
    let glintN = 0;
    // where the ball's spots land on the deck plane this frame (only the ones going down and toward us)
    let landN = 0;
    for (let i = 0; i < SPOTS && landN < 12; i++) {
      const dx = spX[i] * cs - spZ[i] * sn, dz = spX[i] * sn + spZ[i] * cs, dy = spY[i];
      if (dy > -0.15) continue;
      const s = (0.13 - BALL[1]) / dy;
      const lx = BALL[0] + dx * s, lz = BALL[2] + dz * s;
      if (lx < -2 || lx > 2.4 || lz < -1.8 || lz > 1.8) continue;
      LAND[landN * 3] = lx; LAND[landN * 3 + 1] = lz; LAND[landN * 3 + 2] = spC[i];
      landN++;
    }
    for (let i = 0; i < n; i++) {
      const k = kind[i];
      if (k === 0) continue;
      const x = i % cols, y = (i / cols) | 0;
      // sweeping disco spots add coloured light wherever they pass on the deck
      let ar = 0, ag = 0, ab = 0;
      if (k !== 4) {
        for (let j = 0; j < landN; j++) {
          const dx = px[i] - LAND[j * 3], dz = pz[i] - LAND[j * 3 + 1];
          const e = 1 - (dx * dx + dz * dz) * 40;
          if (e <= 0) continue;
          const c = SPARK_PAL[LAND[j * 3 + 2]];
          ar += c[0] * e * 0.7; ag += c[1] * e * 0.7; ab += c[2] * e * 0.7;
        }
      }
      if (k === 1) {
        const r = sr[i] + ar, g = sgc[i] + ag, b = sb[i] + ab;
        const gl = ar + ag + ab > 0.05 ? rampGlyph(ramp, clamp(1 - Math.exp(-(r * 0.4 + g * 0.45 + b * 0.15) * 2.4), 0, 1)) : sg[i];
        grid.put(x, y, gl, r, g, b);
        continue;
      }
      if (k === 5) {
        // strobe dots on the platter rim
        let a = recA[i] - spin;
        a -= Math.floor(a / TAU) * TAU;
        const dot = ((a / TAU) * 90) % 1 < 0.45;
        grid.put(x, y, dot ? dotGlyph : sg[i], sr[i] + (dot ? 0.3 : 0), sgc[i] + (dot ? 0.3 : 0), sb[i] + (dot ? 0.35 : 0));
        continue;
      }
      if (k === 4) {
        // mirror ball: rotate the normal into the ball frame, find its tile
        const nx = bnx[i], ny = bny[i], nz = bnz[i];
        const rx = nx * cs + nz * sn, rz = -nx * sn + nz * cs;
        const lon = Math.atan2(rz, rx), lat = Math.asin(clamp(ny, -1, 1));
        const tu = (lon / TAU + 0.5) * TILES_U, tv = (lat / Math.PI + 0.5) * TILES_V;
        const iu = Math.floor(tu), iv = Math.floor(tv);
        const grout = tu - iu < 0.1 || tv - iv < 0.12;
        // each tile is a flat mirror: reflect the view about its centre normal
        const lc = ((iu + 0.5) / TILES_U - 0.5) * TAU, la = ((iv + 0.5) / TILES_V - 0.5) * Math.PI;
        const tbx = Math.cos(la) * Math.cos(lc), tby = Math.sin(la), tbz = Math.cos(la) * Math.sin(lc);
        const tnx = tbx * cs - tbz * sn, tnz = tbx * sn + tbz * cs, tny = tby; // back to world
        const ndv = tnx * BV[0] + tny * BV[1] + tnz * BV[2];
        const rfx = 2 * ndv * tnx - BV[0], rfy = 2 * ndv * tny - BV[1], rfz = 2 * ndv * tnz - BV[2];
        // what that mirror sees: a club full of coloured lights (wide tint + sharp flash per light)
        // floor bounce: tiles looking down catch the dance floor's violet glow
        const down = Math.max(0, -rfy) * 0.35;
        let r = 0.24 + VIOLET[0] * down, g = 0.25 + VIOLET[1] * down, b = 0.3 + VIOLET[2] * down, flash = 0;
        for (let l = 0; l < ENV_N; l++) {
          const c = ENV_C[l];
          const dd = Math.max(0, rfx * ENV_D[l * 3] + rfy * ENV_D[l * 3 + 1] + rfz * ENV_D[l * 3 + 2]);
          const wide = dd * dd * dd * dd * 0.55;
          const sharp = Math.pow(dd, 90) * 3;
          r += c[0] * (wide + sharp); g += c[1] * (wide + sharp); b += c[2] * (wide + sharp);
          flash += sharp;
        }
        // silver rim toward the edge of the ball
        const rim = Math.pow(1 - Math.max(0, nx * BV[0] + ny * BV[1] + nz * BV[2]), 2) * 0.35;
        r += rim; g += rim; b += rim * 1.2;
        if (grout) { r *= 0.12; g *= 0.12; b *= 0.16; }
        const lv = clamp(1 - Math.exp(-(r * 0.4 + g * 0.45 + b * 0.15) * 2.2), 0, 1);
        grid.put(x, y, grout ? dotGlyph : rampGlyph(tileGlyph, lv), r, g, b);
        if (!grout && flash > 0.9 && glintN < GLINT_MAX) {
          GLINT[glintN * 4] = x; GLINT[glintN * 4 + 1] = y;
          GLINT[glintN * 4 + 2] = Math.min(flash, 3); GLINT[glintN * 4 + 3] = (r > b ? 1 : 0) + (g > r ? 2 : 0);
          glintN++;
        }
        continue;
      }
      // the record: angle on the turning disc
      let a = recA[i] - spin;
      a -= Math.floor(a / TAU) * TAU;
      const rr = recR[i];
      if (k === 3) {
        const ring = rr > 0.2 && rr < 0.27;
        const gi = ring ? labelGlyphs[((a / TAU) * labelGlyphs.length) | 0] : 0;
        if (ring && gi) grid.put(x, y, gi, 1.0, 0.85, 0.95);
        else grid.put(x, y, dotGlyph, 0.55 + ar, 0.08 + ag, 0.35 + ab);
        continue;
      }
      // grooves: ring index -> one source line, angle -> one character of it
      const gr = (REC_R - 0.02 - rr) / 0.0135;
      const ring = Math.floor(gr);
      const between = gr - ring;
      const ln = ((ring % nLines) + nLines) % nLines;
      const line = lines[ln];
      const len = lineLen[ln];
      const circ = Math.max(len, (rr * 95) | 0);
      const ci = ((a / TAU) * circ) | 0;
      let gl = ci < len ? line[ci] : 0;
      if (!gl) gl = dotGlyph;
      const edge = between < 0.2 || rr > REC_R - 0.025 ? 0.4 : 1;
      const s1 = recS1[i], s2 = recS2[i];
      const base = 0.13 * edge;
      grid.put(x, y, gl,
        base + (PINK[0] * s1 * 0.9 + CYAN[0] * s2 * 0.8) * edge + ar * 0.5,
        base + (PINK[1] * s1 * 0.9 + CYAN[1] * s2 * 0.8) * edge + ag * 0.5,
        base * 1.3 + (PINK[2] * s1 * 0.9 + CYAN[2] * s2 * 0.8) * edge + ab * 0.5);
    }
    // glints on the ball: a star with arms, drawn last so neighbouring tiles do not cover them
    for (let j = 0; j < glintN; j++) {
      const gx = GLINT[j * 4], gy = GLINT[j * 4 + 1], f = GLINT[j * 4 + 2] * 0.5;
      const c = GLINT[j * 4 + 3] === 1 ? PINK : GLINT[j * 4 + 3] >= 2 ? CYAN : WARM;
      grid.put(gx, gy, starGlyph, 1.2 * f + 0.4, 1.2 * f + 0.4, 1.2 * f + 0.45);
      for (let s = 1; s <= 2; s++) {
        const e = f * (s === 1 ? 0.55 : 0.25);
        grid.add(gx - s, gy, dashGlyph, c[0] * e, c[1] * e, c[2] * e);
        grid.add(gx + s, gy, dashGlyph, c[0] * e, c[1] * e, c[2] * e);
      }
      grid.add(gx, gy - 1, barGlyph, c[0] * f * 0.4, c[1] * f * 0.4, c[2] * f * 0.4);
      grid.add(gx, gy + 1, barGlyph, c[0] * f * 0.4, c[1] * f * 0.4, c[2] * f * 0.4);
    }
    // the spotlight beam falling on the ball
    if (cam.projectTo(P, 0, BALL[0], BALL[1], BALL[2])) {
      const bx = P[0], by = P[1];
      for (let yy = 0; yy < by; yy++) {
        const half = 1 + (by - yy) * 0.18;
        for (let dx = -half; dx <= half; dx++) {
          const e = (1 - Math.abs(dx) / half) * 0.05 * (yy / by);
          grid.add(bx + dx + (by - yy) * 0.25, yy, dotGlyph, WARM[0] * e, WARM[1] * e, WARM[2] * e);
        }
      }
    }
    // spots thrown by the ball into the dark room, drifting as it turns
    for (let i = 0; i < SPOTS; i++) {
      const dx = spX[i] * cs - spZ[i] * sn, dz = spX[i] * sn + spZ[i] * cs, dy = spY[i];
      if (!cam.projectTo(P, 0, BALL[0] + dx * 9, BALL[1] + dy * 6, BALL[2] + dz * 9)) continue;
      const xi = P[0] | 0, yi = P[1] | 0;
      if (xi < 0 || yi < 0 || xi >= cols || yi >= rows || kind[yi * cols + xi] !== 0) continue;
      const c = SPARK_PAL[spC[i]];
      const k = 0.5 * smoothstep(30, 8, P[2]);
      grid.put(xi, yi, P[2] < 14 ? starGlyph : plusGlyph, c[0] * k, c[1] * k, c[2] * k);
    }
  },
};
const LAND = new Float32Array(12 * 3);
// the ball's mosaic: 40 x 20 mirror tiles and the club lights they can reflect
const TILES_U = 40, TILES_V = 20;
const GLINT_MAX = 48;
const GLINT = new Float32Array(GLINT_MAX * 4);
const ENV_N = 9;
const ENV_D = new Float32Array(ENV_N * 3);
const ENV_C = [];
// scatter the club lights around the ball: the spotlight above, neons, small lamps everywhere
function buildEnv() {
  const dirs = [[0.1, 1, -0.2], [-0.8, 0.3, -0.5], [0.8, 0.2, -0.6], [0.2, -0.3, -1], [-0.5, -0.6, -0.6],
    [0.6, 0.6, -0.5], [-0.3, 0.7, -0.6], [0.9, -0.4, -0.2], [-0.9, -0.1, 0.3]];
  const cols8 = [WARM, PINK, CYAN, VIOLET, PINK, CYAN, WARM, VIOLET, CYAN];
  for (let l = 0; l < ENV_N; l++) {
    const d = dirs[l], k = Math.hypot(d[0], d[1], d[2]);
    ENV_D[l * 3] = d[0] / k; ENV_D[l * 3 + 1] = d[1] / k; ENV_D[l * 3 + 2] = d[2] / k;
    ENV_C[l] = cols8[l];
  }
}
// direction from the ball toward the eye
const BV = [0, 0, 0];
// normalise a 3-vector in place
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]);
  v[0] /= l; v[1] /= l; v[2] /= l;
}
