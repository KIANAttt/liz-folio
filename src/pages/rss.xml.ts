import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { SITE, getWritingCategoryMeta } from '@/config/site';

export const GET: APIRoute = async (context) => {
  const essays = (await getCollection('writing', ({ data }) => !data.draft)).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()
  );

  return rss({
    title: SITE.title,
    description: SITE.description,
    site: context.site || SITE.url,
    items: essays.map((post) => {
      const cat = getWritingCategoryMeta(post.data.category);
      return {
        title: post.data.trackId ? `[${post.data.trackId}] ${post.data.title}` : post.data.title,
        pubDate: post.data.pubDate,
        description: post.data.summary,
        link: `/writing/${post.id}/`,
        categories: [
          cat.label,
          ...(post.data.series ? [post.data.series] : []),
          ...post.data.tags,
        ],
      };
    }),
  });
};
