/**
 * The rims of the glasses on the head. Dark rims typed on a dark ground are
 * nothing at all, so there they are traced again where the scan has them, in
 * the ribbon's colour: the face keeps its landmark, and the lasers their source.
 */
import { project, rotation, type Camera, type Grid } from './raster.ts';

type Point = [number, number, number];

/** The middle of each lens. */
export const LENSES: Point[] = [
  [-0.52, 0.05, 1.38],
  [0.47, 0.03, 1.38],
];

/** Each rim, the bridge and the two arms, as lines through the model's own space. */
const RIMS: Point[][] = [
  [[-0.76, 0.31, 1.39], [-0.3, 0.3, 1.43], [-0.2, 0.22, 1.45], [-0.21, -0.08, 1.46], [-0.3, -0.17, 1.46], [-0.74, -0.17, 1.39], [-0.83, -0.09, 1.37], [-0.87, 0.22, 1.35], [-0.76, 0.31, 1.39]],
  [[0.2, 0.3, 1.44], [0.68, 0.3, 1.39], [0.79, 0.21, 1.37], [0.76, -0.09, 1.38], [0.66, -0.17, 1.41], [0.22, -0.16, 1.44], [0.12, -0.07, 1.45], [0.1, 0.21, 1.45], [0.2, 0.3, 1.44]],
  [[-0.2, 0.2, 1.46], [-0.05, 0.24, 1.48], [0.1, 0.2, 1.46]],
  [[-0.87, 0.22, 1.35], [-1.02, 0.22, 1.15], [-1.12, 0.18, 0.5]],
  [[0.79, 0.21, 1.37], [0.96, 0.21, 1.15], [1.06, 0.18, 0.6]],
];

/** How far behind the front of the head a rim may lie and still be seen. */
const SUNK = 0.14;

/**
 * The rims as rows of strokes, one character to a cell of the head's own grid,
 * with a space wherever there is none, no head under it or the head in the way.
 */
export function typeRims({ cols, rows, depth, hits }: Grid, camera: Camera, upTo = rows): string[] {
  const lines = Array.from({ length: Math.min(rows, upTo) }, () => new Array<string>(cols).fill(' '));
  const [, , , , , , g, h, i] = rotation(camera.yaw, camera.pitch, camera.roll);
  // From behind there are no glasses to see.
  for (const rim of i < -0.1 ? [] : RIMS) {
    for (let s = 0; s + 1 < rim.length; s++) {
      const [from, to] = [rim[s], rim[s + 1]];
      const a = project(camera, ...from);
      const b = project(camera, ...to);
      // Which stroke lies nearest to the way this piece runs on the screen.
      const across = (b.x - a.x) * camera.scaleY;
      const down = (b.y - a.y) * camera.scaleX;
      const slope = Math.abs(down) / (Math.abs(across) || 1e-9);
      const glyph = slope < 0.5 ? '=' : slope > 2 ? '|' : across * down > 0 ? '\\' : '/';
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 2));
      for (let n = 0; n <= steps; n++) {
        const at = from.map((value, k) => value + ((to[k] - value) * n) / steps) as Point;
        const cell = project(camera, ...at);
        const col = Math.floor(cell.x);
        const row = Math.floor(cell.y);
        if (col < 0 || row < 0 || col >= cols || row >= lines.length) continue;
        const index = row * cols + col;
        // Only over the head, so that no arm sticks out into the air.
        if (!hits[index] || g * at[0] + h * at[1] + i * at[2] < depth[index] - SUNK) continue;
        lines[row][col] = glyph;
      }
    }
  }
  return lines.map((line) => line.join(''));
}
