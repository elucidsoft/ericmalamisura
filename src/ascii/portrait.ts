/**
 * The face, put on a canvas. Letter shapes are busy enough to hide the tones
 * they stand for, so a soft wash of ink follows the tones underneath; the
 * characters are typed over it, and the glasses are traced in the ribbon colour.
 */
import { toPortrait, type Camera, type Grid } from './raster.ts';
import { typeRims } from './rims.ts';

export interface FaceStyle {
  cellWidth: number;
  cellHeight: number;
  /** Light ink on a dark ground. */
  dark: boolean;
  ink: string;
  ribbon: string;
  /** The characters' font, in its ordinary weight. */
  font: string;
  /** What lies behind, where a canvas cannot simply be cleared. */
  backing?: string;
}

/** How much ink the wash lays where the face takes the most. */
const WASH = { day: 0.5, night: 0.52 };

/** One pixel for each cell, stretched smoothly over the grid. */
let wash: HTMLCanvasElement | null = null;

function layWash(context: CanvasRenderingContext2D, grid: Grid, tones: Uint8ClampedArray, { cellWidth, cellHeight, dark, ink }: FaceStyle): void {
  const { cols, rows } = grid;
  wash ??= document.createElement('canvas');
  if (wash.width !== cols || wash.height !== rows) {
    wash.width = cols;
    wash.height = rows;
  }
  const under = wash.getContext('2d')!;
  const pixels = under.createImageData(cols, rows);
  const most = dark ? WASH.night : WASH.day;
  for (let cell = 0; cell < tones.length; cell++) pixels.data[cell * 4 + 3] = tones[cell] * most;
  under.putImageData(pixels, 0, 0);
  // The pixels say only how much ink there is; it takes its colour here.
  under.globalCompositeOperation = 'source-in';
  under.fillStyle = ink;
  under.fillRect(0, 0, cols, rows);
  context.drawImage(wash, 0, 0, cols * cellWidth, rows * cellHeight);
}

export function paintPortrait(context: CanvasRenderingContext2D, grid: Grid, camera: Camera, style: FaceStyle, upTo = grid.rows): void {
  const { cellWidth, cellHeight, dark, ink, ribbon, font, backing } = style;
  const { layers, tones } = toPortrait(grid, dark, upTo);

  layWash(context, grid, tones, style);

  context.font = font;
  context.fillStyle = ink;
  for (const { strength, lines } of layers) {
    context.globalAlpha = strength;
    lines.forEach((line, row) => line && context.fillText(line, 0, row * cellHeight));
  }
  context.globalAlpha = 1;

  context.font = font.replace(/^500/, '700');
  typeRims(grid, camera, upTo).forEach((line, row) => {
    for (let col = 0; col < line.length; col++) {
      if (line[col] === ' ') continue;
      const cell = [col * cellWidth, row * cellHeight, cellWidth, cellHeight] as const;
      if (backing) {
        context.fillStyle = backing;
        context.fillRect(...cell);
      } else context.clearRect(...cell);
    }
    context.fillStyle = ribbon;
    context.fillText(line, 0, row * cellHeight);
  });
}
