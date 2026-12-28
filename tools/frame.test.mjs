import assert from 'node:assert/strict';
import { test } from 'node:test';
import { misframed } from './frame.mjs';

const line = (top, over = {}) => ({ left: 40, right: 360, top, bottom: top + 52, size: 52, ...over });
const card = (over = {}) => ({
  width: 800,
  height: 420,
  head: { left: 420, right: 780, top: 10, bottom: 403 },
  lines: [line(80), line(132)],
  ...over,
});

test('a card with the name beside the head passes', () => {
  assert.deepEqual(misframed(card()), []);
});

test('a card with its text squeezed to the edge is refused', () => {
  const squeezed = card({ head: { left: 0, right: 750, top: 0, bottom: 393 }, lines: [line(0, { left: 751, right: 800, bottom: 160 })] });
  assert.deepEqual(misframed(squeezed), ['the name is broken across lines', 'the name runs into the head']);
});

test('a card without the head is refused', () => {
  assert.deepEqual(misframed(card({ head: null })), ['the head is missing or too small']);
});

test('a card that cuts the name off is refused', () => {
  assert.deepEqual(misframed(card({ lines: [line(80, { left: -10 })] })), ['the name leaves the card']);
});
