// engine/loop.js
// Owns time. Builds the grid for a scene, sizes it, and drives update/render,
// either in real time (requestAnimationFrame) or step by step (capture mode).

import { AsciiGrid } from './grid.js';
import { rng, createNoise } from './noise.js';

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} scene   the scene's default export (see scenes/_template.js)
 * @param {object} params  { capture, cols, rows, font, glow, seed, t }
 * @param {HTMLElement} [container] element to fit (defaults to the window)
 */
export function createRunner(canvas, scene, params = {}, container = null) {
  const opts = scene.options || {};
  const capture = !!params.capture;
  const dpr = capture ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const seed = params.seed ?? opts.seed ?? 7;

  const grid = new AsciiGrid(canvas, {
    cols: 1,
    rows: 1,
    fontSize: params.font ?? opts.fontSize ?? 10,
    dpr,
    bg: opts.bg,
    glow: params.glow ?? opts.glow ?? 0.6,
  });

  let t = params.t ?? 0;
  let raf = 0;
  let last = 0;
  const stats = { fps: 0, renderMs: 0, frames: 0 };

  function size() {
    const cols = params.cols || (capture ? opts.captureCols || 120 : Math.floor(((container ? container.clientWidth : window.innerWidth) * dpr) / grid.cw));
    const rows = params.rows || (capture ? opts.captureRows || 50 : Math.floor(((container ? container.clientHeight : window.innerHeight) * dpr) / grid.ch));
    grid.resize(Math.max(8, cols), Math.max(4, rows));
    grid.clear();
    scene.init?.({ grid, rand: rng(seed), noise: createNoise(seed), t, params });
  }

  function frame(dt) {
    const t0 = performance.now();
    t += dt;
    scene.update?.(t, dt);
    if (!opts.persist) grid.clear();
    scene.render(grid, t);
    grid.render();
    stats.renderMs = stats.renderMs * 0.9 + (performance.now() - t0) * 0.1;
    stats.frames++;
  }

  function tick(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    if (dt > 0) stats.fps = stats.fps * 0.9 + (1 / dt) * 0.1;
    frame(dt);
    raf = requestAnimationFrame(tick);
  }

  size();
  if (!capture) window.addEventListener('resize', () => size());

  return {
    grid,
    stats,
    get t() {
      return t;
    },
    start() {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
    get running() {
      return raf !== 0;
    },
    /** Advance n frames of dt seconds (capture mode / tools). */
    step(n = 1, dt = 1 / 60) {
      for (let i = 0; i < n; i++) frame(dt);
    },
    restart() {
      t = params.t ?? 0;
      size();
    },
  };
}

/** Read view params from the URL: ?scene=id&capture=1&cols=120&rows=50&font=10&glow=0.6&seed=7&t=0&code=1 */
export function readParams(search = location.search) {
  const q = new URLSearchParams(search);
  const num = (k) => (q.has(k) ? Number(q.get(k)) : undefined);
  return {
    scene: q.get('scene') || undefined,
    capture: q.get('capture') === '1',
    code: q.get('code') === '1',
    cols: num('cols'),
    rows: num('rows'),
    font: num('font'),
    glow: num('glow'),
    seed: num('seed'),
    t: num('t'),
  };
}
