/**
 * A canvas showing one cloud as characters. It turns by itself, follows a drag
 * or the arrow keys, and draws only while it is on screen.
 */
import type { Cloud } from './cloud';
import { onFrame } from './clock';
import { motionOff } from './motion';
import { paintPortrait } from './portrait';
import { clearGrid, createGrid, draw, fillGaps, reach, relieve, toDrawing, toRows, type Grid } from './raster';

export interface ViewOptions {
  /** Font size of one character in CSS pixels, or the rule for it by the canvas's height. */
  cell: number | ((height: number) => number);
  /** How many model units fill the height of the canvas; left out, the object is fitted. */
  height?: number;
  /** Turn speed in radians a second. */
  spin?: number;
  yaw?: number;
  pitch?: number;
  /** Print the first picture line by line. */
  print?: boolean;
  /** Spend less time near the front, where a face is. */
  linger?: boolean;
  /** A face: its features are deepened and its ink is shaded. */
  portrait?: boolean;
  /** Draw edges as strokes instead of shading every surface. */
  lines?: boolean;
  /** Sway this far either side of the first pose instead of turning right round. */
  rock?: number;
}

const FRAME = 1000 / 30;
const EYE = 9;
/** The least turn, in radians, that moves the picture by about a cell: less is not worth a repaint. */
const TURN = 0.012;
/** Room left round a fitted object, as a share of the canvas. */
const ROOM = 0.9;
/** How far a hand can turn a swaying drawing from the pose it reads best in. */
const SWING = 0.8;

