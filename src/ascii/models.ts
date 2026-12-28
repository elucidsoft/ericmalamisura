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

/** A few houses on a round plot, with steam rising between them. */
function colony(): Cloud {
  const shape = new Shape(5);
  shape.disc([0, -0.55, 0], 1.7, [0, 1, 0], (r) => (r > 0.95 ? 0.2 : 0.86));
  shape.disc([0, -0.75, 0], 1.55, [0, -1, 0], () => 0.3);
  const houses: [number, number, number, number][] = [
    [-0.9, -0.4, 0.5, 0.5], [-0.35, -0.85, 0.42, 0.34], [0.35, -0.75, 0.36, 0.7], [0.95, -0.2, 0.5, 0.42],
    [-0.95, 0.45, 0.34, 0.9], [-0.25, 0.8, 0.55, 0.36], [0.55, 0.75, 0.4, 0.5],
  ];
  for (const [x, z, w, h] of houses) {
    shape.box([x, -0.55 + h / 2, z], [w, h, w], 0.55, false, x * 1.3);
    shape.box([x, -0.5 + h, z], [w * 0.7, 0.1, w * 0.7], 0.15, false, x * 1.3);
  }
  shape.ring([0.05, -0.52, 0], 0.34, [1, 0, 0], [0, 0, 1], 0.07, 0.2);
  for (let i = 0; i < 46; i++) {
    const lift = i / 46;
    shape.ball([0.05 + Math.sin(i * 1.7) * 0.18 * lift, -0.42 + lift * 1.6, Math.cos(i * 2.3) * 0.18 * lift], 0.03 + lift * 0.07, 0.45, true, 0.05);
  }
  return shape.build();
}

/** A signalling mirror on a tripod, flashing. */
function mirror(): Cloud {
  const shape = new Shape(7);
  const hub: Vec = [0, -0.15, 0];
  for (const a of [0.4, 2.5, 4.6]) shape.pipe([hub, [Math.cos(a) * 0.9, -1.55, Math.sin(a) * 0.9]], 0.055, 0.25);
  shape.pipe([hub, [0, 0.35, 0]], 0.07, 0.25);
  const centre: Vec = [0, 0.72, 0.05];
  const facing = unit([0.25, 0.22, 1]);
  const side = unit(cross([0, 1, 0], facing));
  const up = cross(facing, side);
  shape.disc(centre, 0.7, facing, (r) => 0.95 - r * 0.45);
  shape.disc(add(centre, mul(facing, -0.08)), 0.7, mul(facing, -1), () => 0.3);
  shape.ring(centre, 0.74, side, up, 0.075, 0.18);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const out = add(mul(side, Math.cos(a)), mul(up, Math.sin(a)));
    shape.pipe([add(centre, mul(out, 0.95)), add(centre, mul(out, i % 2 ? 1.25 : 1.5))], 0.028, 0.3, true);
  }
  return shape.build();
}

/** A cloud over a fan of printed pages. */
function cloud(): Cloud {
  const shape = new Shape(9);
  for (let i = 0; i < 3; i++) {
    const y = -1.25 + i * 0.36;
    const turn = -0.3 + i * 0.3;
    shape.box([0, y, 0], [1.8, 0.07, 1.35], 0.85, false, turn);
    for (let line = 0; line < 4; line++) {
      const z = -0.42 + line * 0.28;
      shape.box([Math.sin(turn) * z - 0.1, y + 0.06, Math.cos(turn) * z], [1.25 - (line % 2) * 0.4, 0.04, 0.07], 0.12, false, turn);
    }
  }
  const puffs: [number, number, number, number][] = [
    [-0.62, 0.62, 0, 0.36], [-0.12, 0.92, 0.05, 0.52], [0.46, 0.78, -0.05, 0.42], [0.82, 0.55, 0, 0.28],
    [0.1, 0.56, 0.2, 0.36], [-0.3, 0.55, -0.22, 0.34],
  ];
  for (const [x, y, z, r] of puffs) shape.ball([x, y, z], r, 0.72);
  shape.pipe([[0, 0.3, 0], [0, -0.35, 0]], 0.06, 0.3, true);
  shape.pipe([[-0.2, -0.15, 0], [0, -0.38, 0], [0.2, -0.15, 0]], 0.06, 0.3, true);
  return shape.build();
}

