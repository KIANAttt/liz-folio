export type ModuleId =
  | 'writing'
  | 'daily'
  | 'lab'
  | 'projects'
  | 'shelf'
  | 'links'
  | 'about'
  | 'now'
  | 'exposure';

export interface NavItem {
  label: string;
  href: string;
  code: string;
  module?: ModuleId;
}

export interface SkinMeta {
  id: 'tp7-907x';
  shortLabel: string;
  name: string;
  description: string;
}

export type WritingCategoryId = 'systems' | 'design' | 'ai' | 'notes';

export interface WritingCategoryMeta {
  id: WritingCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export type LabKindId = 'interaction' | 'visual' | 'audio' | 'shader' | 'material';

export interface LabKindMeta {
  id: LabKindId;
  label: string;
  shortLabel: string;
  description: string;
}

export type SocialId = 'github' | 'x' | 'bilibili' | 'email' | 'rss';

export interface SocialLink {
  id: SocialId;
  label: string;
  href: string;
  external?: boolean;
}

export type TapeSynthPreset =
  | 'tape07'
  | 'nordic'
  | 'pulse907'
  | 'nightlab'
  | 'op1field'
  | 'halide'
  | 'rainreel'
  | 'midnight84'
  | 'feltnocturne'
  | 'cassettebossa';

export interface TapeTrackMeta {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  durationSec: number;
  bpm: number;
  synthPreset: TapeSynthPreset;
  /** Optional URL (e.g. '/audio/track-01.mp3'); falls back to built-in Web Audio synth when omitted. */
  src?: string;
}

export const SITE = {
  /** Single source of truth for canonical site URL (update here when custom domain is finalized). */
  url: 'https://lizfolio.dev',
  brand: 'Liz Folio',
  navBrand: 'Liz Folio',
  logLabel: 'MODULAR ARCHIVE',
  title: 'Liz Folio // AI 应用、数据工程与个人技术档案',
  description:
    'Liz 的个人技术博客与项目档案：记录 AI 应用工程、数据与风控系统、效率工具原型与学习手记。',
  heroTitle: 'Stay curious.\nMake some noise.',
  heroSubtitle:
    "I'm Liz — AI full-stack engineer. Seeking a spark to change the world with AI Agents.",
  heroTerminal: {
    line1Prefix: "I'm ",
    line1Name: 'Liz',
    line1Suffix: ' — AI full-stack engineer.',
    line2Prefix: 'Seeking a ',
    line2Keyword: 'spark',
    line2Middle: ' to change the world ',
    line2TailWord: 'with',
  },
  launchDate: '2026-12-18',
  coords: {
    lat: 'UTC+8',
    lon: 'NODE-07',
    short: 'UTC+8 · NODE-07',
    tz: 'UTC+8',
    region: 'EARTH · UTC+8',
  },
  author: {
    name: 'Liz',
    handle: '@KIANAttt',
    role: 'Software Engineer · AI & Data',
    email: '',
    github: 'https://github.com/KIANAttt',
    x: 'https://x.com/Flyme2them00',
  },
  /** Social & syndication links displayed in Footer. */
  socials: [
    { id: 'github', label: 'GitHub', href: 'https://github.com/KIANAttt', external: true },
    { id: 'x', label: 'X (@Flyme2them00)', href: 'https://x.com/Flyme2them00', external: true },
    // Replace with your real profile URLs to enable:
    // { id: 'bilibili', label: 'Bilibili', href: 'https://space.bilibili.com/your-uid', external: true },
    { id: 'rss', label: 'RSS / 订阅', href: '/subscribe', external: false },
  ] as SocialLink[],
  /** Newsletter / RSS syndication config (plug in buttondownUsername to enable email form). */
  subscribe: {
    provider: 'rss' as 'rss' | 'buttondown',
    buttondownUsername: '',
    cadence: '',
    rssPath: '/rss.xml',
  },
  tapeTracks: [
    {
      id: 'tape-07',
      code: 'T01',
      title: 'TAPE 07 · DRIFT',
      subtitle: 'ANALOG AMBIENT',
      durationSec: 160,
      bpm: 84,
      synthPreset: 'tape07',
    },
    {
      id: 'nordic-glass',
      code: 'T02',
      title: 'NORDIC GLASS',
      subtitle: 'CRYSTAL ARP',
      durationSec: 144,
      bpm: 96,
      synthPreset: 'nordic',
    },
    {
      id: 'pulse-907x',
      code: 'T03',
      title: '907X SHUTTER',
      subtitle: 'DEEP DUB',
      durationSec: 168,
      bpm: 108,
      synthPreset: 'pulse907',
    },
    {
      id: 'night-lab-04',
      code: 'T04',
      title: 'NIGHT LAB · 04',
      subtitle: 'MIDNIGHT RHODES',
      durationSec: 156,
      bpm: 76,
      synthPreset: 'nightlab',
    },
    {
      id: 'op1-field',
      code: 'T05',
      title: 'OP-1 FIELD',
      subtitle: 'MODULAR SYNTH',
      durationSec: 152,
      bpm: 118,
      synthPreset: 'op1field',
    },
    {
      id: 'silver-halide',
      code: 'T06',
      title: 'SILVER HALIDE',
      subtitle: 'TAPE DRONE',
      durationSec: 176,
      bpm: 68,
      synthPreset: 'halide',
    },
    {
      id: 'rain-reel-09',
      code: 'T07',
      title: 'RAIN REEL · 09',
      subtitle: 'CITY LO-FI',
      durationSec: 164,
      bpm: 88,
      synthPreset: 'rainreel',
    },
    {
      id: 'midnight-84',
      code: 'T08',
      title: 'MIDNIGHT · 84',
      subtitle: 'SYNTHWAVE',
      durationSec: 162,
      bpm: 110,
      synthPreset: 'midnight84',
    },
    {
      id: 'felt-nocturne',
      code: 'T09',
      title: 'FELT NOCTURNE',
      subtitle: 'FELT PIANO',
      durationSec: 174,
      bpm: 72,
      synthPreset: 'feltnocturne',
    },
    {
      id: 'cassette-bossa',
      code: 'T10',
      title: 'CASSETTE BOSSA',
      subtitle: 'SUNNY LO-FI',
      durationSec: 158,
      bpm: 94,
      synthPreset: 'cassettebossa',
    },
  ] satisfies TapeTrackMeta[],
  /** Feature flags controlling active modules across Header, Footer, Home & Search Index. */
  modules: {
    writing: true,
    daily: true,
    lab: true,
    projects: true,
    shelf: true,
    links: true,
    about: true,
    now: false,
    exposure: true,
  } satisfies Record<ModuleId, boolean>,
  writingCategories: [
    {
      id: 'systems',
      label: '工程与系统',
      shortLabel: 'SYSTEMS',
      description: '架构、状态机、性能与底层工程',
    },
    {
      id: 'design',
      label: '交互与设计',
      shortLabel: 'DESIGN',
      description: '界面工艺、动效物理与设计系统',
    },
    {
      id: 'ai',
      label: 'AI 与工具',
      shortLabel: 'AI',
      description: '智能体工作流、模型应用与效率工具',
    },
    {
      id: 'notes',
      label: '思考与手记',
      shortLabel: 'NOTES',
      description: '读书随想、方法论与阶段复盘',
    },
  ] satisfies WritingCategoryMeta[],
  labKinds: [
    {
      id: 'interaction',
      label: '交互原型',
      shortLabel: 'INTERACTION',
      description: '阻尼物理、微交互与触感控件实验',
    },
    {
      id: 'visual',
      label: '视觉排版',
      shortLabel: 'VISUAL',
      description: '栅格、版式、动态 SVG 与光学滤镜',
    },
    {
      id: 'audio',
      label: '声学合成',
      shortLabel: 'AUDIO',
      description: 'Web Audio 物理建模、噪波与机械音效',
    },
    {
      id: 'shader',
      label: '着色器',
      shortLabel: 'SHADER',
      description: 'GLSL / WebGPU 材质与光线实验',
    },
    {
      id: 'material',
      label: '材质样本',
      shortLabel: 'MATERIAL',
      description: '阳极氧化金属、OLED 屏显与 Token 对照',
    },
  ] satisfies LabKindMeta[],
  nav: [
    { label: 'Writing', href: '/writing', code: '01', module: 'writing' },
    { label: 'Daily', href: '/daily', code: '02', module: 'daily' },
    { label: 'Lab', href: '/lab', code: '03', module: 'lab' },
    { label: 'Projects', href: '/projects', code: '04', module: 'projects' },
    { label: 'Shelf', href: '/shelf', code: '05', module: 'shelf' },
    { label: 'Links', href: '/links', code: '06', module: 'links' },
    { label: 'About', href: '/about', code: '07', module: 'about' },
    { label: 'Now', href: '/now', code: '08', module: 'now' },
  ] satisfies NavItem[],
  skins: [
    {
      id: 'tp7-907x',
      shortLabel: 'TP-7',
      name: 'TP-7 银灰 / 907X 哑光黑',
      description: '亮色阳极银灰铝合金 + 暗色哈苏 907X 哑光黑，高对比 OLED 与克制工程橙',
    },
  ] satisfies SkinMeta[],
  defaultSkin: 'tp7-907x' as const,
  comments: {
    enabled: false,
    provider: 'giscus' as const,
    repo: '',
    repoId: '',
    category: 'Announcements',
    categoryId: '',
    mapping: 'specific' as const,
    lang: 'zh-CN',
  },
};

export function getActiveNav(): NavItem[] {
  return SITE.nav.filter((item) => (item.module ? SITE.modules[item.module] : true));
}

export function getWritingCategoryMeta(id: string): WritingCategoryMeta {
  return (
    SITE.writingCategories.find((c) => c.id === id) ?? SITE.writingCategories[0]
  );
}

export function getLabKindMeta(id: string): LabKindMeta {
  return SITE.labKinds.find((k) => k.id === id) ?? SITE.labKinds[0];
}

export function getUptimeDays(now = new Date()): number {
  const start = new Date(SITE.launchDate).getTime();
  const diff = Math.max(1, Math.floor((now.getTime() - start) / 86_400_000));
  return diff;
}
