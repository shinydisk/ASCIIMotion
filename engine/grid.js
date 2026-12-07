// engine/grid.js
// A grid of coloured characters, rasterised to a <canvas> through a glyph atlas.
// Scenes never touch the canvas: they write glyph indices + RGB into typed arrays,
// the grid turns them into pixels in one pass, then adds a cheap bloom on top.

export const CHARSET =
  ' ' +
  // printable ASCII 33..126
  Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).join('') +
  // a few extra glyphs that read well as texture
  '░▒▓█·•●○◆◇─│┼╱╲▀▄▌▐';

const FONT_STACK = '"Menlo", "SF Mono", "Consolas", "DejaVu Sans Mono", "Liberation Mono", monospace';

export class AsciiGrid {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {object} o
   * @param {number} o.cols
   * @param {number} o.rows
   * @param {number} [o.fontSize=10]   CSS px
   * @param {number} [o.dpr=1]         device pixel ratio
   * @param {number[]} [o.bg=[0.02,0.02,0.035]] background RGB 0..1
   * @param {number} [o.glow=0.6]      bloom strength, 0 disables it
   */
  constructor(canvas, { cols, rows, fontSize = 10, dpr = 1, bg = [0.02, 0.02, 0.035], glow = 0.6 }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { willReadFrequently: false });
    this.dpr = dpr;
    this.fontSize = fontSize;
    this.bg = bg;
    this.glow = glow;

    // --- glyph lookup -----------------------------------------------------
    this.charset = CHARSET;
    this._index = new Map();
    [...CHARSET].forEach((c, i) => this._index.set(c, i));

