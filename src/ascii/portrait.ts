/**
 * The face, put on a canvas. Letter shapes are busy enough to hide the tones
 * they stand for, so a soft wash of ink follows the tones underneath and the
 * characters are typed over it, the darkest of them in bold.
 */
import { toPortrait, type Grid } from './raster.ts';

export interface FaceStyle {
  cellWidth: number;
  cellHeight: number;
  /** Light ink on a dark ground. */
  dark: boolean;
  ink: string;
  /** The characters' font, in its ordinary weight. */
  font: string;
}

/** How much ink the wash lays where the face takes the most. */
const WASH = 0.4;

/** One pixel for each cell, stretched smoothly over the grid. */
let wash: HTMLCanvasElement | null = null;

function layWash(context: CanvasRenderingContext2D, grid: Grid, tones: Uint8ClampedArray, { cellWidth, cellHeight, ink }: FaceStyle): void {
  const { cols, rows } = grid;
  wash ??= document.createElement('canvas');
  if (wash.width !== cols || wash.height !== rows) {
    wash.width = cols;
    wash.height = rows;
  }
  const under = wash.getContext('2d')!;
  const pixels = under.createImageData(cols, rows);
  for (let cell = 0; cell < tones.length; cell++) pixels.data[cell * 4 + 3] = tones[cell] * WASH;
  under.putImageData(pixels, 0, 0);
  // The pixels say only how much ink there is; it takes its colour here.
  under.globalCompositeOperation = 'source-in';
  under.fillStyle = ink;
  under.fillRect(0, 0, cols, rows);
  context.drawImage(wash, 0, 0, cols * cellWidth, rows * cellHeight);
}

export function paintPortrait(context: CanvasRenderingContext2D, grid: Grid, style: FaceStyle, upTo = grid.rows): void {
  const { cellHeight, dark, ink, font } = style;
  const { layers, tones } = toPortrait(grid, dark, upTo);

  layWash(context, grid, tones, style);

  const bold = font.replace(/^500/, '600');
  context.fillStyle = ink;
  layers.forEach(({ strength, lines }, step) => {
    context.font = step === layers.length - 1 ? bold : font;
    context.globalAlpha = strength;
    lines.forEach((line, row) => line && context.fillText(line, 0, row * cellHeight));
  });
  context.globalAlpha = 1;
}
