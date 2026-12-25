import {
  cycleFxMode,
  emitAmbientPulse,
  FX_MODES,
  getFxMode,
  setFxMode,
  type FxMode,
} from '@/lib/ambient-canvas';
import {
  getMasterVolume,
  playSound,
  stepMasterVolume,
  subscribeVolume,
  toggleSound,
} from '@/lib/sound';
import type { LizOsAppController, LizOsDir, LizOsHostApi } from '@/lib/lizos/types';

const SYS_STYLE_ID = 'lizos-sys-css';

function ensureSysStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(SYS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = SYS_STYLE_ID;
  style.textContent = `
    .lizos-sys {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 4px;
      height: 100%;
      min-height: 0;
      width: 100%;
      background: #07080a;
      color: #ffffff;
    }
    .lizos-sys-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 2px 0 5px;
      border-bottom: 1px solid #171a21;
      font-size: 8.5px;
      font-weight: 600;
      letter-spacing: 0.12em;
      color: #6d7684;
      flex-shrink: 0;
    }
    .lizos-sys-list {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 3px;
    }
    .lizos-sys-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      padding: 4.5px 4px 4.5px 10px;
      border: 0;
      background: transparent;
      box-shadow: inset 3px 0 0 transparent;
      color: #6d7684;
      font-size: 10.5px;
      font-weight: 500;
      letter-spacing: 0.06em;
      line-height: 1.25;
      text-align: left;
      cursor: pointer;
      transition: color 100ms ease, box-shadow 100ms ease;
    }
    .lizos-sys-row:hover {
      color: #c7d0dc;
    }
    .lizos-sys-row[data-active="true"] {
      color: #ffffff;
      font-weight: 700;
      box-shadow: inset 3px 0 0 #e05320;
    }
    .lizos-sys-row:focus-visible {
      outline: 1px solid #e05320;
      outline-offset: -1px;
    }
    .lizos-sys-label {
      display: inline-flex;
      align-items: baseline;
      gap: 7px;
      min-width: 0;
    }
    .lizos-sys-num {
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 8.5px;
      font-weight: 600;
      color: #525b69;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }
    .lizos-sys-row[data-active="true"] .lizos-sys-num {
      color: #e05320;
    }
    .lizos-sys-val {
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.06em;
      font-variant-numeric: tabular-nums;
      color: #8e99a8;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .lizos-sys-row[data-active="true"] .lizos-sys-val {
      color: #e05320;
    }
    .lizos-sys-diag {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 0 1px;
      border-top: 1px solid #171a21;
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 8px;
      letter-spacing: 0.07em;
      color: #525b69;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 0;
    }
    @media (prefers-reduced-motion: reduce) {
      .lizos-sys-row {
        transition: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function getFxLabel(mode: FxMode = getFxMode()): string {
  return FX_MODES.find((m) => m.id === mode)?.label ?? mode.toUpperCase();
}

export function createSysApp(): LizOsAppController {
  let host: LizOsHostApi | null = null;
  let rootEl: HTMLElement | null = null;
  let rowIdx = 0;

  let rowEls: HTMLButtonElement[] = [];
  let audioValEl: HTMLElement | null = null;
  let themeValEl: HTMLElement | null = null;
  let fxValEl: HTMLElement | null = null;
  let scanValEl: HTMLElement | null = null;
  let procsValEl: HTMLElement | null = null;
  let diagEl: HTMLElement | null = null;

  let unsubVol: (() => void) | null = null;
  let unsubProc: (() => void) | null = null;
  let unsubScanlines: (() => void) | null = null;
  let themeObs: MutationObserver | null = null;

  const ROW_COUNT = 6;

  const sync = () => {
    if (!host) return;
    const isDark = document.documentElement.classList.contains('dark');
    const volPct = Math.round(getMasterVolume() * 100);
    const volText = volPct > 0 ? `${volPct}%` : 'MUTE';
    const fxText = getFxLabel();
    const scanOn = host.getScanlinesEnabled();
    const activeDays = host.payload?.exposure.activeDays ?? 0;
    const playing = host.getTapeState().playing;
    const procs = host.proc.list();
    const runningCount = procs.filter((pr) => pr.state === 'RUNNING').length;

    if (audioValEl) audioValEl.textContent = volText;
    if (themeValEl) themeValEl.textContent = isDark ? '907X DARK' : 'TP-7 SILVER';
    if (fxValEl) fxValEl.textContent = fxText;
    if (scanValEl) scanValEl.textContent = scanOn ? 'ON' : 'OFF';
    if (procsValEl) procsValEl.textContent = `${runningCount} RUNNING · VIEW`;

    if (diagEl) {
      diagEl.textContent = `CPU:120HZ · AUD:${playing ? 'ACT' : volText} · PROC:${runningCount}/${procs.length} · ACT:${activeDays}D`;
    }

    rowEls.forEach((btn, idx) => {
      const isAct = idx === rowIdx;
      btn.dataset.active = String(isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });
  };

  const applySetting = (idx: number, dir: 1 | -1, isConfirmOrClick: boolean) => {
    if (!host) return;
    if (idx === 0) {
      if (isConfirmOrClick) {
        toggleSound();
      } else {
        const nextVol = stepMasterVolume(dir);
        if (nextVol > 0) playSound('tick');
      }
      emitAmbientPulse(0.75, 'latch');
    } else if (idx === 1) {
      playSound('toggle');
      emitAmbientPulse(0.9, 'latch');
      const toggleBtn = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
      if (toggleBtn) {
        toggleBtn.click();
      } else {
        document.documentElement.classList.toggle('dark');
        window.dispatchEvent(new CustomEvent('archive:theme-change'));
      }
    } else if (idx === 2) {
      if (dir === 1) {
        cycleFxMode();
      } else {
        const cur = getFxMode();
        const curIdx = FX_MODES.findIndex((m) => m.id === cur);
        const prev = FX_MODES[(curIdx - 1 + FX_MODES.length) % FX_MODES.length]?.id ?? 'wave';
        setFxMode(prev);
      }
      playSound('tick');
      emitAmbientPulse(1.0, 'shutter');
    } else if (idx === 3) {
      host.setScanlinesEnabled(!host.getScanlinesEnabled());
      playSound('toggle');
      emitAmbientPulse(0.6, 'click');
    } else if (idx === 4) {
      playSound('latch');
      emitAmbientPulse(0.75, 'latch');
      host.openApp('term', { pushHistory: true, subLaunch: 'ps' });
      return;
    } else if (idx === 5) {
      playSound('shutter');
      emitAmbientPulse(0.95, 'shutter');
      host.openBootDeck();
    }
    window.setTimeout(() => {
      if (!host?.signal.aborted) sync();
    }, 25);
  };

  return {
    id: 'sys',

    mount(container, hostApi) {
      ensureSysStyles();
      host = hostApi;
      rootEl = container;
      container.className = 'lizos-app-view lizos-sys';
      container.removeAttribute('style');

      container.innerHTML = `
        <div class="lizos-sys-head">
          <span>SYS // HARDWARE</span>
          <span>←→ ADJ · ● SET</span>
        </div>
        <div class="lizos-sys-list" role="listbox" aria-label="Hardware settings">
          <button type="button" role="option" class="lizos-sys-row" data-sys-idx="0" data-active="true">
            <span class="lizos-sys-label"><span class="lizos-sys-num">01</span><span>VOLUME</span></span>
            <span class="lizos-sys-val" data-sys-audio>75%</span>
          </button>
          <button type="button" role="option" class="lizos-sys-row" data-sys-idx="1" data-active="false">
            <span class="lizos-sys-label"><span class="lizos-sys-num">02</span><span>CHASSIS</span></span>
            <span class="lizos-sys-val" data-sys-theme>TP-7 SILVER</span>
          </button>
          <button type="button" role="option" class="lizos-sys-row" data-sys-idx="2" data-active="false">
            <span class="lizos-sys-label"><span class="lizos-sys-num">03</span><span>OPTIC FX</span></span>
            <span class="lizos-sys-val" data-sys-fx>OPTIC</span>
          </button>
          <button type="button" role="option" class="lizos-sys-row" data-sys-idx="3" data-active="false">
            <span class="lizos-sys-label"><span class="lizos-sys-num">04</span><span>SCANLINE</span></span>
            <span class="lizos-sys-val" data-sys-scan>ON</span>
          </button>
          <button type="button" role="option" class="lizos-sys-row" data-sys-idx="4" data-active="false">
            <span class="lizos-sys-label"><span class="lizos-sys-num">05</span><span>PROCS</span></span>
            <span class="lizos-sys-val" data-sys-procs>2 RUNNING · VIEW</span>
          </button>
          <button type="button" role="option" class="lizos-sys-row" data-sys-idx="5" data-active="false">
            <span class="lizos-sys-label"><span class="lizos-sys-num">06</span><span>STANDBY</span></span>
            <span class="lizos-sys-val">TP-7 ↗</span>
          </button>
        </div>
        <div class="lizos-sys-diag" data-sys-diag>
          CPU:120HZ · AUD:75% · PROC:2/5 · ACT:--D
        </div>
      `;

      rowEls = [...container.querySelectorAll<HTMLButtonElement>('[data-sys-idx]')];
      audioValEl = container.querySelector<HTMLElement>('[data-sys-audio]');
      themeValEl = container.querySelector<HTMLElement>('[data-sys-theme]');
      fxValEl = container.querySelector<HTMLElement>('[data-sys-fx]');
      scanValEl = container.querySelector<HTMLElement>('[data-sys-scan]');
      procsValEl = container.querySelector<HTMLElement>('[data-sys-procs]');
      diagEl = container.querySelector<HTMLElement>('[data-sys-diag]');

      rowEls.forEach((btn, idx) => {
        btn.addEventListener(
          'click',
          () => {
            rowIdx = idx;
            applySetting(idx, 1, true);
            host?.focusChassis();
          },
          { signal: hostApi.signal }
        );
      });

      unsubVol = subscribeVolume(() => {
        if (!hostApi.signal.aborted) sync();
      });

      unsubProc = hostApi.proc.subscribe(() => {
        if (!hostApi.signal.aborted) sync();
      });

      unsubScanlines = hostApi.bus.on('sys:scanlines', () => {
        if (!hostApi.signal.aborted) sync();
      });

      themeObs = new MutationObserver(() => {
        if (!hostApi.signal.aborted) sync();
      });
      themeObs.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });

      window.addEventListener('liz07:fx-change', sync, { signal: hostApi.signal });
      window.addEventListener('archive:theme-change', sync, { signal: hostApi.signal });

      sync();
    },

    onActivate() {
      if (host) {
        host.setModeLabel('SYS');
      }
      sync();
    },

    onDeactivate() {},

    onDpad(dir: LizOsDir): boolean {
      if (dir === 'up' || dir === 'down') {
        const delta = dir === 'up' ? -1 : 1;
        rowIdx = (rowIdx + delta + ROW_COUNT) % ROW_COUNT;
        sync();
        playSound('tick');
        emitAmbientPulse(0.4, 'tick');
        return true;
      }
      if (dir === 'right') {
        applySetting(rowIdx, 1, false);
        return true;
      }
      if (dir === 'left') {
        if (rowIdx < 4) {
          applySetting(rowIdx, -1, false);
          return true;
        }
        return false;
      }
      return false;
    },

    onConfirm(): boolean {
      applySetting(rowIdx, 1, true);
      return true;
    },

    onBack(): boolean {
      return false;
    },

    getOsd(action: string): string | null {
      if (action === 'up' || action === 'down') return 'NAV ↑↓ · 选择硬件设置项';
      if (action === 'left' || action === 'right') return 'NAV ←→ · 调节音量 / 切换 FX';
      if (action === 'exec') {
        if (rowIdx === 4) return 'ENT · 在终端查看进程列表';
        if (rowIdx === 5) return 'ENT · 唤起 TP-7 待机封面';
        return 'ENT · 切换当前硬件选项';
      }
      if (action === 'return') return 'BACK · 返回 MAIN 主屏';
      return null;
    },

    getBadgeText(): string {
      const isDark =
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
      return isDark ? '907X' : 'TP-7';
    },

    destroy() {
      unsubVol?.();
      unsubVol = null;
      unsubProc?.();
      unsubProc = null;
      unsubScanlines?.();
      unsubScanlines = null;
      themeObs?.disconnect();
      themeObs = null;
      if (rootEl) rootEl.innerHTML = '';
      rootEl = null;
      rowEls = [];
      audioValEl = null;
      themeValEl = null;
      fxValEl = null;
      scanValEl = null;
      procsValEl = null;
      diagEl = null;
      host = null;
    },
  };
}
