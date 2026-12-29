/** The world after the page has gone: a night sky and an endless sheet of paper. */
import { seeded } from '../ascii/models';
import type { Show } from './show-types';
import { MONO } from './stage';

const random = seeded(53);
const STARS = Array.from({ length: 110 }, () => ({ x: random(), y: random(), glyph: random() > 0.85 ? '*' : '.' }));

/** `night` runs from 0, the page's own paper, to 1. */
export function backdrop(show: Show, night: number, time: number): void {
  const { context, width, height, carbon } = show.stage;
  if (night <= 0) return;
  context.globalAlpha = Math.min(1, night);
  context.fillStyle = carbon.paper;
  context.fillRect(0, 0, width, height);

  context.font = `500 14px ${MONO}`;
  context.textAlign = 'center';
  context.fillStyle = carbon.pencil;
  for (const star of STARS) {
    context.fillText(star.glyph, ((star.x + time * 0.006) % 1) * width, star.y * height * 0.62);
  }

  // Green-bar paper running toward the viewer from the horizon.
  const horizon = height * 0.66;
  const depth = height - horizon;
  context.fillStyle = carbon.card;
  for (let i = 0; i < 12; i++) {
    const near = ((i + time * 0.9) % 12) / 12;
    const from = horizon + depth * near ** 2.2;
    const to = horizon + depth * Math.min(1, near + 1 / 24) ** 2.2;
    context.fillRect(0, from, width, to - from);
  }
  context.strokeStyle = carbon.pencil;
  context.lineWidth = 1.5;
  context.setLineDash([7, 7]);
  context.beginPath();
  context.moveTo(0, horizon);
  context.lineTo(width, horizon);
  for (let i = -6; i <= 6; i++) {
    context.moveTo(width / 2 + i * width * 0.035, horizon);
    context.lineTo(width / 2 + i * width * 0.26, height);
  }
  context.stroke();
  context.setLineDash([]);
  context.globalAlpha = 1;
}

/** Where the two of them stand, for a window of this shape. */
export function place(show: Show): void {
  const { width, height } = show.stage;
  const wide = width > height * 1.05;
  const { mech, head } = show;
  if (wide) {
    mech.x = width * 0.31;
    mech.y = height * 0.5;
    mech.scale = Math.min(height * 0.23, width * 0.17);
    head.x = width * 0.76;
    head.height = Math.min(height * 0.86, width * 0.55);
    head.y = height - head.height * 0.5 - 8;
  } else {
    mech.x = width * 0.5;
    mech.y = height * 0.29;
    mech.scale = Math.min(height * 0.11, width * 0.27);
    head.x = width * 0.5;
    head.height = Math.min(height * 0.5, width * 1.1);
    // Clear of the caption that lies across the foot of a narrow screen.
    head.y = height - head.height * 0.5 - 60;
  }
}
