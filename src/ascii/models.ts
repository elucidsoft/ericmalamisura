/** The small objects drawn beside each project, built from points in code. */
import type { Cloud } from './cloud';

export type Vec = [number, number, number];

/** The same numbers on every visit, so every object is always the same. */
export function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

export class Shape {
  private points: number[] = [];
  private normals: number[] = [];
  private tones: number[] = [];
  private marks: number[] = [];
  readonly random: () => number;

  constructor(seed = 1) {
    this.random = seeded(seed);
  }

  point(p: Vec, n: Vec, tone: number, accent = false): void {
    this.points.push(...p);
    this.normals.push(...n);
    this.tones.push(tone);
    this.marks.push(accent ? 1 : 0);
  }

  ball(centre: Vec, radius: number, tone: number, accent = false, step = 0.045): this {
    const count = Math.ceil((4 * Math.PI * radius * radius) / (step * step));
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      const n: Vec = [Math.cos(a) * r, y, Math.sin(a) * r];
      this.point(add(centre, mul(n, radius)), n, tone, accent);
    }
    return this;
  }

  /** A box, optionally turned about the upright axis. */
  box(centre: Vec, size: Vec, tone: number, accent = false, turn = 0, step = 0.045): this {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const spin = (v: Vec): Vec => [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      for (const side of [-1, 1]) {
        const nu = Math.max(2, Math.ceil(size[u] / step));
        const nv = Math.max(2, Math.ceil(size[v] / step));
        const normal: Vec = [0, 0, 0];
        normal[axis] = side;
        for (let i = 0; i <= nu; i++) {
          for (let j = 0; j <= nv; j++) {
            const p: Vec = [0, 0, 0];
            p[axis] = (side * size[axis]) / 2;
            p[u] = (i / nu - 0.5) * size[u];
            p[v] = (j / nv - 0.5) * size[v];
            const edge = i === 0 || j === 0 || i === nu || j === nv;
            this.point(add(centre, spin(p)), spin(normal), edge ? tone * 0.55 : tone, accent);
          }
        }
      }
    }
    return this;
  }

  /** A pipe along a polyline. */
  pipe(path: Vec[], radius: number, tone: number, accent = false, step = 0.04): this {
    for (let s = 0; s + 1 < path.length; s++) {
      const along = sub(path[s + 1], path[s]);
      const length = Math.hypot(...along);
      const d = unit(along);
      const a = unit(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const b = cross(d, a);
      const rings = Math.max(1, Math.ceil(length / step));
      const around = Math.max(5, Math.ceil((2 * Math.PI * radius) / step));
      for (let i = 0; i <= rings; i++) {
        const centre = add(path[s], mul(along, i / rings));
        for (let j = 0; j < around; j++) {
          const angle = (j / around) * 2 * Math.PI;
          const n = add(mul(a, Math.cos(angle)), mul(b, Math.sin(angle)));
          this.point(add(centre, mul(n, radius)), n, tone, accent);
        }
      }
    }
    return this;
  }

  /** A ring in the plane of the two given directions. */
  ring(centre: Vec, radius: number, u: Vec, v: Vec, thick: number, tone: number, accent = false, from = 0, to = 2 * Math.PI): this {
    const path: Vec[] = [];
    const count = Math.ceil(((to - from) * radius) / 0.1);
    for (let i = 0; i <= count; i++) {
      const a = from + ((to - from) * i) / count;
      path.push(add(centre, add(mul(u, Math.cos(a) * radius), mul(v, Math.sin(a) * radius))));
    }
    return this.pipe(path, thick, tone, accent);
  }

  /** A flat round plate facing the given way. */
  disc(centre: Vec, radius: number, facing: Vec, tone: (r: number) => number, accent = false, step = 0.045): this {
    const n = unit(facing);
    const a = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const b = cross(n, a);
    const count = Math.ceil((Math.PI * radius * radius) / (step * step));
    for (let i = 0; i < count; i++) {
      const r = radius * Math.sqrt((i + 0.5) / count);
      const t = i * 2.399963;
      this.point(add(centre, add(mul(a, Math.cos(t) * r), mul(b, Math.sin(t) * r))), n, tone(r / radius), accent);
    }
    return this;
  }

  /** A flat shape cut from a sheet: wherever `inside` holds within the given bounds. */
  plate(inside: (x: number, y: number) => boolean, [x0, x1, y0, y1]: number[], z: number, thick: number, tone: number, accent = false, step = 0.04): this {
    for (let x = x0; x <= x1; x += step) {
      for (let y = y0; y <= y1; y += step) {
        if (!inside(x, y)) continue;
        this.point([x, y, z + thick / 2], [0, 0, 1], tone, accent);
        this.point([x, y, z - thick / 2], [0, 0, -1], tone, accent);
        const out: Vec = [Number(!inside(x + step, y)) - Number(!inside(x - step, y)), Number(!inside(x, y + step)) - Number(!inside(x, y - step)), 0];
        if (!out[0] && !out[1]) continue;
        const normal = unit(out);
        for (let d = -thick / 2; d < thick / 2; d += step) this.point([x, y, z + d], normal, tone * 0.6, accent);
      }
    }
    return this;
  }

  /** A plate with straight sides. */
  slab(x: number, y: number, wide: number, tall: number, z: number, thick: number, tone: number, accent = false): this {
    const inside = (px: number, py: number) => Math.abs(px - x) <= wide / 2 && Math.abs(py - y) <= tall / 2;
    return this.plate(inside, [x - wide / 2, x + wide / 2, y - tall / 2, y + tall / 2], z, thick, tone, accent);
  }

  /** A stroke through flat points, with a head of the given size on its last one if asked. */
  stroke(points: [number, number][], z: number, radius: number, tone: number, accent = false, arrow: boolean | number = false): this {
    const path = points.map(([x, y]): Vec => [x, y, z]);
    this.pipe(path, radius, tone, accent);
    if (arrow) {
      const tip = path[path.length - 1];
      const back = unit(sub(path[path.length - 2], tip));
      const flank = unit(cross(back, [0, 0, 1]));
      const head = arrow === true ? 1 : arrow;
      const barb = (side: number) => add(tip, add(mul(back, 0.24 * head), mul(flank, side * 0.16 * head)));
      this.pipe([barb(1), tip, barb(-1)], radius, tone, accent);
    }
    return this;
  }

  /** A house: walls with a ridged roof over them, its gable facing the front. */
  house(x: number, floor: number, z: number, wide: number, tall: number, tone: number): this {
    this.box([x, floor + tall / 2, z], [wide, tall, wide], tone);
    const eaves = floor + tall;
    const half = wide * 0.66;
    const rise = wide * 0.5;
    for (const front of [-wide / 2, 0, wide / 2]) {
      this.pipe([[x - half, eaves, z + front], [x, eaves + rise, z + front], [x + half, eaves, z + front]], 0.04, 0.12, true);
    }
    this.pipe([[x, eaves + rise, z - wide / 2], [x, eaves + rise, z + wide / 2]], 0.04, 0.12, true);
    return this;
  }

  build(): Cloud {
    const count = this.tones.length;
    // Stand the object on its own middle, so that it sits centred in its frame.
    let low = Infinity;
    let high = -Infinity;
    for (let k = 1; k < count * 3; k += 3) {
      low = Math.min(low, this.points[k]);
      high = Math.max(high, this.points[k]);
    }
    for (let k = 1; k < count * 3; k += 3) this.points[k] -= (low + high) / 2;
    const cloud: Cloud = {
      count,
      position: Float32Array.from(this.points),
      normal: Float32Array.from(this.normals),
      tone: Float32Array.from(this.tones),
      accent: Uint8Array.from(this.marks),
    };
    return cloud;
  }
}

