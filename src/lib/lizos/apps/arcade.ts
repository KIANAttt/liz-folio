import type { LizOsAppController, LizOsDir, LizOsHostApi } from '@/lib/lizos/types';
import { playSound } from '@/lib/sound';
import { emitAmbientPulse } from '@/lib/ambient-canvas';
import type { TetrisGame } from '@/lib/lizos/games/tetris';
import type { MarioGame } from '@/lib/lizos/games/mario';
import {
  ARCADE_SCORES_VFS_PATH, MARIO_STORAGE_KEY, TETRIS_STORAGE_KEY, readArcadeScores,
} from '@/lib/lizos/games/scores';

type ArcadePhase = 'menu' | 'playing' | 'over';
type GameIndex = 0 | 1; // 0 = TETRIS, 1 = MARIO·07

const ARCADE_STYLE_ID = 'lizos-arcade-css';

function ensureArcadeStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(ARCADE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = ARCADE_STYLE_ID;
  style.textContent = `
    .lizos-arcade-root {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-height: 0;
      overflow: hidden;
      position: relative;
      background: #07080A;
      color: #F3F5F8;
    }
    .lizos-arcade-menu {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      flex: 1;
      min-height: 0;
      gap: 6px;
    }
    .lizos-arcade-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-bottom: 4px;
      border-bottom: 1px solid #1E222B;
      font-size: 8px;
      line-height: 1;
      letter-spacing: 0.12em;
      color: #6D7684;
      flex-shrink: 0;
    }
    .lizos-arcade-cart-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      flex: 1;
      min-height: 0;
    }
    .lizos-arcade-cart {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      min-width: 0;
      min-height: 0;
      padding: 7px 8px 6px;
      border-radius: 4px;
      border: 1px solid #1E222B;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.025) 0%, rgba(7, 8, 10, 0.96) 100%);
      text-align: left;
      cursor: pointer;
      position: relative;
      transition: border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease;
    }
    .lizos-arcade-cart:hover {
      border-color: #384152;
      background: linear-gradient(180deg, rgba(255, 255, 255, 0.04) 0%, rgba(10, 12, 16, 0.98) 100%);
    }
    .lizos-arcade-cart[data-active="true"] {
      border-color: rgba(224, 83, 32, 0.78);
      background: linear-gradient(180deg, rgba(224, 83, 32, 0.12) 0%, rgba(7, 8, 10, 0.98) 72%);
      box-shadow: inset 0 2px 0 #E05320, 0 0 14px -6px rgba(224, 83, 32, 0.45);
    }
    .lizos-arcade-cart:focus-visible {
      outline: 1px solid #E05320;
      outline-offset: -1px;
    }
    .lizos-arcade-cart-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      width: 100%;
    }
    .lizos-arcade-cart-num {
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.12em;
      color: #6D7684;
    }
    .lizos-arcade-cart[data-active="true"] .lizos-arcade-cart-num {
      color: #E05320;
    }
    .lizos-arcade-cart-ribs {
      display: flex;
      flex-direction: column;
      gap: 1.5px;
      flex: 1;
      max-width: 44px;
      opacity: 0.45;
    }
    .lizos-arcade-cart-ribs span {
      display: block;
      height: 1px;
      width: 100%;
      background: #464E5C;
    }
    .lizos-arcade-cart[data-active="true"] .lizos-arcade-cart-ribs span {
      background: rgba(224, 83, 32, 0.55);
    }
    .lizos-arcade-cart-led {
      width: 5px;
      height: 5px;
      border-radius: 999px;
      background: #252A34;
      flex-shrink: 0;
    }
    .lizos-arcade-cart[data-active="true"] .lizos-arcade-cart-led {
      background: #E05320;
      box-shadow: 0 0 6px #E05320;
    }
    .lizos-arcade-art {
      display: flex;
      align-items: center;
      justify-content: center;
      flex: 1;
      min-height: 0;
      margin: 5px 0;
      border: 1px solid #191D26;
      border-radius: 3px;
      background: #050608;
      position: relative;
      overflow: hidden;
    }
    .lizos-arcade-cart[data-active="true"] .lizos-arcade-art {
      border-color: rgba(224, 83, 32, 0.34);
    }
    .lizos-arcade-cart-meta {
      display: flex;
      flex-direction: column;
      gap: 1px;
      width: 100%;
    }
    .lizos-arcade-cart-title {
      font-size: 13.5px;
      font-weight: 700;
      line-height: 1.05;
      letter-spacing: 0.08em;
      color: #D2DAE4;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lizos-arcade-cart[data-active="true"] .lizos-arcade-cart-title {
      color: #FFFFFF;
    }
    .lizos-arcade-cart-sub {
      font-size: 7.5px;
      letter-spacing: 0.09em;
      color: #6D7684;
      white-space: nowrap;
    }
    .lizos-arcade-cart-hi-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 4px;
      width: 100%;
      margin-top: 4px;
      padding-top: 4px;
      border-top: 1px solid #181C24;
    }
    .lizos-arcade-cart-hi-lbl {
      font-size: 7.5px;
      font-weight: 600;
      letter-spacing: 0.12em;
      color: #6D7684;
    }
    .lizos-arcade-cart[data-active="true"] .lizos-arcade-cart-hi-lbl {
      color: #E05320;
    }
    .lizos-arcade-cart-hi-val {
      font-size: 12px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: 0.06em;
      color: #F3F5F8;
    }
    .lizos-arcade-hi-zeros {
      color: #464E5C;
    }
    .lizos-arcade-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-top: 3px;
      border-top: 1px solid #1E222B;
      font-size: 7.5px;
      line-height: 1;
      letter-spacing: 0.09em;
      color: #5E6878;
      flex-shrink: 0;
    }
  `;
  document.head.appendChild(style);
}

