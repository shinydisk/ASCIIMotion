// engine/shading.js
// Brightness -> character ramps, and colour palettes.
// Ramps go from darkest (index 0) to brightest (last index).

export const RAMPS = {
  // classic 70-step ramp, good for smooth gradients and 3D shading
  fine: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  // short ramp, punchier contrast
  short: ' .:-=+*#%@',
  // soft ramp for skies, fog, halos
  soft: ' .·:;+=',
  // blocks, for solid lit surfaces
  blocks: ' ░▒▓█',
  // foliage / organic textures
  leaf: ' .,:;*%&@',
};

/**
 * Pre-convert a ramp to glyph indices. Call once in init(), never in render().
 * @returns {Uint16Array}
 */
export function compileRamp(grid, ramp) {
  return grid.glyphs(ramp);
}

/** Pick the glyph for a brightness in [0, 1] from a compiled ramp. */
export function rampGlyph(compiled, lum) {
  const n = compiled.length;
  let i = (lum * (n - 1) + 0.5) | 0;
  if (i < 0) i = 0;
  else if (i >= n) i = n - 1;
  return compiled[i];
}

/** Shade one cell: glyph from brightness, colour = tint * brightness. */
export function shade(grid, x, y, compiled, lum, tint) {
  if (lum <= 0) return;
  const g = rampGlyph(compiled, lum);
  if (g === 0) return;
  grid.put(x, y, g, tint[0] * lum, tint[1] * lum, tint[2] * lum);
}

/** Hex '#ffcc88' -> [1, 0.8, 0.53]. */
export function hex(h) {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function mixColor(a, b, t, out = [0, 0, 0]) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

/** Shared palettes. Scenes may define their own, but reuse these when they fit. */
export const PALETTES = {
  night: { sky: hex('#0a0f1e'), moon: hex('#fff1c4'), halo: hex('#c9b98a') },
  foliage: { dark: hex('#0d2a12'), mid: hex('#2f7a2c'), light: hex('#8fd16a') },
  firefly: { core: hex('#f6ff9a'), glow: hex('#9be04a') },
  amber: { dark: hex('#3a1406'), mid: hex('#c4521a'), light: hex('#ffb347') },
  ocean: { deep: hex('#020818'), mid: hex('#1554c9'), light: hex('#8fd0ff') },
  matrix: { dark: hex('#022a0c'), mid: hex('#18c64a'), light: hex('#c8ffd8') },
};
