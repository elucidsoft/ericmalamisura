/**
 * What a visitor can do with the page, checked in a headless browser: the
 * terminal, the contact form, the view without scripts and the pause button.
 * Nothing is ever sent: the form's requests are stopped in the browser.
 *   node tools/qa/behaviour.mjs URL      (the built site)
 */
import assert from 'node:assert/strict';
import { openBrowser, settled } from './browser.mjs';

const [url] = process.argv.slice(2);
const at = (path) => new URL(path, url).href;
const browser = await openBrowser('behaviour');
let failed = 0;

async function check(name, run, { script = true } = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await page.setViewport({ width: 1280, height: 800 });
    await page.setJavaScriptEnabled(script);
    await page.evaluateOnNewDocument(() => localStorage.clear());
    await run(page);
    assert.deepEqual(errors, []);
    console.log(`ok   ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}: ${error.message}`);
  } finally {
    await page.close();
  }
}

const open = async (page, path = '/') => {
  await page.goto(at(path), { waitUntil: 'networkidle0' });
  await settled(page);
};
const terminalOpen = (page) => page.$eval('#site-terminal', (dialog) => dialog.open);
const focused = (page) => page.evaluate(() => document.activeElement?.closest('#site-terminal') !== null);
/** Type a command and give back the lines it printed. */
async function command(page, line) {
  await page.$eval('[data-terminal-screen]', (screen) => screen.replaceChildren());
  await page.type('[data-terminal-input]', `${line}\n`);
  return page.$$eval('[data-terminal-screen] > *', (lines) => lines.slice(1).map((l) => l.textContent));
}

await check('the terminal keeps the keyboard and closes with backtick or Escape', async (page) => {
  await open(page);
  await page.keyboard.press('Backquote');
  assert.equal(await terminalOpen(page), true);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    // Past the last control the browser's own bars may take focus, never the page behind.
    const outside = await page.evaluate(() => {
      const now = document.activeElement;
      return now !== document.body && !now.closest('#site-terminal');
    });
    assert.equal(outside, false, 'focus reached the page behind');
  }
  await page.focus('[data-terminal-input]');
  await page.keyboard.press('Backquote');
  assert.equal(await terminalOpen(page), false, 'backtick did not close it');
  await page.click('[data-terminal-open]');
  assert.equal(await focused(page), true);
  await page.keyboard.press('Escape');
  assert.equal(await terminalOpen(page), false, 'Escape did not close it');
  assert.equal(await page.evaluate(() => document.activeElement?.matches('[data-terminal-open]')), true, 'focus was not handed back');
});

await check('terminal commands take names as shown and say what is wrong', async (page) => {
  await open(page);
  await page.keyboard.press('Backquote');
  const night = () => page.evaluate(() => document.documentElement.dataset.theme === 'night');
  await command(page, 'theme light');
  assert.equal(await night(), false);
  await command(page, 'theme dark');
  assert.equal(await night(), true);
  await command(page, 'theme dark');
  assert.equal(await night(), true, 'asking for the theme it has must keep it');
  assert.match((await command(page, 'theme pink')).join(' '), /light/);
  for (const word of ['__proto__', 'constructor', 'toString']) assert.ok((await command(page, word)).join('').length, `${word} printed nothing`);
  assert.match((await command(page, 'visit nothing')).join(' '), /nothing/);
  const names = await page.$eval('#terminal-data', (island) => JSON.parse(island.textContent).projects.map((p) => ({ name: p.name, slug: p.slug, url: p.url })));
  const without = names.find((p) => !p.url);
  if (without) assert.match((await command(page, `visit ${without.name}`)).join(' '), new RegExp(without.slug));
  const spaced = names.find((p) => p.slug === 'cloudlayer-io');
  await Promise.all([page.waitForNavigation(), page.type('[data-terminal-input]', 'open cloudlayer\n')]);
  assert.match(page.url(), /\/work\/cloudlayer-io\/$/, 'a short name was not taken');
  await open(page);
  await page.keyboard.press('Backquote');
  await Promise.all([page.waitForNavigation(), page.type('[data-terminal-input]', `open ${spaced.name.toUpperCase()}\n`)]);
  assert.match(page.url(), /\/work\/cloudlayer-io\/$/);
});

