/**
 * Print a cloud as the site would draw it, without a browser.
 *
 *     node tools/qa/ascii.mjs public/head.bin YAW [COLS] [ROWS] [--dark]
 */
import { readFileSync } from 'node:fs';
import { parseCloud } from '../../src/ascii/cloud.ts';
import { createGrid, clearGrid, draw, fillGaps, toRows } from '../../src/ascii/raster.ts';

const [file, yaw = '0', cols = '100', rows = '58'] = process.argv.slice(2);
const bytes = readFileSync(file);
const cloud = parseCloud(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const grid = createGrid(Number(cols), Number(rows));
clearGrid(grid);
const perUnit = Number(rows) / 4.2;
draw(grid, cloud, {
  yaw: Number(yaw),
  pitch: 0,
  roll: 0,
  x: grid.cols / 2,
  y: grid.rows / 2,
  scaleX: perUnit / 0.59,
  scaleY: perUnit,
  distance: 9,
});
fillGaps(grid);
console.log(toRows(grid, process.argv.includes('--dark')).plain.join('\n'));
