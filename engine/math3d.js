// engine/math3d.js
// Phase 3 toolbox: vectors, camera, SDF primitives, raymarching.
// Vectors are plain arrays [x, y, z]. In hot loops, prefer the *To(out, ...) variants
// that write into a preallocated array instead of allocating.

export const v3 = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export function normalize(a) {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
export function normalizeTo(out, x, y, z) {
  const l = Math.hypot(x, y, z) || 1;
  out[0] = x / l;
  out[1] = y / l;
  out[2] = z / l;
  return out;
}

export function rotateY(p, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}
export function rotateX(p, a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
}

/**
 * A pinhole camera looking at `target`.
 * project(p) -> { x, y, z } in cell coordinates (z = view depth), or null if behind.
 * projectTo(out, o, x, y, z) -> same, written into out[o..o+2] (no allocation), false if behind.
 * ray(cx, cy, out) -> direction of the ray through cell (cx, cy), written into out.
 */
export function camera({ eye, target, fov = 50, cols, rows, aspect }) {
  const fwd = normalize(sub(target, eye));
  const right = normalize(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const f = 1 / Math.tan((fov * Math.PI) / 360);
  const half = rows / 2;
  return {
    eye,
    fwd,
    right,
    up,
    project(p) {
      const d = sub(p, eye);
      const z = dot(d, fwd);
      if (z <= 0.0001) return null;
      const x = dot(d, right);
      const y = dot(d, up);
      return {
        x: cols / 2 + ((x * f) / z) * half / aspect,
        y: rows / 2 - ((y * f) / z) * half,
        z,
      };
    },
    // allocation-free project(): writes x, y, z into out[o..o+2]; false when behind the eye
    projectTo(out, o, px, py, pz) {
      const dx = px - eye[0], dy = py - eye[1], dz = pz - eye[2];
      const z = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      if (z <= 0.0001) return false;
      const x = dx * right[0] + dy * right[1] + dz * right[2];
      const y = dx * up[0] + dy * up[1] + dz * up[2];
      out[o] = cols / 2 + ((x * f) / z) * half / aspect;
      out[o + 1] = rows / 2 - ((y * f) / z) * half;
      out[o + 2] = z;
      return true;
    },
    ray(cx, cy, out) {
      const u = ((cx - cols / 2) / half) * aspect;
      const v = -(cy - rows / 2) / half;
      return normalizeTo(
        out,
        fwd[0] * f + right[0] * u + up[0] * v,
        fwd[1] * f + right[1] * u + up[1] * v,
        fwd[2] * f + right[2] * u + up[2] * v,
      );
    },
  };
}

// --- signed distance functions ---------------------------------------------
export const sdSphere = (x, y, z, r) => Math.hypot(x, y, z) - r;
export function sdBox(x, y, z, bx, by, bz) {
  const qx = Math.abs(x) - bx;
  const qy = Math.abs(y) - by;
  const qz = Math.abs(z) - bz;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
}
export function sdTorus(x, y, z, R, r) {
  return Math.hypot(Math.hypot(x, z) - R, y) - r;
}
export function sdCylinder(x, y, z, r, h) {
  const dx = Math.hypot(x, z) - r;
  const dy = Math.abs(y) - h;
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
}
export function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/**
 * March a ray through a distance field `map(x, y, z) -> distance`.
 * Returns the distance travelled, or -1 on a miss.
 */
export function raymarch(map, ox, oy, oz, dx, dy, dz, maxDist = 40, maxSteps = 96) {
  let t = 0;
  for (let i = 0; i < maxSteps; i++) {
    const d = map(ox + dx * t, oy + dy * t, oz + dz * t);
    if (d < 0.001 * t + 0.0005) return t;
    t += d;
    if (t > maxDist) break;
  }
  return -1;
}

/** Surface normal of a distance field by central differences, written into out. */
export function sdfNormal(map, x, y, z, out, e = 0.002) {
  return normalizeTo(
    out,
    map(x + e, y, z) - map(x - e, y, z),
    map(x, y + e, z) - map(x, y - e, z),
    map(x, y, z + e) - map(x, y, z - e),
  );
}

/** Soft shadow toward a light: 0 = fully shadowed, 1 = fully lit. */
export function softShadow(map, ox, oy, oz, dx, dy, dz, k = 8, maxDist = 10) {
  let res = 1;
  let t = 0.02;
  for (let i = 0; i < 48 && t < maxDist; i++) {
    const h = map(ox + dx * t, oy + dy * t, oz + dz * t);
    if (h < 0.001) return 0;
    res = Math.min(res, (k * h) / t);
    t += Math.min(Math.max(h, 0.01), 0.5);
  }
  return Math.max(0, Math.min(1, res));
}
