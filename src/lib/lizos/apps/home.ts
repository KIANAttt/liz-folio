import { emitAmbientPulse } from '@/lib/ambient-canvas';
import { APP_META } from '@/lib/lizos/types';
import { escHtml, getAppIconSvg } from '@/lib/lizos/ui/primitives';
import { prefersReducedMotion } from '@/lib/motion';
import { playSound } from '@/lib/sound';
import type { LizOsAppController, LizOsDir, LizOsHostApi } from '@/lib/lizos/types';

const HOME_STYLE_ID = 'lizos-home-css';

function ensureHomeStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(HOME_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = HOME_STYLE_ID;
  style.textContent = `
    .lizos-home {
      box-sizing: border-box;
      display: flex;
      flex-direction: row;
      align-items: stretch;
      justify-content: space-between;
      height: 100%;
      min-height: 0;
      width: 100%;
      background: #07080a;
      color: #ffffff;
      overflow: hidden;
    }
    .lizos-home-stage {
      box-sizing: border-box;
      flex: 0 0 78%;
      width: 78%;
      min-width: 0;
      height: 100%;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 6px 8px 8px 6px;
      background: #07080a;
    }
    .lizos-home-hero {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      gap: 10px;
      width: 100%;
      padding: 4px 0;
      background: transparent;
      border: 0;
      text-align: left;
      cursor: pointer;
      color: inherit;
    }
    .lizos-home-hero:focus-visible,
    .lizos-home-rail-item:focus-visible {
      outline: 1px solid #e05320;
      outline-offset: -1px;
    }
    .lizos-home-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 56px;
      height: 56px;
      flex-shrink: 0;
    }
    .lizos-home-heading {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      min-width: 0;
      max-width: 100%;
    }
    .lizos-home-index {
      font-size: 20px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: 0.04em;
      font-variant-numeric: tabular-nums;
      color: #ffffff;
    }
    .lizos-home-title {
      font-size: 25px;
      font-weight: 700;
      line-height: 1.04;
      letter-spacing: 0.04em;
      color: #ffffff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .lizos-home-telemetry {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 0 0;
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 9.5px;
      font-weight: 600;
      letter-spacing: 0.12em;
      line-height: 1.2;
      color: #9aa5b4;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .lizos-home-telemetry-pip {
      display: inline-block;
      width: 4px;
      height: 4px;
      border-radius: 1px;
      background: #e05320;
      flex-shrink: 0;
    }
    .lizos-home-rail {
      box-sizing: border-box;
      flex: 0 0 22%;
      width: 22%;
      height: 100%;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: stretch;
      padding: 4px 0;
      background: #07080a;
    }
    .lizos-home-rail-item {
      position: relative;
      flex: 1;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: flex-end;
      padding: 0 10px 0 4px;
      background: transparent;
      border: 0;
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 13px;
      font-weight: 500;
      line-height: 1;
      letter-spacing: 0.06em;
      font-variant-numeric: tabular-nums;
      color: #525b69;
      cursor: pointer;
      transition: color 100ms ease, box-shadow 100ms ease;
    }
    .lizos-home-rail-item:hover {
      color: #c7d0dc;
    }
    .lizos-home-rail-item[data-active="true"] {
      color: #ffffff;
      font-weight: 700;
      box-shadow: inset -3px 0 0 #e05320;
    }
    @keyframes lizos-home-wake-in {
      from {
        opacity: 0;
        transform: translateY(5px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    .lizos-home[data-waking="true"] .lizos-home-icon {
      animation: lizos-home-wake-in 180ms cubic-bezier(0.22, 1, 0.36, 1) 0ms both;
    }
    .lizos-home[data-waking="true"] .lizos-home-heading {
      animation: lizos-home-wake-in 180ms cubic-bezier(0.22, 1, 0.36, 1) 45ms both;
    }
    .lizos-home[data-waking="true"] .lizos-home-telemetry {
      animation: lizos-home-wake-in 180ms cubic-bezier(0.22, 1, 0.36, 1) 90ms both;
    }
    .lizos-home[data-waking="true"] .lizos-home-rail {
      animation: lizos-home-wake-in 180ms cubic-bezier(0.22, 1, 0.36, 1) 70ms both;
    }
    @media (prefers-reduced-motion: reduce) {
      .lizos-home-rail-item {
        transition: none;
      }
      .lizos-home[data-waking="true"] .lizos-home-icon,
      .lizos-home[data-waking="true"] .lizos-home-heading,
      .lizos-home[data-waking="true"] .lizos-home-telemetry,
      .lizos-home[data-waking="true"] .lizos-home-rail {
        animation: none;
      }
    }
  `;
  document.head.appendChild(style);
}

