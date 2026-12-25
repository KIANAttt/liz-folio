import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { SITE, getLabKindMeta, getWritingCategoryMeta } from '@/config/site';
import { BLOGROLL_LINKS, FRIEND_LINKS } from '@/data/links';
import { SHELF_ITEMS, USES_GROUPS } from '@/data/shelf';
import { estimateReadingMinutes } from '@/lib/reading-time';

const toLogAnchor = (id: string) =>
  id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const GET: APIRoute = async () => {
  const essays = SITE.modules.writing
    ? (await getCollection('writing', ({ data }) => !data.draft)).sort(
        (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()
      )
    : [];
  const daily = SITE.modules.daily
    ? (await getCollection('daily', ({ data }) => !data.draft)).sort(
        (a, b) => b.data.date.valueOf() - a.data.date.valueOf()
      )
    : [];
  const lab = SITE.modules.lab
    ? (await getCollection('lab', ({ data }) => !data.draft)).sort(
        (a, b) => b.data.date.valueOf() - a.data.date.valueOf()
      )
    : [];
  const projects = SITE.modules.projects
    ? (await getCollection('projects')).sort((a, b) => a.data.order - b.data.order)
    : [];

  const items = [
    ...essays.map((e, idx) => {
      const cat = getWritingCategoryMeta(e.data.category);
      const code = e.data.trackId || String(idx + 1).padStart(2, '0');
      const mins = estimateReadingMinutes(e.body, e.data.readingMinutes);
      return {
        type: 'writing',
        title: e.data.title,
        subtitle: `${e.data.series || cat.label} · ${mins} MIN — ${e.data.subtitle}`,
        summary: e.data.summary,
        meta: `${e.data.pubDate.toISOString().slice(0, 10)} · ${mins} MIN`,
        badge: code,
        url: `/writing/${e.id}`,
        keywords: [code, cat.id, cat.label, cat.shortLabel, e.data.series || '', ...e.data.tags].join(' '),
      };
    }),
    ...daily.map((d) => ({
      type: 'daily',
      title: d.data.title,
      subtitle: `随笔 · ${d.data.coords} · ${d.data.mood}`,
      summary: `${d.data.coords} · ${d.data.tags.map((t) => `#${t}`).join(' ')}`,
      meta: `${d.data.date.toISOString().slice(0, 10)} · ${d.data.mood}`,
      badge: d.data.logId,
      url: `/daily#${toLogAnchor(d.data.logId)}`,
      keywords: [d.data.logId, d.data.coords, ...d.data.tags].join(' '),
    })),
    ...lab.map((l) => {
      const kindMeta = getLabKindMeta(l.data.kind);
      return {
        type: 'lab',
        title: l.data.title,
        subtitle: `${kindMeta.label} · ${l.data.status} — ${l.data.subtitle}`,
        summary: l.data.summary,
        meta: `${l.data.date.toISOString().slice(0, 10)} · ${kindMeta.shortLabel}`,
        badge: l.data.specimenId,
        url: `/lab/${l.id}`,
        keywords: [l.data.specimenId, l.data.kind, kindMeta.label, l.data.status, ...l.data.tags].join(' '),
      };
    }),
    ...projects.map((p) => ({
      type: 'project',
      title: p.data.title,
      subtitle: `${p.data.category} — ${p.data.tagline}`,
      summary: p.data.description,
      meta: `${p.data.status} · ${p.data.year}`,
      badge: p.data.vol,
      url: `/projects#${p.id}`,
      keywords: [p.data.vol, p.data.status, ...p.data.stack].join(' '),
    })),
    ...(SITE.modules.links
      ? [...BLOGROLL_LINKS, ...FRIEND_LINKS].map((l) => ({
          type: 'link',
          title: l.name,
          subtitle: `${l.domain} — ${l.tagline}`,
          summary: l.tagline,
          meta: `${l.tag} · ${l.domain}`,
          badge: l.channel,
          url: l.url,
          keywords: [l.channel, l.name, l.handle, l.domain, l.tag].join(' '),
        }))
      : []),
    ...(SITE.modules.shelf
      ? [
          ...SHELF_ITEMS.map((item) => ({
            type: 'shelf',
            title: item.title,
            subtitle: `${item.creator} (${item.year}) · ${item.status}`,
            summary: item.note,
            meta: `${item.category.toUpperCase()} · ${item.year}`,
            badge: item.id,
            url: `/shelf?cat=${item.category}#${item.id.toLowerCase()}`,
            keywords: [item.id, item.category, item.creator, item.status, ...item.tags].join(' '),
          })),
          ...USES_GROUPS.flatMap((group) =>
            group.items.map((u) => ({
              type: 'uses',
              title: `${u.key}: ${u.value}`,
              subtitle: `${group.label} · ${u.spec || 'SPEC'}`,
              summary: group.summary,
              meta: group.code,
              badge: group.code,
              url: `/shelf#${group.id}`,
              keywords: [group.code, group.id, u.key, u.value, u.spec || ''].join(' '),
            }))
          ),
        ]
      : []),
    {
      type: 'page',
      title: 'INDEX // TP-7 × 907X 主控首页',
      subtitle: '飞轮主控仪、腰平取景窗与记录账本',
      summary: '飞轮主控仪、腰平取景窗与记录账本',
      meta: 'ARCHIVE ROUTE',
      badge: 'HOME',
      url: '/',
      keywords: 'home index tp7 907x 首页',
    },
    ...(SITE.modules.writing
      ? [
          {
            type: 'page',
            title: 'WRITING // 全部文章归档',
            subtitle: '按分类、系列与标签筛选',
            summary: '按分类、系列与标签筛选',
            meta: 'ARCHIVE ROUTE',
            badge: '01',
            url: '/writing',
            keywords: 'writing archive articles 文章',
          },
        ]
      : []),
    ...(SITE.modules.daily
      ? [
          {
            type: 'page',
            title: 'DAILY // 随笔与日常记录',
            subtitle: '时间轴随笔与近况碎片',
            summary: '时间轴随笔与近况碎片',
            meta: 'ARCHIVE ROUTE',
            badge: '02',
            url: '/daily',
            keywords: 'daily log notes 随笔 日常',
          },
        ]
      : []),
    ...(SITE.modules.lab
      ? [
          {
            type: 'page',
            title: 'LAB // 素材与实验库',
            subtitle: '交互原型、声学合成与材质样本实验室',
            summary: '交互原型、声学合成与材质样本实验室',
            meta: 'ARCHIVE ROUTE',
            badge: '03',
            url: '/lab',
            keywords: 'lab experiments specimens 素材 实验',
          },
        ]
      : []),
    ...(SITE.modules.projects
      ? [
          {
            type: 'page',
            title: 'PROJECTS // 工程模块',
            subtitle: 'AI 应用、数据风控与 MCP 工具项目档案',
            summary: 'AI 应用、数据风控与 MCP 工具项目档案',
            meta: 'ARCHIVE ROUTE',
            badge: '04',
            url: '/projects',
            keywords: 'projects modules 项目',
          },
        ]
      : []),
    ...(SITE.modules.shelf
      ? [
          {
            type: 'page',
            title: 'SHELF // 装备清单与参考书架',
            subtitle: '主力硬件设备、软件技术栈、作业规程与参考书目声景索引',
            summary: '主力硬件设备、软件技术栈、作业规程与参考书目声景索引',
            meta: 'ARCHIVE ROUTE',
            badge: '05',
            url: '/shelf',
            keywords: 'shelf uses hardware software books audio 装备 书单 硬件 声景',
          },
        ]
      : []),
    ...(SITE.modules.links
      ? [
          {
            type: 'page',
            title: 'LINKS // 常读信标与友情链接',
            subtitle: '常读独立站点名录与友情链接交换格式',
            summary: '常读独立站点名录与友情链接交换格式',
            meta: 'ARCHIVE ROUTE',
            badge: '06',
            url: '/links',
            keywords: 'links friends blogroll 友链 友情链接 常读信标',
          },
        ]
      : []),
    ...(SITE.modules.about
      ? [
          {
            type: 'page',
            title: 'ABOUT // 关于、履历与工程原则',
            subtitle: '个人履历、站内四层结构、主力设备与联系方式',
            summary: '个人履历、站内四层结构、主力设备与联系方式',
            meta: 'ARCHIVE ROUTE',
            badge: '07',
            url: '/about',
            keywords: 'about experience bio uses gear 关于 履历',
          },
        ]
      : []),
    ...(SITE.modules.now
      ? [
          {
            type: 'page',
            title: 'NOW // 近期动态',
            subtitle: '当前正在构建、探索与阅读的方向',
            summary: '当前正在构建、探索与阅读的方向',
            meta: 'ARCHIVE ROUTE',
            badge: '08',
            url: '/now',
            keywords: 'now status recent 近况',
          },
        ]
      : []),
    {
      type: 'page',
      title: '订阅更新 (RSS)',
      subtitle: '复制 RSS 地址或添加到常用阅读器',
      summary: '复制 RSS 地址或添加到常用阅读器',
      meta: 'ARCHIVE ROUTE',
      badge: 'PAGE',
      url: '/subscribe',
      keywords: 'subscribe rss feed buttondown 订阅 更新',
    },
  ];

  return new Response(JSON.stringify(items), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
