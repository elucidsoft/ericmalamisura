/**
 * Screenshots of a page, one for each screenful, the way a visitor scrolls it.
 *   node tools/qa/shot.mjs URL OUTDIR [--width=1440] [--height=900] [--screens=N] [--night]
 * Also prints console errors, failed requests and any sideways overflow.
 */
import { mkdirSync } from 'node:fs';
import { openBrowser, pose, settled } from './browser.mjs';

const [url, out, ...flags] = process.argv.slice(2);
const flag = (name, fallback) => Number(flags.find((f) => f.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const width = flag('width', 1440);
const height = flag('height', 900);
const night = flags.includes('--night');
const screens = flag('screens', 24);

mkdirSync(out, { recursive: true });
const browser = await openBrowser(`shot-${width}${night ? '-night' : ''}`);
try {
  const page = await browser.newPage();
  page.on('console', (message) => message.type() === 'error' && console.log('console:', message.text()));
  page.on('pageerror', (error) => console.log('page error:', error.message));
  page.on('response', (response) => response.status() >= 400 && console.log('http', response.status(), response.url()));
  await page.setViewport({ width, height });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: night ? 'dark' : 'light' }]);
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; }' });
  await settled(page);
  if (await page.$('canvas[data-head]')) {
    await page.waitForFunction(() => document.querySelector('canvas[data-head]').dataset.pose, { polling: 'raf' });
    await pose(page, 'canvas[data-head]', -0.45);
  }

  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(`page ${total}px tall, sideways overflow ${overflow}px`);
  for (let y = 0, n = 0; y < total && n < screens; y += height - 60, n++) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('canvas.ascii')].every((canvas) => {
          const box = canvas.getBoundingClientRect();
          return box.bottom <= 0 || box.top >= innerHeight || !box.width || canvas.dataset.pose;
        }),
      { polling: 'raf' },
    );
    await settled(page);
    await page.screenshot({ path: `${out}/${String(n).padStart(2, '0')}.png` });
  }
} finally {
  await browser.close();
}