function getTetrisCartridgeSvg(): string {
  return `<svg width="68" height="46" viewBox="0 0 68 46" fill="none" aria-hidden="true">
    <rect x="1" y="1" width="66" height="44" rx="2" fill="#07080A"/>
    <path d="M12 1v44M23 1v44M34 1v44M45 1v44M56 1v44M1 12h66M1 23h66M1 34h66" stroke="#181D27" stroke-width="0.8"/>
    <rect x="24" y="4" width="9" height="9" rx="1.2" fill="#E05320"/>
    <rect x="35" y="4" width="9" height="9" rx="1.2" fill="#E05320"/>
    <rect x="46" y="4" width="9" height="9" rx="1.2" fill="#E05320"/>
    <rect x="35" y="15" width="9" height="9" rx="1.2" fill="#E05320"/>
    <rect x="24" y="4" width="8" height="1" fill="#FFFFFF" opacity="0.4"/>
    <rect x="35" y="4" width="8" height="1" fill="#FFFFFF" opacity="0.4"/>
    <rect x="46" y="4" width="8" height="1" fill="#FFFFFF" opacity="0.4"/>
    <rect x="13" y="35" width="9" height="9" rx="1.2" fill="#FFFFFF"/>
    <rect x="24" y="35" width="9" height="9" rx="1.2" fill="#8E99A8"/>
    <rect x="35" y="35" width="9" height="9" rx="1.2" fill="#FFFFFF"/>
    <rect x="46" y="35" width="9" height="9" rx="1.2" fill="#C8D1DC"/>
    <rect x="13" y="24" width="9" height="9" rx="1.2" fill="#8E99A8"/>
    <rect x="46" y="24" width="9" height="9" rx="1.2" fill="#8E99A8"/>
  </svg>`;
}

