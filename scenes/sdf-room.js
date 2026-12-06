// scenes/sdf-room.js
// A quiet room built only from signed distance functions and raymarched per cell: wooden floor,
// two walls with a window, a table holding a ball, books and a vase. A bare bulb swings on its
// cord, so the warm pool of light and its soft shadows sway; moonlight falls through the window.
// The camera and the room never move, so primary hits, normals, ambient occlusion and the moon
// shadows are solved once in init; each frame only re-lights the cells for the swinging bulb.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { camera, raymarch, sdfNormal, softShadow, sdBox, sdSphere, sdCylinder } from '../engine/math3d.js';
import { clamp, smoothstep } from '../engine/math.js';

const EYE = [0.95, 1.4, -0.75];
const TARGET = [-0.15, 0.95, 1.0];
const BACK_Z = 2.4, LEFT_X = -2.2, CEIL = 3.0;
const ANCHOR = [0.05, CEIL, 0.85]; // where the cord hangs from
const CORD = 1.3;

const LAMP = hex('#ffb35c');
const MOON = hex('#5f84ff');
const AMB = hex('#0d1024');
const RAMP = ' .,:;!+*oxaO#%@';

// materials: albedo per id
const M_FLOOR = 1, M_WALL = 2, M_LEFT = 3, M_WOOD = 4, M_BALL = 5, M_BOOK = 6, M_BOOK2 = 7, M_VASE = 8, M_CEIL = 9;
const M_FRAME = 10, M_CANVAS = 11, M_SKIRT = 12;
const ALBEDO = [
  null,
  hex('#8a5a36'), // floor planks
  hex('#5e5a74'), // back wall
  hex('#57536c'), // left wall
  hex('#7c4a2a'), // table
  hex('#e8ddd0'), // ball
  hex('#a3302c'), // book
  hex('#2f5d8a'), // book 2
  hex('#3d8a74'), // vase
  hex('#3a3848'), // ceiling
  hex('#b08a4a'), // picture frame
  hex('#ffffff'), // canvas (painted in texture)
  hex('#2a2735'), // skirting board
];
const RUG = hex('#7a2338');

let mat = 0; // material of the closest surface, set by map()

// the whole room as one distance field; remembers which surface is closest in `mat`
function map(x, y, z) {
  let d = y;
  mat = M_FLOOR;
  let e = BACK_Z - z;
  if (e < d) { d = e; mat = M_WALL; }
  e = x - LEFT_X;
  if (e < d) { d = e; mat = M_LEFT; }
  e = CEIL - y;
  if (e < d) { d = e; mat = M_CEIL; }
  // skirting boards along both walls
  e = Math.min(sdBox(x, y - 0.06, z - BACK_Z, 4, 0.06, 0.03), sdBox(x - LEFT_X, y - 0.06, z, 0.03, 0.06, 4));
  if (e < d) { d = e; mat = M_SKIRT; }
  // a framed picture on the back wall
  e = sdBox(x + 0.75, y - 1.62, z - BACK_Z, 0.42, 0.3, 0.035);
  if (e < d) { d = e; mat = Math.abs(x + 0.75) < 0.36 && Math.abs(y - 1.62) < 0.24 ? M_CANVAS : M_FRAME; }
  // table: top and four legs folded into one by symmetry
  e = sdBox(x, y - 0.75, z - 0.9, 0.85, 0.035, 0.5) - 0.01;
  if (e < d) { d = e; mat = M_WOOD; }
  e = sdBox(Math.abs(x) - 0.74, y - 0.37, Math.abs(z - 0.9) - 0.39, 0.035, 0.37, 0.035);
  if (e < d) { d = e; mat = M_WOOD; }
  e = sdSphere(x - 0.42, y - 0.955, z - 0.78, 0.17);
  if (e < d) { d = e; mat = M_BALL; }
  e = sdBox(x + 0.38, y - 0.835, z - 0.95, 0.21, 0.045, 0.15) - 0.008;
  if (e < d) { d = e; mat = M_BOOK; }
  // second book, turned a little on top of the first
  const c = 0.955, s = 0.296, bx = x + 0.36, bz = z - 0.93;
  e = sdBox(bx * c - bz * s, y - 0.92, bx * s + bz * c, 0.17, 0.035, 0.12) - 0.008;
  if (e < d) { d = e; mat = M_BOOK2; }
  e = sdCylinder(x - 0.02, y - 0.95, z - 1.18, 0.065, 0.16) - 0.01;
  if (e < d) { d = e; mat = M_VASE; }
  return d;
}