await check('the form takes no message of spaces and keeps focus while it sends', async (page) => {
  const posted = [];
  // The first message is made to fail, a later one to arrive. Neither leaves the browser.
  let arrives = false;
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    if (request.method() !== 'POST') return request.continue();
    posted.push(request.url());
    if (!arrives) return request.abort();
    request.respond({ contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"success":true}' });
  });
  await open(page, '/contact/');
  await page.type('#letter-name', '   ');
  await page.type('#letter-email', 'someone@example.com');
  await page.type('#letter-message', '   ');
  await page.click('button[type="submit"]');
  await settled(page);
  assert.equal(posted.length, 0, 'spaces were sent');
  await page.type('#letter-name', 'Someone');
  await page.type('#letter-message', 'Hello');
  await page.focus('button[type="submit"]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-form-status]').textContent === document.querySelector('[data-form-status]').dataset.error, { polling: 'raf' });
  assert.equal(posted.length, 1);
  const seen = await page.$eval('[data-form-status]', (node) => node.getBoundingClientRect().bottom <= innerHeight);
  assert.equal(seen, true, 'the failure is out of sight');
  assert.equal(await page.evaluate(() => document.activeElement?.matches('button[type="submit"]')), true, 'focus was lost');
  arrives = true;
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement?.id === 'sent', { polling: 'raf' });
});

await check(
  'without scripts nothing dead is shown and a sent message is acknowledged',
  async (page) => {
    // No frames are drawn for a page with scripts off, so only the load is awaited.
    const load = (path) => page.goto(at(path), { waitUntil: 'networkidle0' });
    await load('/');
    for (const selector of ['canvas.ascii', '[data-terminal-open]', '[data-theme-toggle]', '[data-motion-toggle]', '[data-robot]', '.needs-script']) {
      const shown = await page.$$eval(selector, (all) => all.filter((node) => node.checkVisibility()).length);
      assert.equal(shown, 0, `${selector} is shown`);
    }
    await load('/contact/?sent=1#sent');
    assert.equal(await page.$eval('#sent', (node) => node.checkVisibility()), true);
    await load('/contact/');
    assert.equal(await page.$eval('#sent', (node) => node.checkVisibility()), false);
  },
  { script: false },
);

await check('the pause button holds the drawings still', async (page) => {
  await open(page);
  await page.waitForFunction(() => document.querySelector('canvas[data-head]').dataset.pose, { polling: 'raf' });
  await page.click('[data-motion-toggle]');
  assert.equal(await page.$eval('[data-motion-toggle]', (b) => b.getAttribute('aria-pressed')), 'true');
  const pose = () => page.$eval('canvas[data-head]', (canvas) => canvas.dataset.pose);
  const frames = (n) => page.evaluate((count) => new Promise((done) => {
    const next = (left) => (left ? requestAnimationFrame(() => next(left - 1)) : done());
    next(count);
  }), n);
  await frames(5);
  const before = await pose();
  await frames(60);
  assert.equal(await pose(), before, 'the head kept turning');
});

await check('the robot show cannot be opened under, and skipping at once still tells the story', async (page) => {
  await open(page);
  await page.click('[data-robot]');
  await page.waitForSelector('.show__button');
  await page.keyboard.press('Backquote');
  assert.equal(await terminalOpen(page), false, 'the terminal opened under the show');
  const buttons = await page.$$('.show__bar .show__button');
  await buttons[0].click();
  assert.equal(await page.evaluate(() => !!document.activeElement?.closest('.show__bar')), false, 'the space bar would press the button again');
  await buttons[1].click();
  await page.waitForSelector('.show__panel li');
  const [said, calm] = await page.evaluate(() => [
    document.querySelector('.show__panel p').textContent,
    JSON.parse(document.getElementById('egg-text').textContent)['egg.calm'],
  ]);
  assert.notEqual(said, calm, 'skipping spoke of reduced motion to someone who did not ask for it');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.show'), { polling: 'raf' });
  assert.equal(await page.evaluate(() => document.activeElement?.matches('[data-robot]')), true, 'focus was not handed back');
});

await check('a paused page tells the robot show in words', async (page) => {
  await open(page);
  await page.click('[data-motion-toggle]');
  await page.click('[data-robot]');
  await page.waitForSelector('.show[data-act="told"] .show__panel li');
});

await check('answering the robot by keyboard leaves no button under the next key press', async (page) => {
  await open(page);
  await page.focus('[data-robot]');
  await page.keyboard.press('Enter');
  const answer = await page.waitForSelector('.show__panel button', { timeout: 60_000 });
  assert.ok(await answer.evaluate((node) => node.getAttribute('aria-describedby')), 'the question is not read with its answers');
  await answer.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.show__panel button'), { polling: 'raf' });
  assert.equal(await page.evaluate(() => document.activeElement?.matches('.show')), true, 'focus is on a control');
});