function getMarioCartridgeSvg(): string {
  return `<svg width="68" height="46" viewBox="0 0 68 46" fill="none" aria-hidden="true">
    <rect x="1" y="1" width="66" height="44" rx="2" fill="#07080A"/>
    <circle cx="10" cy="10" r="1" fill="#525B69"/>
    <circle cx="57" cy="13" r="1" fill="#525B69"/>
    <circle cx="52" cy="8" r="1" fill="#E05320" opacity="0.7"/>
    <rect x="23" y="9" width="22" height="22" rx="1.5" fill="#1C110A" stroke="#E05320" stroke-width="1.6"/>
    <rect x="25.5" y="11.5" width="1.6" height="1.6" fill="#E05320"/>
    <rect x="40.9" y="11.5" width="1.6" height="1.6" fill="#E05320"/>
    <rect x="25.5" y="26.9" width="1.6" height="1.6" fill="#E05320"/>
    <rect x="40.9" y="26.9" width="1.6" height="1.6" fill="#E05320"/>
    <path d="M30.5 16.5h7v3.2h-3.2v2.4h-1.8v-3.8h3.2v-0.4h-5.2v-1.4z" fill="#FFFFFF"/>
    <rect x="32.7" y="24.2" width="2.4" height="2.4" fill="#E05320"/>
    <rect x="7" y="38" width="54" height="2" fill="#F3F5F8"/>
    <rect x="7" y="40" width="54" height="5" fill="#141820"/>
    <rect x="13" y="31" width="6" height="7" fill="#183529" stroke="#5CA485" stroke-width="1"/>
    <rect x="12" y="29" width="8" height="3" fill="#254E3D" stroke="#5CA485" stroke-width="1"/>
    <circle cx="53" cy="20" r="3" fill="#E05320"/>
    <rect x="52.4" y="18.2" width="1.2" height="3.6" fill="#FFFFFF"/>
  </svg>`;
}

function formatDimmedHiHtml(score: number): string {
  const safe = Math.max(0, Math.floor(score));
  const padded = String(safe).padStart(5, '0');
  const rawLen = String(safe).length;
  const zeroCount = safe === 0 ? 4 : Math.max(0, padded.length - rawLen);
  if (zeroCount <= 0) return padded;
  return `<span class="lizos-arcade-hi-zeros">${padded.slice(0, zeroCount)}</span>${padded.slice(zeroCount)}`;
}

function safeWriteLocalScore(key: string, val: number): void {
  if (typeof window === 'undefined') return;
  try {
    const safe = Math.max(0, Math.floor(Number.isFinite(val) ? val : 0));
    window.localStorage.setItem(key, String(safe));
  } catch {}
}