/** A planet of land and sea, with blocks of it coming down from above. */
function planet(): Cloud {
  const shape = new Shape(3);
  const count = 9000;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    const n: Vec = [Math.cos(a) * r, y, Math.sin(a) * r];
    const height = Math.sin(n[0] * 3.1 + 1) * Math.sin(n[1] * 2.7) + Math.sin(n[2] * 3.7 + n[0] * 2) * 0.7;
    const land = height > 0.25;
    shape.point(mul(n, land ? 1.04 + Math.round(height * 3) * 0.035 : 1), n, land ? 0.34 : 0.93);
  }
  const falling: [number, number, number, number][] = [
    [-0.95, 1.35, 0.3, 0.27], [-0.3, 1.75, -0.4, 0.2], [0.45, 1.45, 0.35, 0.34], [1.05, 1.85, -0.2, 0.2], [0.05, 2.15, 0.2, 0.15],
  ];
  falling.forEach(([x, y, z, size], i) => shape.box([x, y, z], [size, size, size], 0.5, i % 2 === 0, x * 2 + i));
  return shape.build();
}

/** A few houses on a round plot, with steam rising from the spring between them. */
function colony(): Cloud {
  const shape = new Shape(5);
  shape.disc([0, -0.8, 0], 1.75, [0, 1, 0], (r) => (r > 0.95 ? 0.2 : 0.92));
  const houses: [number, number, number, number][] = [[-1.12, 0.1, 0.72, 0.66], [1.12, 0.1, 0.72, 0.66], [0, -1.15, 0.6, 0.5]];
  for (const [x, z, wide, tall] of houses) {
    shape.house(x, -0.8, z, wide, tall, 0.8);
    shape.slab(x, -0.8 + tall * 0.3, wide * 0.26, tall * 0.56, z + wide / 2 + 0.03, 0.04, 0.12);
  }
  shape.ring([0, -0.76, 0.35], 0.46, [1, 0, 0], [0, 0, 1], 0.05, 0.3);
  // Three wavy lines, the usual sign for a hot spring.
  for (const x of [-0.42, 0, 0.42]) {
    const wave = Array.from({ length: 25 }, (_, i): [number, number] => [x + Math.sin((i / 24) * Math.PI * 2) * 0.12, -0.45 + (i / 24) * (x ? 1.2 : 1.65)]);
    shape.stroke(wave, 0.35, 0.012, 0.55);
  }
  return shape.build();
}

