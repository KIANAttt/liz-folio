export interface CoordWaypoint {
  code: string;
  label: string;
  coords: string;
  x: number;
  y: number;
  active?: boolean;
}

export interface AlbumRecord {
  code: string;
  title: string;
  artist: string;
  accent: 'accent' | 'coord' | 'sound' | 'muted';
  year: string;
}

export interface DeviceNode {
  name: string;
  spec: string;
  status: string;
  uptime: string;
}

export const TELEMETRY = {
  coordTrace: [
    { code: '01 CORE', label: 'CS · SYSTEMS', coords: 'UTC+8 · NODE-01', x: 148, y: 38 },
    { code: '02 LAB', label: 'UTC+8 · NODE-07', coords: 'UTC+8 · NODE-07', x: 108, y: 66, active: true },
  ] satisfies CoordWaypoint[],

  nowStatus: {
    coords: 'UTC+8 · NODE-07',
    weather: '14°C · OVERCAST',
    focus: '打磨 AI Design Engineering 交互实验、多模态语义检索与本地知识库原型',
    reading: '《Designing Design》 / 《Designing Data-Intensive Applications》',
  },

  listening: {
    nowPlaying: 'Ryuichi Sakamoto — Async (2017)',
    totalCount: '48 ARCHIVED',
    albums: [
      { code: 'A-01', title: 'Async', artist: 'Ryuichi Sakamoto', accent: 'accent', year: '2017' },
      { code: 'A-02', title: 'Music for Airports', artist: 'Brian Eno', accent: 'coord', year: '1978' },
      { code: 'A-03', title: 'Selected Ambient Works', artist: 'Aphex Twin', accent: 'sound', year: '1992' },
      { code: 'A-04', title: 'Untrue', artist: 'Burial', accent: 'muted', year: '2007' },
      { code: 'A-05', title: 'Geogaddi', artist: 'Boards of Canada', accent: 'accent', year: '2002' },
      { code: 'A-06', title: 'The Köln Concert', artist: 'Keith Jarrett', accent: 'coord', year: '1975' },
    ] satisfies AlbumRecord[],
  },

  devices: [
    { name: 'MAC MINI // M5 PRO 48GB', spec: 'MAIN WORKSTATION', status: 'ONLINE', uptime: 'MACOS' },
    { name: 'LEGION R9000P // RTX 5070 Ti', spec: 'AMD RYZEN HX · 32GB', status: 'STANDBY', uptime: 'WIN11' },
  ] satisfies DeviceNode[],

  gear: [
    { slot: 'WORKSTATION', item: 'Mac mini M5 Pro · 48GB', note: '主力开发、本地服务与日常编译' },
    { slot: 'WINDOWS / GPU', item: '拯救者 R9000P · RTX 5070 Ti', note: 'AMD 锐龙 HX · 32GB · 算力与本地实验' },
    { slot: 'INPUT', item: 'ATK YOGO75 PRO + GPW3', note: '主力机械键盘与无线鼠标' },
    { slot: 'DESIGN REF', item: 'TP-7 / 907X 视觉隐喻', note: '本站精密仪器与触觉交互设计锚点' },
  ],

  activity: {
    languages: [
      { name: 'Python', pct: 44, color: 'bg-accent' },
      { name: 'TypeScript', pct: 32, color: 'bg-ink/75' },
      { name: 'PySpark / SQL', pct: 14, color: 'bg-muted/70' },
      { name: 'MDX / CSS', pct: 10, color: 'bg-border-strong' },
    ],
  },
};

const DAY_MS = 86_400_000;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
export const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export interface ExposureRecord {
  date: string;
  kind: 'writing' | 'daily' | 'lab';
  title: string;
  url: string;
}

export interface GitHubContributionDay {
  count: number;
  level: number;
}

export interface GitHubContributionData {
  byDate: Map<string, GitHubContributionDay>;
  live: boolean;
}

interface ExposureDay {
  date: string;
  weekday: number;
  count: number;
  ghCount: number;
  level: number;
  records: ExposureRecord[];
}

interface ExposureMonth {
  key: string;
  label: string;
  week: number;
  events: number;
}

