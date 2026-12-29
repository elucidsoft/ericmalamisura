/**
 * The face, put on a canvas. Letter shapes are busy enough to hide the tones
 * they stand for, so a soft wash of ink follows the tones underneath and the
 * characters are typed over it, the darkest of them in bold.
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
const WASH = 0.4;
/** How strongly the rims are traced: enough to be seen, not so much that they hide the eyes. */
const RIM = 0.8;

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

export function paintPortrait(context: CanvasRenderingContext2D, grid: Grid, camera: Camera, style: FaceStyle, upTo = grid.rows): void {
  const { cellWidth, cellHeight, dark, ink, ribbon, font, backing } = style;
  const { layers, tones } = toPortrait(grid, dark, upTo);

  layWash(context, grid, tones, style);

  const bold = font.replace(/^500/, '700');
  context.fillStyle = ink;
  layers.forEach(({ strength, lines }, step) => {
    context.font = step === layers.length - 1 ? bold : font;
    context.globalAlpha = strength;
    lines.forEach((line, row) => line && context.fillText(line, 0, row * cellHeight));
  });
  context.globalAlpha = 1;

  // By day the scan's own dark frames draw the glasses. A dark ground swallows them, so they are traced there.
  if (!dark) return;
  context.font = font;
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
    context.globalAlpha = RIM;
    context.fillText(line, 0, row * cellHeight);
    context.globalAlpha = 1;
  });
}
