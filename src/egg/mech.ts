/** The robot grown huge, with a letter of the page at every one of its points. */
import { robot, seeded } from '../ascii/models';
import { rotation } from '../ascii/raster';
import type { Letter } from './letters';
import { MONO, type Stage } from './stage';

export interface Spot {
  x: number;
  y: number;
  depth: number;
  front: boolean;
  /** Turned to the viewer rather than seen edge on. */
  square: boolean;
  accent: boolean;
}

/** Points of the robot, spread evenly and in random order. */
function skin(spacing: number) {
  const cloud = robot();
  const random = seeded(41);
  const order = Array.from({ length: cloud.count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const taken = new Set<string>();
  const chosen = order.filter((i) => {
    const key = [0, 1, 2].map((axis) => Math.round(cloud.position[i * 3 + axis] / spacing)).join();
    if (taken.has(key)) return false;
    taken.add(key);
    return true;
  });
  return chosen.map((i) => ({
    x: cloud.position[i * 3],
    y: cloud.position[i * 3 + 1],
    z: cloud.position[i * 3 + 2],
    nx: cloud.normal[i * 3],
    ny: cloud.normal[i * 3 + 1],
    nz: cloud.normal[i * 3 + 2],
    accent: cloud.accent[i] === 1,
    dark: cloud.tone[i] < 0.2 && cloud.accent[i] !== 1,
  }));
}

export class Mech {
  /** Where its middle is, and how many pixels one model unit covers. */
  x = 0;
  y = 0;
  scale = 100;
  time = 0;
  /** Seconds of trembling left after a hit. */
  shake = 0;
  /** How far it is tipped over to one side, in radians. */
  lean = 0;
  private points = skin(0.085);
  private matrix = rotation(0, 0, 0);
  /** The letters it is made of; a place is empty once its letter is knocked off. */
  body: (Letter | null)[] = [];

  get size(): number {
    return this.points.length;
  }

  adopt(letters: Letter[]): void {
    this.body = this.points.map((_, i) => letters[i] ?? null);
    for (const letter of this.body) if (letter) letter.state = 'held';
  }

  move(dt: number): void {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt);
    this.matrix = rotation(Math.sin(this.time * 0.7) * 0.45, 0.06, Math.sin(this.time * 1.6) * 0.04 + this.lean);
  }

  /** True when the robot is just putting a foot down. */
  stomped(dt: number): boolean {
    return Math.floor((this.time * 3) / Math.PI) !== Math.floor(((this.time - dt) * 3) / Math.PI);
  }

  spot(i: number): Spot {
    const p = this.points[i];
    const [a, b, c, d, e, f, g, h, k] = this.matrix;
    const arm = Math.abs(p.x) > 0.78 && p.y < 0.55 ? Math.sign(p.x) : 0;
    const px = p.x;
    const py = p.y + Math.abs(Math.sin(this.time * 3)) * 0.09 + arm * Math.sin(this.time * 3) * 0.16;
    const pz = p.z + arm * Math.cos(this.time * 3) * 0.3;
    const z = g * px + h * py + k * pz;
    const near = 9 / (9 - z);
    const facing = g * p.nx + h * p.ny + k * p.nz;
    const tremble = this.shake ? (Math.sin(i * 12.9 + this.time * 90) * this.shake * 14) : 0;
    return {
      x: this.x + (a * px + b * py + c * pz) * near * this.scale + tremble,
      y: this.y - (d * px + e * py + f * pz) * near * this.scale,
      depth: z,
      front: facing > -0.1 && !p.dark,
      square: facing > 0.55,
      accent: p.accent,
    };
  }

  /** Whether a shot at x, y strikes it. */
  covers(x: number, y: number): boolean {
    return ((x - this.x) / (1.35 * this.scale)) ** 2 + ((y - this.y) / (1.75 * this.scale)) ** 2 < 1;
  }

  /** Take off up to `count` letters, the nearest to x, y first. */
  knockOff(x: number, y: number, count: number): Letter[] {
    return this.body
      .map((letter, i) => ({ letter, i, away: letter ? Math.hypot(letter.x - x, letter.y - y) : Infinity }))
      .filter((entry) => entry.letter)
      .sort((a, b) => a.away - b.away)
      .slice(0, count)
      .map(({ letter, i }) => {
        this.body[i] = null;
        letter!.state = 'loose';
        return letter!;
      });
  }

  /** Move each letter to its point, and draw them: the far side first and dim. */
  draw(stage: Stage, place = true, ready: (i: number) => boolean = () => true): void {
    const size = Math.round(Math.max(8, Math.min(22, this.scale * 0.095)));
    const font = `700 ${size}px ${MONO}`;
    const { ink, pencil, ribbon } = stage.carbon;
    for (const front of [false, true]) {
      stage.context.globalAlpha = front ? 1 : 0.45;
      for (let i = 0; i < this.body.length; i++) {
        const letter = this.body[i];
        if (!letter || !ready(i)) continue;
        const spot = this.spot(i);
        if (spot.front !== front) continue;
        if (place) {
          letter.x = spot.x;
          letter.y = spot.y;
          letter.angle = 0;
        }
        const colour = spot.accent ? ribbon : front && spot.square ? ink : pencil;
        stage.stamp(stage.sprite(letter.glyph, font, size, colour), letter.x, letter.y, letter.angle);
      }
    }
    stage.context.globalAlpha = 1;
    stage.flat();
  }
}
