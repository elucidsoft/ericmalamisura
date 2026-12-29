/** A cloud of points typed large on the show's canvas. */
import type { Cloud } from '../ascii/cloud';
import { HEAD_VIEW } from '../ascii/headview';
import { paintPortrait } from '../ascii/portrait';
import { clearGrid, createGrid, draw, fillGaps, project, relieve, toDrawing, type Camera, type Grid } from '../ascii/raster';
import { MONO, type Palette, type Stage } from './stage';

export class Figure {
  x = 0;
  y = 0;
  height = 100;
  yaw = 0;
  pitch = 0;
  private grid: Grid | null = null;
  /** The characters as last typed, and the pose they show. */
  private picture: HTMLCanvasElement | null = null;
  private shown = '';
  private typedAt = 0;

  constructor(
    private cloud: Cloud,
    /** How many model units make up the height. */
    private units: number,
    /** A face has its features deepened and its ink shaded; a drawing is strokes. */
    private look: 'portrait' | 'drawing',
  ) {}

  private layout() {
    // A face keeps the page's own character sizes; a drawing may be coarser.
    const largest = this.look === 'portrait' ? HEAD_VIEW.wide : 11;
    const cell = Math.max(HEAD_VIEW.narrow, Math.min(largest, this.height / 70));
    const wide = cell * 0.6;
    const tall = cell * 1.02;
    const cols = Math.ceil((this.height * 1.15) / wide);
    const rows = Math.ceil((this.height * 1.15) / tall);
    const unit = this.height / this.units;
    const camera: Camera = {
      yaw: this.yaw,
      pitch: this.pitch,
      roll: 0,
      x: cols / 2,
      y: rows / 2,
      scaleX: unit / wide,
      scaleY: unit / tall,
      distance: 9,
    };
    return { cell, wide, tall, cols, rows, camera, left: this.x - (cols * wide) / 2, top: this.y - (rows * tall) / 2 };
  }

  /** Where a point of the model is on screen. */
  at(px: number, py: number, pz: number): { x: number; y: number } {
    const { camera, wide, tall, left, top } = this.layout();
    const cell = project(camera, px, py, pz);
    return { x: left + cell.x * wide, y: top + cell.y * tall };
  }

  draw(stage: Stage, colours: Palette, dark: boolean): void {
    const layout = this.layout();
    const { cols, rows, wide, tall, left, top } = layout;
    // Typing thousands of characters is the dear part: only for a new pose, and
    // never more often than the eye needs.
    const size = `${cols}x${rows}@${stage.ratio} ${colours.ink} ${dark}`;
    const pose = `${size} ${this.yaw.toFixed(2)} ${this.pitch.toFixed(2)}`;
    const now = performance.now();
    if (pose !== this.shown && (now - this.typedAt > 30 || !this.shown.startsWith(size))) {
      this.type(layout, stage.ratio, colours, dark);
      this.shown = pose;
      this.typedAt = now;
    }
    stage.context.drawImage(this.picture!, left, top, cols * wide, rows * tall);
  }

  private type({ cell, wide, tall, cols, rows, camera }: ReturnType<Figure['layout']>, ratio: number, colours: Palette, dark: boolean): void {
    if (!this.grid || this.grid.cols !== cols || this.grid.rows !== rows) this.grid = createGrid(cols, rows);
    clearGrid(this.grid);
    draw(this.grid, this.cloud, camera);
    fillGaps(this.grid);
    const face = this.look === 'portrait';
    if (face) relieve(this.grid);
    const picture = (this.picture ??= document.createElement('canvas'));
    picture.width = Math.ceil(cols * wide * ratio);
    picture.height = Math.ceil(rows * tall * ratio);
    const context = picture.getContext('2d')!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.font = `${face ? 500 : 700} ${cell}px ${MONO}`;
    context.textAlign = 'left';
    context.textBaseline = 'top';
    // A backing behind the figure, so that the scene does not show through it.
    const drawing = face ? null : toDrawing(this.grid);
    context.fillStyle = colours.paper;
    for (let row = 0; row < rows; row++) {
      const hits = this.grid.hits.subarray(row * cols, (row + 1) * cols);
      const from = hits.findIndex((n) => n > 0);
      if (from >= 0) context.fillRect(from * wide, row * tall, (hits.findLastIndex((n) => n > 0) + 1 - from) * wide, tall + 1);
    }
    if (!drawing) {
      const style = { cellWidth: wide, cellHeight: tall, dark, ink: colours.ink, ribbon: colours.ribbon, font: context.font, backing: colours.paper };
      paintPortrait(context, this.grid, camera, style);
      return;
    }
    for (const [lines, colour] of [[drawing.plain, colours.ink], [drawing.accent, colours.ribbon]] as const) {
      context.fillStyle = colour;
      lines.forEach((line, row) => line.trim() && context.fillText(line, 0, row * tall, cols * wide));
    }
  }
}
