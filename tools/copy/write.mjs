/**
 * Have the site's text written. Only the strings whose brief is new or changed
 * are sent to the writer; the rest stay as they are.
 *
 *     node tools/copy/write.mjs
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { SETS, WRITER, briefHash, fault, hash } from './rules.mjs';

const root = resolve(import.meta.dirname, '../..');
const AT_ONCE = 4;
// A whole page in one call can outrun what a reply may hold.
const BATCH = 8;

const VOICE = `You write every word on Eric Malamisura's portfolio website.
Write plain, specific, confident English in sentence case. Active voice. American spelling. Use the serial comma and hyphenate compound modifiers.
Write the way an experienced engineer explains their own work: where the facts give a reason or a trade-off, say it, joining the sentences with because, so, or which.
Vary sentence length. Never write a paragraph as a row of short one-fact sentences. No slogans and no closing flourishes.
Never supply a reason, a trade-off, a mechanic or a feature of your own: what the facts do not give is not said.
Never set 'my project' beside a project's name. Do not explain basic technical terms to the reader. Do not use contractions, except where the robot or the terminal is speaking.
No marketing filler and no hype words. No em dashes, en dashes, middle dots or arrows. Exclamation marks only for a joke.
Use only the facts you are given. Never invent numbers, awards, users or claims.
Eric has been a software developer for 30 years. He uses AI to speed that work up; the design, the judgment and the standards are his. Say so only where an item asks, never as an extra clause on another line.
State the number of years only where an item asks for it; never use it, or anything else about him, to fill a line.
Use 'my' for what is his, such as a project or a company, and never in front of the parts of a product: write 'the public API', not 'my public API'.
His compiler, and the programming language it replaced, are both called Ori. Never write OriLang.
Never write anything that could read as though the AI does the engineering for him or he does not understand his own code.
Write in the first person on the pages, unless an item asks for the third person; descriptions for search engines and screen readers are third person.
Each item says what its text must convey and its maximum length in characters. Stay under the maximum.
Keep any {placeholder} exactly as written. Code identifiers such as @obliterate stay exactly as written.
Return every requested key.`;

function ask(prompt, schema) {
  return new Promise((done, failed) => {
    const child = spawn(
      'claude',
      [
        '-p', '--model', WRITER.model, '--effort', WRITER.effort, '--safe-mode', '--tools', '',
        '--no-session-persistence', '--output-format', 'json',
        '--system-prompt', VOICE, '--json-schema', JSON.stringify(schema),
      ],
      { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] },
    );
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => (out += chunk));
    child.stderr.on('data', (chunk) => (err += chunk));
    child.on('error', failed);
    child.on('close', (code) => {
      try {
        const reply = JSON.parse(out);
        if (!Object.keys(reply.modelUsage ?? {}).includes(WRITER.model)) throw new Error('another model answered');
        if (!reply.structured_output) throw new Error(reply.result || 'no structured output');
        done(reply.structured_output);
      } catch (error) {
        failed(new Error(`writer exited ${code}: ${error.message} ${err.slice(0, 300)}`));
      }
    });
    child.stdin.end(prompt);
  });
}

async function writeGroup(name, group, keys, accepted) {
  for (let at = 0; at < keys.length; at += BATCH) await writeBatch(name, group, keys.slice(at, at + BATCH), accepted);
}

/** Have these items written and add them to what is accepted so far. */
async function writeBatch(name, group, keys, accepted) {
  let open = keys;
  let complaint = '';
  for (let round = 0; round < 4 && open.length; round++) {
    const items = Object.fromEntries(open.map((key) => [key, group.items[key]]));
    const schema = {
      type: 'object',
      properties: Object.fromEntries(open.map((key) => [key, { type: 'string' }])),
      required: open,
      additionalProperties: false,
    };
    const reply = await ask(
      `Section: ${name}\n\nFacts and setting:\n${group.about}\n\n` +
        `Already written in this section, for consistency:\n${JSON.stringify(accepted)}\n\n` +
        `Write these items (key, what to say, maximum length):\n${JSON.stringify(items, null, 1)}\n${complaint}`,
      schema,
    );
    const problems = [];
    open = open.filter((key) => {
      const why = fault(group.items[key], reply[key]);
      if (why) problems.push(`${key} ${why} (you wrote: ${JSON.stringify(reply[key])})`);
      else accepted[key] = reply[key];
      return Boolean(why);
    });
    complaint = `\nYour last attempt had these problems, fix them:\n${problems.join('\n')}`;
  }
  if (open.length) throw new Error(`${name}: could not get acceptable text for ${open.join(', ')}${complaint}`);
}

const read = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback);

for (const set of SETS) {
  const briefsPath = resolve(root, set.briefs);
  if (!existsSync(briefsPath)) continue;
  const briefs = read(briefsPath);
  const text = read(resolve(root, set.text), {});
  const stamp = read(resolve(root, set.stamp), { briefs: {} });

  const jobs = Object.entries(briefs)
    .map(([name, group]) => ({
      name,
      group,
      keys: Object.keys(group.items).filter(
        (key) => stamp.briefs[key] !== briefHash(group, group.items[key]) || fault(group.items[key], text[key]),
      ),
    }))
    .filter((job) => job.keys.length);

  const save = () => {
    const ordered = {};
    const hashes = {};
    for (const group of Object.values(briefs)) {
      for (const [key, item] of Object.entries(group.items)) {
        if (text[key] === undefined) continue;
        ordered[key] = text[key];
        hashes[key] = stamp.briefs[key] ?? briefHash(group, item);
      }
    }
    const source = `${JSON.stringify(ordered, null, 2)}\n`;
    mkdirSync(dirname(resolve(root, set.text)), { recursive: true });
    writeFileSync(resolve(root, set.text), source);
    writeFileSync(
      resolve(root, set.stamp),
      `${JSON.stringify({ ...WRITER, text: hash(source), briefs: hashes }, null, 2)}\n`,
    );
  };

  let next = 0;
  const failures = [];
  const worker = async () => {
    while (next < jobs.length) {
      const { name, group, keys } = jobs[next++];
      const written = {};
      try {
        await writeGroup(name, group, keys, written);
      } catch (error) {
        failures.push(error.message);
      }
      for (const [key, value] of Object.entries(written)) {
        text[key] = value;
        stamp.briefs[key] = briefHash(group, group.items[key]);
      }
      save();
      console.log(`${name}: ${Object.keys(written).length} of ${keys.length} written`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  save();
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  }
}
