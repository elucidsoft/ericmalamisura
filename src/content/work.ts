/**
 * The work, as a stack: each layer stands on the ones after it. A project's
 * sentences are in the copy under p.<slug>.
 */
import type { ModelName } from '../ascii/models';

export const LAYERS = ['products', 'worlds', 'engine', 'frameworks', 'tools', 'language'] as const;
export type Layer = (typeof LAYERS)[number];

export interface Project {
  slug: string;
  name: string;
  layer: Layer;
  /** The object drawn in characters beside it. */
  model: ModelName;
  from: number;
  stack: string[];
  url?: string;
}

const PUBLIC: Project[] = [
  {
    slug: 'cloudlayer-io', name: 'cloudlayer.io', layer: 'products', model: 'cloud', from: 2020,
    stack: ['TypeScript', 'Bun', 'BullMQ', 'Redis', 'Chromium'], url: 'https://cloudlayer.io',
  },
  {
    slug: 'upstat-io', name: 'Upstat', layer: 'products', model: 'pulse', from: 2022,
    stack: ['TypeScript', 'SvelteKit', 'PostgreSQL', 'Redis', 'Cloudflare'], url: 'https://upstat.io',
  },
  {
    slug: 'actlume', name: 'ActLume', layer: 'products', model: 'deadline', from: 2026,
    stack: [], url: 'https://actlume.com',
  },
  {
    slug: 'warpkit', name: 'WarpKit', layer: 'frameworks', model: 'states', from: 2026,
    stack: ['Svelte 5', 'TypeScript', 'WebSockets', 'StandardSchema'], url: 'https://warpkit.org',
  },
  {
    slug: 'orijs', name: 'OriJS', layer: 'frameworks', model: 'modules', from: 2026,
    stack: ['Bun', 'TypeScript'], url: 'https://orijs.org',
  },
  {
    slug: 'ori-term', name: 'Oriterm', layer: 'tools', model: 'terminal', from: 2026,
    stack: ['Rust', 'wgpu', 'Lua'], url: 'https://oriterm.com',
  },
  {
    slug: 'ori-lang', name: 'OriLang', layer: 'language', model: 'tree', from: 2026,
    stack: ['Rust', 'LLVM', 'Type theory'], url: 'https://ori-lang.com',
  },
];

const extra = import.meta.glob<{ default: Project[] }>('./private.json', { eager: true });

export const PROJECTS: Project[] = [...PUBLIC, ...Object.values(extra).flatMap((m) => m.default)].sort(
  (a, b) => LAYERS.indexOf(a.layer) - LAYERS.indexOf(b.layer),
);

export const USED_LAYERS = LAYERS.filter((layer) => PROJECTS.some((p) => p.layer === layer));
