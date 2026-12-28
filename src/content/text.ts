/** Every sentence on the site, by key, as the writer wrote it. */
import shared from './copy.json';
import { unreleased } from './unreleased';

const extra = import.meta.glob<{ default: Record<string, string> }>('./copy.private.json', { eager: true });

export const TEXT: Record<string, string> = Object.assign({}, shared, ...unreleased(extra));

/** The text for a key, with {slots} filled in. A missing key fails the build. */
export function t(key: string, slots: Record<string, string | number> = {}): string {
  const text = TEXT[key];
  if (text === undefined) throw new Error(`no text for ${key}`);
  return text.replace(/\{([a-z]+)\}/g, (whole, name) => String(slots[name] ?? whole));
}

/** prefix.1, prefix.2 and so on, as far as they go. */
export function list(prefix: string): string[] {
  const out: string[] = [];
  for (let i = 1; TEXT[`${prefix}.${i}`] !== undefined; i++) out.push(TEXT[`${prefix}.${i}`]);
  return out;
}

/** The entries under a prefix, for scripts that run in the browser. */
export function section(prefix: string): Record<string, string> {
  return Object.fromEntries(Object.entries(TEXT).filter(([key]) => key.startsWith(`${prefix}.`)));
}
