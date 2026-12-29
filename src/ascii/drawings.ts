/**
 * The diagram drawn beside each project. Across is about three and a half
 * units, up about two and a half, and positive depth is toward the viewer.
 */
import type { Label, Stroke, Vec, Wire } from './wire.ts';

type Flat = [number, number];

const path = (points: Flat[], z = 0): Vec[] => points.map(([x, y]) => [x, y, z]);
const line = (points: Flat[], z = 0, accent = false, head = false): Stroke => ({ path: path(points, z), accent, head });
const label = (x: number, y: number, text: string, accent = false, z = 0): Label => ({ at: [x, y, z], text, accent });

const rect = (x: number, y: number, wide: number, tall: number): Flat[] => {
  const [l, r, b, t] = [x - wide / 2, x + wide / 2, y - tall / 2, y + tall / 2];
  return [[l, t], [r, t], [r, b], [l, b], [l, t]];
};

/** An arc about x, y; turns are counted from three o'clock, anticlockwise. */
const arc = (x: number, y: number, radius: number, from = 0, to = 1, steps = 32): Flat[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = (from + ((to - from) * i) / steps) * Math.PI * 2;
    return [x + Math.cos(a) * radius, y + Math.sin(a) * radius];
  });

/** A box, drawn by its face alone: a second face doubles its edges into noise. */
const frame = (x: number, y: number, wide: number, tall: number, accent = false, z = 0): Stroke => line(rect(x, y, wide, tall), z, accent);

/** A cloud sending down a page marked PDF. */
function cloud(): Wire {
  const letters: Flat[][] = [
    [[-0.52, -1.02], [-0.52, -0.5], [-0.24, -0.5], [-0.24, -0.74], [-0.52, -0.74]],
    [[-0.1, -1.02], [-0.1, -0.5], [0.08, -0.5], [0.2, -0.66], [0.2, -0.86], [0.08, -1.02], [-0.1, -1.02]],
    [[0.62, -0.5], [0.36, -0.5], [0.36, -1.02]],
    [[0.36, -0.74], [0.56, -0.74]],
  ];
  return {
    strokes: [
      line([[-0.9, 0.55], [-1.12, 0.74], [-0.98, 0.95], [-0.66, 0.98], [-0.48, 1.22], [-0.12, 1.3], [0.16, 1.14], [0.48, 1.24], [0.8, 1.04], [0.76, 0.88], [1.06, 0.8], [1.08, 0.64], [0.86, 0.55], [-0.9, 0.55]]),
      line([[0, 0.42], [0, 0.02]], 0, true, true),
      line([[0.45, -0.14], [-0.8, -0.14], [-0.8, -1.3], [0.85, -1.3], [0.85, -0.46], [0.45, -0.14], [0.45, -0.46], [0.85, -0.46]]),
      ...letters.map((points) => line(points, 0.12, true)),
    ],
    labels: [],
  };
}

/** A monitor with a heartbeat running across it. */
function pulse(): Wire {
  return {
    strokes: [
      frame(0, 0.18, 3.1, 1.75),
      line([[0, -0.7], [0, -1.05]]),
      line([[-0.6, -1.08], [0.6, -1.08]]),
      line([[-1.35, 0.14], [-0.75, 0.14], [-0.52, 0.48], [-0.27, -0.42], [0.06, 0.86], [0.32, 0.14], [0.66, 0.14], [0.82, 0.4], [0.98, 0.14], [1.35, 0.14]], 0.2, true),
    ],
    labels: [],
  };
}

/** A stopwatch running down to a filing deadline. */
function deadline(): Wire {
  const [x, y, radius] = [0, -0.1, 1.08];
  const ticks = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    const inner = radius * (i % 3 === 0 ? 0.72 : 0.86);
    return line([[x + Math.cos(a) * inner, y + Math.sin(a) * inner], [x + Math.cos(a) * radius * 0.94, y + Math.sin(a) * radius * 0.94]]);
  });
  return {
    strokes: [
      line(arc(x, y, radius)),
      ...ticks,
      line([[x, y + radius], [x, 1.22]]),
      line(rect(0, 1.3, 0.5, 0.16)),
      line([[0.78, 0.68], [0.98, 0.9]]),
      // The hands.
      line([[x, y], [x, y + 0.66]], 0.12),
      line([[x, y], [x + 0.58, y + 0.34]], 0.14, true),
    ],
    labels: [label(x, y, 'o', false, 0.16)],
  };
}

