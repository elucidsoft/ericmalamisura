/**
 * Diagrams typed as strokes. A drawing is lines and short labels in space; each
 * piece of a line is typed with the stroke that runs its way, one character to a
 * cell, so that it stays crisp from whatever side it is turned to. No DOM here.
 */
import { project, rotation, type Camera } from './raster.ts';

export type Vec = [number, number, number];

export interface Stroke {
  path: Vec[];
  accent?: boolean;
  /** An arrow head on the last point. */
  head?: boolean;
}

export interface Label {
  /** Where its middle stands. It is always typed upright. */
  at: Vec;
  text: string;
  accent?: boolean;
}

export interface Wire {
  strokes: Stroke[];
  labels: Label[];
}

/** The rows of each of the three inks. */
export interface Inks {
  near: string[];
  far: string[];
  accent: string[];
}

/** Lines further back than this, in model units, are typed faintly. */
const FAR = -0.2;

/** Every point of a drawing, for fitting it into its frame. */
export function wirePoints({ strokes, labels }: Wire): { count: number; position: Float32Array } {
  const all = [...strokes.flatMap((stroke) => stroke.path), ...labels.map((label) => label.at)];
  return { count: all.length, position: Float32Array.from(all.flat()) };
}

export function typeWire(wire: Wire, camera: Camera, cols: number, rows: number, cellWidth: number, cellHeight: number): Inks {
  const glyphs = new Array<string>(cols * rows).fill(' ');
  const ink = new Array<keyof Inks>(cols * rows).fill('near');
  const [, , , , , , g, h, i] = rotation(camera.yaw, camera.pitch, camera.roll);
  const depth = (...points: Vec[]) => points.reduce((sum, [x, y, z]) => sum + g * x + h * y + i * z, 0) / points.length;
  const inkOf = (z: number, accent?: boolean): keyof Inks => (accent ? 'accent' : z < FAR ? 'far' : 'near');
  const set = (col: number, row: number, glyph: string, colour: keyof Inks, joins = false) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return;
    const cell = row * cols + col;
    const under = glyphs[cell];
    // Where an upright line meets a level one, they are joined.
    glyphs[cell] = joins && ((under === '-' && glyph === '|') || (under === '|' && glyph === '-') || under === '+') ? '+' : glyph;
    ink[cell] = colour;
  };

  const pieces = wire.strokes.flatMap(({ path, accent, head }) =>
    path.slice(1).map((to, n) => ({ from: path[n], to, accent, head: head && n === path.length - 2, z: depth(path[n], to) })),
  );
  // The furthest first, so that what is near lies on top of it.
  pieces.sort((a, b) => a.z - b.z);
  const heads: [number, number, string, keyof Inks][] = [];
  for (const { from, to, accent, head, z } of pieces) {
    const a = project(camera, ...from);
    const b = project(camera, ...to);
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const [across, down] = [Math.abs(dx) * cellWidth, Math.abs(dy) * cellHeight];
    const glyph = down < across * 0.45 ? '-' : down > across * 2.4 ? '|' : dx * dy > 0 ? '\\' : '/';
    // A slant takes one character to a row: one to a column would double it.
    const slant = glyph === '/' || glyph === '\\';
    const steps = Math.max(1, Math.ceil(slant ? Math.abs(dy) : Math.max(Math.abs(dx), Math.abs(dy))));
    for (let n = 0; n <= steps; n++) set(Math.floor(a.x + (dx * n) / steps), Math.floor(a.y + (dy * n) / steps), glyph, inkOf(z, accent), true);
    if (head) heads.push([Math.floor(b.x), Math.floor(b.y), across >= down ? (dx > 0 ? '>' : '<') : dy > 0 ? 'v' : '^', inkOf(z, accent)]);
  }
  for (const [col, row, glyph, colour] of heads) set(col, row, glyph, colour);

  for (const { at, text, accent } of [...wire.labels].sort((a, b) => depth(a.at) - depth(b.at))) {
    const middle = project(camera, ...at);
    const start = Math.round(middle.x - text.length / 2);
    for (let n = 0; n < text.length; n++) set(start + n, Math.floor(middle.y), text[n], inkOf(depth(at), accent));
  }

  const inks: Inks = { near: [], far: [], accent: [] };
  for (let row = 0; row < rows; row++) {
    for (const name of ['near', 'far', 'accent'] as const) {
      let line = '';
      for (let col = 0; col < cols; col++) {
        const cell = row * cols + col;
        line += ink[cell] === name ? glyphs[cell] : ' ';
      }
      inks[name].push(line.trimEnd());
    }
  }
  return inks;
}
