// engine/loop.js
// Owns time. Builds the grid for a scene, sizes it, and drives update/render,
// either in real time (requestAnimationFrame) or step by step (capture mode).

import { AsciiGrid } from './grid.js';
import { rng, createNoise } from './noise.js';

// live sizing: a cell is ~0.6 × 1.05 font sizes; keep at least MIN_COLS columns and at most MAX_CELLS cells
const CELL_W = 0.6;
const CELL_H = 1.05;
const MIN_COLS = 100;
const MAX_CELLS = 200 * 120; // the perf budget grid
const MIN_FONT = 5;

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

  // live mode picks the cell size from the screen: enough columns on a phone, not too many cells on a 4K monitor
  function fitFont(w, h) {
    const base = opts.fontSize ?? 10;
    if (capture || params.font) return params.font ?? base;
    let f = Math.min(base, w / (CELL_W * MIN_COLS)); // a narrow phone still gets ~MIN_COLS columns
    f = Math.max(f, Math.sqrt((w * h) / (CELL_W * CELL_H * MAX_CELLS))); // a huge screen stays within the perf budget
    return Math.max(MIN_FONT, Math.round(f * 2) / 2);
  }

  function size(force = true) {
    const w = container ? container.clientWidth : window.innerWidth;
    const h = container ? container.clientHeight : window.innerHeight;
    grid.setFontSize(fitFont(w, h));
    const cols = Math.max(8, params.cols || (capture ? opts.captureCols || 120 : Math.floor((w * dpr) / grid.cw)));
    const rows = Math.max(4, params.rows || (capture ? opts.captureRows || 50 : Math.floor((h * dpr) / grid.ch)));
    if (!force && cols === grid.cols && rows === grid.rows) return; // same grid: keep the scene's state
    grid.resize(cols, rows);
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
  // resizes come in bursts (window drag, phone rotation, toolbars): wait for the last one
  let pending = 0;
  if (!capture) {
    const later = () => {
      clearTimeout(pending);
      pending = setTimeout(() => size(false), 120);
    };
    window.addEventListener('resize', later);
    if (container && typeof ResizeObserver !== 'undefined') new ResizeObserver(later).observe(container);
  }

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
