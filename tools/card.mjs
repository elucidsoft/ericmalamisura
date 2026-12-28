/**
 * The social sharing card is the first screen of the site itself, so it can
 * never say anything the site does not.
 *   node tools/card.mjs URL      (writes public/og.png)
 */
import { resolve } from 'node:path';
import { openBrowser, pose, settled } from './qa/browser.mjs';

const [url] = process.argv.slice(2);
const out = resolve(import.meta.dirname, '../public/og.png');
const browser = await openBrowser('card');
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.addStyleTag({
    content: `
      .nav, .hero__actions, .hero__figure figcaption, .hero__lead { display: none !important; }
      .hero { min-height: 630px !important; height: 630px; grid-template-columns: 1.05fr 1fr !important; padding-block: 0 !important; }
      .hero__name { font-size: 5.4rem !important; }
      .hero__role { font-size: 1.7rem !important; line-height: 1.45; }
      .hero__head { height: 600px !important; }
    `,
  });
  await settled(page);
  await page.waitForFunction(() => document.querySelector('canvas[data-head]').dataset.pose, { polling: 'raf' });
  await pose(page, 'canvas[data-head]', -0.4);
  await page.screenshot({ path: out });
  console.log(out);
} finally {
  await browser.close();
}
