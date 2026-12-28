/**
 * The site as the public gets it, for anything made from it that will be
 * published: built without the unreleased work and checked for traces of it.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { ANNOUNCED } from '../src/content/announced.ts';

const root = resolve(import.meta.dirname, '..');
const READABLE = new Set(['.html', '.js', '.css', '.json', '.txt', '.xml', '.svg']);
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

export function buildPublic(out) {
  execFileSync('npx', ['astro', 'build', '--outDir', out], {
    cwd: root,
    env: { ...process.env, PUBLIC_VIEW: '1' },
    stdio: 'pipe',
  });
}

const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined);

/** Phrases that only the unreleased work uses, leaving out the names it is announced by. */
export function unreleasedPhrases() {
  const text = read(join(root, 'src/content/copy.private.json')) ?? {};
  const projects = read(join(root, 'src/content/private.json')) ?? [];
  const shared = Object.values(read(join(root, 'src/content/copy.json')) ?? {}).join('\n');
  const phrases = [...Object.values(text), ...projects.flatMap((p) => [p.name, `/work/${p.slug}`])];
  const announced = new Set(ANNOUNCED.map((work) => work.name));
  return [...new Set(phrases)].filter((phrase) => !announced.has(phrase) && !shared.includes(phrase));
}

/** Every phrase found in a readable file under the folder, as "file: phrase". */
export function traces(folder, phrases) {
  return readdirSync(folder, { recursive: true })
    .filter((name) => READABLE.has(extname(name)))
    .flatMap((name) => {
      const content = readFileSync(join(folder, name), 'utf8').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
      return phrases.filter((phrase) => content.includes(phrase)).map((phrase) => `${name}: ${phrase}`);
    });
}

/** Serve a built folder on a free local port until closed. */
export async function serve(folder) {
  const server = createServer((request, response) => {
    let path = decodeURIComponent(new URL(request.url, 'http://local').pathname);
    if (path.endsWith('/')) path += 'index.html';
    try {
      const body = readFileSync(join(folder, path));
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}
