/** What a character view can show: the head, typed from points, or a diagram. */
import type { Cloud } from './cloud';
import { paintPortrait } from './portrait';
import { clearGrid, createGrid, draw, fillGaps, relieve, type Camera, type Grid } from './raster';
import { typeWire, wirePoints, type Wire } from './wire';

/** One picture to be typed: where the camera stands, on what grid, in which inks. */
export interface Frame {
  camera: Camera;
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  /** Light ink on a dark ground. */
  dark: boolean;
  ink: string;
  ribbon: string;
  /** The characters' font, in the first of the subject's weights. */
  font: string;
  /** How many rows are printed so far. */
  upTo: number;
}

export interface Subject {
  /** Its points, for fitting it into the canvas. */
  points: Pick<Cloud, 'count' | 'position'>;
  /** The font weights it types with. */
  weights: number[];
  paint(context: CanvasRenderingContext2D, frame: Frame): void;
}

export function headSubject(cloud: Cloud): Subject {
  let grid: Grid | null = null;
  return {
    points: cloud,
    weights: [500, 600],
    paint(context, frame) {
      if (!grid || grid.cols !== frame.cols || grid.rows !== frame.rows) grid = createGrid(frame.cols, frame.rows);
      clearGrid(grid);
      draw(grid, cloud, frame.camera);
      fillGaps(grid);
      relieve(grid);
      paintPortrait(context, grid, frame.camera, frame, frame.upTo);
    },
  };
}

/** How strongly the far side of a diagram is typed. */
const FAINT = 0.45;

export function wireSubject(wire: Wire): Subject {
  return {
    points: wirePoints(wire),
    weights: [600],
    paint(context, { camera, cols, rows, cellWidth, cellHeight, ink, ribbon, font, upTo }) {
      const inks = typeWire(wire, camera, cols, rows, cellWidth, cellHeight);
      context.font = font;
      for (const [lines, colour, strength] of [[inks.far, ink, FAINT], [inks.near, ink, 1], [inks.accent, ribbon, 1]] as const) {
        context.fillStyle = colour;
        context.globalAlpha = strength;
        for (let row = 0; row < Math.min(lines.length, upTo); row++) {
          if (lines[row]) context.fillText(lines[row], 0, row * cellHeight);
        }
      }
      context.globalAlpha = 1;
    },
  };
}
