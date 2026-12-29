/**
 * Turns a point cloud into rows of characters. No DOM here: a grid goes in,
 * the grid comes out filled, and the rows are read from it.
 */
import type { Cloud } from './cloud';

export interface Grid {
  cols: number;
  rows: number;
  depth: Float32Array;
  light: Float32Array;
  hits: Uint16Array;
  accent: Uint16Array;
  /** The summed surface direction and dark material of each cell, for drawings. */
  nx: Float32Array;
  ny: Float32Array;
  nz: Float32Array;
  ink: Float32Array;
  /** Running totals of shade and filled cells, one row and column larger than the grid. */
  sums: Float64Array;
  counts: Uint32Array;
}

export interface Camera {
  yaw: number;
  pitch: number;
  roll: number;
  /** Where the middle of the object lands, in cells. */
  x: number;
  y: number;
  /** Cells per model unit, across and down. */
  scaleX: number;
  scaleY: number;
  /** Eye distance in model units; smaller is stronger perspective. */
  distance: number;
}

export function createGrid(cols: number, rows: number): Grid {
  const size = cols * rows;
  return {
    cols,
    rows,
    depth: new Float32Array(size),
    light: new Float32Array(size),
    hits: new Uint16Array(size),
    accent: new Uint16Array(size),
    nx: new Float32Array(size),
    ny: new Float32Array(size),
    nz: new Float32Array(size),
    ink: new Float32Array(size),
    sums: new Float64Array((cols + 1) * (rows + 1)),
    counts: new Uint32Array((cols + 1) * (rows + 1)),
  };
}

export function clearGrid(grid: Grid): void {
  grid.depth.fill(-Infinity);
  grid.light.fill(0);
  grid.hits.fill(0);
  grid.accent.fill(0);
  grid.nx.fill(0);
  grid.ny.fill(0);
  grid.nz.fill(0);
  grid.ink.fill(0);
}

const LIGHT = normalise(-0.5, 0.45, 0.72);
let cellOf = new Int32Array(0);
let depthOf = new Float32Array(0);

function normalise(x: number, y: number, z: number) {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
}

/** Rotation by roll, then pitch, then yaw, as the nine entries of a matrix. */
export function rotation(yaw: number, pitch: number, roll: number): number[] {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  return [
    cr * cy - sr * sp * sy, -sr * cp, cr * sy + sr * sp * cy,
    sr * cy + cr * sp * sy, cr * cp, sr * sy - cr * sp * cy,
    -cp * sy, sp, cp * cy,
  ];
}

/**
 * The furthest a cloud is drawn from the middle of the picture, across and up
 * or down, in model units, at this tilt and seen from every side.
 */
export function reach({ count, position }: Cloud, pitch: number, distance: number, from = 0, to = (15 * Math.PI) / 8) {
  let across = 0;
  let up = 0;
  for (let turn = 0; turn < 16; turn++) {
    const [a, b, c, d, e, f, g, h, i] = rotation(from + ((to - from) * turn) / 15, pitch, 0);
    for (let k = 0; k < count * 3; k += 3) {
      const px = position[k];
      const py = position[k + 1];
      const pz = position[k + 2];
      const near = distance / (distance - (g * px + h * py + i * pz));
      across = Math.max(across, Math.abs(a * px + b * py + c * pz) * near);
      up = Math.max(up, Math.abs(d * px + e * py + f * pz) * near);
    }
  }
  return { across, up };
}

/** Where one point of a model lands, in the cells of a grid seen by this camera. */
export function project(camera: Camera, px: number, py: number, pz: number) {
  const [a, b, c, d, e, f, g, h, i] = rotation(camera.yaw, camera.pitch, camera.roll);
  const near = camera.distance / (camera.distance - (g * px + h * py + i * pz));
  return {
    x: camera.x + (a * px + b * py + c * pz) * near * camera.scaleX,
    y: camera.y - (d * px + e * py + f * pz) * near * camera.scaleY,
  };
}