export function createArcadeApp(): LizOsAppController {
  let rootEl: HTMLElement | null = null;
  let hostApi: LizOsHostApi | null = null;
  let active = false;
  let phase: ArcadePhase = 'menu';
  let pickIdx: GameIndex = 0;
  let sessionXpEarned = 0;
  let writingVfs = false;
  const games: Array<TetrisGame | MarioGame | undefined> = [];
  const highScores = [0, 0];
  let pendingGame: symbol | null = null;

  function highScore(index: GameIndex): number {
    return Math.max(highScores[index], games[index]?.getHighScore() ?? 0);
  }

  // DOM refs
  let menuViewEl: HTMLElement | null = null;
  let stageViewEl: HTMLElement | null = null;
  let canvasEl: HTMLCanvasElement | null = null;
  let overlayEl: HTMLElement | null = null;
  let overTitleEl: HTMLElement | null = null;
  let overSubEl: HTMLElement | null = null;
  let overBadgeEl: HTMLElement | null = null;
  let overXpEl: HTMLElement | null = null;
  let retryBtnEl: HTMLButtonElement | null = null;
  let menuBtnEl: HTMLButtonElement | null = null;
  let cardBtns: HTMLButtonElement[] = [];
  let tetrisHiEl: HTMLElement | null = null;
  let marioHiEl: HTMLElement | null = null;
  let menuHeaderHiEl: HTMLElement | null = null;

  let rafId: number | null = null;
  let lastTs = 0;
  let cleanupFns: Array<() => void> = [];

  function syncHighScoreDom(): void {
    const tHi = highScore(0);
    const mHi = highScore(1);
    if (tetrisHiEl) tetrisHiEl.innerHTML = formatDimmedHiHtml(tHi);
    if (marioHiEl) marioHiEl.innerHTML = formatDimmedHiHtml(mHi);
    if (menuHeaderHiEl) {
      const activeHi = pickIdx === 0 ? tHi : mHi;
      menuHeaderHiEl.textContent = `HI ${String(activeHi).padStart(5, '0')}`;
    }
  }

  function persistScoresToStorageAndVfs(): void {
    const tHi = highScore(0);
    const mHi = highScore(1);
    safeWriteLocalScore(TETRIS_STORAGE_KEY, tHi);
    safeWriteLocalScore(MARIO_STORAGE_KEY, mHi);
    if (!hostApi) return;

    const payload = JSON.stringify({ tetris: tHi, mario: mHi }, null, 2);
    writingVfs = true;
    try {
      hostApi.vfs.write(ARCADE_SCORES_VFS_PATH, payload);
    } finally {
      writingVfs = false;
    }
  }

  function hydrateScoresFromStorageAndVfs(): void {
    if (!hostApi) return;
    const { hiTetris, hiMario } = readArcadeScores(hostApi.vfs);
    highScores[0] = Math.max(highScore(0), hiTetris);
    highScores[1] = Math.max(highScore(1), hiMario);
    games[0]?.setHighScore(highScores[0]);
    games[1]?.setHighScore(highScores[1]);
    syncHighScoreDom();
  }

  function emitArcadeState(): void {
    if (!hostApi) return;
    const game: 'tetris' | 'mario' = pickIdx === 0 ? 'tetris' : 'mario';
    const score = games[pickIdx]?.getScore() ?? 0;
    hostApi.bus.emit('arcade:state', {
      phase,
      game,
      score,
      hiTetris: highScore(0),
      hiMario: highScore(1),
    });
  }

  function emitArcadeScore(game: 'tetris' | 'mario', points: number): void {
    if (!hostApi || points <= 0) return;
    sessionXpEarned += Math.max(5, Math.floor(points / 10));
    hostApi.bus.emit('arcade:score', { game, points });
  }

  function onHighScore(): void {
    persistScoresToStorageAndVfs();
    syncHighScoreDom();
    emitArcadeState();
  }

  async function loadGame(index: GameIndex) {
    if (index === 0) {
      const { TetrisGame } = await import('@/lib/lizos/games/tetris');
      return new TetrisGame({
        onGameOver: (score, hi, isNewHi) => finishGame('GAME OVER', score, hi, isNewHi),
        onScoreChange: emitArcadeState,
        onLinesCleared: (points) => {
          emitArcadeScore('tetris', points);
          persistScoresToStorageAndVfs();
        },
        onHighScore,
      });
    }
    const { MarioGame } = await import('@/lib/lizos/games/mario');
    return new MarioGame({
      onFinish: finishGame,
      onHudChange: emitArcadeState,
      onAwardPoints: (points) => {
        emitArcadeScore('mario', points);
        persistScoresToStorageAndVfs();
      },
      onHighScore,
    });
  }

  function stopLoop(): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = 0;
  }

  function clearGameHolds(): void {
    games[pickIdx]?.clearHolds();
  }

  function renderCurrentFrame(): void {
    if (!canvasEl) return;
    const rect = canvasEl.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w <= 0 || h <= 0) return;

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvasEl.width !== targetW || canvasEl.height !== targetH) {
      canvasEl.width = targetW;
      canvasEl.height = targetH;
    }

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    games[pickIdx]?.render(ctx, w, h);
    ctx.restore();
  }

  function stepFrame(now: number): void {
    if (!active || phase !== 'playing' || document.hidden) {
      stopLoop();
      return;
    }
    const dt = lastTs > 0 ? Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000)) : 1 / 60;
    lastTs = now;

    games[pickIdx]?.step(dt);

    renderCurrentFrame();

    if (active && phase === 'playing' && !document.hidden) {
      rafId = window.requestAnimationFrame(stepFrame);
    } else {
      stopLoop();
    }
  }

  function startLoop(): void {
    if (rafId !== null || !active || phase !== 'playing' || document.hidden) return;
    lastTs = 0;
    rafId = window.requestAnimationFrame(stepFrame);
  }

  function syncChrome(): void {
    syncHighScoreDom();

    cardBtns.forEach((btn, idx) => {
      const isActive = idx === pickIdx;
      btn.dataset.active = String(isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    const isMenu = phase === 'menu';
    if (menuViewEl) menuViewEl.style.display = isMenu ? 'flex' : 'none';
    if (stageViewEl) stageViewEl.style.display = isMenu ? 'none' : 'flex';
    if (overlayEl) overlayEl.classList.toggle('hidden', phase !== 'over');

    if (!active || !hostApi) {
      emitArcadeState();
      return;
    }

    if (phase === 'menu') {
      hostApi.setModeLabel('ARCADE');
    } else if (phase === 'playing') {
      hostApi.setModeLabel(pickIdx === 0 ? 'TETRIS' : 'MARIO·07');
    } else {
      hostApi.setModeLabel(pickIdx === 0 ? 'TETRIS' : 'MARIO·07');
    }

    emitArcadeState();
  }

  function finishGame(
    outcome: 'GAME OVER' | 'STAGE CLEAR!',
    score: number,
    hi: number,
    isNewHi: boolean
  ): void {
    stopLoop();
    clearGameHolds();
    phase = 'over';
    persistScoresToStorageAndVfs();
    renderCurrentFrame();

    if (overTitleEl) {
      overTitleEl.textContent = outcome;
      overTitleEl.style.color = outcome === 'STAGE CLEAR!' ? '#FFFFFF' : '#E05320';
    }
    if (overSubEl) {
      overSubEl.textContent = `SCORE ${String(score).padStart(5, '0')} · HI ${String(hi).padStart(5, '0')}`;
    }
    if (overBadgeEl) {
      overBadgeEl.style.display = isNewHi ? 'inline-flex' : 'none';
    }
    if (overXpEl) {
      overXpEl.style.display = sessionXpEarned > 0 ? 'inline-flex' : 'none';
      overXpEl.textContent = `UNIT-07 +${sessionXpEarned} XP`;
    }
    syncChrome();
  }

  function cancelPendingGame(): void {
    pendingGame = null;
    rootEl?.removeAttribute('aria-busy');
  }

  function startGame(index: GameIndex): void {
    cancelPendingGame();
    const game = games[index];
    if (!game) {
      const request = Symbol();
      pendingGame = request;
      rootEl?.setAttribute('aria-busy', 'true');
      void loadGame(index).then((loaded) => {
        if (!active || hostApi?.signal.aborted || pendingGame !== request) return;
        games[index] = loaded;
        startGame(index);
      }).catch((error) => {
        if (!active || pendingGame !== request) return;
        cancelPendingGame();
        console.error('LizOS cartridge load failed', error);
        hostApi?.bus.toast('ROM · LOAD FAILED', 'accent');
      });
      return;
    }
    stopLoop();
    clearGameHolds();
    hydrateScoresFromStorageAndVfs();
    pickIdx = index;
    phase = 'playing';
    sessionXpEarned = 0;

    game.start();

    syncChrome();
    playSound('latch');
    emitAmbientPulse(0.85, 'latch');
    window.requestAnimationFrame(() => {
      if (active && phase === 'playing') {
        renderCurrentFrame();
        startLoop();
      }
    });
  }

  function returnToMenu(): void {
    cancelPendingGame();
    stopLoop();
    clearGameHolds();
    phase = 'menu';
    syncChrome();
    playSound('tick');
  }

  function parseSubLaunch(subLaunch?: string): GameIndex | null {
    const raw = (subLaunch || '').trim().toLowerCase();
    if (raw === 'tetris' || raw === '0' || raw === '01') return 0;
    if (raw === 'mario' || raw === 'mario07' || raw === '1' || raw === '02') return 1;
    return null;
  }

  return {
    id: 'arcade',

    mount(container: HTMLElement, host: LizOsHostApi): void {
      ensureArcadeStyles();
      hostApi = host;
      container.innerHTML = '';

      const root = document.createElement('div');
      root.className = 'lizos-arcade-root';

      root.innerHTML = `
        <div class="lizos-arcade-menu" data-arcade-menu>
          <div class="lizos-arcade-header">
            <span>05 ARCADE // CARTRIDGES</span>
            <span data-arcade-menu-hi class="tabular-nums" style="color:#E05320;">HI 00000</span>
          </div>

          <div class="lizos-arcade-cart-grid" role="listbox" aria-label="Arcade Cartridges">
            <button type="button" class="lizos-arcade-cart" data-arcade-card="0" data-active="true" role="option" aria-selected="true">
              <div class="lizos-arcade-cart-top">
                <span class="lizos-arcade-cart-num">01</span>
                <span class="lizos-arcade-cart-ribs" aria-hidden="true"><span></span><span></span><span></span></span>
                <span class="lizos-arcade-cart-led" aria-hidden="true"></span>
              </div>
              <div class="lizos-arcade-art">
                ${getTetrisCartridgeSvg()}
              </div>
              <div class="lizos-arcade-cart-meta">
                <span class="lizos-arcade-cart-title">TETRIS</span>
                <span class="lizos-arcade-cart-sub">10×18 · SRS · GHOST</span>
              </div>
              <div class="lizos-arcade-cart-hi-row">
                <span class="lizos-arcade-cart-hi-lbl">HI</span>
                <span class="lizos-arcade-cart-hi-val tabular-nums" data-tetris-hi>00000</span>
              </div>
            </button>

            <button type="button" class="lizos-arcade-cart" data-arcade-card="1" data-active="false" role="option" aria-selected="false">
              <div class="lizos-arcade-cart-top">
                <span class="lizos-arcade-cart-num">02</span>
                <span class="lizos-arcade-cart-ribs" aria-hidden="true"><span></span><span></span><span></span></span>
                <span class="lizos-arcade-cart-led" aria-hidden="true"></span>
              </div>
              <div class="lizos-arcade-art">
                ${getMarioCartridgeSvg()}
              </div>
              <div class="lizos-arcade-cart-meta">
                <span class="lizos-arcade-cart-title">MARIO·07</span>
                <span class="lizos-arcade-cart-sub">WORLD 1-1 · FLAG</span>
              </div>
              <div class="lizos-arcade-cart-hi-row">
                <span class="lizos-arcade-cart-hi-lbl">HI</span>
                <span class="lizos-arcade-cart-hi-val tabular-nums" data-mario-hi>00000</span>
              </div>
            </button>
          </div>

          <div class="lizos-arcade-footer">
            <span>←→/↑↓ SELECT · 1-2 QUICK</span>
            <span><span style="color:#E05320;">●</span> ENT PLAY · BACK EXIT</span>
          </div>
        </div>

        <div class="lizos-canvas-stage" data-arcade-stage style="display:none;flex:1;min-height:0;position:relative;border:1px solid #1E222B;background:#07080A;">
          <canvas data-arcade-canvas aria-label="LIZ-OS Arcade Game Viewport"></canvas>
          <div class="lizos-game-overlay hidden" data-arcade-overlay
            style="background:rgba(7,8,10,0.88);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);border:1px solid #1E222B;">
            <span data-arcade-new-hi
              style="display:none;padding:1px 6px;border:1px solid #E05320;border-radius:2px;font-size:7.5px;font-weight:700;letter-spacing:0.12em;color:#E05320;">
              NEW RECORD
            </span>
            <div data-arcade-over-title style="font-size:13px;font-weight:700;letter-spacing:0.16em;color:#E05320;">
              GAME OVER
            </div>
            <div data-arcade-over-sub class="tabular-nums" style="font-size:9.5px;letter-spacing:0.08em;color:#F3F5F8;">
              SCORE 00000 · HI 00000
            </div>
            <span data-arcade-over-xp
              style="display:none;font-size:7.5px;letter-spacing:0.1em;color:#8E99A8;">
              UNIT-07 +0 XP
            </span>
            <div style="display:flex;align-items:center;gap:10px;padding-top:4px;font-size:8.5px;letter-spacing:0.1em;">
              <button type="button" data-arcade-retry
                style="padding:3px 9px;border:1px solid #E05320;border-radius:2px;background:rgba(224,83,32,0.16);color:#FFFFFF;cursor:pointer;">
                ● RETRY
              </button>
              <button type="button" data-arcade-exit
                style="padding:3px 9px;border:1px solid #2A303B;border-radius:2px;background:rgba(255,255,255,0.03);color:#8E99A8;cursor:pointer;">
                ↩ MENU
              </button>
            </div>
          </div>
        </div>
      `;

      container.appendChild(root);
      rootEl = root;

      menuViewEl = root.querySelector<HTMLElement>('[data-arcade-menu]');
      stageViewEl = root.querySelector<HTMLElement>('[data-arcade-stage]');
      canvasEl = root.querySelector<HTMLCanvasElement>('[data-arcade-canvas]');
      overlayEl = root.querySelector<HTMLElement>('[data-arcade-overlay]');
      overTitleEl = root.querySelector<HTMLElement>('[data-arcade-over-title]');
      overSubEl = root.querySelector<HTMLElement>('[data-arcade-over-sub]');
      overBadgeEl = root.querySelector<HTMLElement>('[data-arcade-new-hi]');
      overXpEl = root.querySelector<HTMLElement>('[data-arcade-over-xp]');
      retryBtnEl = root.querySelector<HTMLButtonElement>('[data-arcade-retry]');
      menuBtnEl = root.querySelector<HTMLButtonElement>('[data-arcade-exit]');
      cardBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-arcade-card]')];
      tetrisHiEl = root.querySelector<HTMLElement>('[data-tetris-hi]');
      marioHiEl = root.querySelector<HTMLElement>('[data-mario-hi]');
      menuHeaderHiEl = root.querySelector<HTMLElement>('[data-arcade-menu-hi]');

      const onVisibility = () => {
        if (document.hidden) {
          stopLoop();
          clearGameHolds();
        } else if (active && phase === 'playing') {
          startLoop();
        }
      };
      document.addEventListener('visibilitychange', onVisibility, { signal: host.signal });
      cleanupFns.push(() => document.removeEventListener('visibilitychange', onVisibility));

      const unsubVfs = host.vfs.subscribe((path) => {
        if (path === ARCADE_SCORES_VFS_PATH && !writingVfs) {
          hydrateScoresFromStorageAndVfs();
        }
      });
      cleanupFns.push(unsubVfs);

      const unsubArcadeCmd = host.bus.on('arcade:cmd', ({ action }) => {
        if (host.getActiveApp() !== 'arcade') {
          if (action === 'launch-tetris') {
            host.openApp('arcade', { pushHistory: true, subLaunch: 'tetris' });
            return;
          }
          if (action === 'launch-mario') {
            host.openApp('arcade', { pushHistory: true, subLaunch: 'mario' });
            return;
          }
          if (action === 'restart') {
            host.openApp('arcade', {
              pushHistory: true,
              subLaunch: pickIdx === 0 ? 'tetris' : 'mario',
            });
            return;
          }
          if (action === 'menu') {
            host.openApp('arcade', { pushHistory: true });
            return;
          }
        }

        if (action === 'launch-tetris') {
          startGame(0);
        } else if (action === 'launch-mario') {
          startGame(1);
        } else if (action === 'restart') {
          startGame(pickIdx);
        } else if (action === 'menu') {
          returnToMenu();
        }
      });
      cleanupFns.push(unsubArcadeCmd);

      cardBtns.forEach((btn) => {
        const handler = () => {
          const idx: GameIndex = btn.dataset.arcadeCard === '1' ? 1 : 0;
          startGame(idx);
          host.focusChassis();
        };
        btn.addEventListener('click', handler, { signal: host.signal });
      });

      retryBtnEl?.addEventListener(
        'click',
        () => {
          startGame(pickIdx);
          host.focusChassis();
        },
        { signal: host.signal }
      );

      menuBtnEl?.addEventListener(
        'click',
        () => {
          returnToMenu();
          host.focusChassis();
        },
        { signal: host.signal }
      );

      hydrateScoresFromStorageAndVfs();
      syncChrome();
    },

    onActivate(subLaunch?: string): void {
      cancelPendingGame();
      active = true;
      clearGameHolds();
      hydrateScoresFromStorageAndVfs();
      const target = parseSubLaunch(subLaunch);
      if (target !== null) {
        startGame(target);
      } else {
        phase = 'menu';
        stopLoop();
        syncChrome();
      }
    },

    onDeactivate(): void {
      active = false;
      cancelPendingGame();
      stopLoop();
      clearGameHolds();
    },

    onDpad(dir: LizOsDir): boolean {
      cancelPendingGame();
      if (phase === 'menu') {
        if (dir === 'up' || dir === 'down') {
          pickIdx = pickIdx === 0 ? 1 : 0;
          syncChrome();
          playSound('tick');
          emitAmbientPulse(0.45, 'tick');
          return true;
        }
        if (dir === 'right') {
          if (pickIdx === 0) {
            pickIdx = 1;
            syncChrome();
            playSound('tick');
            emitAmbientPulse(0.45, 'tick');
          } else {
            startGame(pickIdx);
          }
          return true;
        }
        if (dir === 'left') {
          if (pickIdx === 1) {
            pickIdx = 0;
            syncChrome();
            playSound('tick');
            emitAmbientPulse(0.45, 'tick');
            return true;
          }
          return false;
        }
        return false;
      }

      if (phase === 'playing') {
        return games[pickIdx]?.onDpad(dir) ?? false;
      }

      if (phase === 'over') {
        return true;
      }

      return false;
    },

    onDpadHold(dir: 'left' | 'right', held: boolean): void {
      if (phase !== 'playing') {
        if (!held) clearGameHolds();
        return;
      }
      games[pickIdx]?.onDpadHold(dir, held);
    },

    onConfirm(): boolean {
      if (phase === 'menu') {
        startGame(pickIdx);
        return true;
      }
      if (phase === 'over') {
        startGame(pickIdx);
        return true;
      }
      if (phase === 'playing') {
        return games[pickIdx]?.onConfirm() ?? false;
      }
      return false;
    },

    onBack(): boolean {
      if (pendingGame) {
        cancelPendingGame();
        return true;
      }
      if (phase === 'playing' || phase === 'over') {
        returnToMenu();
        return true;
      }
      // In Arcade menu: return false so OS pops back to MAIN
      return false;
    },

    onKeyDown(e: KeyboardEvent): boolean {
      if (phase === 'menu') {
        if (e.key === '1') {
          e.preventDefault();
          startGame(0);
          return true;
        }
        if (e.key === '2') {
          e.preventDefault();
          startGame(1);
          return true;
        }
        if (e.key === ' ') {
          e.preventDefault();
          startGame(pickIdx);
          return true;
        }
        return false;
      }

      if (phase === 'over') {
        if (e.key === ' ' || e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          startGame(pickIdx);
          return true;
        }
        return false;
      }

      if (phase === 'playing') {
        return games[pickIdx]?.onKeyDown(e) ?? false;
      }

      return false;
    },

    onKeyUp(e: KeyboardEvent): void {
      if (phase !== 'playing') return;
      games[pickIdx]?.onKeyUp(e);
    },

    getOsd(action: string): string | null {
      if (phase === 'menu') {
        if (action === 'up' || action === 'down' || action === 'right') {
          return 'NAV ←→/↑↓ · 选择游戏卡带';
        }
        if (action === 'left') {
          return pickIdx === 1 ? 'NAV ← · 选择 01 TETRIS' : 'BACK · 返回 MAIN 主菜单';
        }
        if (action === 'exec') return 'ENT · 启动选中卡带';
        if (action === 'return') return 'BACK · 返回 MAIN 主菜单';
        return null;
      }

      if (phase === 'over') {
        if (action === 'exec') return 'ENT · 再来一局';
        if (action === 'return') return 'BACK · 返回卡带目录';
        return null;
      }

      if (pickIdx === 0) {
        if (action === 'left' || action === 'right') return 'D-PAD ←→ · 移动方块';
        if (action === 'up') return 'D-PAD ↑ · 旋转方块';
        if (action === 'down') return 'D-PAD ↓ · 加速下落';
        if (action === 'exec') return 'ENT · 硬降落底';
        if (action === 'return') return 'BACK · 返回卡带目录';
      } else {
        if (action === 'left' || action === 'right') return 'D-PAD ←→ · 奔跑 (支持长按)';
        if (action === 'up' || action === 'exec') return 'ENT / ↑ · 跳跃';
        if (action === 'return') return 'BACK · 返回卡带目录';
      }
      return null;
    },

    getBadgeText(): string {
      const best = Math.max(highScore(0), highScore(1));
      return best > 0 ? `HI ${best}` : '2 PLAY';
    },

    destroy(): void {
      active = false;
      cancelPendingGame();
      stopLoop();
      clearGameHolds();
      for (const fn of cleanupFns) fn();
      cleanupFns = [];
      if (rootEl && rootEl.parentNode) {
        rootEl.parentNode.removeChild(rootEl);
      }
      rootEl = null;
      hostApi = null;
    },
  };
}
