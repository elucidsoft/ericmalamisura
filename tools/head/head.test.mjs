/**
 * The published head must be a head: one piece, inside a head-shaped room,
 * closed all round, and with no flap or spike standing out of it.
 *   node --test tools/head/head.test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const FILE = process.env.HEAD_FILE ?? resolve(import.meta.dirname, '../../public/head.bin');
/** The upright line the measures are taken from, a little in front of the turning axis. */
const AXIS_DEPTH = 0.12;
/** The tone byte of the drawn wire of the glasses, which is no part of the skin. */
const WIRE = 8;

/** Read the format written by tools/head/cloud.py. */
function read(path) {
  const data = readFileSync(path);
  assert.equal(data.toString('latin1', 0, 4), 'PTS1', 'not a point cloud');
  const count = data.readUInt32LE(4);
  const scale = data.readFloatLE(8);
  assert.equal(data.length, 12 + count * 10, 'the file is not as long as its count says');
  return Array.from({ length: count }, (_, i) => {
    const [x, y, z] = [0, 1, 2].map((k) => data.readInt16LE(12 + i * 6 + k * 2) * scale);
    return { x, y, z, tone: data.readUInt8(12 + count * 9 + i) };
  });
}

const points = read(FILE);
const out = (p) => Math.hypot(p.x, p.z - AXIS_DEPTH);
const turn = (p) => Math.atan2(p.x, p.z - AXIS_DEPTH);

/** How far a head with its neck and small shoulders reaches: height, half width, front, back. */
const ROOM = [
  [-2.0, 1.68, 1.25, 1.08],
  [-1.8, 1.55, 1.3, 1.08],
  [-1.65, 1.32, 1.72, 1.06],
  [-1.5, 1.12, 1.82, 1.04],
  [-1.25, 1.12, 1.82, 1.16],
  [-1.0, 1.32, 1.68, 1.34],
  [-0.7, 1.46, 1.66, 1.6],
  [-0.4, 1.52, 1.64, 1.82],
  [0.1, 1.6, 1.46, 1.78],
  [0.8, 1.46, 1.22, 1.68],
  [1.1, 1.22, 1.1, 1.48],
  [1.3, 1.0, 0.96, 1.24],
  [1.55, 0.68, 0.68, 0.86],
  [1.7, 0.45, 0.42, 0.55],
];

function room(y) {
  const above = ROOM.findIndex((row) => row[0] >= y);
  if (above <= 0) return ROOM[above === 0 ? 0 : ROOM.length - 1];
  const [a, b] = [ROOM[above - 1], ROOM[above]];
  const t = (y - a[0]) / (b[0] - a[0]);
  return a.map((v, i) => v + (b[i] - v) * t);
}

test('nothing reaches outside a head-shaped room', () => {
  const stray = points.filter((p) => {
    const [, half, front, back] = room(p.y);
    const depth = p.z > AXIS_DEPTH ? front : back;
    // A little squarer than an ellipse, as heads and shoulders are.
    return p.y < -2.0 || p.y > 1.72 || Math.abs(p.x / half) ** 2.5 + Math.abs((p.z - AXIS_DEPTH) / depth) ** 2.5 > 1;
  });
  assert.equal(stray.length, 0, `${stray.length} points stick out, the first at ${JSON.stringify(stray[0])}`);
});

test('the head is one piece, with nothing floating by it', () => {
  const size = 0.06;
  const cells = new Map();
  for (const p of points) {
    const key = [p.x, p.y, p.z].map((v) => Math.floor(v / size)).join();
    cells.set(key, (cells.get(key) ?? 0) + 1);
  }
  const pieces = [];
  const left = new Set(cells.keys());
  for (const first of cells.keys()) {
    if (!left.delete(first)) continue;
    let held = 0;
    const open = [first];
    while (open.length) {
      const key = open.pop();
      held += cells.get(key);
      const [x, y, z] = key.split(',').map(Number);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const near = `${x + dx},${y + dy},${z + dz}`;
            if (left.delete(near)) open.push(near);
          }
    }
    pieces.push(held);
  }
  pieces.sort((a, b) => b - a);
  assert.equal(pieces.length, 1, `${pieces.length - 1} pieces float apart, of ${pieces.slice(1, 9)} points`);
});

test('the head is closed all round', () => {
  const [SECTORS, LOW, STEP, BANDS] = [36, -1.6, 0.15, 19];
  const seen = new Uint32Array(SECTORS * BANDS);
  for (const p of points) {
    const band = Math.floor((p.y - LOW) / STEP);
    if (band < 0 || band >= BANDS || p.tone <= WIRE) continue;
    const sector = Math.min(SECTORS - 1, Math.floor(((turn(p) + Math.PI) / (2 * Math.PI)) * SECTORS));
    seen[band * SECTORS + sector] += 1;
  }
  const holes = [];
  seen.forEach((n, i) => n < 12 && holes.push([+(LOW + Math.floor(i / SECTORS) * STEP).toFixed(2), (i % SECTORS) * 10 - 180]));
  assert.equal(holes.length, 0, `${holes.length} holes, at height and turn ${JSON.stringify(holes.slice(0, 8))}`);
});

test('no flap or ledge stands out of the sides and back', () => {
  const [SECTORS, LOW, STEP, BANDS] = [36, -1.5, 0.12, 22];
  const reach = Array.from({ length: SECTORS * BANDS }, () => []);
  for (const p of points) {
    const band = Math.floor((p.y - LOW) / STEP);
    if (band < 0 || band >= BANDS || p.tone <= WIRE) continue;
    const sector = Math.min(SECTORS - 1, Math.floor(((turn(p) + Math.PI) / (2 * Math.PI)) * SECTORS));
    reach[band * SECTORS + sector].push(out(p));
  }
  const far = reach.map((list) => (list.length ? list.sort((a, b) => a - b)[Math.floor(list.length * 0.98)] : null));
  const flaps = [];
  for (let band = 2; band < BANDS - 2; band++) {
    for (let sector = 0; sector < SECTORS; sector++) {
      // The face has a nose and a beard; everywhere else a head is smooth at this scale.
      if (Math.abs(sector * 10 - 175) < 80) continue;
      const near = [];
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) near.push(far[(band + dy) * SECTORS + ((sector + dx + SECTORS) % SECTORS)]);
      const sorted = near.filter((v) => v !== null).sort((a, b) => a - b);
      const here = far[band * SECTORS + sector];
      if (here !== null && here - sorted[Math.floor(sorted.length / 2)] > 0.22) {
        flaps.push([+(LOW + band * STEP).toFixed(2), sector * 10 - 180, +(here - sorted[Math.floor(sorted.length / 2)]).toFixed(2)]);
      }
    }
  }
  assert.equal(flaps.length, 0, `${flaps.length} places stand out, at height, turn and by how much ${JSON.stringify(flaps.slice(0, 8))}`);
});
