// scenes/whales.js
// Humpback whales in deep blue. Each whale is a procedural mesh rebuilt every frame: a spine of
// elliptic rings (flat head, deep chest, dorsal hump, keeled tail stock) carrying a travelling
// wave, long pale pectoral fins with a scalloped edge, and wide notched flukes. A mother comes
// toward the camera on a diagonal, her calf beside her, a third whale fades into the far water.
// The camera drifts slowly so marine snow at every depth gives parallax.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { camera } from '../engine/math3d.js';
import { rasterTriangle, meshNormals } from '../engine/raster.js';
import { clamp, smoothstep, TAU } from '../engine/math.js';

const RINGS = 34;
const SIDES = 16;
const FIN_ST = 6; // stations along a pectoral fin
const FLK_ST = 6; // stations along one fluke
const NOSE = RINGS * SIDES;
const TAIL = NOSE + 1;
const FIN0 = TAIL + 1; // 2 fins × FIN_ST × 2 edges
const FLK0 = FIN0 + 2 * FIN_ST * 2; // 2 flukes × FLK_ST × 2 edges
const NV = FLK0 + 2 * FLK_ST * 2;
const NT = (RINGS - 1) * SIDES * 2 + SIDES * 2 + 2 * (FIN_ST - 1) * 2 + 2 * (FLK_ST - 1) * 2;

// body profile, head (s = 0) to tail (s = 1): half width and half height, relative to R0
const PS = [0, 0.04, 0.12, 0.24, 0.36, 0.5, 0.64, 0.76, 0.88, 1];
const PW = [0.22, 0.5, 0.82, 1, 1, 0.88, 0.6, 0.34, 0.16, 0.08];
const PH = [0.1, 0.32, 0.66, 0.92, 0.98, 0.9, 0.74, 0.56, 0.36, 0.16];

const EYE = [0, -1.8, -10];
const LIGHT = [0.15, 1, -0.35]; // from the surface, normalised in init
const BACK = hex('#3d5d8f'); // slate back
const BELLY = hex('#c4dcff'); // pale belly and fins
const SUN = hex('#9fd2ff');
const GLOW = hex('#46f2ff');
const WATER_TOP = hex('#0f3f86');
const WATER_LOW = hex('#020a22');
const RAY = hex('#3a86e0');
const SNOW = hex('#a9d2ff');
const RAMP = ' .:;i!+*oxaO#%@'; // no flat strokes like - or =, they read as 2D lines

// [length, x, y, z, speed, yaw, beat phase, beat speed, bank]
const WHALES = [
  [9.0, -0.4, -0.9, 2.6, 0.34, 0.42, 0, 1.25, 0.6], // mother, coming toward us
  [5.0, -5.8, 2.8, 4.6, 0.34, 0.42, 1.3, 1.9, 0.35], // calf, beside and above her
  [8.0, 13, 3.6, 30, -0.45, Math.PI - 0.15, 2.4, 1.1, 0], // far whale, crossing the other way
];
const CAM_SPEED = 0.22; // the camera drifts along with the pod

const SNOW_N = 420;
const TRAIL_N = 900;
const TIP_COUNT = 4;

let cols, rows, cam, ramp, rayRamp, snowFar, snowMid, snowNear, sparkGlyph, dotGlyph;
let idx, meshes, waterR, waterG, waterB, rayCol;
let snowX, snowY, snowZ;
let trX, trY, trZ, trL, trHead = 0, spawnAcc = 0;
let gridRef, cur, time = 0, camX = 0;
let ta = 0, tb = 0, tc = 0;
const V = [0, 0, 0];
const P = new Float32Array(3);