// only the furniture: walls and floor never cast shadows inside a convex room, so shadow rays skip them
function mapObj(x, y, z) {
  let d = sdBox(x, y - 0.75, z - 0.9, 0.85, 0.035, 0.5) - 0.01;
  d = Math.min(d, sdBox(Math.abs(x) - 0.74, y - 0.37, Math.abs(z - 0.9) - 0.39, 0.035, 0.37, 0.035));
  d = Math.min(d, sdSphere(x - 0.42, y - 0.955, z - 0.78, 0.17));
  d = Math.min(d, sdBox(x + 0.37, y - 0.87, z - 0.94, 0.22, 0.09, 0.16));
  return Math.min(d, sdCylinder(x - 0.02, y - 0.95, z - 1.18, 0.075, 0.17));
}

// does the segment from o along unit d (length len) cross the box that holds all the furniture?
const BOX_LO = [-0.92, 0, 0.36], BOX_HI = [0.92, 1.16, 1.44];
function crossesFurniture(ox, oy, oz, dx, dy, dz, len) {
  let t0 = 0, t1 = len;
  // slab test, axis by axis, written out to stay allocation-free
  for (let a = 0; a < 3; a++) {
    const oa = a === 0 ? ox : a === 1 ? oy : oz;
    const da = a === 0 ? dx : a === 1 ? dy : dz;
    if (Math.abs(da) < 1e-6) {
      if (oa < BOX_LO[a] || oa > BOX_HI[a]) return false;
      continue;
    }
    let ta = (BOX_LO[a] - oa) / da, tb = (BOX_HI[a] - oa) / da;
    if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  return true;
}

// is a point on the left wall inside a window pane (not on the frame or the cross bars)?
function inPane(y, z) {
  if (y < 1.0 || y > 2.3 || z < 0.0 || z > 1.4) return false;
  if (Math.abs(z - 0.7) < 0.03 || Math.abs(y - 1.65) < 0.03) return false;
  return true;
}

let cols, rows, n, cam, ramp, bulbGlyph, haloGlyph, cordGlyph, moteGlyph;
let hit, mats, px, py, pz, nx, ny, nz, ao, moon, shadow, base;
let frame = 0;
const B = [0, 0, 0]; // bulb position this frame
const P = new Float32Array(3);
const MOON_DIR = [-1, 0.95, 0.25]; // toward the moon, normalised in init
const MOTES = 90;
let mx, my, mz, mph;

// texture of each material at a point: planks, rug, stripes, wood grain; returns a brightness factor
function texture(m, x, y, z) {
  if (m === M_FLOOR) {
    const u = z / 0.2;
    const plank = Math.floor(u);
    const seam = u - plank < 0.07 ? 0.55 : 1;
    const tone = 0.85 + 0.3 * (((plank * 2654435761) >>> 0) % 97) / 97;
    return seam * tone;
  }
  if (m === M_WOOD) return 0.8 + 0.2 * Math.sin(x * 40 + Math.sin(z * 9) * 2);
  return 1;
}

// solve every camera ray once: hit point, material, normal, ambient occlusion and moonlight
function precompute(grid) {
  cols = grid.cols;
  rows = grid.rows;
  n = cols * rows;
  hit = new Uint8Array(n);
  mats = new Uint8Array(n);
  px = new Float32Array(n); py = new Float32Array(n); pz = new Float32Array(n);
  nx = new Float32Array(n); ny = new Float32Array(n); nz = new Float32Array(n);
  ao = new Float32Array(n); moon = new Float32Array(n); shadow = new Float32Array(n).fill(1);
  base = new Float32Array(n * 3);
  cam = camera({ eye: EYE, target: TARGET, fov: 58, cols, rows, aspect: grid.aspect });
  const d = [0, 0, 0], N = [0, 0, 0];
  const l = Math.hypot(MOON_DIR[0], MOON_DIR[1], MOON_DIR[2]);
  MOON_DIR[0] /= l; MOON_DIR[1] /= l; MOON_DIR[2] /= l;
  for (let i = 0; i < n; i++) {
    const x = i % cols, y = (i / cols) | 0;
    cam.ray(x + 0.5, y + 0.5, d);
    const t = raymarch(map, EYE[0], EYE[1], EYE[2], d[0], d[1], d[2], 30, 96);
    if (t < 0) continue;
    const hx = EYE[0] + d[0] * t, hy = EYE[1] + d[1] * t, hz = EYE[2] + d[2] * t;
    map(hx, hy, hz);
    const m = mat;
    sdfNormal(map, hx, hy, hz, N);
    hit[i] = 1;
    mats[i] = m;
    px[i] = hx; py[i] = hy; pz[i] = hz;
    nx[i] = N[0]; ny[i] = N[1]; nz[i] = N[2];
    // ambient occlusion: how much free space there is along the normal
    let occ = 0, w = 1;
    for (let k = 1; k <= 5; k++) {
      const h = 0.06 * k;
      occ += (h - map(hx + N[0] * h, hy + N[1] * h, hz + N[2] * h)) * w;
      w *= 0.6;
    }
    ao[i] = clamp(1 - occ * 2.2, 0, 1);
    // moonlight: does the ray toward the moon leave through a window pane, unblocked?
    let ml = 0;
    if (m === M_LEFT) {
      ml = inPane(hy, hz) ? -1 : 0; // the window itself glows
    } else if (MOON_DIR[0] < 0) {
      const s = (LEFT_X - hx) / MOON_DIR[0];
      const wy = hy + MOON_DIR[1] * s, wz = hz + MOON_DIR[2] * s;
      if (inPane(wy, wz)) {
        const lam = Math.max(0, N[0] * MOON_DIR[0] + N[1] * MOON_DIR[1] + N[2] * MOON_DIR[2]);
        if (lam > 0) {
          ml = lam * softShadow(mapObj, hx + N[0] * 0.01, hy + N[1] * 0.01, hz + N[2] * 0.01,
            MOON_DIR[0], MOON_DIR[1], MOON_DIR[2], 10, s - 0.05);
        }
      }
    }
    moon[i] = ml;
    // albedo with its texture, and the rug under the table
    let a = ALBEDO[m];
    let f = texture(m, hx, hy, hz);
    if (m === M_CANVAS) {
      // a tiny painted landscape: dusk sky, a hill and a pale sun
      const u = (hx + 1.11) / 0.72, v = (hy - 1.38) / 0.48;
      const hill = 0.35 + 0.12 * Math.sin(u * 5.5);
      const sun = Math.hypot(u - 0.7, v - 0.68) < 0.1;
      a = sun ? ALBEDO[M_CANVAS] : v < hill ? ALBEDO[M_VASE] : ALBEDO[M_BOOK2];
      f = sun ? 1.4 : 0.6 + v * 0.5;
    }
    if (m === M_FLOOR) {
      const rx = hx / 1.35, rz = (hz - 0.9) / 0.95;
      const r = Math.max(Math.abs(rx), Math.abs(rz));
      if (r < 1) {
        a = RUG;
        f = r > 0.86 && r < 0.93 ? 1.5 : 0.9 + 0.1 * Math.cos((hx + hz) * 18);
      }
    }
    base[i * 3] = a[0] * f; base[i * 3 + 1] = a[1] * f; base[i * 3 + 2] = a[2] * f;
  }
}

export default {
  id: 'sdf-room',
  title: 'SDF Room',
  phase: 3,
  options: {
    bg: [0.01, 0.01, 0.02],
    glow: 0.7,
    fontSize: 10,
    captureCols: 160,
    captureRows: 64,
    persist: false,
    seed: 4,
  },

  // raymarch the static room once, then seed the dust motes around the bulb
  init({ grid, rand }) {
    precompute(grid);
    ramp = compileRamp(grid, RAMP);
    bulbGlyph = grid.glyph('@');
    haloGlyph = grid.glyph('·');
    cordGlyph = grid.glyph('|');
    moteGlyph = grid.glyph('.');
    mx = new Float32Array(MOTES); my = new Float32Array(MOTES); mz = new Float32Array(MOTES);
    mph = new Float32Array(MOTES);
    for (let i = 0; i < MOTES; i++) {
      mx[i] = (rand() - 0.5) * 1.8; my[i] = 0.9 + rand() * 1.1; mz[i] = 0.9 + (rand() - 0.5) * 1.4;
      mph[i] = rand() * 6.28;
    }
    frame = 0;
  },

  // the bulb swings like a pendulum; shadows are refreshed on a quarter of the cells per frame (2×2 rotation)
  update(t) {
    const a = Math.sin(t * 1.15) * 0.32, b = Math.sin(t * 0.73 + 1) * 0.12;
    B[0] = ANCHOR[0] + Math.sin(a) * CORD;
    B[2] = ANCHOR[2] + Math.sin(b) * CORD;
    B[1] = ANCHOR[1] - Math.cos(a) * Math.cos(b) * CORD;
    const phase = frame++ & 3;
    for (let i = 0; i < n; i++) {
      if (!hit[i] || mats[i] === M_CEIL) continue;
      if (((i % cols) & 1) + ((((i / cols) | 0) & 1) << 1) !== phase) continue;
      let lx = B[0] - px[i], ly = B[1] - py[i], lz = B[2] - pz[i];
      const dist = Math.hypot(lx, ly, lz);
      lx /= dist; ly /= dist; lz /= dist;
      if (nx[i] * lx + ny[i] * ly + nz[i] * lz <= 0) { shadow[i] = 0; continue; }
      if (!crossesFurniture(px[i], py[i], pz[i], lx, ly, lz, dist)) { shadow[i] = 1; continue; }
      shadow[i] = softShadow(mapObj, px[i] + nx[i] * 0.01, py[i] + ny[i] * 0.01, pz[i] + nz[i] * 0.01,
        lx, ly, lz, 9, dist - 0.06);
    }
    for (let i = 0; i < MOTES; i++) {
      mx[i] += Math.sin(t * 0.3 + mph[i]) * 0.0015;
      my[i] += Math.sin(t * 0.21 + mph[i] * 2) * 0.001 - 0.0004;
      if (my[i] < 0.85) my[i] += 1.1;
    }
  },

  // light every cached hit, then draw the cord, the bulb and the dust in its glow
  render(grid, t) {
    for (let i = 0; i < n; i++) {
      if (!hit[i]) continue;
      const x = i % cols, y = (i / cols) | 0, m = mats[i];
      let lx = B[0] - px[i], ly = B[1] - py[i], lz = B[2] - pz[i];
      const d2 = lx * lx + ly * ly + lz * lz;
      const il = 1 / Math.sqrt(d2);
      lx *= il; ly *= il; lz *= il;
      const lam = Math.max(0, nx[i] * lx + ny[i] * ly + nz[i] * lz);
      const fall = 2.4 / (0.3 + d2 * 1.1);
      const k = lam * fall * shadow[i];
      // shiny things get a highlight of the bulb
      let spec = 0;
      if (m === M_BALL || m === M_VASE) {
        let hx = lx + EYE[0] - px[i], hy = ly + EYE[1] - py[i], hz = lz + EYE[2] - pz[i];
        const ih = 1 / Math.hypot(hx, hy, hz);
        spec = Math.pow(Math.max(0, (nx[i] * hx + ny[i] * hy + nz[i] * hz) * ih), 60) * shadow[i] * 1.4;
      }
      const o = ao[i];
      let ml = moon[i];
      let r, g, b;
      if (ml < 0) {
        // the window pane: cold night glow
        r = MOON[0] * 0.3; g = MOON[1] * 0.36; b = MOON[2] * 0.5;
        ml = 0.6;
      } else {
        const ar = base[i * 3], ag = base[i * 3 + 1], ab = base[i * 3 + 2];
        r = ar * (LAMP[0] * k + MOON[0] * ml * 1.3 + AMB[0] * o * 5) + LAMP[0] * spec;
        g = ag * (LAMP[1] * k + MOON[1] * ml * 1.3 + AMB[1] * o * 5) + LAMP[1] * spec;
        b = ab * (LAMP[2] * k + MOON[2] * ml * 1.3 + AMB[2] * o * 5) + LAMP[2] * spec;
      }
      const lum = 1 - Math.exp(-(r * 0.35 + g * 0.5 + b * 0.15) * 2.2 - 0.03);
      grid.putZ(x, y, 100, rampGlyph(ramp, clamp(lum, 0, 1)), r, g, b);
    }
    // the cord: a dotted line from the ceiling down to the bulb
    for (let s = 0; s <= 1; s += 0.02) {
      if (!cam.projectTo(P, 0, ANCHOR[0] + (B[0] - ANCHOR[0]) * s, ANCHOR[1] + (B[1] - ANCHOR[1]) * s,
        ANCHOR[2] + (B[2] - ANCHOR[2]) * s)) continue;
      grid.put(P[0], P[1], cordGlyph, 0.22, 0.18, 0.14);
    }
    if (cam.projectTo(P, 0, B[0], B[1], B[2])) {
      const bx = P[0] | 0, by = P[1] | 0;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const w = Math.hypot(dx * grid.aspect, dy);
          const a = Math.pow(Math.max(0, 1 - w / 3.6), 2);
          if (a <= 0) continue;
          grid.add(bx + dx, by + dy, haloGlyph, LAMP[0] * a * 0.6, LAMP[1] * a * 0.5, LAMP[2] * a * 0.35);
        }
      }
      grid.put(bx, by, bulbGlyph, 1.6, 1.35, 1.0);
    }
    // dust motes glitter only where the bulb light reaches them
    for (let i = 0; i < MOTES; i++) {
      if (!cam.projectTo(P, 0, mx[i], my[i], mz[i])) continue;
      const dx = mx[i] - B[0], dy = my[i] - B[1], dz = mz[i] - B[2];
      const k = 0.5 / (1 + (dx * dx + dy * dy + dz * dz) * 3) * (0.6 + 0.4 * Math.sin(t * 2 + mph[i] * 3));
      if (k < 0.05) continue;
      grid.add(P[0], P[1], moteGlyph, LAMP[0] * k, LAMP[1] * k, LAMP[2] * k);
    }
  },
};