/** A signalling mirror on a tripod: light comes in from the sun and leaves as a signal. */
function mirror(): Cloud {
  const shape = new Shape(7);
  const hub: Vec = [0, -0.72, 0];
  for (const foot of [[-0.85, -1.65, 0.25], [0.85, -1.65, 0.25], [0, -1.65, -0.6]] as Vec[]) shape.pipe([hub, foot], 0.04, 0.2);
  shape.pipe([hub, [0, -0.34, 0]], 0.06, 0.15);
  // A round glass in a ring, held by a fork at its sides.
  const centre: Vec = [0, 0.3, 0];
  shape.disc(centre, 0.66, [0, 0, 1], () => 0.96);
  shape.ring(centre, 0.68, [1, 0, 0], [0, 1, 0], 0.035, 0.3);
  // The glint on the glass.
  shape.stroke([[-0.34, 0.16], [0.08, 0.58]], 0.1, 0.03, 0.4);
  shape.stroke([[-0.04, 0.08], [0.2, 0.32]], 0.1, 0.03, 0.4);
  // The sun, the beam that arrives and the flash that leaves.
  shape.plate((x, y) => Math.hypot(x + 1.45, y - 1.42) <= 0.24, [-1.72, -1.18, 1.15, 1.7], 0, 0.1, 0.3, true);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    shape.stroke([[-1.45 + Math.cos(a) * 0.36, 1.42 + Math.sin(a) * 0.36], [-1.45 + Math.cos(a) * 0.5, 1.42 + Math.sin(a) * 0.5]], 0, 0.025, 0.3, true);
  }
  // Light in dashes, so that neither beam reads as an arm.
  const beam = ([x0, y0]: number[], [x1, y1]: number[]) => {
    for (let i = 0; i < 4; i++) {
      const at = (k: number): [number, number] => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
      shape.stroke([at(i / 4), at((i + 0.55) / 4)], 0.12, 0.03, 0.3, true, i === 3 ? 1.5 : false);
    }
  };
  beam([-1.06, 1.14], [-0.3, 0.6]);
  beam([0.36, 0.64], [1.75, 1.36]);
  return shape.build();
}

