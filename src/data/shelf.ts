export type ShelfCategory = 'books' | 'film' | 'audio';

export interface ShelfItem {
  id: string;
  category: ShelfCategory;
  title: string;
  creator: string;
  year: string;
  status: 'REVISITED' | 'ARCHIVED' | 'ROTATION' | 'REFERENCE';
  note: string;
  tags: string[];
  featured?: boolean;
}

export interface UsesEntry {
  key: string;
  value: string;
  spec?: string;
}

export interface UsesGroup {
  id: 'hardware' | 'software' | 'workflow';
  code: string;
  label: string;
  summary: string;
  items: UsesEntry[];
}

export const USES_GROUPS: UsesGroup[] = [
  {
    id: 'hardware',
    code: 'U-01',
    label: 'HARDWARE · 硬件设备',
    summary: '日常主力桌面工作站、本地算力笔电与输入外设。',
    items: [
      { key: 'MAIN WORKSTATION', value: 'Mac mini M5 Pro · 48GB', spec: 'MACOS · MAIN' },
      { key: 'WINDOWS / GPU', value: '拯救者 R9000P · RTX 5070 Ti Laptop', spec: 'AMD RYZEN HX · 32GB' },
      { key: 'KEYBOARD', value: 'ATK YOGO75 PRO', spec: 'MECHANICAL' },
      { key: 'MOUSE', value: 'GPW3', spec: 'WIRELESS' },
    ],
  },
  {
    id: 'software',
    code: 'U-02',
    label: 'SOFTWARE · 软件与技术栈',
    summary: '覆盖数据工程、AI 应用开发、原生 MCP UI 与长期笔记沉淀的工具链。',
    items: [
      { key: 'DATA / AI', value: 'Python 3 / PySpark 3.5+', spec: 'PIPELINES · ML' },
      { key: 'WEB / UI', value: 'TypeScript / Astro 5 / Tailwind v4', spec: 'STATIC-FIRST' },
      { key: 'AGENT / MCP', value: 'Antigravity + MCP App', spec: 'NATIVE UI' },
      { key: 'NOTES', value: 'Obsidian · Plain Markdown Vault', spec: 'LONG-TERM' },
      { key: 'LAB TOOLS', value: 'Jupyter / Git / SQLite', spec: 'LOCAL-FIRST' },
    ],
  },
  {
    id: 'workflow',
    code: 'U-03',
    label: 'WORKFLOW · 作业规程',
    summary: '贯穿项目开发、知识捕获与视觉维护的克制工程原则。',
    items: [
      { key: 'VERIFY GATE', value: '严格类型与产物门禁 npm run verify', spec: 'ZERO WARN' },
      { key: 'ARCHITECTURE', value: '本地优先与显式状态机设计', spec: 'DETERMINISTIC' },
      { key: 'CAPTURE', value: '0-Token 低打断知识捕获与沉淀', spec: 'LOW FRICTION' },
      { key: 'DESIGN SYSTEM', value: '单源 Design Token 驱动双皮肤', spec: 'TOKENS.CSS' },
    ],
  },
];

export const SHELF_ITEMS: ShelfItem[] = [
  {
    id: 'S-01',
    category: 'books',
    title: 'Dieter Rams: Ten Principles for Good Design',
    creator: 'Cees W. de Jong',
    year: '2017',
    status: 'REFERENCE',
    note: '极简克制不是删减装饰，而是只保留与真实功能同频的结构部件。',
    tags: ['Industrial Design', 'Braun'],
    featured: true,
  },
  {
    id: 'S-02',
    category: 'books',
    title: 'Designing Data-Intensive Applications',
    creator: 'Martin Kleppmann',
    year: '2017',
    status: 'REVISITED',
    note: '理解状态复制、共识边界与局部故障如何决定上层交互模型的上限。',
    tags: ['Distributed Systems', 'State'],
    featured: true,
  },
  {
    id: 'S-03',
    category: 'books',
    title: 'Grid Systems in Graphic Design',
    creator: 'Josef Müller-Brockmann',
    year: '1981',
    status: 'REFERENCE',
    note: '瑞士平面网格基石。Liz Folio 全站账本行距、比例切分与对齐规则均受此书启发。',
    tags: ['Typography', 'Swiss Grid'],
  },
  {
    id: 'S-04',
    category: 'books',
    title: 'Thinking in Systems: A Primer',
    creator: 'Donella H. Meadows',
    year: '2008',
    status: 'ARCHIVED',
    note: '存量、流量与负反馈回路是理解任何复杂交互系统稳定性最趁手的思维透镜。',
    tags: ['Systems Thinking', 'Feedback'],
  },
  {
    id: 'S-05',
    category: 'audio',
    title: 'Music for Airports (Ambient 1)',
    creator: 'Brian Eno',
    year: '1978',
    status: 'ROTATION',
    note: '作为 Liz Folio 声景设计参考：存在感极低、却能在后台长时间稳定专注力的空间环境音。',
    tags: ['Ambient', 'Tape Loops'],
    featured: true,
  },
];
