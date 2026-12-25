import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

export default defineConfig({
  site: 'https://lizfolio.dev',
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !page.endsWith('/now/'),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
  markdown: {
    remarkPlugins: [remarkMath],
    rehypePlugins: [rehypeKatex],
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'vitesse-dark',
      },
      defaultColor: false,
      wrap: false,
      transformers: [
        {
          name: 'code-filename',
          pre(node) {
            const raw = this.options.meta?.__raw || '';
            const match = raw.match(/(?:title|file|filename)=["']([^"']+)["']/) ||
              raw.match(/(?:title|file|filename)=([^\s]+)/);
            if (match?.[1]) {
              node.properties['data-filename'] = match[1];
            }
          },
        },
      ],
    },
  },
});
