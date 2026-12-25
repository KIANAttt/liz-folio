import { prefersReducedMotion } from '@/lib/motion';
import { playSound } from '@/lib/sound';

export interface BootSequenceOptions {
  onReveal?: () => void;
  onComplete?: () => void;
}

export interface LizOsBootSequence {
  play(force?: boolean): void;
  skip(): void;
  isPlaying(): boolean;
  destroy(): void;
}

const BOOT_STYLE_ID = 'lizos-boot-css';
const BOOT_SESSION_KEY = 'lizos-boot-played';

function ensureBootStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(BOOT_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = BOOT_STYLE_ID;
  style.textContent = `
    .lizos-boot-overlay {
      position: absolute;
      inset: 0;
      z-index: 40;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 16px 14px;
      background: #07080A;
      color: #F5F7FA;
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      user-select: none;
      opacity: 1;
      transition: opacity 200ms cubic-bezier(0.22, 1, 0.36, 1), transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .lizos-boot-overlay[hidden] {
      display: none !important;
    }
    .lizos-boot-overlay[data-stage="exit"] {
      opacity: 0;
      transform: scale(1.02);
      pointer-events: none;
    }
    .lizos-boot-beam {
      position: absolute;
      left: 12%;
      right: 12%;
      top: 50%;
      height: 1px;
      background: linear-gradient(90deg, transparent 0%, #F5F7FA 25%, #E05320 50%, #F5F7FA 75%, transparent 100%);
      transform: translateY(-50%) scaleX(0);
      opacity: 0.9;
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;
    }
    .lizos-boot-overlay[data-stage="beam"] .lizos-boot-beam {
      transform: translateY(-50%) scaleX(1);
    }
    .lizos-boot-overlay[data-stage="mount"] .lizos-boot-beam,
    .lizos-boot-overlay[data-stage="exit"] .lizos-boot-beam {
      transform: translateY(-50%) scaleX(1);
      opacity: 0;
    }
    .lizos-boot-frame {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      width: 100%;
      max-width: 196px;
      padding: 14px 12px;
    }
    .lizos-boot-bracket {
      position: absolute;
      width: 8px;
      height: 8px;
      border-color: #8E99A8;
      border-style: solid;
      border-width: 0;
      opacity: 0;
      transform: scale(1.35);
      transition: opacity 200ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms ease;
    }
    .lizos-boot-bracket--tl { top: 0; left: 0; border-top-width: 1.5px; border-left-width: 1.5px; }
    .lizos-boot-bracket--tr { top: 0; right: 0; border-top-width: 1.5px; border-right-width: 1.5px; }
    .lizos-boot-bracket--bl { bottom: 0; left: 0; border-bottom-width: 1.5px; border-left-width: 1.5px; }
    .lizos-boot-bracket--br { bottom: 0; right: 0; border-bottom-width: 1.5px; border-right-width: 1.5px; }
    .lizos-boot-overlay[data-stage="beam"] .lizos-boot-bracket,
    .lizos-boot-overlay[data-stage="mount"] .lizos-boot-bracket,
    .lizos-boot-overlay[data-stage="exit"] .lizos-boot-bracket {
      opacity: 1;
      transform: scale(1);
    }
    .lizos-boot-overlay[data-stage="mount"] .lizos-boot-bracket {
      border-color: #E05320;
    }
    .lizos-boot-mark {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.16em;
      color: #FFFFFF;
      opacity: 0;
      transform: translateY(2px);
      transition: opacity 220ms ease 60ms, transform 220ms ease 60ms;
    }
    .lizos-boot-overlay[data-stage="beam"] .lizos-boot-mark,
    .lizos-boot-overlay[data-stage="mount"] .lizos-boot-mark,
    .lizos-boot-overlay[data-stage="exit"] .lizos-boot-mark {
      opacity: 1;
      transform: translateY(0);
    }
    .lizos-boot-dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #E05320;
      box-shadow: 0 0 8px #E05320;
      animation: lizos-boot-pulse 640ms ease-in-out infinite alternate;
    }
    .lizos-boot-logs {
      display: flex;
      flex-direction: column;
      gap: 3px;
      width: 100%;
      min-height: 36px;
      font-size: 8px;
      line-height: 1.25;
      letter-spacing: 0.05em;
      color: #8E99A8;
    }
    .lizos-boot-log {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      white-space: nowrap;
      opacity: 0;
      transform: translateY(2px);
      transition: opacity 140ms ease, transform 140ms ease;
    }
    .lizos-boot-log[data-visible="true"] {
      opacity: 1;
      transform: translateY(0);
    }
    .lizos-boot-status {
      color: #F5F7FA;
      font-weight: 700;
    }
    .lizos-boot-log[data-ready="true"] .lizos-boot-status {
      color: #E05320;
    }
    .lizos-boot-bar {
      width: 100%;
      height: 2px;
      border-radius: 999px;
      background: #14171D;
      overflow: hidden;
    }
    .lizos-boot-fill {
      display: block;
      width: 0%;
      height: 100%;
      background: #E05320;
      transition: width 380ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .lizos-boot-overlay[data-stage="mount"] .lizos-boot-fill,
    .lizos-boot-overlay[data-stage="exit"] .lizos-boot-fill {
      width: 100%;
    }
    @keyframes lizos-boot-pulse {
      from { opacity: 0.45; transform: scale(0.85); }
      to { opacity: 1; transform: scale(1.1); }
    }
    @media (prefers-reduced-motion: reduce) {
      .lizos-boot-overlay,
      .lizos-boot-beam,
      .lizos-boot-bracket,
      .lizos-boot-mark,
      .lizos-boot-log,
      .lizos-boot-fill {
        transition: none;
        animation: none;
      }
      .lizos-boot-dot {
        animation: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function hasPlayedInSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(BOOT_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markPlayedInSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(BOOT_SESSION_KEY, '1');
  } catch {}
}

export function createBootSequence(
  bootEl: HTMLElement | null | undefined,
  opts: BootSequenceOptions = {}
): LizOsBootSequence {
  let playing = false;
  let destroyed = false;
  let revealed = false;
  const timers = new Set<number>();
  const ac = new AbortController();

  const clearTimers = () => {
    if (typeof window === 'undefined') {
      timers.clear();
      return;
    }
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
  };

  const hideEl = () => {
    if (!bootEl) return;
    bootEl.hidden = true;
    bootEl.style.pointerEvents = 'none';
    bootEl.dataset.active = 'false';
    bootEl.setAttribute('aria-hidden', 'true');
  };

  const fireReveal = () => {
    if (revealed || destroyed) return;
    revealed = true;
    opts.onReveal?.();
  };

  const finishImmediate = () => {
    clearTimers();
    playing = false;
    hideEl();
    fireReveal();
    if (!destroyed) opts.onComplete?.();
  };

  if (bootEl) {
    ensureBootStyles();
    bootEl.classList.add('lizos-boot-overlay');
    bootEl.innerHTML = `
      <span class="lizos-boot-beam" aria-hidden="true"></span>
      <div class="lizos-boot-frame">
        <span class="lizos-boot-bracket lizos-boot-bracket--tl" aria-hidden="true"></span>
        <span class="lizos-boot-bracket lizos-boot-bracket--tr" aria-hidden="true"></span>
        <span class="lizos-boot-bracket lizos-boot-bracket--bl" aria-hidden="true"></span>
        <span class="lizos-boot-bracket lizos-boot-bracket--br" aria-hidden="true"></span>
        <div class="lizos-boot-mark">
          <span class="lizos-boot-dot" aria-hidden="true"></span>
          <span>Liz Folio</span>
        </div>
        <div class="lizos-boot-logs">
          <div class="lizos-boot-log" data-boot-line="0" data-visible="false">
            <span>MOUNT /archive</span>
            <span class="lizos-boot-status">[ OK ]</span>
          </div>
          <div class="lizos-boot-log" data-boot-line="1" data-visible="false">
            <span>SYNC  /sys/stats</span>
            <span class="lizos-boot-status">[ OK ]</span>
          </div>
          <div class="lizos-boot-log" data-boot-line="2" data-visible="false" data-ready="true">
            <span>WAKE  UNIT-07</span>
            <span class="lizos-boot-status">[ RDY ]</span>
          </div>
        </div>
        <div class="lizos-boot-bar" aria-hidden="true">
          <span class="lizos-boot-fill"></span>
        </div>
      </div>
    `;

    bootEl.addEventListener(
      'click',
      () => {
        if (playing) skip();
      },
      { signal: ac.signal }
    );
  }

  const scheduleAt = (delayMs: number, fn: () => void) => {
    if (typeof window === 'undefined') return;
    const id = window.setTimeout(() => {
      timers.delete(id);
      if (!destroyed && playing) fn();
    }, delayMs);
    timers.add(id);
  };

  const play = (force = false): void => {
    if (destroyed) return;
    clearTimers();
    revealed = false;

    if (!bootEl || prefersReducedMotion() || (!force && hasPlayedInSession())) {
      finishImmediate();
      return;
    }

    markPlayedInSession();
    playing = true;

    const lines = [...bootEl.querySelectorAll<HTMLElement>('[data-boot-line]')];
    lines.forEach((line) => {
      line.dataset.visible = 'false';
    });

    bootEl.hidden = false;
    bootEl.style.pointerEvents = 'auto';
    bootEl.dataset.active = 'true';
    bootEl.setAttribute('aria-hidden', 'false');
    delete bootEl.dataset.stage;
    void bootEl.offsetWidth;

    // Stage 1 (0–180ms): center horizontal beam + brackets + LIZ·OS mark
    bootEl.dataset.stage = 'beam';
    playSound('tick');

    // Stage 2 (180–560ms): 3 staggered mount lines + orange sweep bar
    scheduleAt(180, () => {
      bootEl.dataset.stage = 'mount';
      if (lines[0]) lines[0].dataset.visible = 'true';
      playSound('microTick');
    });
    scheduleAt(300, () => {
      if (lines[1]) lines[1].dataset.visible = 'true';
      playSound('microTick');
    });
    scheduleAt(420, () => {
      if (lines[2]) lines[2].dataset.visible = 'true';
      playSound('microTick');
    });

    // Stage 3 (580–780ms): shutter exit + reveal
    scheduleAt(580, () => {
      bootEl.dataset.stage = 'exit';
      playSound('latch');
      fireReveal();
    });

    scheduleAt(780, () => {
      finishImmediate();
    });
  };

  function skip(): void {
    if (destroyed || !playing) return;
    playSound('tick');
    finishImmediate();
  }

  return {
    play,
    skip,
    isPlaying() {
      return playing;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      playing = false;
      clearTimers();
      ac.abort();
      hideEl();
    },
  };
}