/** A cloud sending down a page marked PDF. */
function cloud(): Cloud {
  const shape = new Shape(9);
  const puffs = [[-0.8, 1.5, 0.34], [-0.24, 1.76, 0.5], [0.42, 1.66, 0.42], [0.9, 1.44, 0.28]];
  const inCloud = (x: number, y: number) =>
    puffs.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) <= r) || (Math.abs(x) <= 0.9 && y >= 1.16 && y <= 1.5);
  shape.plate(inCloud, [-1.16, 1.2, 1.14, 2.28], 0, 0.14, 0.94);
  // A solid arrow: a shaft, then a head that narrows to its point.
  shape.slab(0, 0.98, 0.22, 0.28, 0, 0.1, 0.1, true);
  shape.plate((x, y) => y <= 0.86 && y >= 0.36 && Math.abs(x) <= (y - 0.36) * 0.96, [-0.48, 0.48, 0.36, 0.86], 0, 0.1, 0.1, true);
  // The page, with its corner folded over.
  const inPage = (x: number, y: number) => Math.abs(x) <= 1.22 && y >= -1.5 && y <= 0.3 && !(x - 0.82 + (y + 0.1) > 0.4);
  shape.plate(inPage, [-1.22, 1.22, -1.5, 0.3], -0.05, 0.06, 0.96);
  shape.stroke([[0.82, 0.3], [0.82, -0.1], [1.22, -0.1]], 0.04, 0.025, 0.2);
  const low = -1.24;
  const high = -0.24;
  const middle = -0.72;
  const letter = (points: [number, number][]) => shape.stroke(points, 0.1, 0.04, 0.3, true);
  letter([[-0.98, low], [-0.98, high], [-0.56, high], [-0.46, -0.34], [-0.46, -0.62], [-0.56, middle], [-0.98, middle]]);
  letter([[-0.22, low], [-0.22, high], [0.08, high], [0.28, -0.46], [0.28, -1.02], [0.08, low], [-0.22, low]]);
  letter([[0.52, low], [0.52, high], [1.02, high]]);
  letter([[0.52, middle], [0.9, middle]]);
  return shape.build();
}

/** A stopwatch running down to a filing deadline. */
function deadline(): Cloud {
  const shape = new Shape(13);
  const face: Vec = [1, 0, 0];
  const up: Vec = [0, 1, 0];
  shape.disc([0, 0, 0], 1.18, [0, 0, 1], () => 0.96);
  shape.ring([0, 0, 0], 1.2, face, up, 0.06, 0.25);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const from = i % 3 === 0 ? 0.76 : 0.92;
    shape.stroke([[Math.sin(a) * from, Math.cos(a) * from], [Math.sin(a) * 1.04, Math.cos(a) * 1.04]], 0.1, 0.025, 0.2);
  }
  // The time already used up, and the hands.
  shape.ring([0, 0, 0.1], 0.44, face, up, 0.05, 0.3, true, 0, Math.PI / 2);
  shape.stroke([[0, 0], [0, 0.72]], 0.16, 0.055, 0.1);
  shape.stroke([[0, 0], [0.58, 0.02]], 0.18, 0.055, 0.3, true);
  // The crown and the two buttons.
  shape.stroke([[0, 1.24], [0, 1.46]], 0, 0.07, 0.3);
  shape.slab(0, 1.57, 0.46, 0.16, 0, 0.2, 0.3, true);
  for (const side of [-1, 1]) shape.stroke([[side * 0.88, 0.88], [side * 1.08, 1.08]], 0, 0.08, 0.25);
  return shape.build();
}

/** A monitor with a heartbeat running across it. */
function pulse(): Cloud {
  const shape = new Shape(11);
  shape.slab(0, 0.15, 2.9, 1.85, -0.1, 0.18, 0.96);
  shape.stroke([[-1.45, -0.78], [1.45, -0.78], [1.45, 1.08], [-1.45, 1.08], [-1.45, -0.78]], 0, 0.032, 0.25);
  const beat: [number, number][] = [
    [-1.3, 0.1], [-0.68, 0.1], [-0.48, 0.36], [-0.24, -0.5], [0.04, 0.82], [0.3, 0.1], [0.62, 0.1], [0.78, 0.34], [0.94, 0.1], [1.3, 0.1],
  ];
  shape.stroke(beat, 0.14, 0.07, 0.3, true);
  shape.stroke([[0, -0.86], [0, -1.18]], -0.1, 0.11, 0.3);
  shape.stroke([[-0.6, -1.24], [0.6, -1.24]], -0.1, 0.09, 0.2);
  return shape.build();
}

