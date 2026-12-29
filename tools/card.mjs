/**
 * The social sharing card is the first screen of the site itself, so it can
 * never say anything the site does not. It is published, so it is taken from a
 * build of its own that holds nothing unreleased.
 *   node tools/card.mjs      (writes public/og.png)
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { misframed } from './frame.mjs';
import { buildPublic, serve, traces, unreleasedPhrases } from './public.mjs';
import { openBrowser, pose, settled } from './qa/browser.mjs';

const out = resolve(import.meta.dirname, '../public/og.png');
const site = resolve(import.meta.dirname, '../.local/card-site');
buildPublic(site);
assert.deepEqual(traces(site, unreleasedPhrases()), [], 'the build for the card shows unreleased work');

const server = await serve(site);
const browser = await openBrowser('card');
try {
  const page = await browser.newPage();
  // Drawn at two thirds size and scaled up, so the characters are large enough
  // to be seen as characters when the card is shown small.
  await page.setViewport({ width: 800, height: 420, deviceScaleFactor: 1.5 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await page.goto(server.url, { waitUntil: 'networkidle0' });
  await page.addStyleTag({
    content: `
      .nav, .hero__actions, .hero__figure figcaption, .hero__lead { display: none !important; }
      .hero { min-height: 420px !important; height: 420px; grid-template-columns: auto minmax(0, 1fr) !important; column-gap: 0 !important; padding-block: 0 !important; }
      .hero__name { font-size: 3.27rem !important; }
      .hero__role { font-size: 1.04rem !important; line-height: 1.45; max-width: 320px !important; }
      .hero__head { height: 393px !important; }
      /* The card is narrow enough for the phone's arrangement, which stacks everything. */
      .hero__words { display: block !important; container-type: normal !important; }
      .hero__figure { order: 0 !important; }
    `,
  });
  await settled(page);
  await page.waitForFunction(() => document.querySelector('canvas[data-head]').dataset.pose, { polling: 'raf' });
  await pose(page, 'canvas[data-head]', -0.2, 0.06);
  const boxes = await page.evaluate(() => {
    const box = (node) => {
      const { left, right, top, bottom } = node.getBoundingClientRect();
      return { left, right, top, bottom, size: parseFloat(getComputedStyle(node).fontSize) };
    };
    const head = document.querySelector('canvas[data-head]');
    return {
      width: innerWidth,
      height: innerHeight,
      head: head && box(head),
      lines: [...document.querySelectorAll('.hero__name span')].map(box),
    };
  });
  assert.deepEqual(misframed(boxes), [], 'the card is not fit to publish');
  await page.screenshot({ path: out });
  console.log(out);
} finally {
  await browser.close();
  server.close();
}
