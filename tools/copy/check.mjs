/**
 * Refuses the build when site text did not come from the writer: text edited by
 * hand, a brief that changed without a rewrite, or prose typed into a template.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { SETS, auditSet, literalProse } from './rules.mjs';

const root = resolve(import.meta.dirname, '../..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const faults = [];

for (const set of SETS) {
  const missing = [set.briefs, set.text, set.stamp].filter((path) => !existsSync(resolve(root, path)));
  if (set.optional && missing.length === 3) continue;
  if (missing.length) {
    faults.push(`missing: ${missing.join(', ')}`);
    continue;
  }
  auditSet(JSON.parse(read(set.briefs)), read(set.text), JSON.parse(read(set.stamp))).forEach((why) =>
    faults.push(`${set.text}: ${why}`),
  );
}

const source = resolve(root, 'src');
for (const entry of readdirSync(source, { recursive: true, withFileTypes: true })) {
  const kind = extname(entry.name).slice(1);
  if (!entry.isFile() || !['astro', 'ts'].includes(kind)) continue;
  const path = join(entry.parentPath, entry.name);
  for (const text of literalProse(readFileSync(path, 'utf8'), kind)) {
    faults.push(`${relative(root, path)}: text typed into the source: ${JSON.stringify(text)}`);
  }
}

if (faults.length) {
  console.error(`Site text check failed:\n  ${faults.join('\n  ')}\nChange a brief and run: npm run copy`);
  process.exit(1);
}
console.log('site text: written by the writer, nothing typed by hand');