/** Add one cloud to the grid. Several clouds may share a grid. */
export function draw(grid: Grid, cloud: Cloud, camera: Camera, limit = cloud.count): void {
  const count = Math.min(limit, cloud.count);
  if (cellOf.length < count) {
    cellOf = new Int32Array(count);
    depthOf = new Float32Array(count);
  }
  const { position, normal, tone, accent } = cloud;
  const { cols, rows, depth, light, hits } = grid;
  const [a, b, c, d, e, f, g, h, i] = rotation(camera.yaw, camera.pitch, camera.roll);

  for (let n = 0, k = 0; n < count; n++, k += 3) {
    const px = position[k];
    const py = position[k + 1];
    const pz = position[k + 2];
    // Points facing away are the far side of something; skip them.
    const facing = g * normal[k] + h * normal[k + 1] + i * normal[k + 2];
    if (facing < -0.25) {
      cellOf[n] = -1;
      continue;
    }
    const z = g * px + h * py + i * pz;
    const near = camera.distance / (camera.distance - z);
    const col = Math.floor(camera.x + (a * px + b * py + c * pz) * near * camera.scaleX);
    const row = Math.floor(camera.y - (d * px + e * py + f * pz) * near * camera.scaleY);
    if (near <= 0 || col < 0 || row < 0 || col >= cols || row >= rows) {
      cellOf[n] = -1;
      continue;
    }
    const cell = row * cols + col;
    cellOf[n] = cell;
    depthOf[n] = z;
    if (z > depth[cell]) depth[cell] = z;
    // Shade the neighbouring cells a little, so gaps between points do not show what is behind.
    const under = z - 0.1;
    if (col > 0 && under > depth[cell - 1]) depth[cell - 1] = under;
    if (col < cols - 1 && under > depth[cell + 1]) depth[cell + 1] = under;
    if (row > 0 && under > depth[cell - cols]) depth[cell - cols] = under;
    if (row < rows - 1 && under > depth[cell + cols]) depth[cell + cols] = under;
  }

  // Average everything close to the front of a cell, so that turning does not shimmer.
  for (let n = 0, k = 0; n < count; n++, k += 3) {
    const cell = cellOf[n];
    if (cell < 0 || depthOf[n] < depth[cell] - 0.13) continue;
    const nx = normal[k];
    const ny = normal[k + 1];
    const nz = normal[k + 2];
    const lx = a * nx + b * ny + c * nz;
    const ly = d * nx + e * ny + f * nz;
    const lz = g * nx + h * ny + i * nz;
    const lit = Math.max(0, lx * LIGHT[0] + ly * LIGHT[1] + lz * LIGHT[2]);
    const rim = Math.max(0, 0.45 - Math.abs(lz));
    const square = lit * lit;
    light[cell] += Math.min(1, tone[n] * (0.42 + 0.72 * lit) + 0.12 * square * square * square * lit - rim * 0.3);
    hits[cell] += 1;
    grid.nx[cell] += lx;
    grid.ny[cell] += ly;
    grid.nz[cell] += lz;
    grid.ink[cell] += 1 - tone[n] + (1 - lit) * 0.16;
    if (accent[n]) grid.accent[cell] += 1;
  }
}

/**
 * Give a cell that the points missed the average of the cells around it: one
 * with three filled neighbours, or filled ones on two opposite sides, which is
 * how a line of missed cells looks.
 */
export function fillGaps(grid: Grid): void {
  const { cols, rows, depth, light, hits, accent } = grid;
  const filled: [number, number, number, number][] = [];
  for (let row = 1; row < rows - 1; row++) {
    for (let col = 1; col < cols - 1; col++) {
      const cell = row * cols + col;
      if (hits[cell]) continue;
      const west = hits[cell - 1];
      const east = hits[cell + 1];
      const north = hits[cell - cols];
      const south = hits[cell + cols];
      const count = +(west > 0) + +(east > 0) + +(north > 0) + +(south > 0);
      if (count < 3 && !(west && east) && !(north && south)) continue;
      let sum = 0;
      let z = 0;
      let marked = 0;
      let x = 0;
      let y = 0;
      let out = 0;
      let dark = 0;
      for (let side = 0; side < 4; side++) {
        const other = cell + (side < 2 ? 2 * side - 1 : (2 * side - 5) * cols);
        const n = hits[other];
        if (!n) continue;
        x += grid.nx[other] / n;
        y += grid.ny[other] / n;
        out += grid.nz[other] / n;
        dark += grid.ink[other] / n;
        sum += light[other] / n;
        z += depth[other];
        marked += accent[other] / n;
      }
      // Safe to set at once: a cell is only read by others once it has hits.
      grid.nx[cell] = x / count;
      grid.ny[cell] = y / count;
      grid.nz[cell] = out / count;
      grid.ink[cell] = dark / count;
      filled.push([cell, sum / count, z / count, marked / count]);
    }
  }
  for (const [cell, value, z, marked] of filled) {
    light[cell] = value;
    hits[cell] = 1;
    depth[cell] = z;
    accent[cell] = marked > 0.5 ? 1 : 0;
  }
}

/**
 * `soft` blends a cell with its neighbours first, which quiets the speckle of
 * single points. `reach` is how far around a cell its surroundings go, `darker`
 * and `lighter` how hard it is pushed away from them, and `stretch` how the
 * whole range is widened about `middle`.
 */
