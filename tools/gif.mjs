#!/usr/bin/env node
// tools/gif.mjs — record a scene to showroom/<id>.gif (deterministic, frame-stepped).
//
//   npm run gif -- fireflies
//   npm run gif -- fireflies --seconds 6 --fps 20 --cols 120 --rows 48 --start 2
//
// --seconds  length of the clip (default 4)
// --fps      GIF frame rate (default 20; 15–25 is the sweet spot for size)
// --start    simulated seconds to skip before recording (default 1, lets particles spread)
// --scale    downscale factor applied to the canvas (default 1)
// --out      output path (default showroom/<id>.gif)

import { mkdir, writeFile, stat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import gifenc from 'gifenc';
import { openScene, parseArgs, reportErrors } from './browser.mjs';
import { ROOT } from './serve.mjs';

const { GIFEncoder, quantize, applyPalette } = gifenc;

const args = parseArgs();
const id = args._[0];
if (!id) {
  console.error('usage: npm run gif -- <scene-id> [--seconds 4] [--fps 20] [--cols N --rows N]');
  process.exit(2);
}

const seconds = args.seconds ?? 4;
const fps = args.fps ?? 20;
const start = args.start ?? 1;
const scale = args.scale ?? 1;
const out = args.out ? join(ROOT, args.out) : join(ROOT, 'showroom', `${id}.gif`);
const SUB = 3; // simulate at 60 fps-ish, keep every SUB-th frame
const frames = Math.round(seconds * fps);

const { page, errors, close } = await openScene(id, args);
try {
  await page.evaluate(([n]) => window.__ascii.step(n, 1 / 60), [Math.round(start * 60)]);
  const { width, height } = await page.evaluate(() => window.__ascii.size());
  const W = Math.round(width / scale);
  const H = Math.round(height / scale);

  // grab raw RGBA frames
  const raw = [];
  for (let i = 0; i < frames; i++) {
    await page.evaluate(([n, dt]) => window.__ascii.step(n, dt), [SUB, 1 / fps / SUB]);
    const b64 = await page.evaluate(() => window.__ascii.frame());
    let rgba = new Uint8Array(Buffer.from(b64, 'base64'));
    if (scale !== 1) rgba = downscale(rgba, width, height, W, H);
    raw.push(rgba);
    if (i % 10 === 0) process.stdout.write(`\rframes ${i + 1}/${frames}`);
  }
  process.stdout.write(`\rframes ${frames}/${frames}\n`);

  // one global palette from a sample of frames → no colour flicker between frames
  const sampleEvery = Math.max(1, Math.floor(raw.length / 8));
  const parts = raw.filter((_, i) => i % sampleEvery === 0);
  const merged = new Uint8Array(parts.reduce((n, p) => n + Math.ceil(p.length / 16), 0) * 4);
  let o = 0;
  for (const p of parts) {
    // take every 4th pixel to keep quantisation fast
    for (let k = 0; k < p.length; k += 16) {
      merged[o++] = p[k];
      merged[o++] = p[k + 1];
      merged[o++] = p[k + 2];
      merged[o++] = 255;
    }
  }
  // 255 real colours + 1 reserved "unchanged" index
  const palette = quantize(merged.subarray(0, o), 255, { format: 'rgb565' });
  while (palette.length < 255) palette.push([0, 0, 0]);
  const KEEP = 255;
  palette.push([255, 0, 255]);

  const gif = GIFEncoder();
  const delay = Math.round(1000 / fps);
  let shown = null; // what the viewer currently displays, per pixel
  raw.forEach((rgba, i) => {
    const index = applyPalette(rgba, palette.slice(0, 255), 'rgb565');
    if (!shown) {
      shown = index.slice();
      gif.writeFrame(index, W, H, { palette, delay, repeat: 0, dispose: 1 });
      return;
    }
    // pixels identical to the previous frame become transparent → much smaller files
    const delta = new Uint8Array(index.length);
    for (let k = 0; k < index.length; k++) {
      if (index[k] === shown[k]) delta[k] = KEEP;
      else delta[k] = shown[k] = index[k];
    }
    gif.writeFrame(delta, W, H, { delay, transparent: true, transparentIndex: KEEP, dispose: 1 });
  });
  gif.finish();

  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, gif.bytes());
  const kb = (await stat(out)).size / 1024;
  console.log(`gif: ${relative(ROOT, out)} — ${W}×${H}, ${frames} frames @ ${fps} fps, ${kb.toFixed(0)} KB`);
  if (kb > 8000) console.log('warning: over 8 MB, GitHub READMEs load slowly. Try --scale 1.5, fewer --seconds or smaller --cols/--rows.');
  reportErrors(errors);
} finally {
  await close();
}

function downscale(src, w, h, W, H) {
  const dst = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const sx = Math.min(w - 1, Math.floor((x * w) / W));
      const sy = Math.min(h - 1, Math.floor((y * h) / H));
      const s = (sy * w + sx) * 4;
      const d = (y * W + x) * 4;
      dst[d] = src[s];
      dst[d + 1] = src[s + 1];
      dst[d + 2] = src[s + 2];
      dst[d + 3] = 255;
    }
  }
  return dst;
}
