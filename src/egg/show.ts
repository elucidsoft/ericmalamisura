/**
 * The robot's show: a full-window stage over the page. It never changes the
 * page's content, and leaving at any moment puts everything back as it was.
 */
import './show.css';
import { loadCloud } from '../ascii/cloud';
import { motionOff } from '../ascii/motion';
import { onFrame } from '../ascii/clock';
import { robot } from '../ascii/models';
import { assemble } from './acts/assemble';
import { collapse } from './acts/collapse';
import { fight } from './acts/fight';
import { refuse } from './acts/refuse';
import { restore } from './acts/restore';
import { summon } from './acts/summon';
import { wake } from './acts/wake';
import { Figure } from './figure';
import { Pile } from './letters';
import { Mech } from './mech';
import type { Act, Show } from './show-types';
import { Sound } from './sound';
import { Stage } from './stage';

/** A phone's back gesture, where the browser offers it to a page. */
interface CloseWatcher extends EventTarget {
  destroy(): void;
}

/** The captions the robot says itself; the rest tell what is happening. */
const ROBOT_SPEAKS = /^egg\.(accepted|ignored|lament|taunt\.\d+)$/;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, name: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = name;
  return node;
}

/** Put an element's style attribute back exactly as it was. */
function restyle(node: Element, style: string | null): void {
  // Written first: Chrome leaves an empty attribute when one it has not yet
  // written out is removed.
  node.setAttribute('style', style ?? '');
  if (style === null) node.removeAttribute('style');
}