const RELIEF = { soft: 0.5, reach: 5, darker: 0.8, lighter: 0.55, stretch: 1.28, middle: 0.48 };

/**
 * Bring out features: move each cell away from the mean of its surroundings,
 * then widen the range about the middle tone. Without this a face of even tone
 * reads as one mass of characters.
 */
export function relieve(grid: Grid): void {
  const { cols, rows, light, hits, sums, counts } = grid;
  const wide = cols + 1;
  for (let row = 0; row < rows; row++) {
    let sum = 0;
    let count = 0;
    for (let col = 0; col < cols; col++) {
      const cell = row * cols + col;
      if (hits[cell]) {
        sum += light[cell] / hits[cell];
        count += 1;
      }
      const at = (row + 1) * wide + col + 1;
      sums[at] = sums[at - wide] + sum;
      counts[at] = counts[at - wide] + count;
    }
  }
  /** The mean of the filled cells within `reach` of one. */
  const around = (row: number, col: number, reach: number) => {
    const top = Math.max(0, row - reach) * wide;
    const bottom = (Math.min(rows - 1, row + reach) + 1) * wide;
    const left = Math.max(0, col - reach);
    const right = Math.min(cols - 1, col + reach) + 1;
    const total = sums[bottom + right] - sums[top + right] - sums[bottom + left] + sums[top + left];
    return total / (counts[bottom + right] - counts[top + right] - counts[bottom + left] + counts[top + left]);
  };
  const { soft, reach, darker, lighter, stretch, middle } = RELIEF;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell = row * cols + col;
      if (!hits[cell]) continue;
      const value = (light[cell] / hits[cell]) * (1 - soft) + around(row, col, 1) * soft;
      const apart = value - around(row, col, reach);
      const raised = middle + (value + apart * (apart < 0 ? darker : lighter) - middle) * stretch;
      light[cell] = Math.max(0, Math.min(1, raised)) * hits[cell];
    }
  }
}

const RAMP = " .'`:-~=+*cxoX%#&@";

export interface Rows {
  plain: string[];
  accent: string[];
}

/**
 * Read the grid as text. On paper a dark surface needs a dense character; on a
 * dark ground the light surface does. `dark` says which.
 */
export function toRows(grid: Grid, dark: boolean, upTo = grid.rows): Rows {
  const { cols, rows, depth, light, hits, accent } = grid;
  const plain: string[] = [];
  const marked: string[] = [];
  const last = RAMP.length - 1;
  const at = (col: number, row: number) =>
    col < 0 || row < 0 || col >= cols || row >= rows ? -Infinity : depth[row * cols + col];

  for (let row = 0; row < Math.min(rows, upTo); row++) {
    let line = '';
    let mark = '';
    for (let col = 0; col < cols; col++) {
      const cell = row * cols + col;
      if (!hits[cell]) {
        line += ' ';
        mark += ' ';
        continue;
      }
      const value = Math.max(0, Math.min(1, light[cell] / hits[cell]));
      // On paper even the brightest surface keeps some ink, so that it reads as a surface.
      const curved = dark
        ? Math.max(0, Math.min(1, (value - 0.08) / 0.92))
        : 0.2 + 0.8 * Math.max(0, Math.min(1, (0.94 - value) / 0.78));
      let glyph = RAMP[1 + Math.round(curved * (last - 1))];

      // Draw the outline where the surface ends or drops away.
      if (curved < 0.42) {
        const z = depth[cell];
        const drop = (other: number) => z - other > 0.34;
        const left = drop(at(col - 1, row));
        const right = drop(at(col + 1, row));
        const up = drop(at(col, row - 1));
        const down = drop(at(col, row + 1));
        if ((left && up) || (right && down)) glyph = '/';
        else if ((right && up) || (left && down)) glyph = '\\';
        else if (left || right) glyph = '|';
        else if (up) glyph = '-';
        else if (down) glyph = '_';
      }

      if (accent[cell] * 2 > hits[cell]) {
        line += ' ';
        mark += glyph;
      } else {
        line += glyph;
        mark += ' ';
      }
    }
    plain.push(line);
    marked.push(mark);
  }
  return { plain, accent: marked };
}

/**
 * How a face is typed, on paper and on a dark ground. The characters run from
 * blank to solid in even steps, so that a change of tone reads as a change of
 * tone and not as noise, and the strength of the ink follows it as well.
 * `high` is the tone printed lightest, `floor` the faintest character any part
 * of the head is given: dark hair on a dark ground would otherwise be nothing.
 */
