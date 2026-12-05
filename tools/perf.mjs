#!/usr/bin/env node
// tools/perf.mjs — measure the CPU cost of every registered scene (or one).
//
//   npm run perf            all scenes at 200×120 cells
//   npm run perf -- whales  one scene
//
// Budget: 8 ms/frame at 200×120 leaves room for the browser to hold 60 fps.

import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { openScene, parseArgs } from './browser.mjs';
import { ROOT } from './serve.mjs';

const args = parseArgs();
const { SCENES } = await import(pathToFileURL(join(ROOT, 'scenes', 'index.js')).href);
const ids = args._.length ? args._ : SCENES.map((s) => s.id);
const cols = args.cols ?? 200;
const rows = args.rows ?? 120;

let worst = 0;
for (const id of ids) {
  const { page, errors, close } = await openScene(id, { cols, rows });
  try {
    await page.evaluate(() => window.__ascii.step(60));
    const ms = await page.evaluate(() => window.__ascii.perf(180));
    worst = Math.max(worst, ms);
    const verdict = ms <= 8 ? 'OK' : ms <= 14 ? 'TIGHT' : 'TOO SLOW';
    console.log(`${id.padEnd(18)} ${ms.toFixed(2).padStart(6)} ms/frame  ${verdict}${errors.length ? `  (${errors.length} console errors)` : ''}`);
  } finally {
    await close();
  }
}
if (worst > 14) process.exitCode = 1;