/** Resolves once the show has been closed and the page is itself again. */
export async function playShow(): Promise<void> {
  const island = document.getElementById('egg-text');
  if (!island) return;
  const lines: Record<string, string> = JSON.parse(island.textContent || '{}');
  const text: Show['text'] = (key, slots = {}) =>
    (lines[key] ?? '').replace(/\{([a-z]+)\}/g, (whole, name) => String(slots[name] ?? whole));

  const headCloud = await loadCloud('/head.bin');
  await document.fonts.load('700 16px "IBM Plex Mono"');

  const opener = document.activeElement as HTMLElement | null;
  const robotButton = document.querySelector('[data-robot]')?.getBoundingClientRect();
  const onScreen = robotButton && robotButton.top < window.innerHeight && robotButton.bottom > 0;
  const window0 = `${window.innerWidth}x${window.innerHeight}`;

  const root = element('div', 'show');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', text('egg.stage'));
  root.tabIndex = -1;
  const canvas = element('canvas', 'show__canvas');
  const bar = element('div', 'show__bar');
  const note = element('p', 'show__note');
  const caption = element('p', 'show__caption');
  caption.setAttribute('aria-live', 'polite');
  const panel = element('div', 'show__panel');
  panel.hidden = true;
  root.append(canvas, bar, note, caption, panel);
  // Where the controls end and the caption begins, for what has to stay clear of them.
  const measured = new ResizeObserver(() => {
    root.style.setProperty('--below-bar', `${bar.offsetTop + bar.offsetHeight}px`);
    root.style.setProperty('--above-caption', caption.offsetHeight ? `${root.clientHeight - caption.offsetTop}px` : '0px');
  });
  for (const node of [root, bar, caption]) measured.observe(node);

  // Everything outside the stage is out of reach while it is up.
  const others = [...document.body.children].map((node) => ({
    node: node as HTMLElement,
    style: node.getAttribute('style'),
    inert: node.hasAttribute('inert'),
  }));
  const scroll = document.documentElement.getAttribute('style');
  document.documentElement.style.overflow = 'hidden';
  document.documentElement.dataset.show = 'on';
  document.body.append(root);
  others.forEach(({ node }) => node.setAttribute('inert', ''));

  const putBack = () => {
    for (const { node, style, inert } of others) {
      restyle(node, style);
      if (!inert) node.removeAttribute('inert');
    }
  };

  const stage = new Stage(canvas);
  const sound = new Sound();
  const night = document.documentElement.dataset.theme === 'night';

  const button = (key: string, press: () => void) => {
    const node = element('button', 'show__button');
    node.type = 'button';
    node.textContent = text(key);
    node.addEventListener('click', (event) => {
      // A click with the pointer leaves no focus behind for the space bar to press.
      if (event.detail) node.blur();
      press();
    });
    return node;
  };

  const show: Show = {
    stage,
    sound,
    colours: stage.page,
    night,
    letters: [],
    planks: [],
    pile: new Pile(),
    mech: new Mech(),
    head: new Figure(headCloud, 4.25, true),
    robot: new Figure(robot(), 3.5),
    from: onScreen
      ? { x: robotButton.left + robotButton.width / 2, y: robotButton.top + robotButton.height / 2 }
      : { x: stage.width - 50, y: stage.height - 40 },
    stats: { letters: 0, shots: 0 },
    text,
    say(key, slots) {
      caption.toggleAttribute('data-robot-speaks', ROBOT_SPEAKS.test(key));
      caption.textContent = text(key, slots);
    },
    note(line) {
      if (note.textContent !== line) note.textContent = line;
    },
    panel(...content) {
      const held = panel.contains(document.activeElement);
      panel.replaceChildren(...content);
      panel.hidden = !content.length;
      // A button that was pressed and taken away leaves the keyboard on the stage, where a stray press does nothing.
      if (held && !panel.contains(document.activeElement)) show.hold();
      // What a panel says is read out with the buttons that answer it.
      const said = content.filter((node): node is HTMLElement => node instanceof HTMLElement && !(node instanceof HTMLButtonElement));
      said.forEach((node, i) => (node.id = `show-said-${i}`));
      for (const node of content) {
        if (node instanceof HTMLButtonElement) node.setAttribute('aria-describedby', said.map((other) => other.id).join(' '));
      }
    },
    button,
    hold() {
      root.focus({ preventScroll: true });
    },
    top() {
      return bar.getBoundingClientRect().bottom;
    },
    bottom() {
      return caption.offsetHeight ? caption.getBoundingClientRect().top : stage.height;
    },
    hidePage() {
      others.forEach(({ node }) => (node.style.visibility = 'hidden'));
    },
    quake(strength) {
      stage.quake(strength);
    },
  };

  return new Promise((closed) => {
    let acts: Act[] = [];
    let act: Act | null = null;
    let at = 0;
    let stop: (() => void) | null = null;

    const finishAct = () => {
      act?.end?.(show);
      act = null;
    };

    const halt = () => {
      stop?.();
      stop = null;
      finishAct();
    };

    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const calmed = () => calm.matches && act && tell('egg.told.play');
    calm.addEventListener('change', calmed);

    const close = () => {
      calm.removeEventListener('change', calmed);
      halt();
      stage.dispose();
      sound.close();
      measured.disconnect();
      root.remove();
      putBack();
      restyle(document.documentElement, scroll);
      delete document.documentElement.dataset.show;
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('popstate', close);
      window.removeEventListener('pagehide', close);
      back?.destroy();
      // Focus goes back to what opened the show, and never to something out of sight.
      const home = opener && opener !== document.body ? opener : onScreen ? document.querySelector<HTMLElement>('[data-robot]') : null;
      home?.focus({ preventScroll: true });
      // A resized or turned window has laid the page out anew.
      if (window0 !== `${window.innerWidth}x${window.innerHeight}`) home?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      closed();
    };

    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    window.addEventListener('keydown', escape, true);
    // Back leaves the show: a step within the page's own history, or a phone's back gesture.
    window.addEventListener('popstate', close);
    // Leaving the page ends it, so that no way back finds it running and sounding.
    window.addEventListener('pagehide', close);
    const back = 'CloseWatcher' in window ? new (window.CloseWatcher as new () => CloseWatcher)() : null;
    back?.addEventListener('close', close);

    /** The page is back and a note says what that was. */
    const ending = () => {
      halt();
      putBack();
      others.forEach(({ node }) => node.setAttribute('inert', ''));
      root.dataset.act = 'end';
      root.classList.add('show--over');
      canvas.style.transform = '';
      bar.replaceChildren();
      caption.textContent = '';
      note.textContent = '';
      const title = document.createElement('p');
      title.textContent = text('egg.ending');
      const stats = document.createElement('p');
      stats.className = 'show__tally';
      // One count to a line, so that none is broken from its number.
      for (const count of text('egg.stats', show.stats).split(/(?<=\.) /)) stats.appendChild(document.createElement('span')).textContent = count;
      const again = button('egg.again', play);
      show.panel(title, stats, again, button('egg.done', close));
      again.focus({ preventScroll: true });
    };

    const start = () => {
      act = acts.shift() ?? null;
      at = 0;
      if (!act) return ending();
      root.dataset.act = act.name;
      root.dataset.at = '0';
      act.start?.(show);
    };

    const controls = () => {
      const noise = button(sound.on ? 'egg.sound.off' : 'egg.sound.on', () => {
        noise.textContent = text(sound.toggle() ? 'egg.sound.off' : 'egg.sound.on');
      });
      const skip = button('egg.skip', () => {
        if (act?.name === 'restore') return;
        const last = acts.at(-1);
        finishAct();
        // The page has not come apart yet: tell what would have happened.
        if (!show.letters.length || !last) return tell('egg.again', 'egg.ending');
        acts = [last];
        start();
      });
      bar.replaceChildren(noise, skip, button('egg.exit', close));
      return skip;
    };

    function play() {
      root.classList.remove('show--over');
      show.panel();
      others.forEach(({ node }) => (node.style.visibility = ''));
      show.letters = [];
      show.planks = [];
      show.pile = new Pile();
      show.stats = { letters: 0, shots: 0 };
      show.mech = new Mech();
      acts = [wake(), collapse(), assemble(), summon(), fight(), refuse(), restore()];
      controls().focus({ preventScroll: true });
      start();
      stop = onFrame((_now, elapsed) => {
        if (!act) return;
        at += elapsed;
        // Read by the tests, to look at a given moment of a given act.
        root.dataset.at = at.toFixed(1);
        // Nobody is left in front of a hidden page: a show that fails closes.
        try {
          stage.begin(elapsed);
          const over = act.frame(show, elapsed, at);
          stage.end(elapsed);
          if (over) {
            finishAct();
            start();
          }
        } catch (error) {
          console.error('the show failed', error);
          close();
        }
      });
    }

    /** The story in words, for those who would rather not watch things fly about. */
    function tell(watch: string, opening = 'egg.calm') {
      halt();
      putBack();
      others.forEach(({ node }) => node.setAttribute('inert', ''));
      others.forEach(({ node }) => (node.style.visibility = ''));
      root.dataset.act = 'told';
      root.classList.add('show--over');
      canvas.style.transform = '';
      bar.replaceChildren();
      caption.textContent = '';
      note.textContent = '';
      const words = document.createElement('p');
      words.textContent = text(opening);
      const story = document.createElement('ol');
      for (let i = 1; i <= 5; i++) {
        const line = document.createElement('li');
        line.textContent = text(`egg.told.${i}`);
        story.append(line);
      }
      const done = button('egg.done', close);
      show.panel(words, story, button(watch, play), done);
      done.focus({ preventScroll: true });
    }

    if (motionOff()) tell('egg.told.play');
    else play();
  });
}