const FACE_RAMP = ' .:-=+*#%@';
const PORTRAIT = {
  low: 0.03,
  steps: 3,
  day: { high: 0.68, gamma: 1.25, floor: 0, faint: 0.45, curve: 1.4 },
  night: { high: 0.75, gamma: 1.2, floor: 0.22, faint: 0.42, curve: 1.2 },
};

/** The characters that are printed at one strength of ink. */
export interface Layer {
  strength: number;
  lines: string[];
}

export interface Portrait {
  layers: Layer[];
  /** How much ink each cell takes, from none to 255, for what is laid under the characters. */
  tones: Uint8ClampedArray;
}

/** Read the grid as a face: one layer of text for each strength of ink. */
export function toPortrait(grid: Grid, dark: boolean, upTo = grid.rows): Portrait {
  const { cols, rows, light, hits } = grid;
  const { low, steps } = PORTRAIT;
  const { high, gamma, floor, faint, curve } = dark ? PORTRAIT.night : PORTRAIT.day;
  const last = FACE_RAMP.length - 1;
  const layers: Layer[] = Array.from({ length: steps }, (_, step) => ({ strength: faint + ((1 - faint) * step) / (steps - 1), lines: [] }));
  const tones = new Uint8ClampedArray(cols * rows);
  for (let row = 0; row < Math.min(rows, upTo); row++) {
    const lines = new Array<string>(steps).fill('');
    for (let col = 0; col < cols; col++) {
      const cell = row * cols + col;
      if (!hits[cell]) continue;
      const tone = Math.max(0, Math.min(1, (light[cell] / hits[cell] - low) / (high - low)));
      // Paper takes ink where a thing is dark; a dark ground takes it where a thing is light.
      const dense = dark ? tone : 1 - tone;
      const weight = dense ** curve;
      tones[cell] = weight * 255;
      const on = Math.round(weight * (steps - 1));
      lines[on] = lines[on].padEnd(col) + FACE_RAMP[Math.round((floor + (1 - floor) * dense ** gamma) * last)];
    }
    lines.forEach((line, step) => layers[step].lines.push(line));
  }
  return { layers, tones };
}

const FACE = ' .:-+*#@';

/**
 * Read the grid as a line drawing: edges are drawn with strokes that follow
 * them, faces stay light, and only dark material is filled. It reads the same
 * on paper and on carbon.
 */
export function toDrawing(grid: Grid, upTo = grid.rows): Rows {
  const { cols, rows, depth, hits, accent, nx, ny, nz, ink } = grid;
  const plain: string[] = [];
  const marked: string[] = [];
  const solid = (col: number, row: number, z: number) =>
    col >= 0 && row >= 0 && col < cols && row < rows && hits[row * cols + col] > 0 && z - depth[row * cols + col] < 0.3;
  /** Whether the surface in the neighbouring cell turns sharply away. */
  const creased = (cell: number, other: number) => {
    const a = Math.hypot(nx[cell], ny[cell], nz[cell]) || 1;
    const b = Math.hypot(nx[other], ny[other], nz[other]) || 1;
    return (nx[cell] * nx[other] + ny[cell] * ny[other] + nz[cell] * nz[other]) / (a * b) < 0.55;
  };

  for (let row = 0; row < Math.min(rows, upTo); row++) {
    let line = '';
    let mark = '';
    for (let col = 0; col < cols; col++) {
      const cell = row * cols + col;
      if (!hits[cell]) {
        line += ' ';
        mark += ' ';
        continue;
      }
      const z = depth[cell];
      const dark = Math.max(0, Math.min(1, ink[cell] / hits[cell]));
      const left = !solid(col - 1, row, z);
      const right = !solid(col + 1, row, z);
      const up = !solid(col, row - 1, z);
      const down = !solid(col, row + 1, z);
      let glyph: string;
      if (dark > 0.62) glyph = dark > 0.84 ? '@' : '#';
      else if ((up && left) || (down && right)) glyph = '/';
      else if ((up && right) || (down && left)) glyph = '\\';
      else if (left || right) glyph = '|';
      else if (up) glyph = '-';
      else if (down) glyph = '_';
      else if (col + 1 < cols && hits[cell + 1] && creased(cell, cell + 1)) glyph = '|';
      else if (row + 1 < rows && hits[cell + cols] && creased(cell, cell + cols)) glyph = '_';
      // A light face stays blank, so that the strokes carry the picture.
      else glyph = FACE[Math.round((Math.max(0, dark - 0.14) / 0.48) * 4)];

      if (accent[cell] * 2 > hits[cell]) {
        line += ' ';
        mark += glyph;
      } else {
        line += glyph;
        mark += ' ';
      }
    }
    plain.push(line);
    marked.push(mark);
  }
  return { plain, accent: marked };
}
