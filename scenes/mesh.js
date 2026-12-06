// scenes/mesh.js
// A real triangle mesh: a (2,3) torus knot tube, built once in init, rotated every frame,
// projected vertex by vertex and rasterised triangle by triangle in cell space with putZ.
// The shading breathes between flat (one normal per face, facets show) and smooth
// (vertex normals blended by barycentric weights), so you can see both techniques.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { camera } from '../engine/math3d.js';
import { rasterTriangle, meshNormals } from '../engine/raster.js';
import { smoothstep, TAU } from '../engine/math.js';

const SEG = 180; // rings along the knot
const SIDES = 12; // vertices around the tube
const P = 2, Q = 3; // knot winding numbers
const TUBE = 0.55;
const SIZE = 0.4;

const KEY = hex('#6ff7d0'); // mint key light, upper left front
const RIM = hex('#ff9a3c'); // amber rim from behind
const AMB = hex('#0c1a48'); // deep blue ambient
const BACK = hex('#1b2c7a'); // backdrop glow
const KEY_DIR = [-0.55, 0.6, -0.58];
const RIM_DIR = [0.75, 0.25, 0.62];
const RAMP = " .,:;i!lI><~+?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@";

let nv, nt;
let restPos, restVN, restFN, idx; // mesh in its rest pose
let pos, vn, fn, scr; // rotated positions / normals, projected vertices
let cam, ramp, backRamp, backLum, dot;
let cols, rows;
let smooth = 0;
const V = [0, 0, 0]; // direction toward the eye
// the triangle being rasterised, read by plotCell
let ta = 0, tb = 0, tc = 0, tf = 0;
let gridRef;

// a point on the torus knot curve at parameter u
function knot(u, out) {
  const r = 2 + Math.cos(Q * u);
  out[0] = r * Math.cos(P * u);
  out[1] = -Math.sin(Q * u);
  out[2] = r * Math.sin(P * u);
}

// sweep a circle along the knot: each ring sits in the plane normal to the curve
function buildKnot() {
  nv = SEG * SIDES;
  nt = SEG * SIDES * 2;
  restPos = new Float32Array(nv * 3);
  restVN = new Float32Array(nv * 3);
  restFN = new Float32Array(nt * 3);
  idx = new Uint32Array(nt * 3);
  const c = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
  const e = 0.001;
  for (let s = 0; s < SEG; s++) {
    const u = (s / SEG) * TAU;
    knot(u, c);
    knot(u + e, a);
    knot(u - e, b);
    // tangent and curvature direction give a frame (T, N, B) around the curve
    let tx = a[0] - b[0], ty = a[1] - b[1], tz = a[2] - b[2];
    let l = Math.hypot(tx, ty, tz);
    tx /= l; ty /= l; tz /= l;
    let kx = a[0] + b[0] - 2 * c[0], ky = a[1] + b[1] - 2 * c[1], kz = a[2] + b[2] - 2 * c[2];
    let bx = ty * kz - tz * ky, by = tz * kx - tx * kz, bz = tx * ky - ty * kx;
    l = Math.hypot(bx, by, bz);
    bx /= l; by /= l; bz /= l;
    const nx = by * tz - bz * ty, ny = bz * tx - bx * tz, nz = bx * ty - by * tx;
    for (let k = 0; k < SIDES; k++) {
      const ang = (k / SIDES) * TAU;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const ox = nx * ca + bx * sa, oy = ny * ca + by * sa, oz = nz * ca + bz * sa;
      const v = (s * SIDES + k) * 3;
      restPos[v] = (c[0] + ox * TUBE) * SIZE;
      restPos[v + 1] = (c[1] + oy * TUBE) * SIZE;
      restPos[v + 2] = (c[2] + oz * TUBE) * SIZE;
    }
  }
  let t = 0;
  for (let s = 0; s < SEG; s++) {
    const s2 = (s + 1) % SEG;
    for (let k = 0; k < SIDES; k++) {
      const k2 = (k + 1) % SIDES;
      const i00 = s * SIDES + k, i01 = s * SIDES + k2, i10 = s2 * SIDES + k, i11 = s2 * SIDES + k2;
      idx[t++] = i00; idx[t++] = i11; idx[t++] = i10;
      idx[t++] = i00; idx[t++] = i01; idx[t++] = i11;
    }
  }
  meshNormals(restPos, idx, restFN, restVN);
  pos = new Float32Array(nv * 3);
  vn = new Float32Array(nv * 3);
  fn = new Float32Array(nt * 3);
  scr = new Float32Array(nv * 3);
}

// rotate n vectors of src into dst: yaw then pitch
function rotate(src, dst, count, cy, sy, cx, sx) {
  for (let i = 0; i < count * 3; i += 3) {
    const x = src[i], y = src[i + 1], z = src[i + 2];
    const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
    dst[i] = x1;
    dst[i + 1] = y * cx - z1 * sx;
    dst[i + 2] = y * sx + z1 * cx;
  }
}

