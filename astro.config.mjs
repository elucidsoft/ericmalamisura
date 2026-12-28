// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export const SITE = 'https://ericmalamisura.com';

export default defineConfig({
  site: SITE,
  integrations: [sitemap()],
  devToolbar: { enabled: false },
  // Scratch copies and test output in .local/ are not part of the site; watching them reloads every open page.
  vite: { server: { watch: { ignored: ['**/.local/**'] } } },
  build: {
    inlineStylesheets: 'auto',
  },
  prefetch: {
    prefetchAll: true,
  },
});
