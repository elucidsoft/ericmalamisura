/** The glasses are what make the typed face his, in either edition. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseCloud } from '../../src/ascii/cloud.ts';
import { HEAD_VIEW } from '../../src/ascii/headview.ts';
import { clearGrid, createGrid, draw, fillGaps, project } from '../../src/ascii/raster.ts';
import { LENSES, typeRims } from '../../src/ascii/rims.ts';

const file = readFileSync(new URL('../../public/head.bin', import.meta.url));
const head = parseCloud(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

function view(yaw, { width, height, cell }) {
  const [wide, tall, unit] = [cell * 0.6, cell * 1.02, height / HEAD_VIEW.units];
  const grid = createGrid(Math.ceil(width / wide), Math.ceil(height / tall));
  const camera = { yaw, pitch: 0, roll: 0, x: grid.cols / 2, y: grid.rows / 2, scaleX: unit / wide, scaleY: unit / tall, distance: 9 };
  clearGrid(grid);
  draw(grid, head, camera);
  fillGaps(grid);
  return { lines: typeRims(grid, camera), camera };
}

const screens = [
  { width: 578, height: 702, cell: HEAD_VIEW.wide },
  { width: 355, height: 388, cell: HEAD_VIEW.narrow },
];

test('both lenses are ringed wherever he faces the visitor', () => {
  for (const screen of screens) {
    for (const yaw of [-0.45, 0, 0.45]) {
      const { lines, camera } = view(yaw, screen);
      for (const lens of LENSES) {
        const middle = project(camera, ...lens);
        const [row, col] = [Math.floor(middle.y), Math.floor(middle.x)];
        const above = lines.slice(Math.max(0, row - 7), row).some((line) => line.slice(col - 3, col + 4).trim());
        const below = lines.slice(row + 1, row + 8).some((line) => line.slice(col - 3, col + 4).trim());
        assert.ok(above && below, `no rim round a lens at yaw ${yaw}, ${screen.width} wide`);
      }
    }
  }
});

test('nothing is ringed from behind', () => {
  for (const yaw of [2.4, Math.PI, -2.4]) {
    assert.equal(view(yaw, screens[0]).lines.join('').trim(), '', `rims at yaw ${yaw}`);
  }
});
