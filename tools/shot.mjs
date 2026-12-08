#!/usr/bin/env node
// tools/shot.mjs — render one frame of a scene to out/shots/<id>.png and print perf + errors.
//
//   npm run shot -- fireflies
//   npm run shot -- fireflies --t 6 --cols 200 --rows 80
//
// --t      seconds of simulated time before the capture (default 3)
// --cols / --rows / --font / --glow / --seed   override the scene's capture options

import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { openScene, parseArgs, reportErrors } from './browser.mjs';
import { ROOT } from './serve.mjs';

const args = parseArgs();
const id = args._[0];
if (!id) {
  console.error('usage: npm run shot -- <scene-id> [--t 3] [--cols N --rows N]');
  process.exit(2);
}

const t = args.t ?? 3;
// start at 0 and simulate up to t (passing t in the URL as well would count it twice)
const { page, errors, close } = await openScene(id, { ...args, t: undefined });
try {
  const fps = 60;
  await page.evaluate(([n]) => window.__ascii.step?.(n, 1 / 60), [Math.round(t * fps)]);
  const size = await page.evaluate(() => window.__ascii.size?.());

  // capture first: measuring perf renders 60 more frames and would move the clock
  const dir = join(ROOT, 'out', 'shots');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${id}${args.t !== undefined ? `-t${t}` : ''}.png`);
  await page.locator('#screen').screenshot({ path: file });
  const ms = await page.evaluate(() => window.__ascii.perf?.(60));

  console.log(`shot: ${file}`);
  if (size) console.log(`grid: ${size.cols}×${size.rows} cells, ${size.width}×${size.height}px`);
  if (ms !== undefined) {
    const budget = ms <= 8 ? 'OK' : ms <= 14 ? 'TIGHT' : 'TOO SLOW';
    console.log(`perf: ${ms.toFixed(2)} ms/frame (budget 8 ms) → ${budget}`);
  }
  reportErrors(errors);
} finally {
  await close();
}
