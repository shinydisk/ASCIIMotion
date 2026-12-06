// scenes/shaded-sphere.js
// Phase 3 opener: a sphere seen through a real pinhole camera, shaded per cell from its
// normal (lambert + blinn specular) by a warm orbiting lamp and a cool fill light.
// Camera and sphere never move, so every ray hit is solved once in init(); each frame
// only re-lights the cached normals, which keeps true 3D cheap.

import { compileRamp, rampGlyph, hex } from '../engine/shading.js';
import { camera } from '../engine/math3d.js';
import { clamp, smoothstep } from '../engine/math.js';

const R = 1; // sphere radius
const FLOOR_Y = -1.15;
const EYE = [0, 0.75, -4.4];
const TARGET = [0, -0.1, 0];

const KEY = hex('#ffb066'); // warm orbiting lamp
const FILL = hex('#3f6dff'); // cool light from the back left
const ALBEDO = hex('#e9e2ff');
const FLOOR = hex('#7a5cff');
const AMBIENT = hex('#1a1430');
const FILL_DIR = [-0.62, 0.35, 0.7]; // normalised below
// RAMPS.fine without its noisy low glyphs (' ` ^ " _ -), so the dark side reads as soft dust
const SPHERE_RAMP = " .,:;i!lI><~+?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@";

let cols, rows, n;
let kind; // 0 sky, 1 sphere, 2 floor
let px, py, pz, nx, ny, nz, depth; // hit point, normal, view depth per cell
let vx, vy, vz; // direction from hit back to the eye
let lon, lat; // sphere surface coordinates, for the rotating grid
let sphereRamp, floorRamp, orbGlyph, haloGlyph, starGlyph;
let cam;
const L = [0, 0, 0]; // lamp position this frame
let lampScreen = null;

// solve the camera ray of every cell once: sphere, floor or empty backdrop
function precompute(grid) {
  cols = grid.cols;
  rows = grid.rows;
  n = cols * rows;
  kind = new Uint8Array(n);
  px = new Float32Array(n); py = new Float32Array(n); pz = new Float32Array(n);
  nx = new Float32Array(n); ny = new Float32Array(n); nz = new Float32Array(n);
  vx = new Float32Array(n); vy = new Float32Array(n); vz = new Float32Array(n);
  depth = new Float32Array(n);
  lon = new Float32Array(n); lat = new Float32Array(n);
  cam = camera({ eye: EYE, target: TARGET, fov: 42, cols, rows, aspect: grid.aspect });
  const d = [0, 0, 0];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      cam.ray(x + 0.5, y + 0.5, d);
      // ray / sphere: |eye + t d|^2 = R^2
      const b = EYE[0] * d[0] + EYE[1] * d[1] + EYE[2] * d[2];
      const c = EYE[0] * EYE[0] + EYE[1] * EYE[1] + EYE[2] * EYE[2] - R * R;
      const h = b * b - c;
      let t = -1;
      if (h >= 0) {
        t = -b - Math.sqrt(h);
        kind[i] = 1;
      } else if (d[1] < 0) {
        t = (FLOOR_Y - EYE[1]) / d[1];
        kind[i] = 2;
      }
      if (t < 0) continue;
      px[i] = EYE[0] + d[0] * t;
      py[i] = EYE[1] + d[1] * t;
      pz[i] = EYE[2] + d[2] * t;
      vx[i] = -d[0]; vy[i] = -d[1]; vz[i] = -d[2];
      depth[i] = t;
      if (kind[i] === 1) {
        nx[i] = px[i] / R; ny[i] = py[i] / R; nz[i] = pz[i] / R;
        lon[i] = Math.atan2(nz[i], nx[i]);
        lat[i] = Math.asin(ny[i]);
      }
    }
  }
}

