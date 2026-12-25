import type { TapePlayerState } from '@/lib/tape-player';

export type LizOsAppId = 'home' | 'archive' | 'stats' | 'term' | 'pet' | 'arcade' | 'sys';
export type LizOsLaunchableAppId = Exclude<LizOsAppId, 'home'>;
export type LizOsDir = 'up' | 'down' | 'left' | 'right';

export interface LizOsAppMeta {
  readonly id: LizOsLaunchableAppId;
  readonly num: string;
  readonly label: string;
  readonly subtitle: string;
  readonly defaultBadge: string;
}

export const APP_META: ReadonlyArray<LizOsAppMeta> = [
  { id: 'archive', num: '01', label: 'ARCHIVE', subtitle: '内容档案', defaultBadge: '04 CH' },
  { id: 'stats', num: '02', label: 'STATS', subtitle: '代码统计', defaultBadge: '1.8K' },
  { id: 'term', num: '03', label: 'TERM', subtitle: '交互终端', defaultBadge: 'ZSH' },
  { id: 'pet', num: '04', label: 'PET', subtitle: '伴生核心', defaultBadge: 'UNIT-07' },
  { id: 'arcade', num: '05', label: 'ARCADE', subtitle: '掌机街机', defaultBadge: '2 PLAY' },
  { id: 'sys', num: '06', label: 'SYS', subtitle: '硬件设置', defaultBadge: 'TP-7' },
] as const;

export interface HandheldFrame {
  code: string;
  title: string;
  summary: string;
  meta: string;
  url: string;
  kind: string;
}

export interface HandheldEssay {
  code: string;
  title: string;
  meta: string;
  url: string;
  summary?: string;
}

export interface HandheldLab {
  code: string;
  title: string;
  meta: string;
  summary: string;
  url: string;
}

export interface HandheldProject {
  vol: string;
  status: string;
  title: string;
  tagline: string;
  url: string;
}

export interface HandheldPayload {
  selectedCount?: number;
  selectedCode: string;
  selectedTitle: string;
  selectedSummary: string;
  selectedMeta: string;
  selectedUrl: string;
  frames: HandheldFrame[];
  essayCount?: number;
  essays: HandheldEssay[];
  dailyCode: string;
  dailyDate: string;
  dailyFullDate: string;
  dailyMood: string;
  dailyTitle: string;
  labs: HandheldLab[];
  projectVol: string;
  projectStatus: string;
  projectTitle: string;
  projects: HandheldProject[];
  coords: string;
  focus: string;
  exposure: {
    events: number;
    streak: number;
    activeDays: number;
    totalDays: number;
    peak: { key: string; label: string; events: number };
    uptimeDays: number;
    records: number;
    languages?: Array<{ name: string; pct: number }>;
    monthlyActivity?: number[];
    recentWeeks?: number[][];
    githubHandle?: string;
  };
}

// ============================================================================
// Kernel Event Bus
// ============================================================================

export type LizOsToastTone = 'info' | 'accent';

export interface LizOsToast {
  id: number;
  message: string;
  tone: LizOsToastTone;
  durationMs: number;
}

export interface LizOsBusEvents {
  'vfs:change': { path: string; op: 'write' | 'append' | 'rm' };
  'proc:change': { pid?: number };
  'stats:state': StatsState;
  'pet:state': PetState;
  'home:select': { index: number; open?: boolean };
  'ui:reboot': { force?: boolean };
  'term:cmd': { cmd: string };
  'term:exec': { cmd: string };
  'arcade:score': { game?: string; points: number };
  'arcade:cmd': { action: 'launch-tetris' | 'launch-mario' | 'menu' | 'restart' };
  'arcade:state': {
    phase: 'menu' | 'playing' | 'over';
    game: 'tetris' | 'mario';
    score: number;
    hiTetris: number;
    hiMario: number;
  };
  'app:open': { app: LizOsAppId; prevApp: LizOsAppId; subLaunch?: string };
  'sys:scanlines': { enabled: boolean };
  osd: { text: string | null };
}

export interface LizOsBus {
  on<K extends keyof LizOsBusEvents>(
    event: K,
    handler: (payload: LizOsBusEvents[K]) => void
  ): () => void;
  on(event: string, handler: (payload: unknown) => void): () => void;
  emit<K extends keyof LizOsBusEvents>(event: K, payload: LizOsBusEvents[K]): void;
  emit(event: string, payload?: unknown): void;
  toast(message: string, tone?: LizOsToastTone, durationMs?: number): void;
  clearToast(): void;
  getToast(): LizOsToast | null;
  subscribeToast(cb: (toast: LizOsToast | null) => void): () => void;
  destroy(): void;
}

// ============================================================================
// Virtual File System (VFS)
// ============================================================================

export type VfsEntryKind = 'dir' | 'file';

export interface VfsEntry {
  name: string;
  path: string;
  kind: VfsEntryKind;
  readonly: boolean;
  size: number;
  mime?: string;
  mtime?: number;
}

