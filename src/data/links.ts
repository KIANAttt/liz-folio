import { SITE } from '@/config/site';

export type FriendTag = 'DESIGN' | 'SYSTEMS' | 'INDIE';

export interface FriendLink {
  channel: string;
  name: string;
  handle: string;
  url: string;
  domain: string;
  tagline: string;
  tag: FriendTag;
  monogram: string;
  avatar?: string;
}

/**
 * 常读信标（Blogroll）：日常反复回看、汲取设计与工程灵感的独立站点。
 * 如需追加收藏，直接按下方对象结构添加到数组末尾即可。
 */
export const BLOGROLL_LINKS: FriendLink[] = [
  {
    channel: 'CH. 01',
    name: 'Rauno Freiberg',
    handle: '@raunofreiberg',
    url: 'https://rauno.me',
    domain: 'rauno.me',
    tagline: 'Design Engineer（Vercel）—— 交互微工艺、触感原型与极简画廊风标杆。',
    tag: 'DESIGN',
    monogram: 'RF',
    avatar: '/images/links/rauno.svg',
  },
  {
    channel: 'CH. 02',
    name: 'Josh W. Comeau',
    handle: '@joshwcomeau',
    url: 'https://joshwcomeau.com',
    domain: 'joshwcomeau.com',
    tagline: '前端动效、弹簧物理与交互式技术长文实验室。',
    tag: 'DESIGN',
    monogram: 'JC',
    avatar: '/images/links/joshwcomeau.png',
  },
  {
    channel: 'CH. 03',
    name: 'Anthony Fu',
    handle: '@antfu',
    url: 'https://antfu.me',
    domain: 'antfu.me',
    tagline: '开源生态与工具链工程（Vite / Nuxt / Slidev）高产独立构建者。',
    tag: 'SYSTEMS',
    monogram: 'AF',
    avatar: '/images/links/antfu.svg',
  },
  {
    channel: 'CH. 04',
    name: 'Innei',
    handle: '@innei',
    url: 'https://innei.in',
    domain: 'innei.in',
    tagline: '独立中文写作者与物理微动效探索者，博文与手记双主轴分离实践。',
    tag: 'DESIGN',
    monogram: 'IN',
    avatar: '/images/links/innei.ico',
  },
  {
    channel: 'CH. 05',
    name: 'Pseudoyu',
    handle: '@pseudoyu',
    url: 'https://pseudoyu.com',
    domain: 'pseudoyu.com',
    tagline: '以 Astro 驱动的分布式系统、周报沉淀与数字工作流记录。',
    tag: 'SYSTEMS',
    monogram: 'PY',
    avatar: '/images/links/pseudoyu.png',
  },
  {
    channel: 'CH. 06',
    name: 'Randy',
    handle: '@randy',
    url: 'https://lutaonan.com',
    domain: 'lutaonan.com',
    tagline: '独立开发、AI 思考、读书随笔与克制中英混排写作流。',
    tag: 'INDIE',
    monogram: 'RD',
    avatar: '/images/links/randy.ico',
  },
];

/**
 * 友情链接（Friends）：互链交换后的真实好友站点，当前诚实留空。
 * 交换完成后按下方示例追加：
 * {
 *   channel: 'FR-01',
 *   name: '站点名称',
 *   handle: '@handle',
 *   url: 'https://example.com',
 *   domain: 'example.com',
 *   tagline: '一句话简介',
 *   tag: 'INDIE',
 *   monogram: 'EX',
 * }
 */
export const FRIEND_LINKS: FriendLink[] = [];

export const EXCHANGE_PROFILE = {
  name: SITE.brand,
  brand: SITE.brand,
  url: SITE.url,
  tagline: '软件开发工程师的个人技术博客：记录 AI 应用工程、数据系统与工具实践',
  avatar: `${SITE.url}/favicon.svg`,
  rss: `${SITE.url}${SITE.subscribe.rssPath}`,
};
