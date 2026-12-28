/**
 * The built-in terminal: opens with [data-terminal-open] or the backtick key,
 * Escape closes. Everything it prints comes from the data island.
 */
import { toggleEdition } from './theme';

interface Data {
  name: string;
  github: string;
  site: string;
  role: string;
  text: Record<string, string>;
  projects: { slug: string; name: string; url?: string; status: string; tagline: string }[];
}

export function initTerminal(wakeRobot: () => void) {
  const root = document.getElementById('site-terminal');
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

  let returnTo: HTMLElement | null = null;
  const history: string[] = [];
  let at = 0;

  const open = () => {
    returnTo = document.activeElement as HTMLElement | null;
    root.hidden = false;
    if (!screen.childElementCount) {
      print(say('head', { name: data.name }));
      print(say('boot'), 'dim');
    }
    input.focus();
  };
  const close = () => {
    root.hidden = true;
    returnTo?.focus();
  };

  const find = (key = '') => data.projects.find((p) => p.slug === key || p.name.toLowerCase() === key.toLowerCase());
  const go = (url: string) => {
    print(url);
    location.assign(url);
  };

  const work = () => {
    const width = Math.max(...data.projects.map((p) => p.slug.length)) + 2;
    data.projects.forEach((p) => print(`${p.slug.padEnd(width)}${p.status}`));
    print(say('work.hint'), 'dim');
  };

  const commands: Record<string, (args: string[]) => void> = {
    help: () => {
      for (const name of ['help', 'about', 'work', 'open', 'visit', 'contact', 'theme', 'clear', 'exit', 'robot']) {
        print(`${name.padEnd(10)}${say(`cmd.${name}`)}`);
      }
    },
    about: () => print(`${data.name}. ${data.role}.`),
    work,
    ls: work,
    open: ([key]) => {
      if (!key) return print(say('usage.open'), 'err');
      const project = find(key);
      if (!project) return print(say('nosuch', { key }), 'err');
      go(`/work/${project.slug}`);
    },
    visit: ([key]) => {
      const project = find(key);
      if (!project?.url) return print(say('usage.visit'), 'err');
      window.open(project.url, '_blank', 'noopener');
      print(project.url);
    },
    contact: () => {
      print(`${data.site}/contact`);
      print(data.github);
    },
    theme: () => print(say('edition', { edition: say(toggleEdition() === 'night' ? 'carbon' : 'printout') })),
    clear: () => screen.replaceChildren(),
    exit: close,
    whoami: () => print(say('whoami')),
    sudo: (args) => {
      if (args.join(' ').toLowerCase().includes('hire')) {
        print(say('sudo.yes'));
        print(`${data.site}/contact`);
      } else {
        print(say('sudo.no'), 'err');
      }
    },
    robot: () => {
      close();
      wakeRobot();
    },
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
    const command = commands[name.toLowerCase()];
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
  window.addEventListener('keydown', (event) => {
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    if (event.key === '`' && !typing) {
      event.preventDefault();
      if (root.hidden) open();
      else close();
    } else if (event.key === 'Escape' && !root.hidden) {
      close();
    }
  });
}