export interface LizOsVfs {
  resolve(cwd: string, target: string): string;
  stat(path: string): VfsEntry | null;
  ls(path: string): VfsEntry[];
  read(path: string): string | null;
  write(path: string, content: string): boolean;
  append(path: string, line: string): boolean;
  rm(path: string): boolean;
  subscribe(cb: (path: string) => void): () => void;
}

// ============================================================================
// Process Table
// ============================================================================

export type LizOsProcKind = 'daemon' | 'app';
export type LizOsProcState = 'RUNNING' | 'IDLE' | 'STOPPED';

export interface LizOsProcEntry {
  pid: number;
  name: string;
  kind: LizOsProcKind;
  state: LizOsProcState;
  detail?: string;
  killable: boolean;
}

export interface LizOsProcTable {
  list(): LizOsProcEntry[];
  setForeground(app: LizOsAppId): void;
  registerKillHandler(idOrName: number | string, fn: () => boolean | void): () => void;
  kill(pidOrName: number | string): { ok: boolean; msg: string };
  subscribe(fn: (procs: LizOsProcEntry[]) => void): () => void;
}

// ============================================================================
// Code Stats & GitHub Telemetry Daemon
// ============================================================================

export type StatsLens = 'activity' | 'languages' | 'repos';

export interface StatsLanguageEntry {
  name: string;
  pct: number;
}

export interface StatsRepoEntry {
  name: string;
  desc: string;
  lang: string;
  stars: number;
  url: string;
  status?: string;
}

export interface StatsState {
  source: 'local' | 'github';
  syncing: boolean;
  error: string | null;
  handle: string;
  lens: StatsLens;
  events: number;
  streak: number;
  activeDays: number;
  uptimeDays: number;
  publicRepos: number;
  totalStars: number;
  followers: number;
  recentCommits: number;
  languages: StatsLanguageEntry[];
  monthlyActivity: number[];
  recentWeeks: number[][];
  repos: StatsRepoEntry[];
  updatedAt: number;
}

export interface LizOsStatsDaemon {
  getState(): StatsState;
  setLens(lens: StatsLens): void;
  cycleLens(delta: number): StatsLens;
  syncGithub(handle?: string): Promise<StatsState>;
  resetLocal(): void;
  subscribe(fn: (state: StatsState) => void): () => void;
  destroy(): void;
}

// ============================================================================
// UNIT-07 Pet Companion Daemon
// ============================================================================

export type PetMood = 'IDLE' | 'HAPPY' | 'GROOVE' | 'SLEEP' | 'FOCUSED';

export interface PetState {
  name: string;
  level: number;
  xp: number;
  xpMax: number;
  energy: number;
  mood: PetMood;
  sleeping: boolean;
  feedCount: number;
  lastAction: string;
}

export interface LizOsPetDaemon {
  getState(): PetState;
  feed(): PetState;
  ping(): PetState;
  toggleSleep(): PetState;
  addXp(amount: number, reason?: string): PetState;
  subscribe(fn: (state: PetState) => void): () => void;
  destroy(): void;
}

// ============================================================================
// Host & App Controller APIs
// ============================================================================

export interface LizOsHostApi {
  readonly payload: HandheldPayload | null;
  readonly signal: AbortSignal;
  readonly vfs: LizOsVfs;
  readonly proc: LizOsProcTable;
  readonly bus: LizOsBus;
  readonly stats: LizOsStatsDaemon;
  readonly pet: LizOsPetDaemon;
  getActiveApp(): LizOsAppId;
  openApp(app: LizOsAppId, opts?: { pushHistory?: boolean; subLaunch?: string }): void;
  goBack(): void;
  navigate(url: string): void;
  scrollToSlide(index: number): void;
  openBootDeck(): void;
  playWakeSequence(force?: boolean): void;
  setModeLabel(label: string): void;
  showOsd(text: string | null): void;
  setScanlinesEnabled(enabled: boolean): void;
  getScanlinesEnabled(): boolean;
  getTapeState(): TapePlayerState;
  getTapeMeterLevels(): [number, number, number];
  toggleTape(): void;
  prevTape(): void;
  nextTape(): void;
  focusChassis(): void;
  getHomeSummary(): Record<LizOsLaunchableAppId, string>;
}

export interface LizOsAppController {
  readonly id: LizOsAppId;
  mount(container: HTMLElement, host: LizOsHostApi): void;
  onActivate?(subLaunch?: string): void;
  onDeactivate?(): void;
  onDpad?(dir: LizOsDir): boolean;
  onDpadHold?(dir: 'left' | 'right', held: boolean): void;
  onConfirm?(): boolean;
  onBack?(): boolean;
  onKeyDown?(e: KeyboardEvent): boolean;
  onKeyUp?(e: KeyboardEvent): void;
  getOsd?(action: string): string | null;
  getBadgeText?(): string;
  destroy?(): void;
}
