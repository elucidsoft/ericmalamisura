/**
 * Turning, the head must draw no white line across itself: no row or column of
 * characters left empty, and no long stripe that reads as white between darker
 * sides.
 *   node --test tools/head/lines.test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { parseCloud } from '../../src/ascii/cloud.ts';
import { HEAD_VIEW } from '../../src/ascii/headview.ts';
import { clearGrid, createGrid, draw, fillGaps, relieve, toPortrait } from '../../src/ascii/raster.ts';

const FILE = process.env.HEAD_FILE ?? resolve(import.meta.dirname, '../../public/head.bin');
/** The size of the canvas and of a character on a wide window and on a phone. */
const SIZES = [
  { width: 578, height: 702, cell: HEAD_VIEW.wide },
  { width: 390, height: 460, cell: HEAD_VIEW.narrow },
];
const ANGLES = 360;
const RAMP = " .'`:-~=+*cxoX%#&@";

const file = readFileSync(FILE);
const cloud = parseCloud(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength));

/** Call `see` with the grid and its layers of text at every angle and size. */
function turn(see) {
  for (const { width, height, cell } of SIZES) {
    const cellWidth = cell * 0.6;
    const cellHeight = cell * 1.02;
    const grid = createGrid(Math.ceil(width / cellWidth), Math.ceil(height / cellHeight));
    const unit = height / HEAD_VIEW.units;
    for (let step = 0; step < ANGLES; step++) {
      const yaw = (step / ANGLES) * 2 * Math.PI;
      clearGrid(grid);
      draw(grid, cloud, { yaw, pitch: 0, roll: 0, x: grid.cols / 2, y: grid.rows / 2, scaleX: unit / cellWidth, scaleY: unit / cellHeight, distance: 9 });
      fillGaps(grid);
      relieve(grid);
      see(grid, toPortrait(grid, false).layers);
    }
  }
}

/** The longest run, along the lines of one direction, of cells for which `is` holds, stepping over single misses. */
function longest(lines, length, is) {
  let best = 0;
  for (let line = 1; line < lines - 1; line++) {
    let run = 0;
    let missed = 0;
    for (let at = 0; at < length; at++) {
      if (is(line, at)) {
        run++;
        missed = 0;
      } else if (run && !missed) missed = 1;
      else run = missed = 0;
      best = Math.max(best, run);
    }
  }
  return best;
}

const found = { emptyRow: 0, emptyColumn: 0, paleRow: 0, paleColumn: 0 };
turn((grid, layers) => {
  const { cols, rows, hits } = grid;
  const empty = (cell, step) => !hits[cell] && hits[cell - step] && hits[cell + step];
  // How much ink a cell carries: its character's place on the ramp, by the strength it is printed at.
  const ink = (row, col) => {
    for (const { strength, lines } of layers) {
      const place = RAMP.indexOf(lines[row][col]);
      if (place > 0) return place * strength;
    }
    return 0;
  };
  // White to the eye: no more ink than a dash printed at full strength.
  const pale = (here, a, b) => here <= RAMP.indexOf('-') && Math.min(a, b) - here >= 5;
  found.emptyRow = Math.max(found.emptyRow, longest(rows, cols, (row, col) => empty(row * cols + col, cols)));
  found.emptyColumn = Math.max(found.emptyColumn, longest(cols, rows, (col, row) => empty(row * cols + col, 1)));
  found.paleRow = Math.max(found.paleRow, longest(rows, cols, (row, col) => pale(ink(row, col), ink(row - 1, col), ink(row + 1, col))));
  found.paleColumn = Math.max(found.paleColumn, longest(cols, rows, (col, row) => pale(ink(row, col), ink(row, col - 1), ink(row, col + 1))));
});

test('no row or column of characters is left empty', () => {
  assert.ok(found.emptyRow <= 5 && found.emptyColumn <= 5, JSON.stringify(found));
});

test('no long white stripe crosses the head', () => {
  assert.ok(found.paleRow <= 10 && found.paleColumn <= 10, JSON.stringify(found));
});
