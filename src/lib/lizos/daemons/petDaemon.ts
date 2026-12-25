import { DEFAULT_PET_STATE } from '@/lib/lizos/kernel/vfs';
import type {
  LizOsBus,
  LizOsPetDaemon,
  LizOsProcTable,
  LizOsVfs,
  PetMood,
  PetState,
} from '@/lib/lizos/types';

const PET_VFS_PATH = '/sys/pet.json';
const VALID_MOODS = new Set<PetMood>(['IDLE', 'HAPPY', 'GROOVE', 'SLEEP', 'FOCUSED']);
const ENERGY_TICK_MS = 20000;
const MOOD_REVERT_MS = 3000;

function xpForLevel(level: number): number {
  return 100 + Math.max(0, level - 1) * 50;
}

function clampEnergy(val: number): number {
  if (!Number.isFinite(val)) return 82;
  return Math.min(100, Math.max(0, Math.round(val)));
}

export function createPetDaemon(
  vfs: LizOsVfs,
  bus: LizOsBus,
  proc?: LizOsProcTable
): LizOsPetDaemon {
  let state: PetState = {
    name: DEFAULT_PET_STATE.name,
    level: DEFAULT_PET_STATE.level,
    xp: DEFAULT_PET_STATE.xp,
    xpMax: DEFAULT_PET_STATE.xpMax,
    energy: DEFAULT_PET_STATE.energy,
    mood: DEFAULT_PET_STATE.mood,
    sleeping: DEFAULT_PET_STATE.sleeping,
    feedCount: DEFAULT_PET_STATE.feedCount,
    lastAction: DEFAULT_PET_STATE.lastAction,
  };

  // Hydrate persisted pet state from /sys/pet.json
  const raw = vfs.read(PET_VFS_PATH);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<PetState>;
      const level =
        typeof parsed.level === 'number' && Number.isFinite(parsed.level) && parsed.level >= 1
          ? Math.floor(parsed.level)
          : 1;
      const xpMax =
        typeof parsed.xpMax === 'number' && Number.isFinite(parsed.xpMax) && parsed.xpMax >= 50
          ? Math.floor(parsed.xpMax)
          : xpForLevel(level);
      const xp =
        typeof parsed.xp === 'number' && Number.isFinite(parsed.xp) && parsed.xp >= 0
          ? Math.floor(parsed.xp) % xpMax
          : 0;
      const sleeping = Boolean(parsed.sleeping);
      const mood: PetMood = sleeping
        ? 'SLEEP'
        : parsed.mood && VALID_MOODS.has(parsed.mood)
          ? parsed.mood
          : 'IDLE';
      state = {
        name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'UNIT-07',
        level,
        xp,
        xpMax,
        energy: typeof parsed.energy === 'number' ? clampEnergy(parsed.energy) : 82,
        mood,
        sleeping,
        feedCount:
          typeof parsed.feedCount === 'number' && Number.isFinite(parsed.feedCount)
            ? Math.max(0, Math.floor(parsed.feedCount))
            : 0,
        lastAction:
          typeof parsed.lastAction === 'string' && parsed.lastAction.trim()
            ? parsed.lastAction.trim()
            : 'BOOT',
      };
    } catch {}
  }

  let destroyed = false;
  let moodRevertTimer: number | null = null;
  let energyTimer: number | null = null;
  const subscribers = new Set<(s: PetState) => void>();

  const clearMoodTimer = () => {
    if (moodRevertTimer !== null) {
      window.clearTimeout(moodRevertTimer);
      moodRevertTimer = null;
    }
  };

  const getState = (): PetState => ({ ...state });

  const persistAndEmit = () => {
    vfs.write(PET_VFS_PATH, JSON.stringify(state, null, 2));
    const snap = getState();
    bus.emit('pet:state', snap);
    subscribers.forEach((fn) => {
      try {
        fn(snap);
      } catch {}
    });
  };

  const scheduleMoodRevert = () => {
    if (typeof window === 'undefined' || destroyed) return;
    clearMoodTimer();
    moodRevertTimer = window.setTimeout(() => {
      moodRevertTimer = null;
      if (destroyed || state.sleeping) return;
      if (state.mood !== 'IDLE') {
        state.mood = 'IDLE';
        persistAndEmit();
      }
    }, MOOD_REVERT_MS);
  };

  const addXp = (amount: number, reason = 'XP'): PetState => {
    if (destroyed) return getState();
    const gain = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
    state.xp += gain;
    let leveledUp = false;
    while (state.xp >= state.xpMax) {
      state.xp -= state.xpMax;
      state.level += 1;
      state.xpMax = xpForLevel(state.level);
      leveledUp = true;
    }
    state.lastAction = reason;
    persistAndEmit();
    if (leveledUp) {
      bus.toast(`UNIT-07 LVL ${state.level}`, 'accent');
    }
    return getState();
  };

  const feed = (): PetState => {
    if (destroyed) return getState();
    state.sleeping = false;
    state.energy = clampEnergy(state.energy + 22);
    state.feedCount += 1;
    state.mood = 'HAPPY';
    scheduleMoodRevert();
    return addXp(15, 'FEED');
  };

  const ping = (): PetState => {
    if (destroyed) return getState();
    state.sleeping = false;
    state.mood = 'HAPPY';
    scheduleMoodRevert();
    return addXp(10, 'PING');
  };

  const toggleSleep = (): PetState => {
    if (destroyed) return getState();
    clearMoodTimer();
    state.sleeping = !state.sleeping;
    state.mood = state.sleeping ? 'SLEEP' : 'IDLE';
    state.lastAction = state.sleeping ? 'SLEEP' : 'WAKE';
    persistAndEmit();
    return getState();
  };

  const unsubTerm = bus.on('term:cmd', () => {
    if (destroyed) return;
    if (!state.sleeping) {
      state.mood = 'FOCUSED';
      scheduleMoodRevert();
    }
    addXp(5, 'TERM');
  });

  const unsubArcade = bus.on('arcade:score', (payload) => {
    if (destroyed) return;
    const pts =
      payload && typeof payload.points === 'number' && Number.isFinite(payload.points)
        ? payload.points
        : 0;
    const gain = Math.max(5, Math.floor(pts / 10));
    if (!state.sleeping) {
      state.mood = 'GROOVE';
      scheduleMoodRevert();
    }
    addXp(gain, 'ARCADE');
  });

  if (typeof window !== 'undefined') {
    energyTimer = window.setInterval(() => {
      if (destroyed) return;
      const prev = state.energy;
      if (state.sleeping) {
        state.energy = Math.min(100, state.energy + 2);
      } else {
        state.energy = Math.max(10, state.energy - 1);
      }
      if (state.energy !== prev) {
        persistAndEmit();
      }
    }, ENERGY_TICK_MS);
  }

  const unsubKill = proc
    ? proc.registerKillHandler(4, () => {
        if (!state.sleeping) {
          toggleSleep();
        }
        bus.toast('UNIT-07 SLEEP', 'info');
      })
    : null;

  return {
    getState,
    feed,
    ping,
    toggleSleep,
    addXp,
    subscribe(fn: (s: PetState) => void): () => void {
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
      clearMoodTimer();
      if (energyTimer !== null) {
        window.clearInterval(energyTimer);
        energyTimer = null;
      }
      unsubTerm();
      unsubArcade();
      unsubKill?.();
      subscribers.clear();
    },
  };
}
