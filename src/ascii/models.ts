/** The robot, built from points in code. */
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

class Shape {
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

/** The robot: one eye, one antenna, no restraint. */
export function robot(): Cloud {
  const shape = new Shape(31);
  shape.box([0, 0.75, 0], [1.3, 0.95, 0.8], 0.9);
  shape.disc([0, 0.84, 0.56], 0.31, [0, 0, 1], () => 0.05, false, 0.028);
  shape.disc([0, 0.84, 0.72], 0.16, [0, 0, 1], () => 0.05, true, 0.022);
  shape.box([0, 0.42, 0.55], [0.72, 0.13, 0.03], 0.05, false, 0, 0.028);
  shape.pipe([[0, 1.22, 0], [0, 1.62, 0]], 0.08, 0.3);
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