/** A stopwatch running down to a filing deadline. */
function deadline(): Cloud {
  const shape = new Shape(13);
  const face: Vec = [1, 0, 0];
  const up: Vec = [0, 1, 0];
  shape.disc([0, 0, 0.12], 1.12, [0, 0, 1], () => 0.9);
  shape.disc([0, 0, -0.28], 1.12, [0, 0, -1], () => 0.5);
  for (const z of [-0.28, -0.08, 0.12]) shape.ring([0, 0, z], 1.18, face, up, 0.11, 0.22);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const long = i % 3 === 0 ? 0.2 : 0.1;
    shape.pipe([[Math.sin(a) * (0.95 - long), Math.cos(a) * (0.95 - long), 0.28], [Math.sin(a) * 0.95, Math.cos(a) * 0.95, 0.28]], 0.035, 0.1);
  }
  // The time already used up, and the hands.
  shape.ring([0, 0, 0.3], 0.5, face, up, 0.09, 0.45, true, 0, Math.PI / 2);
  shape.pipe([[0, 0, 0.34], [0, 0.82, 0.34]], 0.055, 0.1);
  shape.pipe([[0, 0, 0.36], [0.62, 0.04, 0.36]], 0.055, 0.45, true);
  shape.ball([0, 0, 0.38], 0.11, 0.2);
  // The crown and the two buttons.
  shape.pipe([[0, 1.26, -0.08], [0, 1.52, -0.08]], 0.09, 0.3);
  shape.box([0, 1.6, -0.08], [0.42, 0.16, 0.3], 0.4, true);
  for (const side of [-1, 1]) shape.pipe([[side * 0.88, 0.88, -0.08], [side * 1.04, 1.04, -0.08]], 0.09, 0.25);
  return shape.build();
}

/** A globe with a heartbeat running round it. */
function pulse(): Cloud {
  const shape = new Shape(11);
  shape.ball([0, 0, 0], 0.98, 0.9);
  for (const tilt of [-0.62, -0.31, 0, 0.31, 0.62]) {
    const y = Math.sin(tilt * 1.4) * 1.0;
    shape.ring([0, y, 0], Math.sqrt(Math.max(0.05, 1.01 - y * y)), [1, 0, 0], [0, 0, 1], 0.018, 0.22);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    shape.ring([0, 0, 0], 1.0, [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], 0.018, 0.22);
  }
  const beat: Vec[] = [];
  const spikes = [0, 0, 0, 0.1, -0.08, 0.62, -0.42, 0.12, 0, 0];
  for (let i = 0; i <= 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    beat.push([Math.cos(a) * 1.38, spikes[i % 10] * (Math.floor(i / 10) % 3 === 0 ? 1 : 0.15), Math.sin(a) * 1.38]);
  }
  shape.pipe(beat, 0.045, 0.2, true);
  return shape.build();
}

/** Three application states and the way between them. */
function states(): Cloud {
  const shape = new Shape(13);
  const nodes: Vec[] = [[0, 1.05, 0], [-1.2, -0.8, 0.25], [1.2, -0.8, -0.25]];
  nodes.forEach((node, i) => shape.ball(node, 0.42, i === 0 ? 0.55 : 0.85, i === 0));
  nodes.forEach((from, i) => {
    const to = nodes[(i + 1) % 3];
    const middle = mul(add(from, to), 0.5 * 1.5);
    const path: Vec[] = [];
    for (let s = 0.22; s <= 0.78; s += 0.04) {
      path.push(add(add(mul(from, (1 - s) * (1 - s)), mul(middle, 2 * s * (1 - s))), mul(to, s * s)));
    }
    shape.pipe(path, 0.05, 0.2);
    const tip = path[path.length - 1];
    const back = unit(sub(path[path.length - 4], tip));
    const flank = unit(cross(back, [0, 0, 1]));
    shape.pipe([add(tip, add(mul(back, 0.3), mul(flank, 0.19))), tip, add(tip, add(mul(back, 0.3), mul(flank, -0.19)))], 0.055, 0.1);
  });
  return shape.build();
}