/** A globe with blocks of it coming down from above. */
function planet(): Wire {
  const [y, radius] = [-0.35, 0.95];
  // Meridians and lines of latitude, so that it is round from every side.
  const meridians = [0, 1, 2].map((n): Stroke => {
    const turn = (n / 3) * Math.PI;
    return { path: arc(0, 0, radius).map(([u, v]): Vec => [u * Math.cos(turn), y + v, u * Math.sin(turn)]) };
  });
  const latitudes = [-0.45, 0, 0.45].map((up): Stroke => {
    const wide = radius * Math.sqrt(1 - up * up);
    return { path: arc(0, 0, wide).map(([u, v]): Vec => [u, y + up * radius, v]) };
  });
  const falling: Flat[] = [[-1.15, 0.62], [0.1, 1.02], [1.2, 0.5]];
  return {
    strokes: [
      ...meridians,
      ...latitudes,
      ...falling.flatMap(([x, top]) => [
        frame(x, top, 0.3, 0.24, true),
        ...[-0.09, 0.09].map((side) => line([[x + side, top + 0.3], [x + side, top + 0.5]])),
      ]),
    ],
    labels: [],
  };
}

/** A few houses on a round plot, with steam rising from the spring between them. */
function colony(): Wire {
  const house = (x: number, wide: number, z: number): Stroke[] => [
    frame(x, -0.45, wide, 0.55, false, z),
    line([[x - wide * 0.66, -0.175], [x, 0.3], [x + wide * 0.66, -0.175]], z),
  ];
  const steam = (x: number, tall: number): Stroke =>
    line(Array.from({ length: 13 }, (_, i): Flat => [x + Math.sin((i / 12) * Math.PI * 3) * 0.09, -0.35 + (i / 12) * tall]), 0.3);
  return {
    strokes: [
      { path: arc(0, 0, 1).map(([u, v]): Vec => [u * 1.75, -0.95, v * 0.8]) },
      ...house(-1.12, 0.68, 0),
      ...house(1.12, 0.68, 0),
      { path: arc(0, 0, 0.42).map(([u, v]): Vec => [u, -0.72, 0.3 + v * 0.6]), accent: true },
      steam(-0.26, 1.0),
      steam(0.04, 1.5),
      steam(0.34, 1.0),
    ],
    labels: [label(-1.12, -0.55, '[]', false, 0.22), label(1.12, -0.55, '[]', false, 0.22)],
  };
}

/** A signalling mirror on a tripod: light comes in from the sun and leaves as a signal. */
function mirror(): Wire {
  const sun: Flat = [-1.42, 0.92];
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return line([[sun[0] + Math.cos(a) * 0.32, sun[1] + Math.sin(a) * 0.32], [sun[0] + Math.cos(a) * 0.5, sun[1] + Math.sin(a) * 0.5]], 0, true);
  });
  return {
    strokes: [
      line(arc(0, 0, 0.66)),
      line([[0, -0.66], [0, -0.92]]),
      { path: [[0, -0.92, 0], [-0.55, -1.35, 0.3]] },
      { path: [[0, -0.92, 0], [0.55, -1.35, 0.3]] },
      { path: [[0, -0.92, 0], [0, -1.35, -0.4]] },
      line(arc(...sun, 0.2), 0, true),
      ...rays,
      line([[-0.98, 0.64], [-0.18, 0.12]], 0.1, true, true),
      // Long, short, long: it reads as a message and not as part of the thing.
      line([[0.82, 0], [1.2, 0]], 0.1, true),
      line([[1.36, 0], [1.44, 0]], 0.1, true),
      line([[1.6, 0], [1.98, 0]], 0.1, true),
    ],
    labels: [label(-0.18, 0.2, '/', false, 0.05), label(0.02, -0.02, '/', false, 0.05)],
  };
}

/** Three states and the moves between them; the current one is lit. */
function states(): Wire {
  return {
    strokes: [
      frame(-1.15, 0.65, 0.92, 0.6),
      frame(1.15, 0.65, 0.92, 0.6),
      frame(0, -0.85, 0.92, 0.6, true),
      line([[-0.6, 0.65], [0.6, 0.65]], 0, false, true),
      line([[1.15, 0.28], [1.15, -0.85], [0.55, -0.85]], 0, false, true),
      line([[-0.55, -0.85], [-1.15, -0.85], [-1.15, 0.28]], 0, false, true),
    ],
    labels: [label(-1.15, 0.65, '1', false, 0.14), label(1.15, 0.65, '2', false, 0.14), label(0, -0.85, '3', true, 0.14)],
  };
}