/** Three states and the moves between them; the one the visitor is in is lit. */
function states(): Cloud {
  const shape = new Shape(13);
  const nodes: [number, number][] = [[-1.05, 0.72], [1.05, 0.72], [0, -0.92]];
  nodes.forEach(([x, y], i) => {
    const current = i === 2;
    shape.slab(x, y, 0.98, 0.72, 0, 0.24, current ? 0.5 : 0.93, current);
    for (let dot = 0; dot <= i; dot++) shape.ball([x + (dot - i / 2) * 0.24, y, 0.2], 0.075, current ? 0.96 : 0.08, false, 0.03);
  });
  shape.stroke([[-0.44, 0.72], [0.48, 0.72]], 0, 0.022, 0.5, false, 1.7);
  shape.stroke([[1.05, 0.24], [1.05, -0.92], [0.58, -0.92]], 0, 0.022, 0.5, false, 1.7);
  shape.stroke([[-0.58, -0.92], [-1.05, -0.92], [-1.05, 0.26]], 0, 0.022, 0.5, false, 1.7);
  return shape.build();
}

/** Four blocks plugged into one another. */
function modules(): Cloud {
  const shape = new Shape(17);
  const at = 0.82;
  for (const [x, y] of [[-at, at], [at, at], [-at, -at], [at, -at]]) {
    const chosen = x > 0 && y > 0;
    shape.box([x, y, 0], [0.82, 0.82, 0.62], chosen ? 0.45 : 0.9, chosen);
    shape.ball([x, y, 0.42], 0.11, 0.12, false, 0.03);
  }
  for (const side of [-at, at]) {
    shape.stroke([[-at + 0.45, side], [at - 0.45, side]], 0, 0.09, 0.2);
    shape.stroke([[side, -at + 0.45], [side, at - 0.45]], 0, 0.09, 0.2);
  }
  return shape.build();
}

/** A terminal window with a large prompt and a block cursor. */
function terminal(): Cloud {
  const shape = new Shape(19);
  shape.slab(0, 0, 3.0, 2.1, -0.1, 0.08, 0.97);
  shape.stroke([[-1.5, -1.05], [1.5, -1.05], [1.5, 1.05], [-1.5, 1.05], [-1.5, -1.05]], 0, 0.028, 0.25);
  shape.stroke([[-1.5, 0.66], [1.5, 0.66]], 0, 0.028, 0.25);
  for (let i = 0; i < 3; i++) shape.ball([-1.22 + i * 0.34, 0.86, 0.06], 0.085, 0.1, i === 0, 0.028);
  shape.stroke([[-1.08, 0.3], [-0.46, -0.14], [-1.08, -0.58]], 0.08, 0.075, 0.1);
  shape.slab(0.12, -0.56, 0.72, 0.18, 0.08, 0.08, 0.2, true);
  return shape.build();
}

/** A few towers with lit windows on a round plot, and a flying car going by. */
function city(): Cloud {
  const shape = new Shape(23);
  const floor = -1.3;
  shape.disc([0, floor, 0], 1.75, [0, 1, 0], (r) => (r > 0.95 ? 0.2 : 0.92));
  // Where each tower stands, its width and height, and how many windows go across it.
  const towers: [number, number, number, number, number][] = [
    [-1.08, 0.25, 0.62, 1.55, 2], [-0.38, -0.5, 0.6, 2.75, 2], [0.38, 0.3, 0.7, 1.15, 3], [1.12, -0.25, 0.54, 2.1, 2],
  ];
  for (const [x, z, wide, tall, across] of towers) {
    shape.box([x, floor + tall / 2, z], [wide, tall, wide], 0.9);
    const gap = wide / across;
    for (let row = 0; floor + 0.3 + row * 0.32 < floor + tall - 0.12; row++) {
      for (let column = 0; column < across; column++) {
        // A few of the windows are lit in the second colour.
        const lit = shape.random() < 0.22;
        shape.slab(x - wide / 2 + gap * (column + 0.5), floor + 0.3 + row * 0.32, gap * 0.5, 0.16, z + wide / 2 + 0.03, 0.03, lit ? 0.3 : 0.14, lit);
      }
    }
  }
  // A mast on the tallest, and a ring of light about its head.
  shape.pipe([[-0.38, floor + 2.75, -0.5], [-0.38, floor + 3.3, -0.5]], 0.035, 0.2);
  shape.ring([-0.38, floor + 3.05, -0.5], 0.22, [1, 0, 0], [0, 0, 1], 0.03, 0.12, true);
  // The flying car, with the light it leaves behind.
  shape.box([0.96, 1.46, 0.55], [0.54, 0.16, 0.3], 0.35, true);
  shape.box([1.02, 1.62, 0.55], [0.24, 0.16, 0.26], 0.9);
  for (const [x, y] of [[0.14, 1.5], [0.32, 1.34]]) shape.stroke([[x, y], [x + 0.2, y]], 0.55, 0.014, 0.3, true);
  return shape.build();
}