/** Blocks wired into one another. */
function modules(): Cloud {
  const shape = new Shape(17);
  const at = (i: number) => (i - 1) * 0.86;
  for (let x = 0; x < 3; x++) {
    for (let y = 0; y < 3; y++) {
      for (let z = 0; z < 3; z++) {
        if (x < 2) shape.pipe([[at(x), at(y), at(z)], [at(x + 1), at(y), at(z)]], 0.025, 0.3);
        if (y < 2) shape.pipe([[at(x), at(y), at(z)], [at(x), at(y + 1), at(z)]], 0.025, 0.3);
        if (z < 2) shape.pipe([[at(x), at(y), at(z)], [at(x), at(y), at(z + 1)]], 0.025, 0.3);
        const chosen = (x === 2 && y === 2 && z === 2) || (x === 1 && y === 1 && z === 1);
        shape.box([at(x), at(y), at(z)], [0.34, 0.34, 0.34], chosen ? 0.3 : 0.7, chosen);
      }
    }
  }
  return shape.build();
}

/** A terminal window with a prompt and a block cursor. */
function terminal(): Cloud {
  const shape = new Shape(19);
  shape.box([0, 0, -0.2], [3.0, 2.1, 0.1], 0.97);
  shape.box([0, 0.9, 0.04], [3.02, 0.32, 0.08], 0.3);
  for (let i = 0; i < 3; i++) shape.ball([-1.28 + i * 0.24, 0.9, 0.14], 0.075, 0.95, i === 0, 0.03);
  for (const side of [-1.5, 1.5]) shape.pipe([[side, -1.05, 0], [side, 1.05, 0]], 0.045, 0.12);
  shape.pipe([[-1.5, -1.05, 0], [1.5, -1.05, 0]], 0.045, 0.12);
  shape.pipe([[-1.25, 0.55, 0.08], [-1.03, 0.39, 0.08], [-1.25, 0.23, 0.08]], 0.05, 0.05, false, 0.025);
  const lines: [number, number, number][] = [[-0.85, 0.39, 1.1], [-1.25, 0.04, 2.2], [-1.25, -0.28, 1.5], [-1.25, -0.6, 0.6]];
  for (const [x, y, w] of lines) shape.box([x + w / 2, y, 0.08], [w, 0.1, 0.03], 0.08, false, 0, 0.028);
  shape.box([-0.45, -0.6, 0.09], [0.17, 0.26, 0.05], 0.4, true, 0, 0.025);
  return shape.build();
}

/** Many small workers circling one core. */
function swarm(): Cloud {
  const shape = new Shape(23);
  shape.ball([0, 0, 0], 0.42, 0.45);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    shape.box([Math.cos(a) * 0.53, Math.sin(a) * 0.53, 0], [0.13, 0.13, 0.2], 0.25);
  }
  const orbits: [Vec, Vec, number][] = [
    [[1, 0, 0], [0, 0.34, 0.94], 1.05],
    [[0.6, 0.8, 0], [-0.55, 0.42, 0.72], 1.32],
    [[0.7, -0.7, 0.14], [0.2, 0.0, 0.98], 1.58],
  ];
  orbits.forEach(([u, v, r], o) => {
    shape.ring([0, 0, 0], r, unit(u), unit(v), 0.012, 0.6);
    for (let i = 0; i < 5 + o; i++) {
      const a = (i / (5 + o)) * Math.PI * 2 + o;
      const p = add(mul(unit(u), Math.cos(a) * r), mul(unit(v), Math.sin(a) * r));
      shape.box(p, [0.19, 0.19, 0.19], 0.35, o === 1 && i === 0, a);
    }
  });
  return shape.build();
}

/** A syntax tree, the way a compiler sees a line of code. */
function tree(): Cloud {
  const shape = new Shape(29);
  const root: Vec = [0, 1.45, 0];
  shape.ball(root, 0.32, 0.45, true);
  // Three ways round, so that it reads as a tree from any side.
  const around = (angle: number, radius: number, y: number): Vec => [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + 0.4;
    const node = around(angle, 0.95, 0.25);
    shape.pipe([root, node], 0.04, 0.2);
    shape.ball(node, 0.22, 0.8);
    for (const side of [-0.42, 0.42]) {
      const leaf = around(angle + side, 1.4, -1.05);
      shape.pipe([node, leaf], 0.035, 0.2);
      shape.box(leaf, [0.3, 0.3, 0.3], 0.45, false, -angle);
    }
  }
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

const MODELS = { planet, colony, mirror, cloud, pulse, deadline, states, modules, terminal, swarm, tree, robot };
export type ModelName = keyof typeof MODELS;

export const buildModel = (name: ModelName): Cloud => MODELS[name]();