/** Four modules wired to one another. */
function modules(): Wire {
  const places: Flat[] = [[-0.95, 0.68], [0.95, 0.68], [-0.95, -0.68], [0.95, -0.68]];
  return {
    strokes: [
      ...places.map(([x, y], i) => frame(x, y, 1.05, 0.66, i === 1)),
      line([[-0.4, 0.68], [0.4, 0.68]]),
      line([[-0.4, -0.68], [0.4, -0.68]]),
      line([[-0.95, 0.32], [-0.95, -0.32]]),
      line([[0.95, 0.32], [0.95, -0.32]]),
    ],
    labels: places.map(([x, y], i) => label(x, y, '{ }', i === 1, 0.22)),
  };
}

/** A terminal window split in two, with a prompt and a block cursor. */
function terminal(): Wire {
  return {
    strokes: [
      frame(0, 0, 3.3, 2.25),
      line([[-1.65, 0.7], [1.65, 0.7]], 0.08),
      line([[0.2, 0.7], [0.2, -1.12]], 0.08),
      line([[0.2, -0.3], [1.65, -0.3]], 0.08),
      line([[-1.28, 0.3], [-0.82, -0.06], [-1.28, -0.42]], 0.12, true),
      line([[0.48, 0.34], [1.4, 0.34]], 0.08),
      line([[0.48, 0.04], [1.08, 0.04]], 0.08),
    ],
    labels: [
      label(-1.2, 0.92, 'o o o', false, 0.1),
      label(-0.42, -0.42, '###', true, 0.12),
      label(0.62, -0.7, '$ _', false, 0.1),
    ],
  };
}

/** One controller and the small robots wired to it. */
function swarm(): Wire {
  const robots: Flat[] = [[-1.45, 0.82], [0, 1.02], [1.45, 0.82], [-1.45, -0.82], [0, -1.02], [1.45, -0.82]];
  return {
    strokes: [
      frame(0, 0, 0.92, 0.55, true),
      ...robots.map(([x, y]) => line([[x * 0.3, y * 0.34], [x * 0.72, y * 0.66]])),
      ...robots.map(([x, y]) => frame(x, y, 0.62, 0.36)),
    ],
    labels: [
      label(0, 0, '>_', true, 0.18),
      ...robots.flatMap(([x, y]) => [label(x, y, 'o o', false, 0.12), label(x, y + 0.3, '*', false, 0.1)]),
    ],
  };
}

/** One function as a compiler's graph: a * b + c * d, the values flowing down. */
function graph(): Wire {
  const nodes: Record<string, [number, number, number, string]> = {
    a: [-1.45, 1.1, 0.25, '(a)'],
    b: [-0.55, 1.1, -0.25, '(b)'],
    c: [0.55, 1.1, 0.25, '(c)'],
    d: [1.45, 1.1, -0.25, '(d)'],
    left: [-1.0, 0.3, 0, '( * )'],
    right: [1.0, 0.3, 0, '( * )'],
    sum: [0, -0.5, 0, '( + )'],
    out: [0, -1.25, 0, '[ret]'],
  };
  const edges = [['a', 'left'], ['b', 'left'], ['c', 'right'], ['d', 'right'], ['left', 'sum'], ['right', 'sum'], ['sum', 'out']];
  return {
    strokes: edges.map(([from, to]): Stroke => {
      const [x0, y0, z0] = nodes[from];
      const [x1, y1, z1] = nodes[to];
      // Each edge stops short of both its nodes, so that each stands alone.
      const at = (k: number): Vec => [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, z0 + (z1 - z0) * k];
      const tall = y0 - y1;
      return { path: [at(0.17 / tall), at(1 - 0.2 / tall)], head: true };
    }),
    labels: Object.entries(nodes).map(([name, [x, y, z, text]]) => label(x, y, text, name === 'sum' || name === 'out', z)),
  };
}

export const DRAWINGS = { planet, colony, mirror, cloud, pulse, deadline, states, modules, terminal, swarm, graph };
export type DrawingName = keyof typeof DRAWINGS;