export function createHomeApp(): LizOsAppController {
  let host: LizOsHostApi | null = null;
  let rootEl: HTMLElement | null = null;
  let activeIdx = 0;
  let active = false;
  let pollTimer: number | null = null;
  let wakeTimer: number | null = null;

  let heroBtn: HTMLButtonElement | null = null;
  let iconEl: HTMLElement | null = null;
  let indexEl: HTMLElement | null = null;
  let titleEl: HTMLElement | null = null;
  let telemetryTextEl: HTMLElement | null = null;
  let railItems: HTMLButtonElement[] = [];

  const unsubs: Array<() => void> = [];

  const stopPolling = () => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  };

  const triggerWakeReveal = () => {
    if (!rootEl || prefersReducedMotion()) return;
    if (wakeTimer !== null) {
      window.clearTimeout(wakeTimer);
      wakeTimer = null;
    }
    delete rootEl.dataset.waking;
    void rootEl.offsetWidth;
    rootEl.dataset.waking = 'true';
    wakeTimer = window.setTimeout(() => {
      wakeTimer = null;
      if (rootEl) delete rootEl.dataset.waking;
    }, 300);
  };

  const renderHeroAndRail = () => {
    if (!host) return;
    const item = APP_META[activeIdx] ?? APP_META[0];
    if (!item) return;

    if (iconEl) iconEl.innerHTML = getAppIconSvg(item.id, 56);
    if (indexEl) indexEl.textContent = item.num;
    if (titleEl) titleEl.textContent = item.label;

    railItems.forEach((btn, idx) => {
      const isSelected = idx === activeIdx;
      btn.dataset.active = String(isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
    });
  };

  const renderTelemetry = () => {
    if (!host) return;
    const item = APP_META[activeIdx] ?? APP_META[0];
    if (!item) return;

    const summary = host.getHomeSummary();
    const badge = summary[item.id] || item.defaultBadge;

    if (telemetryTextEl) {
      telemetryTextEl.textContent = badge;
    }
  };

  const startPolling = () => {
    if (!active || !host || typeof window === 'undefined') return;
    if (pollTimer === null) {
      pollTimer = window.setInterval(() => {
        if (!active || !host || document.hidden) return;
        renderTelemetry();
      }, 600);
    }
  };

  const setActiveIndex = (idx: number) => {
    if (APP_META.length === 0) return;
    const safeIdx = ((idx % APP_META.length) + APP_META.length) % APP_META.length;
    activeIdx = safeIdx;
    renderHeroAndRail();
    renderTelemetry();
  };

  const launchIndex = (idx: number) => {
    if (!host || APP_META.length === 0) return;
    const safeIdx = ((idx % APP_META.length) + APP_META.length) % APP_META.length;
    setActiveIndex(safeIdx);
    const item = APP_META[safeIdx]!;
    playSound('latch');
    emitAmbientPulse(0.85, 'latch');
    host.openApp(item.id, { pushHistory: true });
  };

  return {
    id: 'home',

    mount(container, hostApi) {
      ensureHomeStyles();
      host = hostApi;
      rootEl = container;
      container.innerHTML = '';
      container.className = 'lizos-app-view lizos-home';
      container.removeAttribute('style');

      const initial = APP_META[activeIdx] ?? APP_META[0];

      container.innerHTML = `
        <div class="lizos-home-stage">
          <button
            type="button"
            class="lizos-home-hero"
            data-home-hero
            aria-label="Launch active module"
          >
            <span class="lizos-home-icon" data-home-icon>${initial ? getAppIconSvg(initial.id, 56) : ''}</span>
            <span class="lizos-home-heading">
              <span class="lizos-home-index" data-home-index>${escHtml(initial?.num ?? '01')}</span>
              <span class="lizos-home-title" data-home-title>${escHtml(initial?.label ?? 'ARCHIVE')}</span>
            </span>
            <span class="lizos-home-telemetry" data-home-telemetry>
              <span class="lizos-home-telemetry-pip" aria-hidden="true"></span>
              <span data-home-telemetry-text>${escHtml(initial?.defaultBadge ?? '04 CH')}</span>
            </span>
          </button>
        </div>
        <div class="lizos-home-rail" role="listbox" aria-label="Liz Folio 模块索引">
          ${APP_META.map(
            (meta, idx) => `
              <button
                type="button"
                role="option"
                class="lizos-home-rail-item"
                data-lizos-home-rail="${idx}"
                data-active="${idx === activeIdx ? 'true' : 'false'}"
                aria-selected="${idx === activeIdx ? 'true' : 'false'}"
                aria-label="${escHtml(meta.num)} ${escHtml(meta.label)}"
              >${escHtml(meta.num)}</button>
            `
          ).join('')}
        </div>
      `;

      heroBtn = container.querySelector<HTMLButtonElement>('[data-home-hero]');
      iconEl = container.querySelector<HTMLElement>('[data-home-icon]');
      indexEl = container.querySelector<HTMLElement>('[data-home-index]');
      titleEl = container.querySelector<HTMLElement>('[data-home-title]');
      telemetryTextEl = container.querySelector<HTMLElement>('[data-home-telemetry-text]');
      railItems = [...container.querySelectorAll<HTMLButtonElement>('[data-lizos-home-rail]')];

      heroBtn?.addEventListener(
        'click',
        () => {
          launchIndex(activeIdx);
          host?.focusChassis();
        },
        { signal: hostApi.signal }
      );

      railItems.forEach((btn, idx) => {
        btn.addEventListener(
          'click',
          () => {
            launchIndex(idx);
            host?.focusChassis();
          },
          { signal: hostApi.signal }
        );
      });

      unsubs.push(
        hostApi.stats.subscribe(() => {
          if (active) renderTelemetry();
        }),
        hostApi.pet.subscribe(() => {
          if (active) renderTelemetry();
        }),
        hostApi.vfs.subscribe(() => {
          if (active) renderTelemetry();
        }),
        hostApi.bus.on('proc:change', () => {
          if (active) renderTelemetry();
        }),
        hostApi.bus.on('arcade:score', () => {
          if (active) renderTelemetry();
        }),
        hostApi.bus.on('home:select', ({ index, open }) => {
          if (open) {
            launchIndex(index);
          } else {
            setActiveIndex(index);
            playSound('tick');
            emitAmbientPulse(0.45, 'tick');
          }
        }),
        hostApi.bus.on('home:wake', () => {
          triggerWakeReveal();
        })
      );

      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden) {
            stopPolling();
          } else if (active) {
            renderTelemetry();
            startPolling();
          }
        },
        { signal: hostApi.signal }
      );

      renderHeroAndRail();
      renderTelemetry();
    },

    onActivate() {
      active = true;
      if (!host) return;
      host.setModeLabel('MAIN');
      renderHeroAndRail();
      renderTelemetry();
      startPolling();
    },

    onDeactivate() {
      active = false;
      stopPolling();
    },

    onDpad(dir: LizOsDir): boolean {
      if (dir === 'up' || dir === 'down') {
        const delta = dir === 'up' ? -1 : 1;
        setActiveIndex(activeIdx + delta);
        playSound('tick');
        emitAmbientPulse(0.45, 'tick');
        return true;
      }
      if (dir === 'right') {
        launchIndex(activeIdx);
        return true;
      }
      if (dir === 'left') {
        playSound('microTick');
        return false;
      }
      return false;
    },

    onConfirm(): boolean {
      launchIndex(activeIdx);
      return true;
    },

    onBack(): boolean {
      return false;
    },

    onKeyDown(e: KeyboardEvent): boolean {
      if (e.key >= '1' && e.key <= '6') {
        e.preventDefault();
        launchIndex(Number(e.key) - 1);
        return true;
      }
      return false;
    },

    getOsd(action: string): string | null {
      if (action === 'up' || action === 'down') return 'NAV ↑↓ · 切换模块滚轮';
      if (action === 'right' || action === 'exec') return 'ENT / → · 启动当前模块';
      if (action === 'left' || action === 'return') return 'BACK · 当前已在主屏 MAIN';
      if (action === 'focus-term') return 'TERM · 一键进入 CLI 终端';
      if (action === 'menu') return 'APP · 打开 Liz Folio 应用抽屉';
      return null;
    },

    getBadgeText(): string {
      return 'MAIN';
    },

    destroy() {
      active = false;
      stopPolling();
      if (wakeTimer !== null) {
        window.clearTimeout(wakeTimer);
        wakeTimer = null;
      }
      while (unsubs.length > 0) {
        unsubs.pop()?.();
      }
      if (rootEl) rootEl.innerHTML = '';
      rootEl = null;
      host = null;
      heroBtn = null;
      iconEl = null;
      indexEl = null;
      titleEl = null;
      telemetryTextEl = null;
      railItems = [];
    },
  };
}