// Shift the instant once, then use UTC calendar fields throughout, even on CI.
export function exposureDate(date: Date): string {
  return new Date(date.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
}

const githubContributionCache = new Map<string, Promise<GitHubContributionData>>();

/**
 * Fetch real 52-week GitHub contribution counts at build time.
 * Falls back cleanly to an empty map when offline, rate-limited, or tooltip counts cannot be parsed
 * (never estimates or fabricates contribution counts).
 */
export function fetchGitHubContributions(username = 'KIANAttt'): Promise<GitHubContributionData> {
  const key = username.trim().toLowerCase();
  const cached = githubContributionCache.get(key);
  if (cached) return cached;

  const task = (async (): Promise<GitHubContributionData> => {
    try {
      const res = await fetch(`https://github.com/users/${encodeURIComponent(username.trim())}/contributions`, {
        headers: { 'User-Agent': 'liz-folio-build' },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) return { byDate: new Map(), live: false };

      const html = await res.text();
      const countById = new Map<string, number>();

      for (const match of html.matchAll(/<tool-tip\b[^>]*for="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
        const text = match[2].trim();
        if (/^No\s+contribution/i.test(text)) {
          countById.set(match[1], 0);
          continue;
        }
        const numMatch = text.match(/^(\d+)\s+contribution/i);
        if (numMatch) {
          countById.set(match[1], Number(numMatch[1]));
        }
      }

      const byDate = new Map<string, GitHubContributionDay>();
      for (const match of html.matchAll(/<td\b([^>]*)>/g)) {
        const attrs = match[1];
        const date = attrs.match(/data-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
        if (!date) continue;
        const id = attrs.match(/id="([^"]+)"/)?.[1];
        const rawLevel = Number(attrs.match(/data-level="([0-4])"/)?.[1] ?? 0);
        const level = Number.isFinite(rawLevel) ? Math.max(0, Math.min(4, rawLevel)) : 0;
        const tipCount = id ? countById.get(id) : undefined;
        if (level > 0 && typeof tipCount !== 'number') {
          return { byDate: new Map(), live: false };
        }
        const count = typeof tipCount === 'number' ? tipCount : 0;
        byDate.set(date, { count, level });
      }

      if (byDate.size === 0) return { byDate: new Map(), live: false };
      return { byDate, live: true };
    } catch {
      return { byDate: new Map(), live: false };
    }
  })();

  githubContributionCache.set(key, task);
  return task;
}

export function buildExposureCalendar(
  records: ExposureRecord[] = [],
  now = new Date(),
  github?: GitHubContributionData
) {
  const end = Date.parse(exposureDate(now)) / DAY_MS;
  const start = end - new Date(end * DAY_MS).getUTCDay() - 51 * 7;
  const byDate = new Map<string, ExposureRecord[]>();
  for (const record of records) {
    const entries = byDate.get(record.date) ?? [];
    entries.push(record);
    byDate.set(record.date, entries);
  }

  const days: ExposureDay[] = [];
  const months: ExposureMonth[] = [];
  let events = 0;
  let activeDays = 0;
  let recordCount = 0;
  let run = 0;
  let streak = 0;

  for (let day = start; day <= end; day++) {
    const date = new Date(day * DAY_MS).toISOString().slice(0, 10);
    const weekday = (day - start) % 7;
    const entries = byDate.get(date) ?? [];
    const gh = github?.byDate.get(date);
    const ghCount = gh?.count ?? 0;
    const ghLevel = gh?.level ?? 0;
    const count = ghCount + entries.length;
    const publishLevel = entries.length > 0 ? Math.min(4, entries.length + 1) : 0;
    const level = count === 0 ? 0 : Math.max(ghLevel, publishLevel);

    const key = date.slice(0, 7);
    if (months.at(-1)?.key !== key) {
      const label = MONTHS[Number(key.slice(5)) - 1];
      months.push({ key, label, week: Math.floor(days.length / 7), events: 0 });
    }
    months[months.length - 1].events += count;
    days.push({ date, weekday, count, ghCount, level, records: entries });
    events += count;
    recordCount += entries.length;
    if (count > 0) activeDays++;
    run = count > 0 ? run + 1 : 0;
    streak = Math.max(streak, run);
  }

  const peak = months.reduce((best, month) => (month.events >= best.events ? month : best));
  const stats = { events, activeDays, totalDays: days.length, streak, records: recordCount, peak };
  const source: 'github+site' | 'site-only' = github?.live ? 'github+site' : 'site-only';
  return { days, months, stats, source };
}

export type ExposureCalendar = ReturnType<typeof buildExposureCalendar>;

// The OLED matrix needs seven numeric slots even for the partial current week.
export function buildExposureGrid(calendar = buildExposureCalendar()): number[][] {
  return Array.from({ length: 52 }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => calendar.days[week * 7 + weekday]?.level ?? 0)
  );
}