// the triangle list is shared by every whale: tube, caps, two fins, two flukes
function buildIndices() {
  idx = new Uint32Array(NT * 3);
  let t = 0;
  const tri = (a, b, c) => { idx[t++] = a; idx[t++] = b; idx[t++] = c; };
  for (let k = 0; k < RINGS - 1; k++) {
    for (let j = 0; j < SIDES; j++) {
      const j1 = (j + 1) % SIDES;
      const a = k * SIDES + j, b = k * SIDES + j1, c = (k + 1) * SIDES + j, d = (k + 1) * SIDES + j1;
      tri(a, c, d);
      tri(a, d, b);
    }
  }
  const last = (RINGS - 1) * SIDES;
  for (let j = 0; j < SIDES; j++) {
    const j1 = (j + 1) % SIDES;
    tri(NOSE, j1, j);
    tri(TAIL, last + j, last + j1);
  }
  // fins and flukes are strips: station i has a leading (2i) and trailing (2i+1) vertex
  for (let f = 0; f < 4; f++) {
    const base = f < 2 ? FIN0 + f * FIN_ST * 2 : FLK0 + (f - 2) * FLK_ST * 2;
    const st = f < 2 ? FIN_ST : FLK_ST;
    for (let i = 0; i < st - 1; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      tri(a, c, d);
      tri(a, d, b);
    }
  }
}

// cheap integer hash -> [0, 1)
function hashU(n) {
  n = (n ^ 61) ^ (n >>> 16);
  n = Math.imul(n, 0x27d4eb2d);
  n ^= n >>> 15;
  return (n >>> 0) / 4294967296;
}

// body profile lookup with smooth steps between the table entries
function profile(s, table) {
  for (let i = 1; i < PS.length; i++) {
    if (s <= PS[i]) {
      const u = (s - PS[i - 1]) / (PS[i] - PS[i - 1]);
      const e = u * u * (3 - 2 * u);
      return table[i - 1] + (table[i] - table[i - 1]) * e;
    }
  }
  return table[table.length - 1];
}

// vertical offset of the spine: a wave that grows toward the tail
function spineY(s, w, t) {
  return Math.sin(s * 3.4 - t * w[7] + w[6]) * w[0] * 0.075 * s * s;
}

// local whale frame -> world, minus the drifting camera
let wcy = 1, wsy = 0, wpx = 0, wpy = 0, wpz = 0, wcr = 1, wsr = 0;
function setV(m, v, x, y0, z0, s, glow, albedo) {
  const o = v * 3;
  // roll around the body axis first, then yaw
  const y = y0 * wcr - z0 * wsr, z = y0 * wsr + z0 * wcr;
  m.pos[o] = wpx + x * wcy + z * wsy - camX;
  m.pos[o + 1] = wpy + y;
  m.pos[o + 2] = wpz - x * wsy + z * wcy;
  m.vs[v] = s;
  m.vg[v] = glow;
  m.va[v] = albedo;
}

