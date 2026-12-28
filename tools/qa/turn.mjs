/**
 * The head on the home page from all round, one picture for each angle.
 *   node tools/qa/turn.mjs URL OUTDIR [--night]
 */
import { mkdirSync } from 'node:fs';
import { openBrowser, pose, settled } from './browser.mjs';

const [url, out, ...flags] = process.argv.slice(2);
const night = flags.includes('--night');
const ANGLES = [0, -0.6, -1.57, 3.14, 1.57, 0.6];

mkdirSync(out, { recursive: true });
const browser = await openBrowser(`turn${night ? '-night' : ''}`);
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log('page error:', error.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: night ? 'dark' : 'light' }]);
  await page.goto(url, { waitUntil: 'networkidle0' });
  await settled(page);
  await page.waitForFunction(() => document.querySelector('canvas[data-head]').dataset.pose, { polling: 'raf' });
  const head = await page.$('canvas[data-head]');
  for (const [i, yaw] of ANGLES.entries()) {
    await pose(page, 'canvas[data-head]', yaw);
    await head.screenshot({ path: `${out}/${i}.png` });
  }
} finally {
  await browser.close();
}
