import type { LizOsVfs } from '@/lib/lizos/types';

export const TETRIS_STORAGE_KEY = 'lizos-hi-tetris';
export const MARIO_STORAGE_KEY = 'lizos-hi-mario';
export const ARCADE_SCORES_VFS_PATH = '/arcade/scores.json';

export function readArcadeScores(vfs: LizOsVfs): { hiTetris: number; hiMario: number } {
  let hiTetris = 0;
  let hiMario = 0;
  const raw = vfs.read(ARCADE_SCORES_VFS_PATH);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { tetris?: unknown; mario?: unknown };
      if (typeof parsed.tetris === 'number' && Number.isFinite(parsed.tetris)) {
        hiTetris = Math.max(0, Math.floor(parsed.tetris));
      }
      if (typeof parsed.mario === 'number' && Number.isFinite(parsed.mario)) {
        hiMario = Math.max(0, Math.floor(parsed.mario));
      }
    } catch {}
  }
  if (typeof window !== 'undefined') {
    try {
      const tLocal = Number(window.localStorage.getItem(TETRIS_STORAGE_KEY) || 0);
      const mLocal = Number(window.localStorage.getItem(MARIO_STORAGE_KEY) || 0);
      if (Number.isFinite(tLocal) && tLocal > hiTetris) hiTetris = Math.floor(tLocal);
      if (Number.isFinite(mLocal) && mLocal > hiMario) hiMario = Math.floor(mLocal);
    } catch {}
  }
  return { hiTetris, hiMario };
}
