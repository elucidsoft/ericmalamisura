/** A cloud of points typed large on the show's canvas. */
import type { Cloud } from '../ascii/cloud';
import { HEAD_VIEW } from '../ascii/headview';
import { typeRims } from '../ascii/rims';
import { clearGrid, createGrid, draw, fillGaps, project, relieve, toDrawing, toPortrait, type Camera, type Grid } from '../ascii/raster';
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
    let layers: { strength: number; colour: string; lines: string[] }[];
    if (this.look === 'portrait') {
      relieve(this.grid);
      layers = toPortrait(this.grid, dark).map((layer) => ({ ...layer, colour: colours.ink }));
    } else {
      const text = toDrawing(this.grid);
      layers = [
        { strength: 1, colour: colours.ink, lines: text.plain },
        { strength: 1, colour: colours.ribbon, lines: text.accent },
      ];
    }
    const picture = (this.picture ??= document.createElement('canvas'));
    picture.width = Math.ceil(cols * wide * ratio);
    picture.height = Math.ceil(rows * tall * ratio);
    const context = picture.getContext('2d')!;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.font = `${this.look === 'drawing' ? 700 : 500} ${cell}px ${MONO}`;
    context.textAlign = 'left';
    context.textBaseline = 'top';
    // A backing behind the figure, so that the scene does not show through it.
    context.fillStyle = colours.paper;
    for (let row = 0; row < rows; row++) {
      const lines = layers.map((layer) => layer.lines[row]);
      const first = lines.map((s) => s.search(/\S/)).filter((n) => n >= 0);
      if (!first.length) continue;
      const from = Math.min(...first);
      const to = Math.max(...lines.map((s) => s.trimEnd().length));
      context.fillRect(from * wide, row * tall, (to - from) * wide, tall + 1);
    }
    for (const { strength, colour, lines } of layers) {
      context.globalAlpha = strength;
      context.fillStyle = colour;
      lines.forEach((line, row) => line.trim() && context.fillText(line, 0, row * tall, cols * wide));
    }
    context.globalAlpha = 1;
    if (this.look === 'portrait') {
      context.font = `700 ${cell}px ${MONO}`;
      typeRims(this.grid, camera).forEach((line, row) => {
        context.fillStyle = colours.paper;
        for (let col = 0; col < line.length; col++) if (line[col] !== ' ') context.fillRect(col * wide, row * tall, wide, tall);
        context.fillStyle = colours.ribbon;
        context.fillText(line, 0, row * tall, cols * wide);
      });
    }
  }
}
