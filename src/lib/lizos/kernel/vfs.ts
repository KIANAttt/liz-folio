import { FX_MODES, getFxMode } from '@/lib/ambient-canvas';
import { getMasterVolume } from '@/lib/sound';
import type { HandheldPayload, LizOsVfs, VfsEntry } from '@/lib/lizos/types';

export interface LizOsVfsSysAdapter {
  getVolume?: () => number;
  getTheme?: () => string;
  getFx?: () => string;
  getScanlines?: () => boolean;
  getUptimeDays?: () => number;
  getBootTimeMs?: () => number;
}

interface PersistedVfsFile {
  content: string;
  mtime: number;
}

interface PersistedVfsSnapshot {
  version: 2;
  files: Record<string, PersistedVfsFile>;
}

const VFS_STORAGE_KEY = 'lizos-vfs-v2';
const TETRIS_HI_KEY = 'lizos-hi-tetris';
const MARIO_HI_KEY = 'lizos-hi-mario';

const ROOT_DIRS = ['archive', 'lab', 'arcade', 'notes', 'sys'] as const;
const WRITABLE_ROOTS = new Set(['/lab', '/arcade', '/notes']);
const WRITABLE_EXACT_PATHS = new Set(['/sys/pet.json', '/sys/stats.json']);

export const DEFAULT_STATS_SNAPSHOT = {
  source: 'local',
  handle: null,
  lens: 'activity',
  events: 1842,
  streak: 44,
  activeDays: 268,
  uptimeDays: 0,
  publicRepos: 4,
  totalStars: 0,
  followers: 0,
  recentCommits: 0,
  languages: [
    { name: 'TS', pct: 48 },
    { name: 'RS', pct: 22 },
    { name: 'MDX', pct: 20 },
    { name: 'SH', pct: 10 },
  ],
  repos: [],
  updatedAt: 0,
} as const;

export const DEFAULT_PET_STATE = {
  name: 'UNIT-07',
  level: 1,
  xp: 0,
  xpMax: 100,
  energy: 82,
  mood: 'IDLE',
  sleeping: false,
  feedCount: 0,
  lastAction: 'BOOT',
} as const;

const DEFAULT_README = [
  'Liz Folio v3.0 VIRTUAL FILE SYSTEM',
  '================================',
  '/archive/             RO  Site frames, essays, field & exposure',
  '/sys/stats.json       RW  Live code stats & GitHub telemetry snapshot',
  '/arcade/scores.json   RW  High-score registry (tetris/mario)',
  '/notes/               RW  User scratch notes',
  '/sys/pet.json         RW  UNIT-07 persistent companion state',
  '/sys/*                RO  Live hardware nodes (info/volume/theme/fx/uptime)',
  '',
  'TIP: Use ls, cd, cat, write, rm, ps, kill, stats, gh, reboot in TERM.',
].join('\n');

function safeReadNumberStorage(key: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(key);
    const val = Number(raw);
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
}

function safeWriteNumberStorage(key: string, val: number): void {
  if (typeof window === 'undefined') return;
  try {
    const safe = Math.max(0, Math.floor(Number.isFinite(val) ? val : 0));
    window.localStorage.setItem(key, String(safe));
  } catch {}
}

function formatDurationCompact(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (hh > 0) {
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function normalizePath(input: string): string {
  let clean = input.trim();
  if (!clean || clean === '~' || clean === '/home/liz07') return '/';
  if (clean.startsWith('~/')) clean = `/${clean.slice(2)}`;
  if (clean.startsWith('/home/liz07/')) clean = `/${clean.slice('/home/liz07/'.length)}`;
  if (!clean.startsWith('/')) clean = `/${clean}`;

  const segments = clean.split('/');
  const out: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      out.pop();
    } else {
      out.push(seg);
    }
  }
  return `/${out.join('/')}`;
}

function parentOf(path: string): string {
  const idx = path.lastIndexOf('/');
  if (idx <= 0) return '/';
  return path.slice(0, idx);
}

