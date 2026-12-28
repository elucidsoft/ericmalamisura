/**
 * The head on the home page from all round, one picture for each angle.
 *   node tools/qa/turn.mjs URL OUTDIR [--night]
 */
import { mkdirSync } from 'node:fs';
import { openBrowser, pose, settled } from './browser.mjs';

const [url, out, ...flags] = process.argv.slice(2);
const night = flags.includes('--night');
// Every thirty degrees level, then the sides and back again seen from above and below.
const POSES = [
  ...Array.from({ length: 12 }, (_, i) => [(i * Math.PI) / 6, 0]),
  ...[0.35, -0.35].flatMap((pitch) => [1.57, 2.36, 3.14, 3.93, 4.71, 0].map((yaw) => [yaw, pitch])),
];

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
  for (const [i, [yaw, pitch]] of POSES.entries()) {
    await pose(page, 'canvas[data-head]', yaw, pitch);
    await head.screenshot({ path: `${out}/${i}.png` });
  }
} finally {
  await browser.close();
}