    this._buildAtlas();
    this.resize(cols, rows);
  }

  /** Glyph index for a character (cache it outside the render loop). */
  glyph(ch) {
    const i = this._index.get(ch);
    return i === undefined ? 0 : i;
  }

  /** Glyph indices for every character of a string (for ramps). */
  glyphs(str) {
    return Uint16Array.from([...str], (c) => this.glyph(c));
  }

  /** Change the cell size (CSS px): rebuilds the glyph atlas. Call resize() afterwards. */
  setFontSize(fontSize) {
    if (fontSize === this.fontSize) return;
    this.fontSize = fontSize;
    this._buildAtlas();
  }

  resize(cols, rows) {
    this.cols = cols;
    this.rows = rows;
    const n = cols * rows;
    this.chars = new Uint16Array(n);
    this.r = new Float32Array(n);
    this.g = new Float32Array(n);
    this.b = new Float32Array(n);
    this.depth = new Float32Array(n).fill(Infinity);

    this.width = cols * this.cw;
    this.height = rows * this.ch;
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.canvas.style.width = `${this.width / this.dpr}px`;
    this.canvas.style.height = `${this.height / this.dpr}px`;
    this.image = this.ctx.createImageData(this.width, this.height);
    this.pixels32 = new Uint32Array(this.image.data.buffer);

    // two bloom buffers: a tight halo and a wide one
    this._glowA = makeCanvas(Math.max(1, Math.round(this.width / 4)), Math.max(1, Math.round(this.height / 4)));
    this._glowB = makeCanvas(Math.max(1, Math.round(this.width / 14)), Math.max(1, Math.round(this.height / 14)));
  }

  /** Cell width / height ratio. Multiply x distances by this to draw round circles. */
  get aspect() {
    return this.cw / this.ch;
  }

  clear() {
    this.chars.fill(0);
    this.r.fill(0);
    this.g.fill(0);
    this.b.fill(0);
    this.depth.fill(Infinity);
  }

  /** Fade every cell's colour (for trails). Keeps glyphs. */
  fade(k) {
    const { r, g, b } = this;
    for (let i = 0; i < r.length; i++) {
      r[i] *= k;
      g[i] *= k;
      b[i] *= k;
    }
  }

  /** Write one cell. Colours are linear 0..1 (values > 1 are clamped). */
  put(x, y, glyph, r, g, b) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const i = y * this.cols + x;
    this.chars[i] = glyph;
    this.r[i] = r;
    this.g[i] = g;
    this.b[i] = b;
  }

  /** Like put(), but only if z is closer than what is already there. */
  putZ(x, y, z, glyph, r, g, b) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return false;
    const i = y * this.cols + x;
    if (z >= this.depth[i]) return false;
    this.depth[i] = z;
    this.chars[i] = glyph;
    this.r[i] = r;
    this.g[i] = g;
    this.b[i] = b;
    return true;
  }

  /** Additive light: brightens a cell, sets the glyph only if the cell is empty. */
  add(x, y, glyph, r, g, b) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const i = y * this.cols + x;
    if (this.chars[i] === 0) this.chars[i] = glyph;
    this.r[i] += r;
    this.g[i] += g;
    this.b[i] += b;
  }

  /** Write a string horizontally. */
  text(x, y, str, r = 1, g = 1, b = 1) {
    let k = 0;
    for (const c of str) this.put(x + k++, y, this.glyph(c), r, g, b);
  }

  // ---------------------------------------------------------------------------
  // rasterisation
  // ---------------------------------------------------------------------------

  render() {
    const { cols, rows, cw, ch, width, chars, r, g, b, mask, pixels32 } = this;
    const br = (this.bg[0] * 255) | 0;
    const bgg = (this.bg[1] * 255) | 0;
    const bb = (this.bg[2] * 255) | 0;
    pixels32.fill((255 << 24) | (bb << 16) | (bgg << 8) | br);

    const glyphSize = cw * ch;
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const i = cy * cols + cx;
        const gl = chars[i];
        if (gl === 0) continue;
        const R = clamp255(r[i]);
        const G = clamp255(g[i]);
        const B = clamp255(b[i]);
        if (R + G + B === 0) continue;
        const mBase = gl * glyphSize;
        let p = cy * ch * width + cx * cw;
        for (let py = 0; py < ch; py++) {
          const mRow = mBase + py * cw;
          for (let px = 0; px < cw; px++) {
            const m = mask[mRow + px];
            if (m === 0) continue;
            const a = m / 255;
            pixels32[p + px] =
              (255 << 24) |
              (((bb + (B - bb) * a) | 0) << 16) |
              (((bgg + (G - bgg) * a) | 0) << 8) |
              ((br + (R - br) * a) | 0);
          }
          p += width;
        }
      }
    }
    this.ctx.putImageData(this.image, 0, 0);
    if (this.glow > 0) this._bloom();
  }

  _bloom() {
    const { ctx, canvas, width, height } = this;
    const A = this._glowA;
    const B = this._glowB;
    A.ctx.imageSmoothingEnabled = true;
    B.ctx.imageSmoothingEnabled = true;
    A.ctx.clearRect(0, 0, A.c.width, A.c.height);
    A.ctx.drawImage(canvas, 0, 0, A.c.width, A.c.height);
    B.ctx.clearRect(0, 0, B.c.width, B.c.height);
    B.ctx.drawImage(A.c, 0, 0, B.c.width, B.c.height);

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, this.glow * 0.7);
    ctx.drawImage(A.c, 0, 0, width, height);
    ctx.globalAlpha = Math.min(1, this.glow * 0.9);
    ctx.drawImage(B.c, 0, 0, width, height);
    ctx.restore();
  }

  _buildAtlas() {
    const size = this.fontSize * this.dpr;
    const font = `${size}px ${FONT_STACK}`;
    const probe = makeCanvas(8, 8).ctx;
    probe.font = font;
    this.cw = Math.max(1, Math.ceil(probe.measureText('M').width));
    this.ch = Math.max(1, Math.ceil(size * 1.05));

    const n = this.charset.length;
    const atlas = makeCanvas(this.cw * n, this.ch);
    const a = atlas.ctx;
    a.font = font;
    a.textBaseline = 'middle';
    a.textAlign = 'center';
    a.fillStyle = '#fff';
    [...this.charset].forEach((c, i) => {
      if (c === '█') {
        a.fillRect(i * this.cw, 0, this.cw, this.ch);
      } else {
        a.fillText(c, i * this.cw + this.cw / 2, this.ch / 2 + 0.5);
      }
    });

    const data = a.getImageData(0, 0, this.cw * n, this.ch).data;
    this.mask = new Uint8Array(n * this.cw * this.ch);
    for (let i = 0; i < n; i++) {
      for (let y = 0; y < this.ch; y++) {
        for (let x = 0; x < this.cw; x++) {
          const src = (y * this.cw * n + i * this.cw + x) * 4 + 3;
          this.mask[i * this.cw * this.ch + y * this.cw + x] = data[src];
        }
      }
    }
  }
}

function clamp255(v) {
  return v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0;
}

function makeCanvas(w, h) {
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  return { c, ctx: c.getContext('2d', { willReadFrequently: true }) };
}
