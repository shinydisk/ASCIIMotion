// engine/noise.js
// Seeded randomness and smooth noise. Everything is deterministic for a given seed,
// so screenshots and GIFs are reproducible.

/** mulberry32: tiny, fast, good-enough seeded PRNG. Returns () => [0, 1). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash -> [0, 1). Stateless, handy for per-cell randomness (stars, texture). */
export function hash2(x, y, seed = 0) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + seed * 2147483647;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * Value noise in 1, 2 or 3 dimensions, output in [0, 1].
 * Create once per scene: const n = createNoise(seed).
 */
export function createNoise(seed = 1) {
  const rand = rng(seed);
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) vals[i] = rand();

  function n1(x) {
    const xi = Math.floor(x);
    const xf = x - xi;
    const a = vals[perm[xi & 255]];
    const b = vals[perm[(xi + 1) & 255]];
    return lerp(a, b, fade(xf));
  }

  function n2(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const aa = vals[perm[perm[X] + Y]];
    const ba = vals[perm[perm[X + 1] + Y]];
    const ab = vals[perm[perm[X] + Y + 1]];
    const bb = vals[perm[perm[X + 1] + Y + 1]];
    const u = fade(xf);
    return lerp(lerp(aa, ba, u), lerp(ab, bb, u), fade(yf));
  }

  function n3(x, y, z) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const xf = x - xi;
    const yf = y - yi;
    const zf = z - zi;
    const X = xi & 255;
    const Y = yi & 255;
    const Z = zi & 255;
    const v = (i, j, k) => vals[perm[perm[perm[X + i] + Y + j] + Z + k]];
    const u = fade(xf);
    const w = fade(yf);
    const s = fade(zf);
    return lerp(
      lerp(lerp(v(0, 0, 0), v(1, 0, 0), u), lerp(v(0, 1, 0), v(1, 1, 0), u), w),
      lerp(lerp(v(0, 0, 1), v(1, 0, 1), u), lerp(v(0, 1, 1), v(1, 1, 1), u), w),
      s,
    );
  }

  /** Fractal sum of 2D noise, output roughly [0, 1]. */
  function fbm2(x, y, octaves = 4) {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += n2(x, y) * amp;
      norm += amp;
      x *= 2.03;
      y *= 2.03;
      amp *= 0.5;
    }
    return sum / norm;
  }

  return { n1, n2, n3, fbm2 };
}
