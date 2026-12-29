/**
 * The work, as a stack: each layer stands on the ones after it. A project's
 * sentences are in the copy under p.<slug>.
 */
import { ANNOUNCED } from './announced';
import { unreleased } from './unreleased';
import { ORI_BENCH, type Bench } from './facts';
import { SAMPLES, type Sample } from './samples';
import type { DrawingName } from '../ascii/drawings';

export const LAYERS = ['products', 'worlds', 'engine', 'frameworks', 'tools', 'compiler'] as const;
export type Layer = (typeof LAYERS)[number];

export interface Project {
  slug: string;
  name: string;
  layer: Layer;
  /** The object drawn in characters beside it. */
  model: DrawingName;
  from: number;
  stack: string[];
  url?: string;
  /** Where the source can be read, for the projects that publish it. */
  source?: string;
  /** Real code to show on its page. */
  sample?: Sample;
  /** Measured build times to set out on its page. */
  bench?: Bench;
}

const PUBLIC: Project[] = [
  {
    slug: 'cloudlayer-io', name: 'cloudlayer.io', layer: 'products', model: 'cloud', from: 2020,
    stack: ['TypeScript', 'Bun', 'BullMQ', 'Redis', 'Chromium', 'Svelte', 'WarpKit'], url: 'https://cloudlayer.io',
    sample: SAMPLES.cloudlayer,
  },
  {
    slug: 'upstat-io', name: 'Upstat', layer: 'products', model: 'pulse', from: 2022,
    stack: ['TypeScript', 'SvelteKit', 'WarpKit', 'PostgreSQL', 'Redis', 'Cloudflare'], url: 'https://upstat.io',
  },
  {
    slug: 'actlume', name: 'ActLume', layer: 'products', model: 'deadline', from: 2026,
    stack: [], url: 'https://actlume.com',
  },
  {
    slug: 'warpkit', name: 'WarpKit', layer: 'frameworks', model: 'states', from: 2026,
    stack: ['Svelte 5', 'TypeScript', 'WebSockets', 'Standard Schema'], url: 'https://warpkit.org',
    source: 'https://github.com/upstat-io/warpkit',
    sample: SAMPLES.warpkit,
  },
  {
    slug: 'orijs', name: 'OriJS', layer: 'frameworks', model: 'modules', from: 2026,
    stack: ['Bun', 'TypeScript'], url: 'https://orijs.org',
    source: 'https://github.com/upstat-io/orijs',
    sample: SAMPLES.orijs,
  },
  {
    slug: 'ori-term', name: 'Oriterm', layer: 'tools', model: 'terminal', from: 2026,
    stack: ['Rust', 'wgpu', 'Lua'], url: 'https://oriterm.com',
    source: 'https://github.com/upstat-io/ori-term',
    sample: SAMPLES.oriTerm,
  },
  {
    slug: 'ori-lang', name: 'Ori', layer: 'compiler', model: 'graph', from: 2026,
    stack: ['Rust', 'x86-64', 'Lean 4'], url: 'https://ori-lang.com',
    source: 'https://github.com/upstat-io/ori-lang',
    sample: SAMPLES.ori,
    bench: ORI_BENCH,
  },
];

const extra = import.meta.glob<{ default: Project[] }>('./private.json', { eager: true });

export const PROJECTS: Project[] = [...PUBLIC, ...unreleased(extra).flat()].sort(
  (a, b) => LAYERS.indexOf(a.layer) - LAYERS.indexOf(b.layer),
);

export const USED_LAYERS = LAYERS.filter((layer) => PROJECTS.some((p) => p.layer === layer));

/** Announced work that has no page in this build, to be listed by name. */
export const STILL_TO_COME = ANNOUNCED.filter((work) => !PROJECTS.some((p) => p.slug === work.slug));