// rebuild whale w for time t: rings, caps, pectoral fins, flukes, then normals and projection
function buildWhale(w, m, t) {
  const L = w[0], R0 = L * 0.145;
  // a slow banking turn: the whale rolls a little and swings toward us
  const yaw = w[5] + Math.sin(t * 0.18 + w[6]) * 0.18;
  const roll = w[8] + Math.sin(t * 0.32 + w[6]) * 0.15;
  wcy = Math.cos(yaw);
  wsy = Math.sin(yaw);
  wcr = Math.cos(roll);
  wsr = Math.sin(roll);
  wpx = w[1] + wcy * w[4] * t;
  wpy = w[2] + Math.sin(t * 0.3 + w[6]) * 0.15;
  wpz = w[3] - wsy * w[4] * t;
  for (let k = 0; k < RINGS; k++) {
    const s = k / (RINGS - 1);
    const x = L * (0.5 - s);
    const cyS = spineY(s, w, t) - R0 * 0.12 * smoothstep(0.05, 0.3, s) * (1 - smoothstep(0.35, 0.6, s));
    const hw = R0 * profile(s, PW), hh = R0 * profile(s, PH);
    const hump = R0 * 0.22 * Math.exp(-((s - 0.66) * (s - 0.66)) / 0.0018);
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      let y = ca * hh;
      const z = sa * hw;
      if (ca > 0.8) y += hump * (ca - 0.8) * 5;
      // throat grooves: the belly is ridged from chin to navel, and glows along the ridges
      let g = 0;
      if (ca < -0.3 && s < 0.5) {
        const ridge = j & 1;
        y *= ridge ? 1 : 0.94;
        g = ridge ? 1 - smoothstep(0.32, 0.5, s) : 0;
      }
      const mottle = hashU(k * 31 + j * 7) > 0.8 ? 0.6 : 1; // pale scars and barnacles on the back
      const alb = (0.3 + 0.7 * smoothstep(0.15, -0.55, ca)) * (ca > 0 ? mottle : 1) + (ca > 0 && mottle < 1 ? 0.35 : 0);
      setV(m, k * SIDES + j, x, cyS + y, z, s, g, alb);
    }
  }
  setV(m, NOSE, L * 0.515, spineY(0, w, t) - R0 * 0.02, 0, 0, 0, 0.3);
  const tdy = spineY(1, w, t);
  const tx = -L * 0.5;
  setV(m, TAIL, tx - L * 0.01, tdy, 0, 1, 0, 0.3);
  // pectoral fins: a third of the body long, swept back and down, slowly rowing
  const fs = 0.26, fx = L * (0.5 - fs);
  const fy = spineY(fs, w, t) - R0 * profile(fs, PH) * 0.45;
  const fz = R0 * profile(fs, PW) * 0.82;
  const row = Math.sin(t * 0.8 + w[6]) * 0.3;
  const FLEN = L * 0.3;
  for (let side = 0; side < 2; side++) {
    const sz = side === 0 ? 1 : -1;
    let dx = -0.5, dy = -0.72 + row, dz = 0.5;
    const l = Math.hypot(dx, dy, dz);
    dx /= l; dy /= l; dz /= l;
    for (let i = 0; i < FIN_ST; i++) {
      const u = i / (FIN_ST - 1);
      const bend = u * u * 0.25; // the tip curls further back
      const cx = fx + dx * FLEN * u - FLEN * bend, cy = fy + dy * FLEN * u, cz = sz * (fz + dz * FLEN * u);
      const chord = L * 0.11 * (1 - 0.7 * u) * (1 + 0.15 * Math.sin(u * 19)); // scalloped edge
      const v = FIN0 + side * FIN_ST * 2 + i * 2;
      setV(m, v, cx + chord * 0.3, cy, cz, fs, 0, 0.75);
      setV(m, v + 1, cx - chord * 0.7, cy + chord * 0.1, cz, fs, u > 0.2 ? 0.55 : 0, 0.75);
    }
  }
  // flukes: wide, swept, notched, and pitched hard by the tail beat so their broad face turns
  // toward us on every stroke instead of staying edge-on
  const beat = Math.cos(3.4 - t * w[7] + w[6]);
  const tilt = beat * 0.85 + 0.2;
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const SPAN = L * 0.25;
  for (let side = 0; side < 2; side++) {
    const sz = side === 0 ? 1 : -1;
    for (let i = 0; i < FLK_ST; i++) {
      const u = i / (FLK_ST - 1);
      const lead = tx + L * 0.025 - L * 0.08 * Math.pow(u, 1.5);
      const chord = L * 0.1 * (1 - 0.8 * u) + L * 0.012;
      const notch = (1 - u) * L * 0.03;
      const y = tdy + u * u * L * 0.035; // tips curl up a little
      const cl = chord - notch;
      const v = FLK0 + side * FLK_ST * 2 + i * 2;
      setV(m, v, lead, y, sz * SPAN * u, 1, 0, 1.1);
      setV(m, v + 1, lead - cl * ct, y - cl * st, sz * SPAN * u, 1, u > 0.35 ? 0.85 : 0.2, 1.1);
    }
  }
  meshNormals(m.pos, idx, m.fn, m.vn);
  for (let i = 0; i < NV * 3; i += 3) {
    if (!cam.projectTo(m.scr, i, m.pos[i], m.pos[i + 1], m.pos[i + 2])) m.scr[i + 2] = -1;
  }
}

