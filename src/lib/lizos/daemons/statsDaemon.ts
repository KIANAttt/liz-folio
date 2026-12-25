import type {
  HandheldPayload,
  LizOsBus,
  LizOsProcTable,
  LizOsStatsDaemon,
  LizOsVfs,
  StatsLanguageEntry,
  StatsLens,
  StatsRepoEntry,
  StatsState,
} from '@/lib/lizos/types';

export const STATS_VFS_PATH = '/sys/stats.json';
const GH_USER_STORAGE_KEY = 'lizos-gh-user';
const GH_CACHE_STORAGE_KEY = 'lizos-gh-cache-v1';
const GH_CACHE_TTL_MS = 15 * 60 * 1000;
const GH_FETCH_TIMEOUT_MS = 6000;
const GH_HANDLE_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

const LENS_ORDER: readonly StatsLens[] = ['activity', 'languages', 'repos'] as const;

const DEFAULT_LANGUAGES: readonly StatsLanguageEntry[] = [
  { name: 'TS', pct: 48 },
  { name: 'RS', pct: 22 },
  { name: 'MDX', pct: 20 },
  { name: 'SH', pct: 10 },
];

const DEFAULT_MONTHLY_ACTIVITY: readonly number[] = [
  118, 134, 152, 128, 166, 149, 138, 174, 162, 189, 214, 198,
];

const FALLBACK_REPOS: readonly StatsRepoEntry[] = [
  {
    name: 'Liz Folio // WEB',
    desc: 'TP-7 × 907X modular console & archive',
    lang: 'TS',
    stars: 0,
    url: '/projects',
    status: 'ACTIVE',
  },
  {
    name: 'Liz Folio KERNEL',
    desc: 'Deterministic VFS, bus & OLED apps',
    lang: 'TS',
    stars: 0,
    url: '/lab',
    status: 'CORE',
  },
  {
    name: 'AUDIO SYNTH',
    desc: 'Zero-beep physical foley engine',
    lang: 'TS',
    stars: 0,
    url: '/lab',
    status: 'ONLINE',
  },
  {
    name: 'SIGNAL TOKENS',
    desc: 'Anodized silver & matte obsidian CSS',
    lang: 'MDX',
    stars: 0,
    url: '/writing',
    status: 'SPEC',
  },
];

interface GhCacheSnapshot {
  handle: string;
  updatedAt: number;
  publicRepos: number;
  totalStars: number;
  followers: number;
  recentCommits: number;
  events: number;
  languages: StatsLanguageEntry[];
  monthlyActivity: number[];
  recentWeeks: number[][];
  repos: StatsRepoEntry[];
}

interface GhUserApi {
  login?: string;
  public_repos?: number;
  followers?: number;
}

interface GhRepoApi {
  name?: string;
  description?: string | null;
  language?: string | null;
  stargazers_count?: number;
  html_url?: string;
  fork?: boolean;
  pushed_at?: string;
}

interface GhEventApi {
  type?: string;
  created_at?: string;
  payload?: {
    size?: number;
    commits?: unknown[];
  };
}

