// tools/browser.mjs — shared Playwright setup for shot / gif / perf.

import { chromium } from 'playwright';
import { startServer } from './serve.mjs';

/** Parse "--key value" and "--flag" arguments; the first bare word is the scene id. */
export function parseArgs(argv = process.argv.slice(2)) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else out[key] = isNaN(Number(next)) ? next : Number(next), i++;
    } else out._.push(a);
  }
  return out;
}

async function launch() {
  try {
    return await chromium.launch();
  } catch (first) {
    // fall back to an installed Chrome if Playwright's Chromium is not downloaded
    try {
      return await chromium.launch({ channel: 'chrome' });
    } catch {
      console.error('Could not start a browser. Run: npx playwright install chromium');
      throw first;
    }
  }
}

/**
 * Open a scene in capture mode and hand back the page.
 * Collects console errors so tools can print them (Claude reads these).
 */
export async function openScene(id, { cols, rows, font, glow, seed, t } = {}) {
  const srv = await startServer(0, { quiet: true });
  const browser = await launch();
  const page = await browser.newPage({ deviceScaleFactor: 1, viewport: { width: 2400, height: 1600 } });
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  const q = new URLSearchParams({ scene: id, capture: '1' });
  for (const [k, v] of Object.entries({ cols, rows, font, glow, seed, t })) if (v !== undefined) q.set(k, String(v));
  await page.goto(`http://127.0.0.1:${srv.port}/view.html?${q}`);
  await page.waitForFunction(() => window.__ascii?.ready, null, { timeout: 15000 });
  const failed = await page.evaluate(() => window.__ascii.error);
  if (failed) errors.push(failed);

  return {
    page,
    errors,
    async close() {
      await browser.close();
      await srv.close();
    },
  };
}

export function reportErrors(errors) {
  if (!errors.length) {
    console.log('console: no errors');
    return;
  }
  console.log(`console: ${errors.length} error(s)`);
  for (const e of errors) console.log('  ✖ ' + e);
  process.exitCode = 1;
}
