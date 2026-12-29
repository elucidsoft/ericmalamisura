import assert from 'node:assert/strict';
import test from 'node:test';
import { WRITER, auditSet, briefHash, fault, hash, literalProse } from './rules.mjs';

const briefs = { hero: { about: 'facts', items: { 'a.b': { say: 'greet {name}', max: 30 } } } };
const written = (value) => `${JSON.stringify({ 'a.b': value })}\n`;
const stampFor = (source, extra = {}) => ({
  ...WRITER,
  text: hash(source),
  briefs: { 'a.b': briefHash(briefs.hero, briefs.hero.items['a.b']) },
  ...extra,
});

test('text from the writer passes', () => {
  const source = written('Hello {name}');
  assert.deepEqual(auditSet(briefs, source, stampFor(source)), []);
});

test('a hand edit is refused', () => {
  const stamp = stampFor(written('Hello {name}'));
  assert.match(auditSet(briefs, written('Howdy {name}'), stamp).join(), /changed after the writer/);
});

test('another writer or effort is refused', () => {
  const source = written('Hello {name}');
  assert.match(auditSet(briefs, source, stampFor(source, { model: 'other' })).join(), /not claude-haiku-5-5/);
  assert.match(auditSet(briefs, source, stampFor(source, { effort: 'low' })).join(), /at max/);
});

test('a changed brief, a lost slot and a long line are refused', () => {
  const source = written('Hello');
  assert.match(auditSet(briefs, source, stampFor(source)).join(), /must contain \{name\}/);
  const long = written(`Hello {name} ${'x'.repeat(40)}`);
  assert.match(auditSet(briefs, long, stampFor(long)).join(), /limit is 30/);
  const stale = { hero: { about: 'new facts', items: briefs.hero.items } };
  const ok = written('Hello {name}');
  assert.match(auditSet(stale, ok, stampFor(ok)).join(), /brief changed/);
});

test('his years are refused where a brief does not ask for them', () => {
  const source = written('{name}: 30 years of this');
  assert.match(auditSet(briefs, source, stampFor(source)).join(), /years of experience/);
});

test('a label with a full stop is refused', () => {
  const labels = { g: { about: 'a', items: { 'p.x.status': { say: 'status', max: 30, stop: false } } } };
  const source = `${JSON.stringify({ 'p.x.status': 'In production.' })}\n`;
  const stamp = stampFor(source, { briefs: { 'p.x.status': briefHash(labels.g, labels.g.items['p.x.status']) } });
  assert.match(auditSet(labels, source, stamp).join(), /full stop/);
});

test('talk of vibe coding is refused', () => {
  const source = written('{name} vibe coded it');
  assert.match(auditSet(briefs, source, stampFor(source)).join(), /worn-out word "vibe"/);
});

test('a description that repeats the name printed beside it is refused', () => {
  const item = { say: 'describe open', max: 40, beside: 'open' };
  assert.match(fault(item, 'open Ori: read its page'), /printed beside it/);
  assert.match(fault(item, 'Open: read a page'), /printed beside it/);
  assert.equal(fault(item, 'Read the page of a project.'), null);
  assert.equal(fault(item, 'Open the page of a project.'), null);
});

test('a picture drawn in characters is refused where words are asked for', () => {
  const item = { say: 'describe the drawing', max: 80 };
  assert.match(fault(item, 'A graph:\n a b\n v v'), /running text/);
  assert.match(fault(item, 'A graph:   a   b'), /running text/);
  assert.equal(fault(item, 'A graph of two inputs and one sum.'), null);
});

test('prose typed into a template is refused', () => {
  assert.deepEqual(literalProse('---\n---\n<p>Read my work</p>', 'astro'), ['Read my work']);
  assert.deepEqual(literalProse('---\n---\n<img alt="A portrait" />', 'astro'), ['A portrait']);
  assert.deepEqual(literalProse('---\n---\n{open && <b>Hi there</b>}', 'astro'), ['Hi there']);
  assert.deepEqual(literalProse("const x = 'Send me a note';", 'ts'), ['Send me a note']);
});

test('markup, data and styles are not prose', () => {
  const page = '---\nimport A from "./a";\n---\n<p class="one two three">{t("a.b")}</p>\n<style>p { color: red }</style>\n<span>&gt;_</span>';
  assert.deepEqual(literalProse(page, 'astro'), []);
  assert.deepEqual(literalProse("el.closest('[data-a] > .b');\nconst id = 'site-terminal';", 'ts'), []);
});

test('British spellings are refused, and American words that look like them are not', () => {
  for (const line of ['Pick a colour', 'The catalogue lists them', 'It initialises once', 'A grey box']) {
    assert.match(fault({ say: 'x', max: 60 }, line), /British spelling/, line);
  }
  for (const line of ['Pick a color', 'The catalog lists them', 'An optimistic programmer uses judgment', 'Analysis of a promise']) {
    assert.equal(fault({ say: 'x', max: 60 }, line), null, line);
  }
});

test('a description that does not open as asked, or is filler, is refused', () => {
  const meta = () => ({ say: 'describe the page', max: 120 });
  const drawing = { say: 'describe it', max: 90, opens: 'Drawing in text characters:' };
  assert.equal(fault(drawing, 'Drawing in text characters: a stopwatch.'), null);
  assert.match(fault(drawing, 'A stopwatch drawn in characters.'), /must start with/);
  assert.match(fault(drawing, 'Drawing in text characters: A stopwatch.'), /lower case/);
  const sentence = { say: 'say it', max: 90, stop: true };
  assert.match(fault(sentence, 'I build compilers'), /full stop/);
  assert.match(fault(meta(), 'My project, Ori, is a compiler.'), /filler/);
  const required = { say: 'give the figure', max: 90, has: ['four times'] };
  assert.equal(fault(required, 'It takes four times as long'), null);
  assert.match(fault(required, 'It takes much longer'), /must say "four times"/);
  assert.match(fault(meta(), 'Project page for Heliograph, a game engine.'), /filler/);
  assert.match(fault(meta(), 'Heliograph, with an overview of its features.'), /filler/);
  assert.equal(fault(meta(), 'Heliograph carries path tracing onto Godot 4.8.'), null);
});