function baseNameOf(path: string): string {
  if (path === '/') return '/';
  const idx = path.lastIndexOf('/');
  return idx >= 0 ? path.slice(idx + 1) : path;
}

function slugCode(raw: string, fallback: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || fallback;
}

function buildArchiveMount(payload: HandheldPayload | null): {
  dirs: Set<string>;
  files: Map<string, string>;
} {
  const dirs = new Set<string>([
    '/archive',
    '/archive/selected',
    '/archive/writing',
    '/archive/field',
  ]);
  const files = new Map<string, string>();

  const frames =
    payload?.frames && payload.frames.length > 0
      ? payload.frames
      : payload
        ? [
            {
              code: payload.selectedCode,
              title: payload.selectedTitle,
              summary: payload.selectedSummary,
              meta: payload.selectedMeta,
              url: payload.selectedUrl,
              kind: '6×6 FRAME',
            },
          ]
        : [];

  frames.forEach((f, idx) => {
    const file = `/archive/selected/${slugCode(f.code, `f0${idx + 1}`)}.txt`;
    files.set(
      file,
      [
        `CODE: ${f.code}`,
        `KIND: ${f.kind}`,
        `TITLE: ${f.title}`,
        `META: ${f.meta}`,
        `URL: ${f.url}`,
        '',
        f.summary,
      ].join('\n')
    );
  });

  const essays = payload?.essays ?? [];
  essays.forEach((e, idx) => {
    const file = `/archive/writing/${slugCode(e.code, `e0${idx + 1}`)}.txt`;
    files.set(
      file,
      [
        `CODE: ${e.code}`,
        `TITLE: ${e.title}`,
        `META: ${e.meta}`,
        `URL: ${e.url}`,
        ...(e.summary ? ['', e.summary] : []),
      ].join('\n')
    );
  });

  files.set(
    '/archive/field/daily.txt',
    [
      `CODE: ${payload?.dailyCode ?? 'LOG. 06'}`,
      `DATE: ${payload?.dailyFullDate ?? payload?.dailyDate ?? '--'}`,
      `MOOD: ${payload?.dailyMood ?? 'CALM'}`,
      `TITLE: ${payload?.dailyTitle ?? 'Field Log'}`,
    ].join('\n')
  );

  const labsText =
    payload?.labs && payload.labs.length > 0
      ? payload.labs
          .map((l) => `[${l.code}] ${l.title}\n${l.meta} · ${l.url}\n${l.summary}`)
          .join('\n\n')
      : 'No lab entries mounted.';
  files.set('/archive/field/labs.txt', labsText);

  const projectsText =
    payload?.projects && payload.projects.length > 0
      ? payload.projects
          .map((p) => `[${p.vol} · ${p.status}] ${p.title}\n${p.tagline}\nURL: ${p.url}`)
          .join('\n\n')
      : `[${payload?.projectVol ?? 'VOL.01'} · ${payload?.projectStatus ?? 'ACTIVE'}] ${payload?.projectTitle ?? 'Project'}`;
  files.set('/archive/field/projects.txt', projectsText);

  files.set(
    '/archive/exposure.json',
    JSON.stringify(
      {
        coords: payload?.coords ?? 'UTC+8 · NODE-07',
        focus: payload?.focus ?? 'OPTICS / DESIGN',
        ...(payload?.exposure ?? {
          events: 0,
          streak: 0,
          activeDays: 0,
          uptimeDays: 0,
          records: 0,
        }),
      },
      null,
      2
    )
  );

  return { dirs, files };
}

