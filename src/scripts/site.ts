/** Start everything on the page that moves or answers. */
import { loadCloud } from '../ascii/cloud';
import { HEAD_VIEW, headCell } from '../ascii/headview';
import { DRAWINGS, type DrawingName } from '../ascii/drawings';
import { initMotion } from '../ascii/motion';
import { headSubject, wireSubject } from '../ascii/subjects';
import { mountView } from '../ascii/view';
import { initContactForm } from './contactform';
import { initTerminal } from './terminal';
import { initTheme } from './theme';

function mountHead() {
  const canvas = document.querySelector<HTMLCanvasElement>('canvas[data-head]');
  if (!canvas) return;
  loadCloud('/head.bin').then(
    (cloud) => mountView(canvas, headSubject(cloud), { cell: headCell, height: HEAD_VIEW.units, spin: 0.55, yaw: -0.45, print: true, linger: true }),
    (error) => {
      console.error('head not drawn', error);
      const photo = new Image(400, 400);
      photo.src = '/eric.jpg';
      photo.alt = canvas.dataset.photo ?? '';
      photo.className = 'hero__photo';
      canvas.closest('figure')?.replaceChildren(photo);
    },
  );
}

/** Project objects are built only when they come near the screen. */
function mountObjects() {
  const near = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        near.unobserve(entry.target);
        const canvas = entry.target as HTMLCanvasElement;
        mountView(canvas, wireSubject(DRAWINGS[canvas.dataset.model as DrawingName]()), { cell: 11, rock: 0.28, yaw: 0, pitch: 0 });
      }
    },
    { rootMargin: '300px' },
  );
  document.querySelectorAll('canvas[data-model]').forEach((canvas) => near.observe(canvas));
}

/** Mark the layer being read in the side view of the stack. */
function markLayer() {
  const links = document.querySelectorAll<HTMLElement>('[data-rail]');
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const layer = (entry.target as HTMLElement).dataset.layer;
        links.forEach((link) => link.setAttribute('aria-current', String(link.dataset.rail === layer)));
      }
    },
    { rootMargin: '-30% 0px -60% 0px' },
  );
  document.querySelectorAll('[data-layer]').forEach((layer) => seen.observe(layer));
}

let running = false;
async function wakeRobot() {
  if (running) return;
  running = true;
  try {
    const { playShow } = await import('../egg/show');
    await playShow();
  } finally {
    running = false;
  }
}

// Motion first, so that nothing starts moving for someone who paused it.
for (const start of [initTheme, initMotion, mountHead, mountObjects, markLayer, initContactForm, () => initTerminal(wakeRobot)]) {
  try {
    start();
  } catch (error) {
    console.error('part of the page did not start', error);
  }
}
document.querySelectorAll('[data-robot]').forEach((button) => button.addEventListener('click', wakeRobot));
