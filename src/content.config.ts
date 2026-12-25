import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const writing = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/writing' }),
  schema: z.object({
    title: z.string(),
    subtitle: z.string(),
    trackId: z.string().optional(),
    side: z.enum(['A', 'B']).optional(),
    category: z.enum(['systems', 'design', 'ai', 'notes']).default('systems'),
    series: z.string().optional(),
    seriesOrder: z.number().int().min(1).optional(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    readingMinutes: z.number().int().min(1).optional(),
    tags: z.array(z.string()).default([]),
    summary: z.string(),
    cover: z.string().optional(),
    coverAlt: z.string().optional(),
    counterStamp: z.string().default('0428'),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

const daily = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/daily' }),
  schema: z.object({
    logId: z.string(),
    title: z.string(),
    date: z.coerce.date(),
    coords: z.string(),
    mood: z.string().default('FOCUSED'),
    tags: z.array(z.string()).default([]),
    image: z.string().optional(),
    imageAlt: z.string().optional(),
    sourceUrl: z.string().optional(),
    draft: z.boolean().default(false),
  }),
});

const projects = defineCollection({
  loader: glob({ pattern: '**/*.json', base: './src/content/projects' }),
  schema: z.object({
    vol: z.string(),
    title: z.string(),
    tagline: z.string(),
    description: z.string(),
    category: z.string(),
    status: z.enum(['ACTIVE', 'SHIPPED', 'EXPERIMENT', 'PROTOTYPE', 'DEPRECATED']),
    year: z.string(),
    stack: z.array(z.string()),
    artwork: z
      .enum([
        'state-grid',
        'tape-synth',
        'token-loom',
        'ring-scope',
        'multimodal-index',
        'scorecard-curve',
        'llm-pipeline',
        'knowledge-graph',
        'churn-cohort',
      ])
      .default('state-grid'),
    cover: z.string().optional(),
    coverAlt: z.string().optional(),
    repoUrl: z.string().optional(),
    demoUrl: z.string().optional(),
    featured: z.boolean().default(true),
    order: z.number().int().min(1),
  }),
});

const lab = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/lab' }),
  schema: z.object({
    specimenId: z.string(),
    title: z.string(),
    subtitle: z.string(),
    kind: z.enum(['interaction', 'visual', 'audio', 'shader', 'material']).default('interaction'),
    status: z.enum(['LIVE', 'WIP', 'ARCHIVE']).default('LIVE'),
    date: z.coerce.date(),
    tags: z.array(z.string()).default([]),
    summary: z.string(),
    sourceRef: z.string().optional(),
    sourceLabel: z.string().optional(),
    preview: z.string().optional(),
    previewAlt: z.string().optional(),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

export const collections = { writing, daily, projects, lab };