await check('a drawing dragged hard never turns edge on', async (page) => {
  await open(page);
  const canvas = await page.waitForSelector('canvas[data-model]');
  await canvas.scrollIntoView();
  await page.waitForFunction(() => document.querySelector('canvas[data-model]').dataset.pose, { polling: 'raf' });
  const box = await canvas.boundingBox();
  const middle = box.y + box.height / 2;
  for (const way of [1, -1]) {
    await page.mouse.move(box.x + box.width / 2, middle);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + way * 600, middle, { steps: 20 });
    await settled(page);
    await settled(page);
    const turned = Number(await page.$eval('canvas[data-model]', (node) => node.dataset.pose));
    await page.mouse.up();
    assert.ok(Math.abs(turned - 0.25) <= 0.81, `turned to ${turned}`);
  }
});

await check('a click on the terminal screen leaves the prompt listening', async (page) => {
  await open(page);
  await page.keyboard.press('Backquote');
  await page.click('[data-terminal-screen]');
  await page.keyboard.type('help');
  assert.equal(await page.$eval('[data-terminal-input]', (input) => input.value), 'help');
});

await check('a page brought back shows the theme and pause chosen since', async (page) => {
  await open(page);
  await page.click('[data-theme-toggle]');
  await page.click('[data-motion-toggle]');
  await page.evaluate(() => (window.kept = true));
  await open(page, '/contact/');
  // Twice each: the choice stored last is the edition and the motion the page began with.
  for (const control of ['[data-theme-toggle]', '[data-theme-toggle]', '[data-motion-toggle]', '[data-motion-toggle]']) await page.click(control);
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => location.pathname === '/' && !document.documentElement.dataset.theme && !document.documentElement.dataset.motion, { polling: 'raf', timeout: 30_000 });
  assert.equal(await page.evaluate(() => window.kept), true, 'the page was loaded anew, so nothing was tried');
});

await check('the end card keeps its buttons in view on the smallest phones', async (page) => {
  for (const [width, height] of [[320, 568], [568, 320]]) {
    await page.setViewport({ width, height });
    await open(page);
    await page.$eval('[data-robot]', (button) => button.click());
    await page.waitForSelector('.show__panel button');
    await page.$eval('.show__panel button', (button) => button.click());
    await page.waitForFunction(() => Number(document.querySelector('.show')?.dataset.at) > 1 && document.querySelector('.show').dataset.act === 'collapse', { polling: 'raf', timeout: 60_000 });
    await page.$$eval('.show__bar button', (buttons) => buttons[1].click());
    await page.waitForFunction(() => document.querySelector('.show')?.dataset.act === 'end', { polling: 'raf', timeout: 90_000 });
    const hidden = await page.$$eval('.show__panel button', (buttons) => {
      const card = document.querySelector('.show__panel').getBoundingClientRect();
      return buttons.map((b) => b.getBoundingClientRect()).filter((r) => r.top < Math.max(0, card.top) || r.bottom > Math.min(innerHeight, card.bottom)).length;
    });
    assert.equal(hidden, 0, `${hidden} buttons out of view at ${width}x${height}`);
    await page.keyboard.press('Escape');
  }
});

await check('the link back to the top goes all the way', async (page) => {
  await open(page, '/contact/');
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.click('footer a[href="#top"]');
  await page.waitForFunction(() => scrollY === 0, { polling: 'raf', timeout: 10_000 });
});

await check('text set twice as large pushes nothing out of the window', async (page) => {
  const browserSettings = await page.createCDPSession();
  await browserSettings.send('Page.enable');
  await browserSettings.send('Page.setFontSizes', { fontSizes: { standard: 32 } });
  await page.setViewport({ width: 1280, height: 800 });
  await open(page);
  const [root, over, edge] = await page.evaluate(() => [
    getComputedStyle(document.documentElement).fontSize,
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
    document.querySelector('[data-theme-toggle]').getBoundingClientRect().right - innerWidth,
  ]);
  assert.equal(root, '32px', 'the larger text did not take');
  assert.ok(over <= 0 && edge <= 0, `${over}px too wide, a header button ${edge}px past the edge`);
});

