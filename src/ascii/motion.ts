/**
 * Whether the drawings may move by themselves: not if the system asks for less
 * motion, and not once the visitor has paused them.
 */
const KEY = 'motion';

export function motionOff(): boolean {
  return document.documentElement.dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Wire the pause buttons and bring back what the visitor chose last time. */
export function initMotion(): void {
  const buttons = document.querySelectorAll<HTMLElement>('[data-motion-toggle]');
  const set = (off: boolean) => {
    if (off) document.documentElement.dataset.motion = 'off';
    else delete document.documentElement.dataset.motion;
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(off)));
  };
  const recall = () => {
    try {
      set(localStorage.getItem(KEY) === 'off');
    } catch {
      /* private mode: nothing was kept */
    }
  };
  recall();
  // A page brought back by the Back button takes up what has been chosen since.
  window.addEventListener('pageshow', (event) => event.persisted && recall());
  buttons.forEach((button) =>
    button.addEventListener('click', () => {
      const off = document.documentElement.dataset.motion !== 'off';
      set(off);
      try {
        localStorage.setItem(KEY, off ? 'off' : 'on');
      } catch {
        /* private mode: the choice holds for this page view */
      }
    }),
  );
}