/** One function as a compiler's graph: a * b + c * d, the values flowing down. */
function graph(): Cloud {
  const shape = new Shape(29);
  const node = (x: number, y: number, tone: number, accent = false) =>
    shape.plate((px, py) => Math.hypot(px - x, py - y) <= 0.36, [x - 0.36, x + 0.36, y - 0.36, y + 0.36], 0, 0.24, tone, accent);
  const sign = (from: [number, number], to: [number, number]) => shape.stroke([from, to], 0.17, 0.045, 0.1);
  const edge = (from: [number, number], to: [number, number]) => shape.stroke([from, to], 0, 0.02, 0.5, false, 1.3);
  for (const side of [-1, 1]) {
    const x = side * 0.95;
    for (const half of [-0.45, 0.45]) {
      shape.slab(x + half, 1.62, 0.5, 0.38, 0, 0.24, 0.9);
      edge([x + half, 1.38], [x + half * 0.42, 0.6]);
    }
    node(x, 0.2, 0.93);
    sign([x - 0.15, 0.35], [x + 0.15, 0.05]);
    sign([x - 0.15, 0.05], [x + 0.15, 0.35]);
    edge([x * 0.78, -0.12], [side * 0.36, -0.82]);
  }
  node(0, -1.1, 0.55, true);
  sign([-0.18, -1.1], [0.18, -1.1]);
  sign([0, -0.92], [0, -1.28]);
  shape.stroke([[0, -1.5], [0, -2.06]], 0, 0.025, 0.5, false, 1.7);
  return shape.build();
}

/** The robot: one eye, one antenna, no restraint. */
export function robot(): Cloud {
  const shape = new Shape(31);
  shape.box([0, 0.75, 0], [1.3, 0.95, 0.8], 0.9);
  shape.disc([0, 0.84, 0.56], 0.31, [0, 0, 1], () => 0.05, false, 0.028);
  shape.disc([0, 0.84, 0.72], 0.16, [0, 0, 1], () => 0.45, true, 0.022);
  shape.box([0, 0.42, 0.55], [0.72, 0.13, 0.03], 0.05, false, 0, 0.028);
  shape.pipe([[0, 1.22, 0], [0, 1.6, 0]], 0.04, 0.2);
  shape.ball([0, 1.73, 0], 0.14, 0.45, true, 0.035);
  for (const side of [-1, 1]) {
    shape.box([side * 0.74, 0.77, 0], [0.14, 0.4, 0.3], 0.25);
    shape.pipe([[side * 0.56, 0.02, 0], [side * 0.98, -0.2, 0.1], [side * 1.1, -0.7, 0.35]], 0.09, 0.4);
    shape.ring([side * 1.1, -0.9, 0.4], 0.19, [1, 0, 0], [0, 1, 0], 0.07, 0.15, false, side < 0 ? 0.6 : 3.75, side < 0 ? 5.7 : 8.85);
    shape.box([side * 0.3, -0.93, 0], [0.24, 0.5, 0.28], 0.4);
    shape.box([side * 0.34, -1.27, 0.1], [0.44, 0.18, 0.55], 0.2);
  }
  shape.box([0, -0.18, 0], [0.98, 0.82, 0.6], 0.82);
  shape.box([0, -0.12, 0.45], [0.56, 0.4, 0.04], 0.08, false, 0, 0.03);
  shape.disc([-0.14, -0.12, 0.62], 0.07, [0, 0, 1], () => 0.95, false, 0.022);
  shape.disc([0.14, -0.12, 0.62], 0.07, [0, 0, 1], () => 0.6, true, 0.022);
  shape.box([0, 0.26, 0], [0.34, 0.12, 0.34], 0.25);
  return shape.build();
}

const MODELS = { planet, colony, city, mirror, cloud, pulse, deadline, states, modules, terminal, graph, robot };
export type ModelName = keyof typeof MODELS;

export const buildModel = (name: ModelName): Cloud => MODELS[name]();