// one whale cell: smooth two-sided normal, sun from above, pale belly, glowing grooves, water fog
function plotWhale(x, y, z, w0, w1, w2) {
  const m = cur, a = ta * 3, b = tb * 3, c = tc * 3;
  let nx = m.vn[a] * w0 + m.vn[b] * w1 + m.vn[c] * w2;
  let ny = m.vn[a + 1] * w0 + m.vn[b + 1] * w1 + m.vn[c + 1] * w2;
  let nz = m.vn[a + 2] * w0 + m.vn[b + 2] * w1 + m.vn[c + 2] * w2;
  const il = 1 / (Math.hypot(nx, ny, nz) || 1);
  nx *= il; ny *= il; nz *= il;
  const ndv0 = nx * V[0] + ny * V[1] + nz * V[2];
  if (ndv0 < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const ndv = Math.abs(ndv0);
  // wrapped diffuse: the terminator is soft, so the flank does not turn into a flat dark stripe
  const wd = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) * 0.6 + 0.4;
  const lam = wd > 0 ? wd * wd : 0;
  const under = Math.max(0, -ny) * 0.55; // faint light scattered up from below
  const rim = Math.pow(1 - ndv, 2.5) * 0.5;
  const alb = m.va[ta] * w0 + m.va[tb] * w1 + m.va[tc] * w2;
  const s = m.vs[ta] * w0 + m.vs[tb] * w1 + m.vs[tc] * w2;
  const g = m.vg[ta] * w0 + m.vg[tb] * w1 + m.vg[tc] * w2;
  const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(s * 16 - time * 2.4), 4);
  const glow = smoothstep(0.4, 0.95, g) * pulse;
  // caustics from the surface ripple over the back
  const px = m.pos[a] * w0 + m.pos[b] * w1 + m.pos[c] * w2 + camX;
  const pz = m.pos[a + 2] * w0 + m.pos[b + 2] * w1 + m.pos[c + 2] * w2;
  const c1 = Math.sin(px * 2.1 + Math.sin(pz * 1.7 + time * 0.9) * 1.6);
  const c2 = Math.sin(pz * 2.3 + Math.sin(px * 1.4 - time * 0.7) * 1.6);
  const caus = Math.pow(1 - Math.abs(c1 * c2), 6) * Math.max(0, ny);
  const light = lam * 1.1 + under + 0.1 + caus * 0.7;
  // albedo blends dark back -> pale belly, light tints it
  const cr = BACK[0] + (BELLY[0] - BACK[0]) * alb, cg = BACK[1] + (BELLY[1] - BACK[1]) * alb, cb = BACK[2] + (BELLY[2] - BACK[2]) * alb;
  let r = cr * SUN[0] * light + SUN[0] * rim * 0.5 + GLOW[0] * glow;
  let gg = cg * SUN[1] * light + SUN[1] * rim * 0.5 + GLOW[1] * glow;
  let bb = cb * SUN[2] * light + SUN[2] * rim * 0.5 + GLOW[2] * glow;
  let lum = (alb * 0.7 + 0.3) * light * 0.95 + rim * 0.35 + glow * 0.8;
  // water swallows distance: blend toward the water colour of this row
  const fog = 1 - Math.exp(-Math.max(0, z - 6) * 0.07);
  r = r * (1 - fog) + waterR[y] * fog;
  gg = gg * (1 - fog) + waterG[y] * fog;
  bb = bb * (1 - fog) + waterB[y] * fog;
  lum = lum * (1 - fog * 0.75) + fog * 0.12;
  gridRef.putZ(x, y, z, rampGlyph(ramp, clamp(lum, 0, 1)), r, gg, bb);
}

