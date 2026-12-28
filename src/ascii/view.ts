/**
 * A canvas showing one cloud as characters. It turns by itself, follows a drag
 * or the arrow keys, and draws only while it is on screen.
 */
import type { Cloud } from './cloud';
import { onFrame } from './clock';
import { clearGrid, createGrid, draw, fillGaps, toRows, type Grid } from './raster';

export interface ViewOptions {
  /** Font size of one character in CSS pixels. */
  cell: number;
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
}

const FRAME = 1000 / 30;

/** How far the cloud reaches from its turning axis, and how far up or down. */
function reach({ count, position }: Cloud) {
  let across = 0;
  let up = 0;
  for (let k = 0; k < count * 3; k += 3) {
    across = Math.max(across, Math.hypot(position[k], position[k + 2]));
    up = Math.max(up, Math.abs(position[k + 1]));
  }
  return { across, up };
}
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  let printed = options.print && !still() ? 0 : Infinity;
  let colour = '';
  let accent = '';
  let dark = false;
  let font = '';
  const bounds = options.height ? null : reach(cloud);

  const readTheme = () => {
    const style = getComputedStyle(canvas);
    colour = style.color;
    accent = style.getPropertyValue('--ribbon').trim() || colour;
    dark = document.documentElement.dataset.theme === 'night';
    dirty = true;
  };

  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    font = `500 ${options.cell}px "IBM Plex Mono", ui-monospace, monospace`;
    context.font = font;
    context.textRendering = 'geometricPrecision';
    cellWidth = context.measureText('MMMMMMMMMM').width / 10;
    cellHeight = options.cell * 1.02;
    grid = createGrid(Math.ceil(width / cellWidth), Math.ceil(height / cellHeight));
    dirty = true;
  };

  const paint = () => {
    if (!grid) return;
    const tall = canvas.height / ratio;
    // Fitted objects keep a little room for perspective, and for the tilt they are seen at.
    const tilt = Math.abs(options.pitch ?? 0);
    const unit = bounds
      ? Math.min(
          tall / (2.12 * (bounds.up * Math.cos(tilt) + bounds.across * Math.sin(tilt))),
          canvas.width / ratio / (2.25 * bounds.across),
        )
      : tall / options.height!;
    clearGrid(grid);
    draw(grid, cloud, {
      yaw,
      pitch,
      roll: 0,
      x: grid.cols / 2,
      y: grid.rows / 2,
      scaleX: unit / cellWidth,
      scaleY: unit / cellHeight,
      distance: 9,
    });
    fillGaps(grid);
    const rows = toRows(grid, dark, Math.floor(printed));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.font = font;
    context.textRendering = 'geometricPrecision';
    context.textBaseline = 'top';
    context.fillStyle = colour;
    rows.plain.forEach((line, i) => context.fillText(line, 0, i * cellHeight));
    context.fillStyle = accent;
    rows.accent.forEach((line, i) => {
      if (line.trim()) context.fillText(line, 0, i * cellHeight);
    });
    if (printed < grid.rows) {
      // The print head.
      context.fillRect(0, Math.floor(printed) * cellHeight, canvas.width / ratio, 2);
    }
    canvas.dataset.pose = yaw.toFixed(2);
  };

  const tick = (now: number, elapsed: number) => {
    if (!visible || document.hidden || document.documentElement.dataset.show) return;
    if (printed !== Infinity) {
      printed += elapsed * 70;
      dirty = true;
      if (grid && printed >= grid.rows) printed = Infinity;
    } else if (!dragging && !held && !still()) {
      const pace = options.linger ? 0.45 + 1.25 * (1 - Math.cos(yaw)) : 1;
      yaw += ((options.spin ?? 0) * pace + spin) * elapsed;
      spin *= Math.pow(0.12, elapsed);
      if (options.spin || Math.abs(spin) > 0.01) dirty = true;
    }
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
    yaw += dx * 0.012;
    pitch = Math.max(-0.6, Math.min(0.6, pitch + (event.clientY - lastY) * 0.006));
    spin = (dx * 0.012) / Math.max(0.016, (event.timeStamp - lastT) / 1000);
    lastX = event.clientX;
    lastY = event.clientY;
    lastT = event.timeStamp;
    dirty = true;
  });
  const release = () => {
    dragging = false;
    spin = Math.max(-6, Math.min(6, spin));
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
    yaw += step[0];
    pitch = Math.max(-0.6, Math.min(0.6, pitch + step[1]));
    dirty = true;
  });
  canvas.addEventListener('blur', () => {
    held = false;
  });

  // Hold a given pose: used by the screenshot tool to look at every side.
  canvas.addEventListener('ascii:pose', (event) => {
    const pose = (event as CustomEvent<{ yaw: number; pitch?: number }>).detail;
    held = true;
    printed = Infinity;
    yaw = pose.yaw;
    pitch = pose.pitch ?? 0;
    dirty = true;
  });

  new ResizeObserver(resize).observe(canvas);
  new MutationObserver(readTheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    dirty = true;
  }).observe(canvas);

  readTheme();
  resize();
  document.fonts.load(`500 ${options.cell}px "IBM Plex Mono"`).then(resize, resize);
  onFrame(tick);
}