export function cleanGithubHandle(raw?: string): string {
  if (!raw) return '';
  let s = raw.trim();
  s = s.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '');
  s = s.replace(/^@+/, '');
  s = s.split(/[/?#]/)[0]?.trim() ?? '';
  return s;
}

export function isValidGithubHandle(handle: string): boolean {
  return GH_HANDLE_RE.test(handle);
}

export function isSafeStatsUrl(value: unknown, allowInternal = true): value is string {
  // Browsers can normalize backslashes or strip tabs/newlines into a leading "//".
  if (typeof value !== 'string' || /[\s\\]/.test(value)) return false;
  if (value.startsWith('/')) return allowInternal && !value.startsWith('//');
  if (!/^https?:\/\/[^/]/i.test(value)) return false;
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

function abbreviateLang(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'CODE';
  const upper = clean.toUpperCase();
  const map: Record<string, string> = {
    TYPESCRIPT: 'TS',
    JAVASCRIPT: 'JS',
    RUST: 'RS',
    PYTHON: 'PY',
    SHELL: 'SH',
    BASH: 'SH',
    ZSH: 'SH',
    'MDX / CSS': 'MDX',
    MARKDOWN: 'MD',
    ASTRO: 'ASTRO',
    GO: 'GO',
    GOLANG: 'GO',
    'C++': 'CPP',
    'C#': 'CS',
    SVELTE: 'SVELTE',
    HTML: 'HTML',
    CSS: 'CSS',
    SCSS: 'SCSS',
    VUE: 'VUE',
    LUA: 'LUA',
    ZIG: 'ZIG',
    SWIFT: 'SWIFT',
    KOTLIN: 'KT',
  };
  if (map[upper]) return map[upper];
  return upper.length > 6 ? upper.slice(0, 6) : upper;
}

function buildDeterministicWeeks(count = 24): number[][] {
  const weeks: number[][] = [];
  const sprints = [
    { center: 4.5, width: 2.4, amp: 0.52 },
    { center: 12.0, width: 2.6, amp: 0.56 },
    { center: 19.5, width: 3.1, amp: 0.72 },
  ];

  for (let w = 0; w < count; w++) {
    let sprintEnergy = 0;
    for (const s of sprints) {
      const dist = (w - s.center) / s.width;
      sprintEnergy += s.amp * Math.exp(-0.5 * dist * dist);
    }
    const wave = 0.24 + 0.12 * Math.sin((w / count) * Math.PI * 2 - 0.5);
    const col: number[] = [];
    for (let d = 0; d < 7; d++) {
      const isWeekend = d === 0 || d === 6;
      const dayBias = isWeekend ? -0.2 : d === 2 || d === 3 ? 0.08 : 0.02;
      const harmonic =
        0.12 * Math.sin(w * 0.85 + d * 1.1) + 0.08 * Math.cos(w * 1.35 - d * 0.9);
      const score = wave + sprintEnergy + dayBias + harmonic;
      if (score < 0.36) col.push(0);
      else if (score < 0.54) col.push(1);
      else if (score < 0.72) col.push(2);
      else if (score < 0.88) col.push(3);
      else col.push(4);
    }
    weeks.push(col);
  }
  return weeks;
}

function normalizeWeeks(raw?: number[][]): number[][] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return buildDeterministicWeeks(24);
  }
  const sliced = raw.slice(-24);
  const out = sliced.map((col) => {
    if (!Array.isArray(col)) return [0, 0, 0, 0, 0, 0, 0];
    const normalized: number[] = [];
    for (let d = 0; d < 7; d++) {
      const v = Number(col[d] ?? 0);
      normalized.push(Number.isFinite(v) ? Math.max(0, Math.min(4, Math.round(v))) : 0);
    }
    return normalized;
  });
  while (out.length < 24) {
    out.unshift([0, 0, 0, 0, 0, 0, 0]);
  }
  return out;
}

function normalizeMonths(raw?: number[]): number[] {
  if (!Array.isArray(raw) || raw.length < 12) {
    return [...DEFAULT_MONTHLY_ACTIVITY];
  }
  // The 52-week window can span two partial months and eleven full ones.
  return raw.slice(-13).map((v) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  });
}

function normalizeLanguages(raw?: Array<{ name: string; pct: number }>): StatsLanguageEntry[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_LANGUAGES.map((l) => ({ ...l }));
  }
  const cleaned = raw
    .filter((l) => l && typeof l.name === 'string' && Number.isFinite(l.pct) && l.pct > 0)
    .slice(0, 4)
    .map((l) => ({
      name: abbreviateLang(l.name),
      pct: Math.max(1, Math.round(l.pct)),
    }));
  if (cleaned.length === 0) {
    return DEFAULT_LANGUAGES.map((l) => ({ ...l }));
  }
  return cleaned;
}

function buildLocalRepos(payload: HandheldPayload | null): StatsRepoEntry[] {
  const projects = payload?.projects ?? [];
  if (projects.length === 0) {
    return FALLBACK_REPOS.map((r) => ({ ...r }));
  }
  const list: StatsRepoEntry[] = projects.slice(0, 4).map((p, idx) => ({
    name: p.title,
    desc: p.tagline || p.vol,
    lang: idx === 0 ? 'TS' : idx === 1 ? 'RS' : 'MDX',
    stars: 0,
    url: isSafeStatsUrl(p.url) ? p.url : '/projects',
    status: p.status || 'ACTIVE',
  }));
  while (list.length < 4 && FALLBACK_REPOS[list.length]) {
    list.push({ ...FALLBACK_REPOS[list.length]! });
  }
  return list;
}