// where a nearer surface overlaps a farther one (fin over body, whale over whale), cut a dark seam
function seams(grid) {
  const D = grid.depth;
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const i = y * cols + x;
      const z = D[i];
      if (z === Infinity) continue;
      const gap = z - Math.max(0.6, z * 0.06);
      if (D[i - 1] < gap || D[i + 1] < gap || D[i - cols] < gap || D[i + cols] < gap) {
        grid.r[i] *= 0.25; grid.g[i] *= 0.25; grid.b[i] *= 0.35;
        grid.chars[i] = dotGlyph;
      }
    }
  }
}

export default {
  id: 'whales',
  title: 'Whales',
  phase: 3,
  options: {
    bg: [0.004, 0.018, 0.055],
    glow: 0.75,
    fontSize: 10,
    captureCols: 160,
    captureRows: 64,
    persist: false,
    seed: 11,
  },

  // camera, triangle list, per-whale buffers, water colour per row, snow and trail pools
  init({ grid, rand }) {
    cols = grid.cols;
    rows = grid.rows;
    cam = camera({ eye: EYE, target: [0, 0.4, 0], fov: 52, cols, rows, aspect: grid.aspect });
    V[0] = -cam.fwd[0]; V[1] = -cam.fwd[1]; V[2] = -cam.fwd[2];
    const l = Math.hypot(LIGHT[0], LIGHT[1], LIGHT[2]);
    LIGHT[0] /= l; LIGHT[1] /= l; LIGHT[2] /= l;
    ramp = compileRamp(grid, RAMP);
    rayRamp = compileRamp(grid, " .'|");
    snowFar = grid.glyph('.');
    snowMid = grid.glyph('·');
    snowNear = grid.glyph('•');
    sparkGlyph = grid.glyph('*');
    dotGlyph = grid.glyph('.');
    buildIndices();
    meshes = WHALES.map(() => ({
      pos: new Float32Array(NV * 3), vn: new Float32Array(NV * 3), fn: new Float32Array(NT * 3),
      scr: new Float32Array(NV * 3), vs: new Float32Array(NV), vg: new Float32Array(NV), va: new Float32Array(NV),
    }));
    waterR = new Float32Array(rows); waterG = new Float32Array(rows); waterB = new Float32Array(rows);
    for (let y = 0; y < rows; y++) {
      const v = Math.pow(1 - y / rows, 1.6);
      waterR[y] = WATER_LOW[0] + (WATER_TOP[0] - WATER_LOW[0]) * v;
      waterG[y] = WATER_LOW[1] + (WATER_TOP[1] - WATER_LOW[1]) * v;
      waterB[y] = WATER_LOW[2] + (WATER_TOP[2] - WATER_LOW[2]) * v;
    }
    rayCol = new Float32Array(cols);
    snowX = new Float32Array(SNOW_N); snowY = new Float32Array(SNOW_N); snowZ = new Float32Array(SNOW_N);
    for (let i = 0; i < SNOW_N; i++) {
      snowX[i] = (rand() - 0.5) * 50; snowY[i] = (rand() - 0.5) * 24; snowZ[i] = rand() * 44 - 7;
    }
    trX = new Float32Array(TRAIL_N); trY = new Float32Array(TRAIL_N); trZ = new Float32Array(TRAIL_N);
    trL = new Float32Array(TRAIL_N);
  },

  // swim, drift the camera and the snow, shed glowing particles from fin and fluke tips
  update(t, dt) {
    time = t;
    camX = t * CAM_SPEED;
    for (let w = 0; w < WHALES.length; w++) buildWhale(WHALES[w], meshes[w], t);
    for (let i = 0; i < SNOW_N; i++) {
      snowY[i] -= dt * 0.1;
      if (snowY[i] < -12) snowY[i] += 24;
    }
    for (let i = 0; i < TRAIL_N; i++) {
      if (trL[i] <= 0) continue;
      trL[i] -= dt * 0.38;
      trY[i] += dt * 0.06;
    }
    spawnAcc += dt * 60;
    while (spawnAcc >= 1) {
      spawnAcc -= 1;
      const w = trHead % 2; // only the mother and calf, the far whale is too dim
      const m = meshes[w];
      const k = (trHead >> 1) % TIP_COUNT;
      const v = k === 0 ? FIN0 + (FIN_ST - 1) * 2 : k === 1 ? FIN0 + FIN_ST * 2 + (FIN_ST - 1) * 2 :
        k === 2 ? FLK0 + (FLK_ST - 1) * 2 : FLK0 + FLK_ST * 2 + (FLK_ST - 1) * 2;
      const o = v * 3, n = trHead % TRAIL_N;
      trX[n] = m.pos[o] + camX; trY[n] = m.pos[o + 1]; trZ[n] = m.pos[o + 2];
      trL[n] = 1;
      trHead++;
    }
    // god rays: soft shafts from the surface, swaying slowly
    for (let x = 0; x < cols; x++) {
      const u = x / cols + camX * 0.01;
      rayCol[x] = Math.pow(Math.max(0, Math.sin(u * 15 + Math.sin(t * 0.2 + u * 3) * 1.3)), 6) * 0.6 +
        Math.pow(Math.max(0, Math.sin(u * 6.1 - t * 0.12)), 8) * 0.45;
    }
  },

  // rays, whales far to near through the rasteriser, seams, snow, then glowing trails
  render(grid) {
    gridRef = grid;
    for (let y = 0; y < rows; y++) {
      const v = y / rows;
      const fall = (1 - v) * (1 - v);
      for (let x = 0; x < cols; x++) {
        const cx = (x + ((y * 0.4) | 0)) % cols;
        const l = rayCol[cx] * fall * 0.5 + (1 - v) * 0.07;
        if (l < 0.05) continue;
        grid.put(x, y, rampGlyph(rayRamp, clamp(l * 1.5, 0, 1)), RAY[0] * l, RAY[1] * l, RAY[2] * l);
      }
    }
    for (let w = WHALES.length - 1; w >= 0; w--) {
      cur = meshes[w];
      const s = cur.scr;
      for (let t = 0; t < NT * 3; t += 3) {
        ta = idx[t]; tb = idx[t + 1]; tc = idx[t + 2];
        const a = ta * 3, b = tb * 3, c = tc * 3;
        if (s[a + 2] < 0 || s[b + 2] < 0 || s[c + 2] < 0) continue;
        rasterTriangle(grid, s[a], s[a + 1], s[a + 2], s[b], s[b + 1], s[b + 2], s[c], s[c + 1], s[c + 2], false, plotWhale);
      }
    }
    seams(grid);
    // marine snow: wraps around the drifting camera, size and brightness by depth
    for (let i = 0; i < SNOW_N; i++) {
      let sx = snowX[i] - camX;
      sx = ((((sx + 25) % 50) + 50) % 50) - 25;
      if (!cam.projectTo(P, 0, sx, snowY[i], snowZ[i])) continue;
      const z = P[2];
      if (z < 1.5) continue;
      const fog = 1 - Math.exp(-Math.max(0, z - 4) * 0.06);
      const k = (1 - fog) * 0.75 + 0.06;
      const gl = z < 5 ? snowNear : z < 14 ? snowMid : snowFar;
      grid.putZ(P[0], P[1], z, gl, SNOW[0] * k, SNOW[1] * k, SNOW[2] * k);
    }
    for (let i = 0; i < TRAIL_N; i++) {
      const life = trL[i];
      if (life <= 0) continue;
      if (!cam.projectTo(P, 0, trX[i] - camX, trY[i], trZ[i])) continue;
      const xi = P[0] | 0, yi = P[1] | 0;
      if (xi < 0 || yi < 0 || xi >= cols || yi >= rows) continue;
      if (grid.depth[yi * cols + xi] < P[2] - 0.3) continue;
      const k = life * life * 0.9;
      grid.add(xi, yi, life > 0.8 ? sparkGlyph : dotGlyph, GLOW[0] * k * 0.6, GLOW[1] * k * 0.85, GLOW[2] * k);
    }
  },
};