await check('the surname fits its column at every width', async (page) => {
  for (const [width, height] of [[320, 640], [390, 844], [844, 390], [1024, 768], [1440, 900]]) {
    await page.setViewport({ width, height });
    await open(page);
    const [over, past] = await page.evaluate(() => {
      const spans = [...document.querySelectorAll('.hero__name span')];
      const column = document.querySelector('.hero__name').getBoundingClientRect().right;
      // A span is as wide as its column; the text in it is what may stick out.
      const ink = spans.map((span) => {
        const range = document.createRange();
        range.selectNodeContents(span);
        return range.getBoundingClientRect().right;
      });
      return [document.documentElement.scrollWidth - document.documentElement.clientWidth, Math.max(...ink) - column];
    });
    assert.ok(over <= 0, `the page scrolls ${over}px sideways at ${width}`);
    assert.ok(past <= 1, `the name sticks out ${past}px at ${width}`);
  }
});

await check('a paused page asks for no more frames', async (page) => {
  await page.evaluateOnNewDocument(() => {
    const ask = window.requestAnimationFrame.bind(window);
    window.asked = 0;
    window.requestAnimationFrame = (run) => {
      window.asked++;
      return ask(run);
    };
    window.nextFrame = () => new Promise((done) => ask(done));
  });
  await open(page);
  await page.waitForFunction(() => document.querySelector('canvas[data-head]').dataset.pose, { polling: 'raf' });
  await page.click('[data-motion-toggle]');
  const asked = await page.evaluate(async () => {
    for (let i = 0; i < 10; i++) await window.nextFrame();
    const before = window.asked;
    for (let i = 0; i < 30; i++) await window.nextFrame();
    return window.asked - before;
  });
  // The tool that waits for frames asks for some of its own, the page for none.
  assert.ok(asked <= 2, `${asked} frames were asked for`);
});

await check('the terminal fits a window zoomed four times', async (page) => {
  await page.setViewport({ width: 320, height: 256 });
  await open(page);
  await page.keyboard.press('Backquote');
  await command(page, 'help');
  const out = await page.evaluate(() =>
    ['[data-terminal-close]', '[data-terminal-input]'].filter((selector) => {
      const box = document.querySelector(selector).getBoundingClientRect();
      return box.top < 0 || box.bottom > innerHeight;
    }),
  );
  assert.deepEqual(out, []);
});

await check('a tiny window keeps the show clear of its own controls', async (page) => {
  await page.setViewport({ width: 320, height: 256 });
  await open(page);
  await page.click('[data-robot]');
  await page.waitForSelector('.show__panel .show__button', { visible: true });
  const [panel, bar] = await page.evaluate(() => ['.show__panel', '.show__bar'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()));
  assert.ok(panel.top >= bar.bottom, `the box starts ${bar.bottom - panel.top}px under the controls`);
});

await check('the keyboard stays on the show while it plays', async (page) => {
  await open(page);
  await page.focus('[data-robot]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.show');
  const dropped = await page.evaluate(
    () =>
      new Promise((done) => {
        const acts = new Set();
        const step = () => {
          const act = document.querySelector('.show')?.dataset.act;
          if (document.activeElement === document.body) acts.add(act);
          if (act === 'refuse') return done([...acts]);
          requestAnimationFrame(step);
        };
        step();
      }),
  );
  assert.deepEqual(dropped, []);
});

await check('paper gets the words and none of the screen', async (page) => {
  await open(page);
  await page.emulateMediaType('print');
  const shown = await page.$$eval('.skip, .nav__tools, canvas.ascii, .needs-script', (all) => all.filter((node) => node.checkVisibility()).length);
  assert.equal(shown, 0);
});

await check('the photograph stands in when the head does not arrive', async (page) => {
  await page.setRequestInterception(true);
  page.on('request', (request) => (request.url().endsWith('/head.bin') ? request.abort() : request.continue()));
  await open(page);
  await page.waitForSelector('.hero__photo', { visible: true });
  assert.equal(await page.$('canvas[data-head]'), null);
});

await check('every drawing that can be turned can be reached by keyboard', async (page) => {
  await open(page);
  const out = await page.$$eval('canvas.ascii', (all) => all.filter((node) => node.tabIndex < 0).length);
  assert.equal(out, 0);
});

await check('going back leaves the show', async (page) => {
  await open(page);
  await page.click('.nav__links a[href="/#work"]');
  await page.click('[data-robot]');
  await page.waitForSelector('.show__button');
  await page.goBack();
  await page.waitForFunction(() => !document.querySelector('.show'), { polling: 'raf', timeout: 10_000 });
});

await browser.close();
process.exitCode = failed ? 1 : 0;
