/**
 * The built-in terminal: opens with [data-terminal-open] or the backtick key,
 * which closes it again, as Escape does. Everything it prints comes from the data island.
 */
import { currentEdition, setEdition, type Edition } from './theme';

interface Data {
  name: string;
  github: string;
  site: string;
  about: string;
  text: Record<string, string>;
  projects: { slug: string; name: string; url?: string; status: string; tagline: string }[];
}

export function initTerminal(wakeRobot: () => void) {
  const root = document.getElementById('site-terminal') as HTMLDialogElement | null;
  const island = document.getElementById('terminal-data');
  if (!root || !island) return;
  const data: Data = JSON.parse(island.textContent || '{}');
  const screen = root.querySelector<HTMLElement>('[data-terminal-screen]')!;
  const input = root.querySelector<HTMLInputElement>('[data-terminal-input]')!;
  const form = root.querySelector<HTMLFormElement>('[data-terminal-form]')!;

  const say = (key: string, slots: Record<string, string> = {}) =>
    (data.text[`term.${key}`] ?? '').replace(/\{([a-z]+)\}/g, (whole, name) => slots[name] ?? whole);
  const print = (text = '', tone = '') => {
    const line = document.createElement('div');
    line.className = tone ? `term__out term__out--${tone}` : 'term__out';
    line.textContent = text;
    screen.appendChild(line);
    screen.scrollTop = screen.scrollHeight;
  };
  /** An address on a line of its own, to follow. */
  const link = (url: string) => {
    const line = document.createElement('div');
    line.className = 'term__out';
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.textContent = url;
    line.appendChild(anchor);
    screen.appendChild(line);
    screen.scrollTop = screen.scrollHeight;
  };
  /** A name and what goes with it, which wraps under itself and not under the name. */
  const row = (name: string, about: string, column: number) => {
    const line = document.createElement('div');
    line.className = 'term__row';
    line.style.setProperty('--column', `${column}ch`);
    for (const text of [name, about]) line.appendChild(document.createElement('span')).textContent = text;
    screen.appendChild(line);
    screen.scrollTop = screen.scrollHeight;
  };

  const history: string[] = [];
  let at = 0;

  const open = () => {
    if (root.open) return;
    root.showModal();
    if (!screen.childElementCount) {
      print(say('head', { name: data.name }));
      print(say('boot'), 'dim');
    }
    input.focus();
  };
  const close = () => root.close();

  /**
   * A project by its name or slug, however it is spaced, dotted or capitalised;
   * or by the start of one, where only one project begins that way.
   */
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  const find = (words: string[]) => {
    const key = plain(words.join(''));
    if (!key) return undefined;
    const matching = (test: (name: string) => boolean) => data.projects.filter((p) => test(plain(p.slug)) || test(plain(p.name)));
    const begun = matching((name) => name.startsWith(key));
    return matching((name) => name === key)[0] ?? (begun.length === 1 ? begun[0] : undefined);
  };
  const go = (url: string) => {
    print(url);
    location.assign(url);
  };

  const work = () => {
    const width = Math.max(...data.projects.map((p) => p.slug.length)) + 2;
    data.projects.forEach((p) => row(p.slug, p.status, width));
    print(say('work.hint'), 'dim');
  };

  const commands: Record<string, (args: string[]) => void> = {
    help: () => {
      for (const name of ['help', 'about', 'work', 'open', 'visit', 'contact', 'theme', 'clear', 'exit', 'robot']) {
        row(name, say(`cmd.${name}`), 10);
      }
    },
    about: () => print(data.about),
    work,
    ls: work,
    open: (words) => {
      if (!words.length) return print(say('usage.open'), 'err');
      const project = find(words);
      if (!project) return print(say('nosuch', { key: words.join(' ') }), 'err');
      go(`/work/${project.slug}/`);
    },
    visit: (words) => {
      if (!words.length) return print(say('usage.visit'), 'err');
      const project = find(words);
      if (!project) return print(say('nosuch', { key: words.join(' ') }), 'err');
      if (!project.url) return print(say('nosite', { name: project.name, slug: project.slug }), 'err');
      window.open(project.url, '_blank', 'noopener');
      link(project.url);
    },
    contact: () => {
      link(`${data.site}/contact/`);
      link(data.github);
    },
    theme: ([want]) => {
      const editions: Record<string, Edition> = { light: 'day', dark: 'night' };
      if (want && !Object.hasOwn(editions, want.toLowerCase())) return print(say('usage.theme'), 'err');
      setEdition(want ? editions[want.toLowerCase()] : currentEdition() === 'night' ? 'day' : 'night');
      print(say('edition', { edition: say(currentEdition() === 'night' ? 'carbon' : 'printout') }));
    },
    clear: () => screen.replaceChildren(),
    exit: close,
    whoami: () => print(say('whoami')),
    sudo: (args) => {
      if (args.join(' ').toLowerCase().includes('hire')) {
        print(say('sudo.yes'));
        link(`${data.site}/contact/`);
      } else {
        print(say('sudo.no'), 'err');
      }
    },
    robot: () => {
      close();
      wakeRobot();
    },
    // What someone looking to take him on is likely to type.
    hire: () => commands.contact([]),
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const line = input.value.trim();
    input.value = '';
    if (!line) return;
    history.push(line);
    at = history.length;
    print(`$ ${line}`, 'dim');
    const [name, ...args] = line.split(/\s+/);
    const command = Object.hasOwn(commands, name.toLowerCase()) ? commands[name.toLowerCase()] : undefined;
    if (command) command(args);
    else print(say('notfound', { name }), 'err');
  });

  input.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    at = Math.max(0, Math.min(history.length, at + (event.key === 'ArrowUp' ? -1 : 1)));
    input.value = history[at] ?? '';
  });

  document.querySelectorAll('[data-terminal-open]').forEach((button) => button.addEventListener('click', open));
  root.querySelector('[data-terminal-close]')!.addEventListener('click', close);
  root.addEventListener('click', (event) => event.target === root && close());
  // A click on the screen leaves the prompt listening, unless it selects text or follows a link.
  root.querySelector('.term__panel')!.addEventListener('click', (event) => {
    if (!(event.target as Element).closest('a, button, input') && !getSelection()?.toString()) input.focus();
  });
  // A page brought back by the Back button does not bring the terminal with it.
  window.addEventListener('pagehide', close);
  window.addEventListener('keydown', (event) => {
    // The robot's show owns the keyboard while it is up.
    // AltGr, which some layouts need for a backtick, counts as Control with Alt.
    const chord = event.metaKey || (event.ctrlKey && !event.altKey);
    if (event.key !== '`' || chord || document.documentElement.dataset.show) return;
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if (typing && event.target !== input) return;
    event.preventDefault();
    if (root.open) close();
    else open();
  });
}
