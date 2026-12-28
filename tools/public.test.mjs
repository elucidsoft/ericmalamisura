import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { ANNOUNCED } from '../src/content/announced.ts';
import { buildPublic, traces, unreleasedPhrases } from './public.mjs';

const scratch = resolve(import.meta.dirname, '../.local/test-public');

test('a trace of unreleased work is found', () => {
  const folder = resolve(scratch, 'planted');
  mkdirSync(folder, { recursive: true });
  writeFileSync(resolve(folder, 'page.html'), '<p>A stand-in secret &amp; more</p>');
  assert.deepEqual(traces(folder, ['secret & more', 'absent']), ['page.html: secret & more']);
});

test('the public build holds nothing unreleased', () => {
  const out = resolve(scratch, 'site');
  buildPublic(out);
  assert.deepEqual(traces(out, unreleasedPhrases()), []);
  // Announced work is named on the home page and has no page of its own.
  const home = readFileSync(resolve(out, 'index.html'), 'utf8');
  for (const { name, slug } of ANNOUNCED) {
    assert.ok(home.includes(`>${name}</dt>`), `${name} is not listed`);
    assert.ok(!home.includes(`/work/${slug}`), `${slug} is linked`);
  }
});
