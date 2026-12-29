/**
 * What counts as properly written site text. Pure functions: strings go in,
 * problems come out.
 */
import { createHash } from 'node:crypto';

export const WRITER = { model: 'claude-haiku-5-5', effort: 'max' };

export const SETS = [
  { briefs: 'copy/briefs.json', text: 'src/content/copy.json', stamp: 'src/content/copy.stamp.json' },
  {
    briefs: 'copy/briefs.private.json',
    text: 'src/content/copy.private.json',
    stamp: 'src/content/copy.private.stamp.json',
    optional: true,
  },
];

export const hash = (value) => createHash('sha256').update(value).digest('hex');

export const briefHash = (group, item) => hash(JSON.stringify([group.about, item.say, item.max]));

const BANNED = /\b(cutting[- ]edge|passionate|leverag\w+|seamless\w*|robust|elevat\w+|delv\w+|game[- ]chang\w+|unlock\w*|empower\w*|vibe\w*)\b/i;

// The site is an American's.
const BRITISH =
  /\b\w*(colour|behaviour|favour|honour|neighbour|catalogue)\w*\b|\b\w*(organis|recognis|initialis|serialis|customis|visualis|synchronis|prioritis|specialis|summaris|optimis)(e|ed|es|er|ing|ation|ations)\b|\b(centred?|centres|licence|programmes?|travelled|modelled|modelling|cancelled|grey|metres?|defence|whilst|amongst|artefacts?|judgement)\b/i;

// A description has to say something of its own, and not repeat its brief.
const FILLER = /\b(project page|an overview of|its features|most telling|my project)\b/i;

/** Why a written string does not satisfy its brief, or null. */
export function fault(item, text) {
  if (typeof text !== 'string' || !text.trim()) return 'is empty';
  if (text.length > item.max) return `is ${text.length} characters, the limit is ${item.max}`;
  // Every item is a line or a paragraph: a picture drawn in characters is read out mark by mark.
  if (/[\n\r\t]| {3}/.test(text)) return 'is laid out over lines or columns, write it as running text';
  if (/[—–·→←]/.test(text)) return 'uses a dash, middle dot or arrow as punctuation';
  if (BANNED.test(text)) return `uses the worn-out word "${text.match(BANNED)[0]}"`;
  if (item.stop === false && /\.$/.test(text)) return 'ends with a full stop, and this is a label';
  if (item.stop === true && !/[.!?]$/.test(text)) return 'must end with a full stop, being a sentence';
  if (item.opens && !text.startsWith(item.opens)) return `must start with "${item.opens}"`;
  if (item.opens && /^\s*[A-Z][a-z]|^\s*A /.test(text.slice(item.opens.length))) return `goes on in lower case after "${item.opens}"`;
  // Printed next to its command's name, so it may not open with that name again.
  const { beside } = item;
  if (beside && new RegExp(`^\\s*[${beside[0]}${beside[0].toUpperCase()}]${beside.slice(1)}(:|\\s+[A-Z])`).test(text)) {
    return `repeats "${beside}", which is already printed beside it`;
  }
  if (FILLER.test(text)) return `is filler ("${text.match(FILLER)[0]}"), say what the thing is and does`;
  if (BRITISH.test(text)) return `uses the British spelling "${text.match(BRITISH)[0]}", write it the American way`;
  // His years are a fact to state where asked, never something to fill a line with.
  if (/\b(30|thirty)[- ]years?\b/i.test(text) && !/\b30\b/.test(item.say)) return 'states his years of experience, which this item does not ask for';
  for (const phrase of item.has ?? []) {
    if (!text.includes(phrase)) return `must say "${phrase}"`;
  }
  for (const slot of item.say.match(/\{[a-z]+\}/g) ?? []) {
    if (!text.includes(slot)) return `must contain ${slot} exactly`;
  }
  return null;
}

/** Faults of a written file against its briefs and the writer's stamp. */
export function auditSet(briefs, textSource, stamp) {
  const faults = [];
  if (stamp.model !== WRITER.model || stamp.effort !== WRITER.effort) {
    faults.push(`written by ${stamp.model} at ${stamp.effort}, not ${WRITER.model} at ${WRITER.effort}`);
  }
  if (stamp.text !== hash(textSource)) faults.push('text was changed after the writer wrote it');
  const text = JSON.parse(textSource);
  const wanted = new Set();
  for (const group of Object.values(briefs)) {
    for (const [key, item] of Object.entries(group.items)) {
      wanted.add(key);
      if (stamp.briefs[key] !== briefHash(group, item)) faults.push(`${key}: brief changed since it was written`);
      const why = fault(item, text[key]);
      if (why) faults.push(`${key}: ${why}`);
    }
  }
  for (const key of Object.keys(text)) if (!wanted.has(key)) faults.push(`${key}: has no brief`);
  return faults;
}

const words = /(^|\s)[A-Za-z][a-z’']+([ ,]+[A-Za-z][a-z’']*){2,}/;

/** Visitor-facing prose typed straight into a template or a script. */
export function literalProse(source, kind) {
  const found = [];
  if (kind === 'astro') {
    let body = source.replace(/^---[\s\S]*?\n---/, '');
    body = body.replace(/<!--[\s\S]*?-->|<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, ' ');
    for (let before = ''; before !== body; ) {
      before = body;
      body = body.replace(/\{[^{}<]*\}/g, ' ');
    }
    for (const [, text] of body.matchAll(/>([^<>{}]*)</g)) {
      const plain = text.replace(/&[a-z]+;/g, ' ').trim();
      if (/[A-Za-z]{2,}/.test(plain)) found.push(plain);
    }
    for (const [, value] of body.matchAll(/\s(?:alt|aria-label|title|placeholder)="([^"]*)"/g)) {
      if (/[A-Za-z]{2,}/.test(value)) found.push(value);
    }
    source = source.match(/^---[\s\S]*?\n---/)?.[0] ?? '';
  }
  for (const line of source.split('\n')) {
    if (/Error\(|console\.|querySelector|\bimport\b|font|not-copy|^\s*(\*|\/\/|\/\*)/.test(line)) continue;
    for (const [, , value] of line.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)) {
      if (words.test(value) && !/[[\]{}=<>#]/.test(value.replace(/\$\{[^}]*\}/g, ''))) found.push(value);
    }
  }
  return found;
}
