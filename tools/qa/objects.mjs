/**
 * Every project drawing on the home page, at its resting pose, at the far end
 * of its sway and as far as a hand can turn it, one picture each. Fails if a drawing touches the edge of its
 * canvas at any turn or tilt a visitor can give it.
 *   node tools/qa/objects.mjs URL OUTDIR [--night]
 */
import { mkdirSync } from 'node:fs';
import { openBrowser, pose, settled } from './browser.mjs';

const [url, out, ...flags] = process.argv.slice(2);
const night = flags.includes('--night');
const POSES = [0, -0.28, 0.6];

/** The sides of the canvas that have ink on them. */
function touched(canvas) {
  const { width, height } = canvas;
  const context = canvas.getContext('2d');
  const inked = (x, y, w, h) => context.getImageData(x, y, w, h).data.some((value, i) => i % 4 === 3 && value > 0);
  const sides = { top: [0, 0, width, 2], bottom: [0, height - 2, width, 2], left: [0, 0, 2, height], right: [width - 2, 0, 2, height] };
  return Object.keys(sides).filter((side) => inked(...sides[side]));
}

const clipped = [];
mkdirSync(out, { recursive: true });
const browser = await openBrowser(`objects${night ? '-night' : ''}`);
try {
  const page = await browser.newPage();
  page.on('pageerror', (error) => console.log('page error:', error.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: night ? 'dark' : 'light' }]);
  await page.goto(url, { waitUntil: 'networkidle0' });
  await page.addStyleTag({ content: 'html { scroll-behavior: auto !important; } .nav { position: static !important; }' });
  await settled(page);
  const models = await page.$$eval('canvas[data-model]', (all) => all.map((canvas) => canvas.dataset.model));
  for (const model of models) {
    const selector = `canvas[data-model="${model}"]`;
    const canvas = await page.$(selector);
    await canvas.scrollIntoView();
    await page.waitForFunction((sel) => document.querySelector(sel).dataset.pose, { polling: 'raf' }, selector);
    for (const [i, yaw] of POSES.entries()) {
      await pose(page, selector, yaw, 0);
      await canvas.screenshot({ path: `${out}/${model}-${i}.png` });
    }
    for (const pitch of [-0.6, 0, 0.6]) {
      // A hand stops a drawing this far either side of its resting pose.
      for (const yaw of [-0.6, -0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45, 0.6]) {
        await pose(page, selector, yaw, pitch);
        const edges = await page.$eval(selector, touched);
        if (edges.length) clipped.push(`${model} touches the ${edges.join(' and ')} at yaw ${yaw.toFixed(2)}, pitch ${pitch}`);
      }
    }
  }
  console.log(models.join(' '));
  if (clipped.length) {
    console.log(clipped.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('every drawing stays inside its canvas');
  }
} finally {
  await browser.close();
}
