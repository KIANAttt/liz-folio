import type {
  LizOsAppId,
  LizOsPetDaemon,
  LizOsProcEntry,
  LizOsProcTable,
  LizOsStatsDaemon,
  PetState,
  StatsState,
} from '@/lib/lizos/types';
import type { TapePlayerState } from '@/lib/tape-player';

export interface LizOsProcDeps {
  getTapeState: () => TapePlayerState;
  stats: LizOsStatsDaemon;
  pet: LizOsPetDaemon;
  initialApp?: LizOsAppId;
  subscribeTape?: (cb: () => void) => () => void;
}

type KillHandler = () => boolean | void;
type ProcListener = (procs: LizOsProcEntry[]) => void;

export function createLizOsProcTable(deps: LizOsProcDeps): LizOsProcTable & {
  notify(): void;
  destroy(): void;
} {
  let foregroundApp: LizOsAppId = deps.initialApp ?? 'home';
  const killHandlers = new Map<string, KillHandler>();
  const subscribers = new Set<ProcListener>();
  let statsSnap: StatsState = deps.stats.getState();
  let petSnap: PetState = deps.pet.getState();

  const buildList = (): LizOsProcEntry[] => {
    const tape = deps.getTapeState();
    const statsState = statsSnap.syncing || statsSnap.source === 'github' ? 'RUNNING' : 'IDLE';
    const statsDetail = statsSnap.syncing
      ? 'SYNCING GH'
      : statsSnap.source === 'github' && statsSnap.handle
        ? `@${statsSnap.handle} ${statsSnap.publicRepos}R`
        : `LOCAL ${statsSnap.events}E`;

    return [
      {
        pid: 1,
        name: 'init',
        kind: 'daemon',
        state: 'RUNNING',
        detail: 'Liz Folio v3.0',
        killable: false,
      },
      {
        pid: 2,
        name: 'tape-audio',
        kind: 'daemon',
        state: tape.playing ? 'RUNNING' : 'IDLE',
        detail: `${tape.track.code} ${tape.playing ? 'PLAY' : 'IDLE'}`,
        killable: true,
      },
      {
        pid: 3,
        name: 'stats-daemon',
        kind: 'daemon',
        state: statsState,
        detail: statsDetail,
        killable: true,
      },
      {
        pid: 4,
        name: 'pet-daemon',
        kind: 'daemon',
        state: 'RUNNING',
        detail: `L${petSnap.level} ${petSnap.mood}`,
        killable: true,
      },
      {
        pid: 5,
        name: `fg-${foregroundApp}`,
        kind: 'app',
        state: 'RUNNING',
        detail: foregroundApp.toUpperCase(),
        killable: false,
      },
    ];
  };

  const notify = () => {
    const snap = buildList();
    subscribers.forEach((fn) => {
      try {
        fn(snap);
      } catch {}
    });
  };

  const unsubStats = deps.stats.subscribe((s) => {
    statsSnap = s;
    notify();
  });

  const unsubPet = deps.pet.subscribe((p) => {
    petSnap = p;
    notify();
  });

  const unsubTape = deps.subscribeTape ? deps.subscribeTape(() => notify()) : null;

  const normalizeKey = (idOrName: number | string): string =>
    String(idOrName).trim().toLowerCase();

  const resolvePid = (idOrName: number | string): number | null => {
    const key = normalizeKey(idOrName);
    if (!key) return null;
    if (/^\d+$/.test(key)) {
      const n = Number(key);
      return n >= 1 && n <= 5 ? n : null;
    }
    if (key === 'init') return 1;
    if (key === 'tape-audio' || key === 'tape') return 2;
    if (key === 'stats-daemon' || key === 'stats' || key === 'gh') return 3;
    if (key === 'pet-daemon' || key === 'pet' || key === 'unit-07') return 4;
    if (key === `fg-${foregroundApp}` || key === 'fg') return 5;
    return null;
  };

  const registerKillHandler = (idOrName: number | string, fn: KillHandler): () => void => {
    const pid = resolvePid(idOrName);
    const key = pid !== null ? `pid:${pid}` : `name:${normalizeKey(idOrName)}`;
    killHandlers.set(key, fn);
    return () => {
      if (killHandlers.get(key) === fn) {
        killHandlers.delete(key);
      }
    };
  };

  const kill = (pidOrName: number | string): { ok: boolean; msg: string } => {
    const pid = resolvePid(pidOrName);
    const list = buildList();
    const target = pid !== null ? list.find((p) => p.pid === pid) : undefined;

    if (!target) {
      return { ok: false, msg: `ESRCH: no process matching '${String(pidOrName)}'` };
    }
    if (!target.killable) {
      return { ok: false, msg: `EPERM: PID ${target.pid} (${target.name}) protected` };
    }

    const handler =
      killHandlers.get(`pid:${target.pid}`) ??
      killHandlers.get(`name:${target.name.toLowerCase()}`);

    if (!handler) {
      return { ok: false, msg: `ENOSYS: no handler for PID ${target.pid} (${target.name})` };
    }

    const res = handler();
    if (res === false) {
      return { ok: false, msg: `SIGKILL aborted for ${target.name}` };
    }
    notify();
    return { ok: true, msg: `KILLED PID ${target.pid} (${target.name})` };
  };

  return {
    list: buildList,

    setForeground(app: LizOsAppId) {
      if (foregroundApp === app) return;
      foregroundApp = app;
      notify();
    },

    registerKillHandler,
    kill,

    subscribe(fn: ProcListener): () => void {
      subscribers.add(fn);
      fn(buildList());
      return () => {
        subscribers.delete(fn);
      };
    },

    notify,

    destroy() {
      unsubStats();
      unsubPet();
      unsubTape?.();
      killHandlers.clear();
      subscribers.clear();
    },
  };
}