export function mountView(canvas: HTMLCanvasElement, cloud: Cloud, options: ViewOptions) {
  const context = canvas.getContext('2d');
  if (!context) return;

  let grid: Grid | null = null;
  let cellWidth = 0;
  let cellHeight = 0;
  let ratio = 1;
  let yaw = options.yaw ?? 0;
  let pitch = options.pitch ?? 0;
  let spin = 0;
  let visible = false;
  let dragging = false;
  let held = false;
  let dirty = true;
  let drawnAt = 0;
  let painted = { yaw: 0, pitch: 0 };
  let stop: (() => void) | null = null;
  let swayed = 0;
  let printed = options.print && !motionOff() ? 0 : Infinity;
  let colour = '';
  let accent = '';
  let dark = false;
  let font = '';
  // A fitted object stays whole at every angle; tilting it further by hand makes it smaller.
  let fittedAt = -1;
  let bounds = { across: 1, up: 1 };
  const fit = () => {
    const tilt = Math.ceil(Math.max(Math.abs(options.pitch ?? 0), Math.abs(pitch)) * 20) / 20;
    if (tilt !== fittedAt) {
      fittedAt = tilt;
      const turns: [number, number] | [] = options.rock ? [(options.yaw ?? 0) - SWING, (options.yaw ?? 0) + SWING] : [];
      const above = reach(cloud, tilt, EYE, ...turns);
      const below = reach(cloud, -tilt, EYE, ...turns);
      bounds = { across: Math.max(above.across, below.across), up: Math.max(above.up, below.up) };
    }
    return bounds;
  };

  const within = (turn: number) => {
    if (!options.rock) return turn;
    const rest = options.yaw ?? 0;
    return Math.max(rest - SWING, Math.min(rest + SWING, turn));
  };

  // Frames are asked for only while there is something to draw or to move.
  const wake = () => {
    dirty = true;
    stop ??= onFrame(tick);
  };
  const rest = () => {
    stop?.();
    stop = null;
  };

  const readTheme = () => {
    const style = getComputedStyle(canvas);
    colour = style.color;
    accent = style.getPropertyValue('--ribbon').trim() || colour;
    dark = document.documentElement.dataset.theme === 'night';
    wake();
  };

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const size = typeof options.cell === 'function' ? options.cell(height) : options.cell;
    font = `${options.lines ? 600 : 500} ${size}px "IBM Plex Mono", ui-monospace, monospace`;
    context.font = font;
    context.textRendering = 'geometricPrecision';
    cellWidth = context.measureText('MMMMMMMMMM').width / 10;
    cellHeight = size * 1.02;
    grid = createGrid(Math.ceil(width / cellWidth), Math.ceil(height / cellHeight));
    wake();
  };

  const paint = () => {
    if (!grid) return;
    const tall = canvas.height / ratio;
    const unit = options.height
      ? tall / options.height
      : Math.min((tall * ROOM) / (2 * fit().up), ((canvas.width / ratio) * ROOM) / (2 * fit().across));
    const camera = {
      yaw,
      pitch,
      roll: 0,
      x: grid.cols / 2,
      y: grid.rows / 2,
      scaleX: unit / cellWidth,
      scaleY: unit / cellHeight,
      distance: EYE,
    };
    clearGrid(grid);
    draw(grid, cloud, camera);
    fillGaps(grid);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = font;
    context.textRendering = 'geometricPrecision';
    context.textBaseline = 'top';
    const type = (lines: string[]) =>
      lines.forEach((line, i) => {
        if (line.trim()) context.fillText(line, 0, i * cellHeight);
      });
    context.fillStyle = colour;
    if (options.portrait) {
      relieve(grid);
      paintPortrait(context, grid, camera, { cellWidth, cellHeight, dark, ink: colour, ribbon: accent, font }, Math.floor(printed));
    } else {
      const rows = options.lines ? toDrawing(grid, Math.floor(printed)) : toRows(grid, dark, Math.floor(printed));
      type(rows.plain);
      context.fillStyle = accent;
      type(rows.accent);
    }
    if (printed < grid.rows) {
      // The print head.
      context.fillStyle = accent;
      context.fillRect(0, Math.floor(printed) * cellHeight, canvas.width / ratio, 2);
    }
    painted = { yaw, pitch };
    canvas.dataset.pose = yaw.toFixed(2);
  };

  const turning = () => !dragging && !held && !motionOff() && Boolean(options.spin || options.rock || Math.abs(spin) > 0.01);

  const tick = (now: number, elapsed: number) => {
    if (!visible || document.documentElement.dataset.show) return rest();
    if (printed !== Infinity) {
      printed += elapsed * 70;
      dirty = true;
      if (grid && printed >= grid.rows) printed = Infinity;
    } else if (turning()) {
      const pace = options.linger ? 0.4 + 2.5 * (1 - Math.cos(yaw)) : 1;
      yaw = within(yaw + ((options.spin ?? 0) * pace + spin) * elapsed);
      spin *= Math.pow(0.12, elapsed);
      if (options.rock && Math.abs(spin) < 0.4) {
        // Ease back to the pose it reads best in, and sway about it.
        swayed += elapsed;
        const sway = (options.yaw ?? 0) + Math.sin(swayed * 0.8) * options.rock;
        const gap = Math.atan2(Math.sin(sway - yaw), Math.cos(sway - yaw));
        yaw += gap * Math.min(1, elapsed * 2.5);
        pitch += ((options.pitch ?? 0) - pitch) * Math.min(1, elapsed * 2.5);
      }
      if (Math.abs(yaw - painted.yaw) >= TURN || Math.abs(pitch - painted.pitch) >= TURN) dirty = true;
    } else if (!dirty) return rest();
    if (!dirty || now - drawnAt < FRAME - 2) return;
    drawnAt = now;
    dirty = false;
    paint();
  };

  let lastX = 0;
  let lastY = 0;
  let lastT = 0;
  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    spin = 0;
    lastX = event.clientX;
    lastY = event.clientY;
    lastT = event.timeStamp;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    yaw = within(yaw + dx * 0.012);
    pitch = Math.max(-0.6, Math.min(0.6, pitch + (event.clientY - lastY) * 0.006));
    spin = (dx * 0.012) / Math.max(0.016, (event.timeStamp - lastT) / 1000);
    lastX = event.clientX;
    lastY = event.clientY;
    lastT = event.timeStamp;
    wake();
  });
  const release = () => {
    dragging = false;
    spin = Math.max(-6, Math.min(6, spin));
    wake();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('keydown', (event) => {
    const turn: Record<string, [number, number]> = {
      ArrowLeft: [-0.25, 0],
      ArrowRight: [0.25, 0],
      ArrowUp: [0, -0.1],
      ArrowDown: [0, 0.1],
    };
    const step = turn[event.key];
    if (!step) return;
    event.preventDefault();
    held = true;
    yaw = within(yaw + step[0]);
    pitch = Math.max(-0.6, Math.min(0.6, pitch + step[1]));
    wake();
  });
  canvas.addEventListener('blur', () => {
    held = false;
    wake();
  });

  // Hold a given pose: used by the screenshot tool to look at every side.
  canvas.addEventListener('ascii:pose', (event) => {
    const pose = (event as CustomEvent<{ yaw: number; pitch?: number }>).detail;
    held = true;
    printed = Infinity;
    yaw = pose.yaw;
    pitch = pose.pitch ?? 0;
    wake();
  });

  new ResizeObserver(resize).observe(canvas);
  new MutationObserver(readTheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  // The pause button and the show coming and going.
  new MutationObserver(wake).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-motion', 'data-show'],
  });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', wake);
  new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    wake();
  }).observe(canvas);

  readTheme();
  resize();
  // A face types its darkest characters in the heavier weight as well.
  const weights = options.portrait ? [500, 600] : [options.lines ? 600 : 500];
  Promise.all(weights.map((weight) => document.fonts.load(`${weight} 9px "IBM Plex Mono"`))).then(resize, resize);
  wake();
}