function buildLocalState(payload: HandheldPayload | null, lens: StatsLens = 'activity'): StatsState {
  const exp = payload?.exposure;
  const presetHandle = cleanGithubHandle(exp?.githubHandle);
  const validPreset = isValidGithubHandle(presetHandle) ? presetHandle : '';
  const repos = buildLocalRepos(payload);

  return {
    source: 'local',
    syncing: false,
    error: null,
    handle: validPreset,
    lens,
    events: typeof exp?.events === 'number' && exp.events > 0 ? Math.round(exp.events) : 1842,
    streak: typeof exp?.streak === 'number' && exp.streak > 0 ? Math.round(exp.streak) : 44,
    activeDays:
      typeof exp?.activeDays === 'number' && exp.activeDays > 0 ? Math.round(exp.activeDays) : 268,
    uptimeDays:
      typeof exp?.uptimeDays === 'number' && exp.uptimeDays > 0 ? Math.round(exp.uptimeDays) : 914,
    publicRepos: repos.length,
    totalStars: 0,
    followers: 0,
    recentCommits: 0,
    languages: normalizeLanguages(exp?.languages),
    monthlyActivity: normalizeMonths(exp?.monthlyActivity),
    recentWeeks: normalizeWeeks(exp?.recentWeeks),
    repos,
    updatedAt: Date.now(),
  };
}

function safeReadStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, val: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, val);
  } catch {}
}

function safeRemoveStorage(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {}
}

function parseCachedRepos(raw: unknown): StatsRepoEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const repos: StatsRepoEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return null;
    const { name, desc, lang, language, stars, url, status } = item as Partial<StatsRepoEntry> & {
      language?: string | null;
    };
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof desc !== 'string' ||
      !isSafeStatsUrl(url, false) ||
      typeof stars !== 'number' ||
      !Number.isFinite(stars) ||
      (lang != null && typeof lang !== 'string') ||
      (language != null && typeof language !== 'string') ||
      (status !== undefined && typeof status !== 'string')
    ) {
      return null;
    }
    // Validate the whole cache even though only four entries are displayed.
    if (repos.length < 4) {
      repos.push({
        name: name.trim(),
        desc,
        lang: lang?.trim() || language?.trim() || 'CODE',
        stars,
        url,
        status,
      });
    }
  }
  return repos;
}

function readCachedGh(handle: string): GhCacheSnapshot | null {
  if (!handle) return null;
  const raw = safeReadStorage(GH_CACHE_STORAGE_KEY);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GhCacheSnapshot> | null;
    if (typeof parsed?.handle === 'string' && parsed.handle.toLowerCase() !== handle.toLowerCase()) {
      return null;
    }
    const repos = parseCachedRepos(parsed?.repos);
    const now = Date.now();
    if (
      typeof parsed?.handle === 'string' &&
      typeof parsed.updatedAt === 'number' &&
      parsed.updatedAt <= now &&
      now - parsed.updatedAt < GH_CACHE_TTL_MS &&
      repos &&
      Array.isArray(parsed.languages)
    ) {
      return {
        handle: parsed.handle,
        updatedAt: parsed.updatedAt,
        publicRepos: Number(parsed.publicRepos) || 0,
        totalStars: Number(parsed.totalStars) || 0,
        followers: Number(parsed.followers) || 0,
        recentCommits: Number(parsed.recentCommits) || 0,
        events: Number(parsed.events) || 0,
        languages: normalizeLanguages(parsed.languages),
        monthlyActivity: normalizeMonths(parsed.monthlyActivity),
        recentWeeks: normalizeWeeks(parsed.recentWeeks),
        repos,
      };
    }
  } catch {}
  safeRemoveStorage(GH_CACHE_STORAGE_KEY);
  return null;
}