// one covered cell: blend face and vertex normals, light it, keep it if it is the closest
function plotCell(x, y, z, w0, w1, w2) {
  const a = ta * 3, b = tb * 3, c = tc * 3, f = tf;
  const sx = vn[a] * w0 + vn[b] * w1 + vn[c] * w2;
  const sy = vn[a + 1] * w0 + vn[b + 1] * w1 + vn[c + 1] * w2;
  const sz = vn[a + 2] * w0 + vn[b + 2] * w1 + vn[c + 2] * w2;
  let nx = fn[f] + (sx - fn[f]) * smooth;
  let ny = fn[f + 1] + (sy - fn[f + 1]) * smooth;
  let nz = fn[f + 2] + (sz - fn[f + 2]) * smooth;
  const il = 1 / (Math.hypot(nx, ny, nz) || 1);
  nx *= il; ny *= il; nz *= il;
  const lam = Math.max(0, nx * KEY_DIR[0] + ny * KEY_DIR[1] + nz * KEY_DIR[2]);
  const rim0 = Math.max(0, nx * RIM_DIR[0] + ny * RIM_DIR[1] + nz * RIM_DIR[2]);
  const ndv = Math.max(0, nx * V[0] + ny * V[1] + nz * V[2]);
  const rim = rim0 * (0.5 + Math.pow(1 - ndv, 2) * 1.2);
  // blinn specular with the half vector between key light and eye
  let hx = KEY_DIR[0] + V[0], hy = KEY_DIR[1] + V[1], hz = KEY_DIR[2] + V[2];
  const ih = 1 / Math.hypot(hx, hy, hz);
  const spec = lam > 0 ? Math.pow(Math.max(0, (nx * hx + ny * hy + nz * hz) * ih), 36) * 1.3 : 0;
  const kd = lam * 0.95;
  // depth fog: the far side of the knot sinks into the blue
  const fog = smoothstep(3.3, 5.3, z);
  const k = 1 - fog * 0.68;
  const r = (AMB[0] + KEY[0] * kd + RIM[0] * rim + spec) * k;
  const g = (AMB[1] + KEY[1] * kd + RIM[1] * rim + spec) * k;
  const b2 = (AMB[2] + KEY[2] * kd + RIM[2] * rim + spec) * k + fog * 0.1;
  const lum = (1 - Math.exp(-(0.06 + kd * 0.95 + rim * 0.7 + spec * 0.9) * 1.25)) * (1 - fog * 0.55);
  gridRef.putZ(x, y, z, rampGlyph(ramp, lum), r, g, b2);
}

// where a nearer tube passes in front of a farther one, darken the far side of the seam
function outline(grid) {
  const D = grid.depth, R = grid.r, G = grid.g, B = grid.b;
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const i = y * cols + x;
      const z = D[i];
      if (z === Infinity) continue;
      const gap = z - 0.28;
      if (D[i - 1] < gap || D[i + 1] < gap || D[i - cols] < gap || D[i + cols] < gap) {
        R[i] *= 0.22; G[i] *= 0.22; B[i] *= 0.3;
        grid.chars[i] = dot;
      }
    }
  }
}

export default {
  id: 'mesh',
  title: 'Mesh',
  phase: 3,
  options: {
    bg: [0.008, 0.01, 0.03],
    glow: 0.65,
    fontSize: 10,
    captureCols: 160,
    captureRows: 64,
    persist: false,
    seed: 5,
  },

  // build the knot, the camera and the backdrop glow once
  init({ grid }) {
    cols = grid.cols;
    rows = grid.rows;
    buildKnot();
    for (const d of [KEY_DIR, RIM_DIR]) {
      const l = Math.hypot(d[0], d[1], d[2]);
      d[0] /= l; d[1] /= l; d[2] /= l;
    }
    const eye = [0, 0, -4.2];
    cam = camera({ eye, target: [0, 0, 0], fov: 40, cols, rows, aspect: grid.aspect });
    V[0] = -cam.fwd[0]; V[1] = -cam.fwd[1]; V[2] = -cam.fwd[2];
    ramp = compileRamp(grid, RAMP);
    dot = grid.glyph('.');
    backRamp = compileRamp(grid, ' .·:');
    backLum = new Float32Array(cols * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const d = Math.hypot((x - cols / 2) * grid.aspect, (y - rows / 2) * 1.1) / (rows * 0.62);
        backLum[y * cols + x] = Math.max(0, 1 - d) ** 2 * 0.5;
      }
    }
  },

  // slow tumble, and a breathing blend between flat and smooth normals
  update(t) {
    smooth = smoothstep(0.2, 0.8, 0.5 + 0.5 * Math.sin((t * TAU) / 9 + 1.2));
    const ay = t * 0.42, ax = 0.85 + Math.sin(t * 0.31) * 0.25;
    const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    rotate(restPos, pos, nv, cy, sy, cx, sx);
    rotate(restVN, vn, nv, cy, sy, cx, sx);
    rotate(restFN, fn, nt, cy, sy, cx, sx);
    for (let i = 0; i < nv * 3; i += 3) cam.projectTo(scr, i, pos[i], pos[i + 1], pos[i + 2]);
  },

  // backdrop first, then every front-facing triangle through the rasteriser
  render(grid) {
    for (let i = 0; i < cols * rows; i++) {
      const l = backLum[i];
      if (l < 0.04) continue;
      grid.put(i % cols, (i / cols) | 0, rampGlyph(backRamp, l), BACK[0] * l, BACK[1] * l, BACK[2] * l);
    }
    gridRef = grid;
    for (let t = 0; t < nt * 3; t += 3) {
      ta = idx[t]; tb = idx[t + 1]; tc = idx[t + 2]; tf = t;
      const a = ta * 3, b = tb * 3, c = tc * 3;
      rasterTriangle(grid, scr[a], scr[a + 1], scr[a + 2], scr[b], scr[b + 1], scr[b + 2],
        scr[c], scr[c + 1], scr[c + 2], true, plotCell);
    }
    outline(grid);
  },
};
