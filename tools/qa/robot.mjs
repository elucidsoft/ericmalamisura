/**
 * Play the robot's show from start to end, photograph each act, and check that
 * the page is afterwards exactly as it was.
 *   node tools/qa/robot.mjs URL OUTDIR [--width=1440] [--height=900] [--night] [--leaving]
 * With --leaving only the ways out are tried, not the whole show.
 * Exits with 1 if anything went wrong.
 */
import { mkdirSync } from 'node:fs';
import { openBrowser, settled } from './browser.mjs';

const [url, out, ...flags] = process.argv.slice(2);
const flag = (name, fallback) => Number(flags.find((f) => f.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const width = flag('width', 1440);
const height = flag('height', 900);
const night = flags.includes('--night');
const leaving = flags.includes('--leaving');
const problems = [];

mkdirSync(out, { recursive: true });
const browser = await openBrowser(`robot-${width}${night ? '-night' : ''}`);

const until = (page, act, at = 0) =>
  page.waitForFunction(
    (name, seconds) => {
      const show = document.querySelector('.show');
      return show?.dataset.act === name && Number(show.dataset.at ?? 0) >= seconds;
    },
    { polling: 'raf', timeout: 120_000 },
    act,
    at,
  );

/** Everything of the page that the show could have left changed. */
const state = (page) =>
  page.evaluate(() =>
    JSON.stringify({
      html: document.documentElement.getAttribute('style'),
      show: document.documentElement.dataset.show ?? null,
      body: [...document.body.children].map((n) => [n.tagName, n.getAttribute('style'), n.hasAttribute('inert')]),
      text: document.body.innerText,
      scroll: window.scrollY,
    }),
  );

/** Report each part of the page that is not as it was. */
async function compare(page, before, when) {
  const was = JSON.parse(before);
  const is = JSON.parse(await state(page));
  for (const key of Object.keys(was)) {
    const [a, b] = [JSON.stringify(was[key]), JSON.stringify(is[key])];
    if (a === b) continue;
    let i = 0;
    while (a[i] === b[i]) i++;
    problems.push(`after ${when}, ${key} differs: ${a.slice(Math.max(0, i - 40), i + 80)} became ${b.slice(Math.max(0, i - 40), i + 80)}`);
  }
}

/** The whole show, act by act. */
async function watch(page, before, shot) {
  await shot('00-before');
  await page.click('[data-robot]');
  await page.evaluate(() => {
    const spent = (window.frameTimes = {});
    let last = performance.now();
    const tick = (now) => {
      const act = document.querySelector('.show')?.dataset.act;
      if (act) (spent[act] ??= []).push(now - last);
      last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await until(page, 'wake', 3);
  await shot('01-wake');
  await page.click('.show__panel .show__button');

  await until(page, 'collapse', 2.2);
  await shot('02-collapse');
  await until(page, 'collapse', 5);
  // Grab a handful off the floor and fling it.
  await page.mouse.move(width * 0.3, height - 40);
  await page.mouse.down();
  await page.mouse.move(width * 0.45, height * 0.45, { steps: 8 });
  await page.mouse.move(width * 0.65, height * 0.3, { steps: 6 });
  await shot('03-grabbed');
  await page.mouse.up();
  await until(page, 'collapse', 9);
  await shot('04-gravity');
  await until(page, 'collapse', 14.8);
  await shot('05-whirl');

  await until(page, 'assemble', 2.4);
  await shot('06-assembling');
  await until(page, 'assemble', 7);
  await shot('07-giant');
  await until(page, 'summon', 4.4);
  await shot('08-head');

  await until(page, 'fight', 0.5);
  const started = await page.evaluate(() => performance.now());
  await page.mouse.move(width * 0.34, height * 0.42);
  await page.mouse.down();
  await until(page, 'fight', 1.6);
  await shot('09-lasers');
  await until(page, 'fight', 4.5);
  await shot('10-fighting');
  const rate = await page.evaluate((from) => ((performance.now() - from) / 1000).toFixed(1), started);
  console.log(`4 seconds of the fight took ${rate}s of clock`);
  await page.mouse.up();

  await until(page, 'refuse', 4.6);
  await shot('11-refused');
  await until(page, 'refuse', 8.8);
  await shot('12-test-failed');
  await until(page, 'refuse', 10.5);
  await shot('13-burst');
  await until(page, 'restore', 2.4);
  await shot('14-restoring');
  await page.waitForFunction(() => document.querySelector('.show')?.dataset.act === 'end', { polling: 'raf', timeout: 60_000 });
  await shot('15-end');
  const times = await page.evaluate(() =>
    Object.entries(window.frameTimes).map(([act, all]) => `${act} ${all.sort((a, b) => a - b)[all.length >> 1].toFixed(0)} ms`),
  );
  console.log('middle frame time by act:', times.join(', '));
  console.log('end note:', await page.$eval('.show__panel', (n) => n.innerText.replace(/\s+/g, ' ')));

  const buttons = await page.$$('.show__panel .show__button');
  await buttons.at(-1).click();
  await settled(page);
  if (await page.$('.show')) problems.push('the show did not close');
  await compare(page, before, 'the show');
  await shot('16-after');
}

async function open(motion) {
  const page = await browser.newPage();
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  await page.setViewport({ width, height });
  await page.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: night ? 'dark' : 'light' },
    { name: 'prefers-reduced-motion', value: motion },
  ]);
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; } .bot__look { animation: none !important; }' });
  await settled(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settled(page);
  return page;
}

try {
  const page = await open('no-preference');
  const before = await state(page);
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
  if (!leaving) await watch(page, before, shot);

  // Leaving in the middle of the collapse.
  await page.click('[data-robot]');
  await until(page, 'wake', 2);
  await page.click('.show__panel .show__button');
  await until(page, 'collapse', 3);
  await page.keyboard.press('Escape');
  await settled(page);
  if (await page.$('.show')) problems.push('Escape did not close the show');
  await compare(page, before, 'Escape');

  // Skipping ahead lands on the end note.
  await page.click('[data-robot]');
  await until(page, 'wake', 2);
  await page.click('.show__panel .show__button');
  await until(page, 'collapse', 3);
  await page.evaluate(() => document.querySelectorAll('.show__bar .show__button')[1].click());
  await page.waitForFunction(() => document.querySelector('.show')?.dataset.act === 'end', { polling: 'raf', timeout: 60_000 });
  await page.keyboard.press('Escape');
  await settled(page);
  await compare(page, before, 'skipping');
  await page.close();

  const calm = await open('reduce');
  const still = await state(calm);
  await calm.click('[data-robot]');
  await calm.waitForSelector('.show__panel li');
  await settled(calm);
  await calm.screenshot({ path: `${out}/17-told.png` });
  await calm.keyboard.press('Escape');
  await settled(calm);
  await compare(calm, still, 'the told version');
} catch (error) {
  problems.push(error.message);
} finally {
  await browser.close();
}

if (problems.length) {
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log(leaving ? 'every way out left the page as it was found' : 'the show ran through and left the page as it found it');