export default {
  id: 'shaded-sphere',
  title: 'Shaded Sphere',
  phase: 3,
  options: {
    bg: [0.012, 0.01, 0.03],
    glow: 0.7,
    fontSize: 10,
    captureCols: 160,
    captureRows: 64,
    persist: false,
    seed: 3,
  },

  // cache rays, ramps and the fill light direction
  init({ grid }) {
    precompute(grid);
    sphereRamp = compileRamp(grid, SPHERE_RAMP);
    floorRamp = compileRamp(grid, ' .·,:;=+*');
    orbGlyph = grid.glyph('●');
    haloGlyph = grid.glyph('·');
    starGlyph = grid.glyph('*');
    const l = Math.hypot(FILL_DIR[0], FILL_DIR[1], FILL_DIR[2]);
    FILL_DIR[0] /= l; FILL_DIR[1] /= l; FILL_DIR[2] /= l;
  },

  // the lamp circles in front of the sphere, drifting nearer and farther, so the terminator sweeps
  update(t) {
    const a = t * 0.55 + 2.2;
    L[0] = Math.cos(a) * 1.4;
    L[1] = 0.4 + Math.sin(a) * 0.95;
    L[2] = -1.55 + Math.sin(a) * 0.45;
    lampScreen = cam.project(L);
  },

  // re-light every cached hit: sphere first, then the floor with its shadow, then the lamp
  render(grid, t) {
    const spin = t * 0.35;
    const fx = FILL_DIR[0], fy = FILL_DIR[1], fz = FILL_DIR[2];
    // lamp -> sphere centre, reused by the floor shadow test
    const lx0 = L[0], ly0 = L[1], lz0 = L[2];
    for (let i = 0; i < n; i++) {
      const k = kind[i];
      if (k === 0) continue;
      const x = i % cols;
      const y = (i / cols) | 0;
      // direction and falloff toward the lamp
      let lx = lx0 - px[i], ly = ly0 - py[i], lz = lz0 - pz[i];
      const d2 = lx * lx + ly * ly + lz * lz;
      const il = 1 / Math.sqrt(d2);
      lx *= il; ly *= il; lz *= il;
      const fall = 2.4 / (1 + d2 * 0.45);
      if (k === 1) {
        const ax = nx[i], ay = ny[i], az = nz[i];
        const lam = Math.max(0, ax * lx + ay * ly + az * lz);
        const fil = Math.max(0, ax * fx + ay * fy + az * fz);
        // blinn: half vector between light and eye
        let hx = lx + vx[i], hy = ly + vy[i], hz = lz + vz[i];
        const ih = 1 / Math.hypot(hx, hy, hz);
        const nh = Math.max(0, (ax * hx + ay * hy + az * hz) * ih);
        const spec = lam > 0 ? Math.pow(nh, 48) * 1.6 * fall : 0;
        // rim: grazing angles pick up the fill colour
        const ndv = ax * vx[i] + ay * vy[i] + az * vz[i];
        const rim = Math.pow(1 - Math.max(0, ndv), 4) * 0.3;
        const bounce = Math.max(0, -ay) * 0.12; // floor bounce from below
        const kd = lam * fall * 0.85;
        const fd = fil * 0.32 + rim;
        const r = ALBEDO[0] * (KEY[0] * kd + FILL[0] * fd + AMBIENT[0] + FLOOR[0] * bounce) + KEY[0] * spec;
        const g = ALBEDO[1] * (KEY[1] * kd + FILL[1] * fd + AMBIENT[1] + FLOOR[1] * bounce) + KEY[1] * spec;
        const b = ALBEDO[2] * (KEY[2] * kd + FILL[2] * fd + AMBIENT[2] + FLOOR[2] * bounce) + KEY[2] * spec;
        // faint meridians and parallels turning with the sphere, so it reads as a solid
        const mu = ((lon[i] + spin) * 12) / 6.2832, pu = (lat[i] * 12) / 6.2832;
        const gu = Math.abs(mu - Math.round(mu)), gv = Math.abs(pu - Math.round(pu));
        const line = gu < 0.06 || gv < 0.05 ? 0.72 : 1;
        const lum = (1 - Math.exp(-(0.05 + kd * 0.9 + fd * 0.6 + spec * 0.8) * 1.15)) * (spec > 0.3 ? 1 : line);
        grid.putZ(x, y, depth[i], rampGlyph(sphereRamp, lum), r * line, g * line, b * line);
      } else {
        // floor: lit from above, fading into the dark with distance
        const lam = Math.max(0, ly);
        // soft shadow: how close the segment floor -> lamp passes the sphere centre
        const ox = -px[i], oy = -py[i], oz = -pz[i];
        const along = ox * lx + oy * ly + oz * lz;
        let sh = 1;
        if (along > 0) {
          const cx = ox - lx * along, cy = oy - ly * along, cz = oz - lz * along;
          const dist = Math.sqrt(cx * cx + cy * cy + cz * cz);
          sh = smoothstep(R * 0.55, R * 1.25, dist);
        }
        // contact darkness right under the sphere
        const rr = Math.hypot(px[i], pz[i]);
        const ao = smoothstep(0.2, 1.6, rr);
        const fade = 1 - smoothstep(4.5, 10, depth[i]);
        const lit = 1 - Math.exp(-lam * fall * sh * 1.1);
        const lum = clamp((lit + 0.04) * ao * fade, 0, 1);
        if (lum < 0.04) continue;
        const r = (KEY[0] * lit + FLOOR[0] * 0.08) * ao * fade;
        const g = (KEY[1] * lit + FLOOR[1] * 0.08) * ao * fade;
        const b = (KEY[2] * lit * 0.8 + FLOOR[2] * 0.12) * ao * fade;
        grid.putZ(x, y, depth[i], rampGlyph(floorRamp, lum), r, g, b);
      }
    }
    // the lamp itself: a small bright core hidden when the sphere is in front
    if (lampScreen) {
      const sx = lampScreen.x | 0, sy = lampScreen.y | 0, sz = lampScreen.z;
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -7; dx <= 7; dx++) {
          const x = sx + dx, y = sy + dy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          if (depth[y * cols + x] < sz && kind[y * cols + x] === 1) continue;
          const u = dx * grid.aspect, w = Math.hypot(u, dy);
          const a = Math.pow(Math.max(0, 1 - w / 4.2), 2);
          if (a <= 0) continue;
          if (dx === 0 && dy === 0) grid.putZ(x, y, sz, orbGlyph, 1.6, 1.3, 0.9);
          else grid.add(x, y, dy === 0 && (dx === 1 || dx === -1) ? starGlyph : haloGlyph, KEY[0] * a * 0.9, KEY[1] * a * 0.75, KEY[2] * a * 0.6);
        }
      }
    }
  },
};
