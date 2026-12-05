// engine/math.js
// Scalar helpers and 2D curves. 3D lives in math3d.js (phase 3).

export const TAU = Math.PI * 2;

export const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const fract = (v) => v - Math.floor(v);

export function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/** Map v from [a, b] to [c, d]. */
export const remap = (v, a, b, c, d) => c + ((v - a) / (b - a)) * (d - c);

/**
 * A string of lights hangs in a curve between two points.
 * Calls fn(x, y, q) for `count` points along a sagging parabola (cheap catenary).
 */
export function hang(ax, ay, bx, by, sag, count, fn) {
  for (let i = 0; i <= count; i++) {
    const q = i / count;
    const x = ax + (bx - ax) * q;
    const y = ay + (by - ay) * q + sag * 4 * q * (1 - q);
    fn(x, y, q);
  }
}

/** Bresenham line in cell space. fn(x, y, t) with t in [0, 1]. */
export function line(x0, y0, x1, y1, fn) {
  x0 |= 0;
  y0 |= 0;
  x1 |= 0;
  y1 |= 0;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  const steps = Math.max(dx, -dy) || 1;
  let err = dx + dy;
  let k = 0;
  for (;;) {
    fn(x0, y0, k++ / steps);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}

/** Glyph that best follows a direction (for strokes, grass, rain). */
export function slopeChar(dx, dy) {
  const a = Math.atan2(dy, dx);
  const s = Math.abs(Math.sin(a));
  const c = Math.abs(Math.cos(a));
  if (s < 0.38) return '-';
  if (c < 0.38) return '|';
  return dx * dy < 0 ? '/' : '\\';
}