function createInitialRwFiles(): Map<string, PersistedVfsFile> {
  const now = Date.now();
  const map = new Map<string, PersistedVfsFile>();

  map.set('/sys/stats.json', {
    content: JSON.stringify(DEFAULT_STATS_SNAPSHOT, null, 2),
    mtime: now,
  });
  map.set('/sys/pet.json', {
    content: JSON.stringify(DEFAULT_PET_STATE, null, 2),
    mtime: now,
  });
  map.set('/notes/readme.txt', { content: DEFAULT_README, mtime: now });
  map.set('/arcade/scores.json', {
    content: JSON.stringify(
      {
        tetris: safeReadNumberStorage(TETRIS_HI_KEY),
        mario: safeReadNumberStorage(MARIO_HI_KEY),
      },
      null,
      2
    ),
    mtime: now,
  });

  return map;
}

function loadRwFilesFromStorage(): { files: Map<string, PersistedVfsFile>; seeded: boolean } {
  const defaults = createInitialRwFiles();
  if (typeof window === 'undefined') {
    return { files: defaults, seeded: false };
  }
  try {
    const raw = window.localStorage.getItem(VFS_STORAGE_KEY);
    if (!raw) {
      return { files: defaults, seeded: true };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedVfsSnapshot>;
    if (parsed && parsed.version === 2 && parsed.files && typeof parsed.files === 'object') {
      const loaded = new Map<string, PersistedVfsFile>();
      for (const [k, v] of Object.entries(parsed.files)) {
        const norm = normalizePath(k);
        if (v && typeof v.content === 'string') {
          loaded.set(norm, {
            content: v.content,
            mtime: typeof v.mtime === 'number' ? v.mtime : Date.now(),
          });
        }
      }
      let modified = false;
      for (const reqPath of ['/sys/stats.json', '/sys/pet.json', '/arcade/scores.json']) {
        if (!loaded.has(reqPath)) {
          const def = defaults.get(reqPath);
          if (def) {
            loaded.set(reqPath, def);
            modified = true;
          }
        }
      }
      return { files: loaded, seeded: modified };
    }
  } catch {}
  return { files: defaults, seeded: true };
}

export function createLizOsVfs(
  payload: HandheldPayload | null,
  sysAdapter: LizOsVfsSysAdapter = {}
): LizOsVfs {
  const bootTimeMs = sysAdapter.getBootTimeMs?.() ?? Date.now();
  const archive = buildArchiveMount(payload);
  const { files: rwFiles, seeded } = loadRwFilesFromStorage();
  const subscribers = new Set<(path: string) => void>();

  const persistRw = () => {
    if (typeof window === 'undefined') return;
    try {
      const serialized: Record<string, PersistedVfsFile> = {};
      rwFiles.forEach((val, key) => {
        serialized[key] = val;
      });
      const snapshot: PersistedVfsSnapshot = { version: 2, files: serialized };
      window.localStorage.setItem(VFS_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Gracefully fall back to in-memory storage when quota exceeded or unavailable
    }
  };

  if (seeded) {
    persistRw();
  }

  const notify = (path: string) => {
    subscribers.forEach((cb) => {
      try {
        cb(path);
      } catch {}
    });
  };

  const syncScoresFromStorage = (): string => {
    const file = rwFiles.get('/arcade/scores.json');
    let tetris = safeReadNumberStorage(TETRIS_HI_KEY);
    let mario = safeReadNumberStorage(MARIO_HI_KEY);
    if (file) {
      try {
        const parsed = JSON.parse(file.content) as { tetris?: unknown; mario?: unknown };
        if (typeof parsed.tetris === 'number' && Number.isFinite(parsed.tetris)) {
          tetris = Math.max(tetris, Math.floor(parsed.tetris));
        }
        if (typeof parsed.mario === 'number' && Number.isFinite(parsed.mario)) {
          mario = Math.max(mario, Math.floor(parsed.mario));
        }
      } catch {}
    }
    const content = JSON.stringify({ tetris, mario }, null, 2);
    if (!file || file.content !== content) {
      rwFiles.set('/arcade/scores.json', { content, mtime: Date.now() });
      persistRw();
    }
    return content;
  };

  const pushScoresToStorage = (content: string) => {
    try {
      const parsed = JSON.parse(content) as { tetris?: unknown; mario?: unknown };
      if (typeof parsed.tetris === 'number' && Number.isFinite(parsed.tetris)) {
        safeWriteNumberStorage(TETRIS_HI_KEY, parsed.tetris);
      }
      if (typeof parsed.mario === 'number' && Number.isFinite(parsed.mario)) {
        safeWriteNumberStorage(MARIO_HI_KEY, parsed.mario);
      }
    } catch {}
  };

  const readSysNode = (path: string): string | null => {
    const vol = sysAdapter.getVolume ? sysAdapter.getVolume() : getMasterVolume();
    const volPct = Math.round(vol * 100);
    const isDark =
      sysAdapter.getTheme?.() ??
      (typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
        ? '907X DARK'
        : 'TP-7 SILVER');
    const fxRaw = sysAdapter.getFx?.() ?? getFxMode();
    const fxLabel =
      FX_MODES.find((m) => m.id === fxRaw || m.label === fxRaw)?.label ?? fxRaw.toUpperCase();
    const sessionSec = Math.max(0, Math.floor((Date.now() - bootTimeMs) / 1000));

    switch (path) {
      case '/sys/info':
        return [
          'OS: Liz Folio v2.0 (MICROKERNEL)',
          'HOST: Liz Folio CNC HANDHELD',
          `CHASSIS: ${isDark}`,
          `COORDS: ${payload?.coords ?? 'UTC+8 · NODE-07'}`,
          `FOCUS: ${payload?.focus ?? 'OPTICS / DESIGN'}`,
        ].join('\n');
      case '/sys/volume':
        return volPct > 0 ? `${volPct}% (ON)` : '0% (MUTE)';
      case '/sys/theme':
        return isDark;
      case '/sys/fx':
        return fxLabel;
      case '/sys/uptime':
        return `SESSION ${formatDurationCompact(sessionSec)}`;
      default:
        return null;
    }
  };

  const SYS_DYNAMIC_FILES = [
    '/sys/info',
    '/sys/volume',
    '/sys/theme',
    '/sys/fx',
    '/sys/uptime',
  ] as const;

  const isWritableMountPath = (path: string): boolean => {
    if (WRITABLE_EXACT_PATHS.has(path)) return true;
    for (const root of WRITABLE_ROOTS) {
      if (path.startsWith(`${root}/`)) return true;
    }
    return false;
  };

  const isVirtualDir = (path: string): boolean => {
    if (path === '/' || path === '/sys') return true;
    if (WRITABLE_ROOTS.has(path)) return true;
    if (archive.dirs.has(path)) return true;
    if (isWritableMountPath(path) && !rwFiles.has(path)) {
      const prefix = `${path}/`;
      for (const filePath of rwFiles.keys()) {
        if (filePath.startsWith(prefix)) return true;
      }
    }
    return false;
  };

  const resolve = (cwd: string, target: string): string => {
    const t = target.trim();
    if (!t) return normalizePath(cwd || '/');
    if (t === '~' || t.startsWith('~/') || t.startsWith('/')) {
      return normalizePath(t);
    }
    const base = normalizePath(cwd || '/');
    return normalizePath(base === '/' ? `/${t}` : `${base}/${t}`);
  };

  const read = (path: string): string | null => {
    const norm = normalizePath(path);
    if (norm === '/arcade/scores.json') {
      return syncScoresFromStorage();
    }
    if (archive.files.has(norm)) {
      return archive.files.get(norm) ?? null;
    }
    if (rwFiles.has(norm)) {
      return rwFiles.get(norm)?.content ?? null;
    }
    if (norm.startsWith('/sys/')) {
      return readSysNode(norm);
    }
    return null;
  };

  const stat = (path: string): VfsEntry | null => {
    const norm = normalizePath(path);
    if (isVirtualDir(norm)) {
      const ro = norm === '/' || norm === '/sys' || norm.startsWith('/archive');
      return {
        name: baseNameOf(norm),
        path: norm,
        kind: 'dir',
        readonly: ro,
        size: 0,
      };
    }
    if (archive.files.has(norm)) {
      const content = archive.files.get(norm) ?? '';
      return {
        name: baseNameOf(norm),
        path: norm,
        kind: 'file',
        readonly: true,
        size: content.length,
        mime: norm.endsWith('.json') ? 'application/json' : 'text/plain',
      };
    }
    if (rwFiles.has(norm)) {
      const content =
        norm === '/arcade/scores.json' ? syncScoresFromStorage() : rwFiles.get(norm)!.content;
      const entry = rwFiles.get(norm)!;
      return {
        name: baseNameOf(norm),
        path: norm,
        kind: 'file',
        readonly: false,
        size: content.length,
        mime: norm.endsWith('.json') ? 'application/json' : 'text/plain',
        mtime: entry.mtime,
      };
    }
    if (norm.startsWith('/sys/')) {
      const content = readSysNode(norm);
      if (content === null) return null;
      return {
        name: baseNameOf(norm),
        path: norm,
        kind: 'file',
        readonly: true,
        size: content.length,
        mime: 'text/plain',
      };
    }
    return null;
  };

  const ls = (path: string): VfsEntry[] => {
    const norm = normalizePath(path);
    if (norm === '/') {
      return ROOT_DIRS.map((d) => stat(`/${d}`)!).filter(Boolean);
    }

    const st = stat(norm);
    if (!st) return [];
    if (st.kind === 'file') return [st];

    const entries = new Map<string, VfsEntry>();
    const addChild = (childPath: string) => {
      if (entries.has(childPath)) return;
      const childStat = stat(childPath);
      if (childStat) entries.set(childPath, childStat);
    };

    if (norm === '/sys') {
      SYS_DYNAMIC_FILES.forEach(addChild);
      if (rwFiles.has('/sys/stats.json')) addChild('/sys/stats.json');
      if (rwFiles.has('/sys/pet.json')) addChild('/sys/pet.json');
    } else if (norm.startsWith('/archive')) {
      for (const dir of archive.dirs) {
        if (parentOf(dir) === norm) addChild(dir);
      }
      for (const file of archive.files.keys()) {
        if (parentOf(file) === norm) addChild(file);
      }
    } else {
      const prefix = `${norm}/`;
      for (const filePath of rwFiles.keys()) {
        if (!filePath.startsWith(prefix)) continue;
        const rest = filePath.slice(prefix.length);
        const slashIdx = rest.indexOf('/');
        const directChild = slashIdx >= 0 ? `${norm}/${rest.slice(0, slashIdx)}` : filePath;
        addChild(directChild);
      }
    }

    return [...entries.values()].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  };

  const write = (path: string, content: string): boolean => {
    const norm = normalizePath(path);
    if (!isWritableMountPath(norm)) return false;
    if (isVirtualDir(norm)) return false;

    rwFiles.set(norm, { content, mtime: Date.now() });
    if (norm === '/arcade/scores.json') {
      pushScoresToStorage(content);
    }
    persistRw();
    notify(norm);
    return true;
  };

  const append = (path: string, line: string): boolean => {
    const norm = normalizePath(path);
    if (!isWritableMountPath(norm)) return false;
    if (isVirtualDir(norm)) return false;

    const prev = rwFiles.get(norm)?.content ?? '';
    const next = prev ? `${prev.endsWith('\n') ? prev : `${prev}\n`}${line}` : line;
    return write(norm, next);
  };

  const rm = (path: string): boolean => {
    const norm = normalizePath(path);
    if (!isWritableMountPath(norm)) return false;
    if (!rwFiles.has(norm)) return false;
    rwFiles.delete(norm);
    persistRw();
    notify(norm);
    return true;
  };

  const subscribe = (cb: (path: string) => void): () => void => {
    subscribers.add(cb);
    return () => {
      subscribers.delete(cb);
    };
  };

  return {
    resolve,
    stat,
    ls,
    read,
    write,
    append,
    rm,
    subscribe,
  };
}
