/**
 * A headless Chrome for the screenshot and behaviour checks. It draws on the
 * processor, keeps its profile and temporary files inside .local/, and never
 * opens a window.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const root = resolve(import.meta.dirname, '../..');

export async function openBrowser(name = 'default') {
  const temp = resolve(root, '.local/browser', name);
  mkdirSync(temp, { recursive: true });
  return puppeteer.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
    headless: true,
    userDataDir: resolve(temp, 'profile'),
    env: { ...process.env, TMPDIR: temp },
    args: ['--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run'],
  });
}

/** Wait until the fonts are in and two frames have been drawn. */
export async function settled(page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

/** Turn a character view to a pose and wait until it has been drawn there. */
export async function pose(page, selector, yaw, pitch = 0) {
  await page.$eval(
    selector,
    (canvas, detail) => canvas.dispatchEvent(new CustomEvent('ascii:pose', { detail })),
    { yaw, pitch },
  );
  await page.waitForFunction(
    (sel, want) => document.querySelector(sel).dataset.pose === want,
    { polling: 'raf' },
    selector,
    yaw.toFixed(2),
  );
}
