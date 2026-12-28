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
  };
}

export function clearGrid(grid: Grid): void {
  grid.depth.fill(-Infinity);
  grid.light.fill(0);
  grid.hits.fill(0);
  grid.accent.fill(0);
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
    light[cell] += Math.min(1, tone[n] * (0.42 + 0.72 * lit) + 0.12 * lit ** 7 - rim * 0.3);
    hits[cell] += 1;
    if (accent[n]) grid.accent[cell] += 1;
  }
}

/** Give a cell that the points missed the average of the cells around it. */
export function fillGaps(grid: Grid): void {
  const { cols, rows, depth, light, hits, accent } = grid;
  const filled: [number, number, number, number][] = [];
  for (let row = 1; row < rows - 1; row++) {
    for (let col = 1; col < cols - 1; col++) {
      const cell = row * cols + col;
      if (hits[cell]) continue;
      let sum = 0;
      let count = 0;
      let z = 0;
      let marked = 0;
      for (const other of [cell - 1, cell + 1, cell - cols, cell + cols]) {
        if (!hits[other]) continue;
        sum += light[other] / hits[other];
        z += depth[other];
        marked += accent[other] / hits[other];
        count += 1;
      }
      if (count >= 3) filled.push([cell, sum / count, z / count, marked / count]);
    }
  }
  for (const [cell, value, z, marked] of filled) {
    light[cell] = value;
    hits[cell] = 1;
    depth[cell] = z;
    accent[cell] = marked > 0.5 ? 1 : 0;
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
