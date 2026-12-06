// engine/raster.js
// Phase 3: triangle meshes drawn straight into cell space.
// A triangle is given by three projected vertices (x, y in cells, z = view depth). Every cell
// whose centre lies inside it is handed to a callback with its interpolated depth and the
// barycentric weights, so the scene can blend normals / colours and write with grid.putZ.
// Pass a module-level callback (not a fresh closure) to keep the hot loop allocation-free.

/**
 * Rasterise one triangle. plot(x, y, z, w0, w1, w2) is called once per covered cell.
 * cull = true skips triangles facing away (clockwise on screen, with y pointing down).
 * Returns the number of cells visited.
 */
export function rasterTriangle(grid, ax, ay, az, bx, by, bz, cx, cy, cz, cull, plot) {
  const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  if (area === 0 || (cull && area > 0)) return 0;
  const inv = 1 / area;
  let x0 = Math.floor(Math.min(ax, bx, cx));
  let x1 = Math.ceil(Math.max(ax, bx, cx));
  let y0 = Math.floor(Math.min(ay, by, cy));
  let y1 = Math.ceil(Math.max(ay, by, cy));
  if (x0 < 0) x0 = 0;
  if (y0 < 0) y0 = 0;
  if (x1 > grid.cols - 1) x1 = grid.cols - 1;
  if (y1 > grid.rows - 1) y1 = grid.rows - 1;
  let count = 0;
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      // edge functions = signed areas of the sub-triangles opposite each vertex
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inv;
      const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inv;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      plot(x, y, w0 * az + w1 * bz + w2 * cz, w0, w1, w2);
      count++;
    }
  }
  return count;
}

/**
 * Face and smooth vertex normals of an indexed triangle mesh.
 * pos: Float32Array [x,y,z,...], idx: triangle indices. Writes faceN (3 per triangle) and
 * vertN (3 per vertex, area-weighted average of the faces around it, normalised).
 * Allocation-free, so animated meshes may call it every frame.
 */
export function meshNormals(pos, idx, faceN, vertN) {
  vertN.fill(0);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    faceN[t] = nx / l;
    faceN[t + 1] = ny / l;
    faceN[t + 2] = nz / l;
    vertN[a] += nx; vertN[a + 1] += ny; vertN[a + 2] += nz;
    vertN[b] += nx; vertN[b + 1] += ny; vertN[b + 2] += nz;
    vertN[c] += nx; vertN[c + 1] += ny; vertN[c + 2] += nz;
  }
  for (let v = 0; v < vertN.length; v += 3) {
    const l = Math.hypot(vertN[v], vertN[v + 1], vertN[v + 2]) || 1;
    vertN[v] /= l;
    vertN[v + 1] /= l;
    vertN[v + 2] /= l;
  }
}