function computeGithubStats(
  cleanHandle: string,
  user: GhUserApi,
  reposRaw: GhRepoApi[],
  eventsRaw: GhEventApi[]
): GhCacheSnapshot {
  const handle = user.login?.trim() || cleanHandle;
  const publicRepos = Math.max(0, Math.round(Number(user.public_repos) || reposRaw.length || 0));
  const followers = Math.max(0, Math.round(Number(user.followers) || 0));

  let totalStars = 0;
  const langCounts = new Map<string, number>();

  for (const r of reposRaw) {
    const stars = Math.max(0, Math.round(Number(r.stargazers_count) || 0));
    totalStars += stars;
    if (typeof r.language === 'string' && r.language.trim()) {
      const key = abbreviateLang(r.language);
      langCounts.set(key, (langCounts.get(key) ?? 0) + (r.fork ? 1 : 2));
    }
  }

  let languages: StatsLanguageEntry[];
  if (langCounts.size === 0) {
    languages = DEFAULT_LANGUAGES.map((l) => ({ ...l }));
  } else {
    const sorted = [...langCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const totalWeight = sorted.reduce((acc, [, w]) => acc + w, 0) || 1;
    languages = sorted.map(([name, w]) => ({
      name,
      pct: Math.max(1, Math.round((w / totalWeight) * 100)),
    }));
    const pctSum = languages.reduce((acc, l) => acc + l.pct, 0);
    if (languages[0] && pctSum !== 100) {
      languages[0].pct = Math.max(1, languages[0].pct + (100 - pctSum));
    }
  }

  const topRepos = [...reposRaw]
    .sort((a, b) => {
      const starDiff = (Number(b.stargazers_count) || 0) - (Number(a.stargazers_count) || 0);
      if (starDiff !== 0) return starDiff;
      return String(b.pushed_at || '').localeCompare(String(a.pushed_at || ''));
    })
    .slice(0, 4)
    .map((r) => ({
      name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : 'repo',
      desc: (r.description || 'GitHub repository').trim(),
      lang: r.language ? abbreviateLang(r.language) : 'CODE',
      stars: Math.max(0, Math.round(Number(r.stargazers_count) || 0)),
      url: isSafeStatsUrl(r.html_url, false)
        ? r.html_url
        : `https://github.com/${encodeURIComponent(handle)}`,
    }));

  // Map public events into recentCommits + 24x7 dot grid + 12-month bar chart
  let recentCommits = 0;
  const nowMs = Date.now();
  const dayMs = 86_400_000;
  const recentWeeks: number[][] = Array.from({ length: 24 }, () => [0, 0, 0, 0, 0, 0, 0]);
  const monthlyCounts = new Array<number>(12).fill(0);
  const nowDate = new Date(nowMs);
  const nowYear = nowDate.getUTCFullYear();
  const nowMonth = nowDate.getUTCMonth();

  for (const ev of eventsRaw) {
    let weight = 1;
    if (ev.type === 'PushEvent') {
      const commits =
        typeof ev.payload?.size === 'number' && ev.payload.size > 0
          ? ev.payload.size
          : Array.isArray(ev.payload?.commits)
            ? ev.payload.commits.length
            : 1;
      recentCommits += Math.max(1, Math.round(commits));
      weight = Math.min(4, Math.max(1, Math.ceil(commits / 2)));
    }

    if (ev.created_at) {
      const ts = Date.parse(ev.created_at);
      if (Number.isFinite(ts)) {
        const diffDays = Math.max(0, Math.floor((nowMs - ts) / dayMs));
        if (diffDays < 24 * 7) {
          const weekFromEnd = Math.floor(diffDays / 7);
          const colIdx = 23 - weekFromEnd;
          const dayRow = new Date(ts).getUTCDay();
          const col = recentWeeks[colIdx];
          if (col && col[dayRow] !== undefined) {
            col[dayRow] = Math.min(4, col[dayRow] + weight);
          }
        }
        const evDate = new Date(ts);
        const monthDiff =
          (nowYear - evDate.getUTCFullYear()) * 12 + (nowMonth - evDate.getUTCMonth());
        if (monthDiff >= 0 && monthDiff < 12) {
          monthlyCounts[11 - monthDiff] += weight;
        }
      }
    }
  }

  // Blend repo push dates into 12-month bars so sparse public events still produce crisp spectrum
  for (const r of reposRaw) {
    if (!r.pushed_at) continue;
    const ts = Date.parse(r.pushed_at);
    if (!Number.isFinite(ts)) continue;
    const d = new Date(ts);
    const monthDiff = (nowYear - d.getUTCFullYear()) * 12 + (nowMonth - d.getUTCMonth());
    if (monthDiff >= 0 && monthDiff < 12) {
      monthlyCounts[11 - monthDiff] += 2;
    }
  }

  const events = Math.max(eventsRaw.length, recentCommits + eventsRaw.length);

  return {
    handle,
    updatedAt: nowMs,
    publicRepos,
    totalStars,
    followers,
    recentCommits,
    events,
    languages,
    monthlyActivity: monthlyCounts,
    recentWeeks,
    repos: topRepos,
  };
}

function cloneState(s: StatsState): StatsState {
  return {
    ...s,
    languages: s.languages.map((l) => ({ ...l })),
    monthlyActivity: [...s.monthlyActivity],
    recentWeeks: s.recentWeeks.map((col) => [...col]),
    repos: s.repos.map((r) => ({ ...r })),
  };
}

export function createStatsDaemon(
  vfs: LizOsVfs,
  bus: LizOsBus,
  payload: HandheldPayload | null,
  proc?: LizOsProcTable
): LizOsStatsDaemon {
  let state: StatsState = buildLocalState(payload, 'activity');
  let destroyed = false;
  let activeAbort: AbortController | null = null;
  let syncSeq = 0;

  const subscribers = new Set<(state: StatsState) => void>();

  // Hydrate synchronously from stored GH user + fresh 15m cache (ZERO network calls on init)
  const storedRaw = safeReadStorage(GH_USER_STORAGE_KEY);
  const storedClean = cleanGithubHandle(storedRaw ?? undefined);
  if (isValidGithubHandle(storedClean)) {
    state.handle = storedClean;
    const cached = readCachedGh(storedClean);
    if (cached) {
      state = {
        ...state,
        source: 'github',
        syncing: false,
        error: null,
        handle: cached.handle,
        events: cached.events,
        publicRepos: cached.publicRepos,
        totalStars: cached.totalStars,
        followers: cached.followers,
        recentCommits: cached.recentCommits,
        languages: cached.languages,
        monthlyActivity: cached.monthlyActivity,
        recentWeeks: cached.recentWeeks,
        repos: cached.repos.length > 0 ? cached.repos : state.repos,
        updatedAt: cached.updatedAt,
      };
    }
  }

  const writeVfsSnapshot = () => {
    if (destroyed) return;
    const snapshot = {
      source: state.source,
      handle: state.handle || null,
      lens: state.lens,
      events: state.events,
      streak: state.streak,
      activeDays: state.activeDays,
      uptimeDays: state.uptimeDays,
      publicRepos: state.publicRepos,
      totalStars: state.totalStars,
      followers: state.followers,
      recentCommits: state.recentCommits,
      languages: state.languages,
      repos: state.repos,
      updatedAt: state.updatedAt,
    };
    vfs.write(STATS_VFS_PATH, JSON.stringify(snapshot, null, 2));
  };

  const emitState = () => {
    if (destroyed) return;
    writeVfsSnapshot();
    const snap = cloneState(state);
    bus.emit('stats:state', snap);
    subscribers.forEach((fn) => {
      try {
        fn(snap);
      } catch {}
    });
  };

  // Seed /sys/stats.json immediately on boot
  writeVfsSnapshot();

  const getState = (): StatsState => cloneState(state);

  const setLens = (lens: StatsLens): void => {
    if (destroyed || !LENS_ORDER.includes(lens) || state.lens === lens) return;
    state.lens = lens;
    emitState();
  };

  const cycleLens = (delta: number): StatsLens => {
    if (destroyed) return state.lens;
    const idx = LENS_ORDER.indexOf(state.lens);
    const cur = idx >= 0 ? idx : 0;
    const step = delta >= 0 ? 1 : -1;
    const next = LENS_ORDER[(cur + step + LENS_ORDER.length) % LENS_ORDER.length] ?? 'activity';
    if (next !== state.lens) {
      state.lens = next;
      emitState();
    }
    return state.lens;
  };

  const resetLocal = (): void => {
    if (destroyed) return;
    syncSeq += 1;
    activeAbort?.abort();
    activeAbort = null;
    safeRemoveStorage(GH_USER_STORAGE_KEY);
    safeRemoveStorage(GH_CACHE_STORAGE_KEY);
    state = buildLocalState(payload, state.lens);
    state.handle = '';
    emitState();
  };

  const applyGhSnapshot = (snap: GhCacheSnapshot) => {
    state = {
      ...state,
      source: 'github',
      syncing: false,
      error: null,
      handle: snap.handle,
      events: snap.events,
      publicRepos: snap.publicRepos,
      totalStars: snap.totalStars,
      followers: snap.followers,
      recentCommits: snap.recentCommits,
      languages: snap.languages,
      monthlyActivity: snap.monthlyActivity,
      recentWeeks: snap.recentWeeks,
      repos: snap.repos.length > 0 ? snap.repos : buildLocalRepos(payload),
      updatedAt: snap.updatedAt,
    };
  };

  const syncGithub = async (handleArg?: string): Promise<StatsState> => {
    if (destroyed) return getState();

    const candidate =
      handleArg !== undefined
        ? cleanGithubHandle(handleArg)
        : cleanGithubHandle(
            state.handle ||
              safeReadStorage(GH_USER_STORAGE_KEY) ||
              payload?.exposure.githubHandle
          );

    if (!isValidGithubHandle(candidate)) {
      state.syncing = false;
      state.error = handleArg !== undefined ? 'INVALID HANDLE' : 'NO HANDLE';
      emitState();
      bus.toast(handleArg !== undefined ? 'GH: INVALID HANDLE' : 'SET GH: gh <user>', 'info');
      return getState();
    }

    // Serve valid 15m cache cleanly when available
    const cached = readCachedGh(candidate);
    if (cached) {
      safeWriteStorage(GH_USER_STORAGE_KEY, cached.handle);
      applyGhSnapshot(cached);
      emitState();
      bus.toast(`GH @${cached.handle} (CACHED)`, 'accent');
      return getState();
    }

    syncSeq += 1;
    const reqSeq = syncSeq;
    activeAbort?.abort();
    const ac = new AbortController();
    activeAbort = ac;

    let timeoutId: number | null = null;
    if (typeof window !== 'undefined') {
      timeoutId = window.setTimeout(() => {
        ac.abort();
      }, GH_FETCH_TIMEOUT_MS);
    }

    state.syncing = true;
    state.error = null;
    emitState();

    try {
      const encoded = encodeURIComponent(candidate);
      const headers = { Accept: 'application/vnd.github+json' };
      const [userRes, reposRes, eventsRes] = await Promise.all([
        fetch(`https://api.github.com/users/${encoded}`, { headers, signal: ac.signal }),
        fetch(`https://api.github.com/users/${encoded}/repos?sort=updated&per_page=12`, {
          headers,
          signal: ac.signal,
        }),
        fetch(`https://api.github.com/users/${encoded}/events/public?per_page=30`, {
          headers,
          signal: ac.signal,
        }),
      ]);

      if (destroyed || reqSeq !== syncSeq) return getState();

      if (!userRes.ok) {
        const msg =
          userRes.status === 404
            ? 'GH 404 NOT FOUND'
            : userRes.status === 403
              ? 'GH RATE LIMIT'
              : `GH HTTP ${userRes.status}`;
        const local = buildLocalState(payload, state.lens);
        state = {
          ...local,
          handle: candidate,
          syncing: false,
          error: msg,
        };
        emitState();
        bus.toast(msg, 'info');
        return getState();
      }

      const userJson = (await userRes.json()) as GhUserApi;
      const reposJson = reposRes.ok ? ((await reposRes.json()) as GhRepoApi[]) : [];
      const eventsJson = eventsRes.ok ? ((await eventsRes.json()) as GhEventApi[]) : [];

      if (destroyed || reqSeq !== syncSeq) return getState();

      const snap = computeGithubStats(
        candidate,
        userJson,
        Array.isArray(reposJson) ? reposJson : [],
        Array.isArray(eventsJson) ? eventsJson : []
      );

      safeWriteStorage(GH_USER_STORAGE_KEY, snap.handle);
      safeWriteStorage(GH_CACHE_STORAGE_KEY, JSON.stringify(snap));

      applyGhSnapshot(snap);
      emitState();
      bus.toast(`GH @${snap.handle} SYNCED`, 'accent');
      return getState();
    } catch {
      if (destroyed || reqSeq !== syncSeq) return getState();
      const local = buildLocalState(payload, state.lens);
      state = {
        ...local,
        handle: candidate,
        syncing: false,
        error: 'OFFLINE · LOCAL',
      };
      emitState();
      bus.toast('GH OFFLINE · LOCAL', 'info');
      return getState();
    } finally {
      if (timeoutId !== null && typeof window !== 'undefined') {
        window.clearTimeout(timeoutId);
      }
      if (activeAbort === ac) {
        activeAbort = null;
      }
    }
  };

  const unsubKill = proc
    ? proc.registerKillHandler(3, () => {
        resetLocal();
        bus.toast('STATS LOCAL', 'info');
      })
    : null;

  return {
    getState,
    setLens,
    cycleLens,
    syncGithub,
    resetLocal,
    subscribe(fn: (s: StatsState) => void): () => void {
      if (destroyed) return () => {};
      subscribers.add(fn);
      fn(getState());
      return () => {
        subscribers.delete(fn);
      };
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      syncSeq += 1;
      activeAbort?.abort();
      activeAbort = null;
      unsubKill?.();
      subscribers.clear();
    },
  };
}
