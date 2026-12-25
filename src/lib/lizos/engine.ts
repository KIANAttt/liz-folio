import { emitAmbientPulse, FX_MODES, getFxMode } from '@/lib/ambient-canvas';
import { createPetDaemon } from '@/lib/lizos/daemons/petDaemon';
import { createStatsDaemon } from '@/lib/lizos/daemons/statsDaemon';
import { readArcadeScores } from '@/lib/lizos/games/scores';
import { createLizOsBus } from '@/lib/lizos/kernel/bus';
import { createLizOsProcTable } from '@/lib/lizos/kernel/proc';
import { createLizOsVfs } from '@/lib/lizos/kernel/vfs';
import { APP_META } from '@/lib/lizos/types';
import { createBootSequence } from '@/lib/lizos/ui/bootSequence';
import { escHtml, getAppIconSvg } from '@/lib/lizos/ui/primitives';
import { prefersReducedMotion } from '@/lib/motion';
import { getMasterVolume, playSound } from '@/lib/sound';
import { getTapePlayer, type TapePlayerState } from '@/lib/tape-player';
import type {
  HandheldPayload,
  LizOsAppController,
  LizOsAppId,
  LizOsAppMeta,
  LizOsDir,
  LizOsHostApi,
  LizOsLaunchableAppId,
} from '@/lib/lizos/types';

export interface LizOsTapeAdapter {
  getState(): TapePlayerState;
  getMeterLevels(): [number, number, number];
  toggle(): void;
  prev(): void;
  next(): void;
  subscribe?(cb: (state: TapePlayerState) => void): () => void;
}

export interface CreateLizOsOptions {
  /** Root OLED screen element ([data-hh-screen]) */
  screenEl: HTMLElement;
  /** Viewport element where app views are mounted (.lizos-viewport) */
  viewportEl: HTMLElement;
  /** Controllers needed for first paint. */
  apps: LizOsAppController[];
  /** Resolve the controller factory and its companion wing together on first launch. */
  loadApp?: (id: LizOsLaunchableAppId) => Promise<() => LizOsAppController>;
  /** Parsed handheld payload from IslandConsoleHub */
  payload: HandheldPayload | null;
  /** Initial app to boot into (defaults to 'home') */
  initialApp?: LizOsAppId;
  /** Optional physical hardware chassis element for focus restoration */
  chassisEl?: HTMLElement | null;
  /** Optional status bar app pill element */
  modeLabelEl?: HTMLElement | null;
  /** Optional status bar live clock element */
  clockEl?: HTMLElement | null;
  /** Optional OLED boot sequence overlay element ([data-lizos-boot]) */
  bootEl?: HTMLElement | null;
  /** Optional top bar GitHub Stats daemon indicator element ([data-lizos-daemon-gh]) */
  daemonGhEl?: HTMLElement | null;
  /** Optional floating OSD pill element */
  dockOsdEl?: HTMLElement | null;
  /** Optional floating toast pill element */
  toastEl?: HTMLElement | null;
  /** Optional in-screen APP drawer overlay element */
  appMenuEl?: HTMLElement | null;
  /** Optional OLED scanlines overlay element */
  scanlinesEl?: HTMLElement | null;
  /** Host navigation callback */
  navigate: (url: string) => void;
  /** Host slide scroll callback */
  scrollToSlide: (index: number) => void;
  /** Host standby boot deck trigger */
  openBootDeck: () => void;
  /** Optional tape player adapter (defaults to getTapePlayer()) */
  tape?: LizOsTapeAdapter;
}

export interface LizOsEngine {
  readonly host: LizOsHostApi;
  getActiveApp(): LizOsAppId;
  getActiveController(): LizOsAppController | undefined;
  openApp(app: LizOsAppId, opts?: { pushHistory?: boolean; subLaunch?: string }): void;
  goBack(): void;
  handleDpad(dir: LizOsDir): void;
  handleDpadHold(dir: 'left' | 'right', held: boolean): void;
  handleConfirm(): void;
  handleBack(): void;
  handleKeyDown(e: KeyboardEvent): boolean;
  handleKeyUp(e: KeyboardEvent): void;
  getOsd(action: string, fallback?: string): string;
  showOsd(text: string | null): void;
  toggleDrawer(open?: boolean): void;
  isDrawerOpen(): boolean;
  destroy(): void;
}

interface NavEntry {
  app: LizOsAppId;
  subLaunch?: string;
}

const SCANLINES_STORAGE_KEY = 'lizos-scanlines';
const ENGINE_STYLE_ID = 'lizos-engine-css';
const OSD_AUTO_FADE_MS = 1200;

function ensureEngineStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(ENGINE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = ENGINE_STYLE_ID;
  style.textContent = `
    .lizos-app-view {
      position: relative;
      z-index: 2;
      display: none;
      flex: 1;
      min-height: 0;
      flex-direction: column;
      justify-content: space-between;
    }
    .lizos-app-view[data-active="true"] {
      display: flex;
    }
    @keyframes lizos-view-enter {
      from {
        opacity: 0;
        transform: translateY(3px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    [data-lizos-transition="active"] .lizos-app-view[data-active="true"] {
      animation: lizos-view-enter 120ms cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .lizos-toast-pill {
      position: absolute;
      top: 24px;
      left: 50%;
      transform: translateX(-50%) translateY(-4px);
      z-index: 30;
      pointer-events: none;
      max-width: calc(100% - 20px);
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(14, 16, 21, 0.94);
      border: 1px solid #2A303B;
      color: #F3F5F8;
      font-size: 8.5px;
      font-weight: 600;
      letter-spacing: 0.08em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      opacity: 0;
      transition: opacity 140ms ease, transform 140ms ease;
    }
    .lizos-toast-pill[data-tone="accent"] {
      border-color: #E05320;
      color: #FF8C61;
    }
    .lizos-toast-pill[data-active="true"] {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
    .lizos-osd-pill {
      position: absolute;
      bottom: 6px;
      left: 50%;
      transform: translateX(-50%) translateY(4px);
      z-index: 28;
      pointer-events: none;
      max-width: calc(100% - 16px);
      padding: 2px 8px;
      border-radius: 999px;
      background: rgba(12, 14, 18, 0.92);
      border: 1px solid #262B35;
      color: #C7D0DC;
      font-size: 8px;
      letter-spacing: 0.06em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      opacity: 0;
      transition: opacity 150ms ease, transform 150ms ease;
    }
    .lizos-osd-pill[data-active="true"] {
      opacity: 1;
      transform: translateX(-50%) translateY(0);
    }
    @media (prefers-reduced-motion: reduce) {
      [data-lizos-transition="active"] .lizos-app-view[data-active="true"] {
        animation: none;
      }
      .lizos-toast-pill,
      .lizos-osd-pill {
        transition: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function readStoredScanlines(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(SCANLINES_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function createLizOsEngine(opts: CreateLizOsOptions): LizOsEngine {
  const cleanups: Array<() => void> = [];
  const ac = new AbortController();
  const destroy = () => {
    if (ac.signal.aborted) return;
    // Stop host events before releasing the resources their handlers depend on.
    try {
      ac.abort();
    } catch {}
    while (cleanups.length > 0) {
      try {
        cleanups.pop()?.();
      } catch {
        // A failing teardown must not skip other resources or mask the boot error.
      }
    }
  };

  try {
    return initializeLizOsEngine(opts, ac.signal, cleanups, destroy);
  } catch (err) {
    destroy();
    throw err;
  }
}

function initializeLizOsEngine(
  opts: CreateLizOsOptions,
  signal: AbortSignal,
  cleanups: Array<() => void>,
  destroy: () => void
): LizOsEngine {
  ensureEngineStyles();

  const tape = opts.tape ?? getTapePlayer();
  const bootTimeMs = Date.now();

  const appMap = new Map<LizOsAppId, LizOsAppController>();
  const viewMap = new Map<LizOsAppId, HTMLElement>();
  const navStack: NavEntry[] = [];
  cleanups.push(() => {
    appMap.clear();
    viewMap.clear();
    navStack.length = 0;
  });

  let activeApp: LizOsAppId = opts.initialApp ?? 'home';
  let activeSubLaunch: string | undefined;
  let drawerOpen = false;
  let drawerIdx = 0;
  let scanlinesEnabled = readStoredScanlines();
  let transitionTimer: number | null = null;
  let osdTimer: number | null = null;

  const modeLabelEl =
    opts.modeLabelEl ?? opts.screenEl.querySelector<HTMLElement>('[data-lizos-mode]');
  const clockEl = opts.clockEl ?? opts.screenEl.querySelector<HTMLElement>('[data-lizos-clock]');
  const bootEl = opts.bootEl ?? opts.screenEl.querySelector<HTMLElement>('[data-lizos-boot]');
  const daemonGhEl =
    opts.daemonGhEl ?? opts.screenEl.querySelector<HTMLElement>('[data-lizos-daemon-gh]');

  let osdEl = opts.dockOsdEl ?? opts.screenEl.querySelector<HTMLElement>('[data-lizos-dock-osd]');
  if (!osdEl && typeof document !== 'undefined') {
    osdEl = document.createElement('div');
    osdEl.className = 'lizos-osd-pill';
    osdEl.setAttribute('data-lizos-dock-osd', '');
    osdEl.dataset.active = 'false';
    osdEl.setAttribute('aria-live', 'polite');
    opts.screenEl.appendChild(osdEl);
    cleanups.push(() => osdEl?.remove());
  }

  let toastEl = opts.toastEl ?? opts.screenEl.querySelector<HTMLElement>('[data-lizos-toast]');
  if (!toastEl && typeof document !== 'undefined') {
    toastEl = document.createElement('div');
    toastEl.className = 'lizos-toast-pill';
    toastEl.setAttribute('data-lizos-toast', '');
    toastEl.dataset.active = 'false';
    toastEl.dataset.tone = 'info';
    toastEl.setAttribute('aria-live', 'polite');
    opts.screenEl.appendChild(toastEl);
    cleanups.push(() => toastEl?.remove());
  }

  // Boot microkernel subsystems
  const bus = createLizOsBus();
  cleanups.push(() => bus.destroy());

  const vfs = createLizOsVfs(opts.payload, {
    getVolume: () => getMasterVolume(),
    getTheme: () =>
      typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
        ? '907X DARK'
        : 'TP-7 SILVER',
    getFx: () => {
      const mode = getFxMode();
      return FX_MODES.find((m) => m.id === mode)?.label ?? mode.toUpperCase();
    },
    getScanlines: () => scanlinesEnabled,
    getUptimeDays: () => opts.payload?.exposure.uptimeDays ?? 913,
    getBootTimeMs: () => bootTimeMs,
  });

  const stats = createStatsDaemon(vfs, bus, opts.payload);
  cleanups.push(() => stats.destroy());
  const pet = createPetDaemon(vfs, bus);
  cleanups.push(() => pet.destroy());

  const proc = createLizOsProcTable({
    getTapeState: () => tape.getState(),
    stats,
    pet,
    initialApp: activeApp,
  });
  cleanups.push(() => proc.destroy());
  if (tape.subscribe) cleanups.push(tape.subscribe(() => proc.notify()));

  // Register daemon & tape kill handlers
  const unsubTapeKill = proc.registerKillHandler(2, () => {
    if (tape.getState().playing) {
      tape.toggle();
    }
    bus.toast('TAPE PAUSED', 'info');
  });
  cleanups.push(unsubTapeKill);
  const unsubStatsKill = proc.registerKillHandler(3, () => {
    stats.resetLocal();
    bus.toast('STATS LOCAL', 'info');
  });
  cleanups.push(unsubStatsKill);
  const unsubPetKill = proc.registerKillHandler(4, () => {
    if (!pet.getState().sleeping) {
      pet.toggleSleep();
    }
    bus.toast('UNIT-07 SLEEP', 'info');
  });
  cleanups.push(unsubPetKill);

  const syncDaemonIndicators = () => {
    const statsState = stats.getState();
    const ghActive = statsState.source === 'github';

    opts.screenEl.dataset.ghActive = String(ghActive);

    if (daemonGhEl) {
      daemonGhEl.dataset.active = String(ghActive);
      daemonGhEl.setAttribute('aria-hidden', String(!ghActive));
    }
  };

  cleanups.push(stats.subscribe(syncDaemonIndicators));

  const bootSeq = createBootSequence(bootEl, {
    onReveal: () => {
      bus.emit('home:wake', { ts: Date.now() });
    },
  });
  cleanups.push(() => bootSeq.destroy());

  const playWakeSequence = (force = false) => {
    if (signal.aborted) return;
    bootSeq.play(force);
  };

  const unsubReboot = bus.on('ui:reboot', ({ force }) => {
    playWakeSequence(Boolean(force));
  });
  cleanups.push(unsubReboot);

  const unsubToast = bus.subscribeToast((toast) => {
    if (!toastEl) return;
    if (toast) {
      toastEl.textContent = toast.message;
      toastEl.dataset.tone = toast.tone;
      toastEl.dataset.active = 'true';
    } else {
      toastEl.dataset.active = 'false';
    }
  });
  cleanups.push(unsubToast);

  const syncClock = () => {
    if (!clockEl) return;
    try {
      const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Shanghai',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      clockEl.textContent = fmt.format(new Date());
    } catch {
      const d = new Date();
      clockEl.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  };

  if (clockEl && typeof window !== 'undefined') {
    syncClock();
    const clockTimer = window.setInterval(syncClock, 1000);
    cleanups.push(() => window.clearInterval(clockTimer));
  }

  const clearTransitionTimer = () => {
    if (transitionTimer !== null) {
      window.clearTimeout(transitionTimer);
      transitionTimer = null;
    }
  };

  const clearOsdTimer = () => {
    if (osdTimer !== null) {
      window.clearTimeout(osdTimer);
      osdTimer = null;
    }
  };
  cleanups.push(() => {
    delete opts.viewportEl.dataset.lizosTransition;
  });
  cleanups.push(clearTransitionTimer, clearOsdTimer);

  const applyOsd = (text: string | null) => {
    if (signal.aborted) return;
    clearOsdTimer();
    if (text) {
      if (osdEl) {
        osdEl.textContent = text;
        osdEl.dataset.active = 'true';
      }
      if (typeof window !== 'undefined') {
        osdTimer = window.setTimeout(() => {
          osdTimer = null;
          if (signal.aborted) return;
          if (osdEl) osdEl.dataset.active = 'false';
        }, OSD_AUTO_FADE_MS);
      }
    } else {
      if (osdEl) osdEl.dataset.active = 'false';
    }
    bus.emit('osd', { text });
  };

  const applyScanlines = (enabled: boolean) => {
    scanlinesEnabled = enabled;
    opts.screenEl.dataset.scanlines = enabled ? 'on' : 'off';
    const scanEl =
      opts.scanlinesEl ?? opts.screenEl.querySelector<HTMLElement>('.hh-lcd-scanlines');
    if (scanEl) {
      scanEl.style.display = enabled ? '' : 'none';
    }
    try {
      window.localStorage.setItem(SCANLINES_STORAGE_KEY, enabled ? 'on' : 'off');
    } catch {}
  };

  applyScanlines(scanlinesEnabled);

  // Keep the live badges available before the corresponding controllers exist.
  const getUnloadedBadge = (id: LizOsLaunchableAppId): string | undefined => {
    switch (id) {
      case 'archive':
        return `${String(opts.payload?.frames?.length || 4).padStart(2, '0')} CH`;
      case 'sys':
        return document.documentElement.classList.contains('dark') ? '907X' : 'TP-7';
      case 'pet': {
        const state = pet.getState();
        const mood = state.sleeping ? 'SLEEP' :
          state.mood === 'IDLE' && tape.getState().playing ? 'GROOVE' : state.mood;
        return `LVL ${String(state.level).padStart(2, '0')} · ${mood}`;
      }
      case 'arcade': {
        const scores = readArcadeScores(vfs);
        const best = Math.max(scores.hiTetris, scores.hiMario);
        return best > 0 ? `HI ${best}` : undefined;
      }
    }
  };

  const getHomeSummary = (): Record<LizOsLaunchableAppId, string> => {
    const result = {} as Record<LizOsLaunchableAppId, string>;
    for (const meta of APP_META) {
      if (meta.id === 'stats') {
        const st = stats.getState();
        result.stats =
          st.source === 'github' && st.handle
            ? `@${st.handle}`
            : st.events >= 1000
              ? `${(st.events / 1000).toFixed(1)}K`
              : String(st.events);
        continue;
      }
      const ctrl = appMap.get(meta.id);
      const badge = ctrl?.getBadgeText?.() ?? getUnloadedBadge(meta.id);
      result[meta.id] = badge && badge.trim() ? badge.trim() : meta.defaultBadge;
    }
    return result;
  };

  const focusActiveHost = () => {
    const zoomShell = opts.viewportEl.closest<HTMLElement>(
      '#hh-screen-zoom-modal[data-open="true"] [data-hh-zoom-shell]'
    );
    if (zoomShell) {
      zoomShell.focus({ preventScroll: true });
      return;
    }
    opts.chassisEl?.focus({ preventScroll: true });
  };

  const host: LizOsHostApi = {
    get payload() {
      return opts.payload;
    },
    signal,
    vfs,
    proc,
    bus,
    stats,
    pet,
    getActiveApp() {
      return activeApp;
    },
    openApp: engineOpenApp,
    goBack: engineGoBack,
    navigate(url) {
      opts.navigate(url);
    },
    scrollToSlide(index) {
      opts.scrollToSlide(index);
    },
    openBootDeck() {
      opts.openBootDeck();
    },
    playWakeSequence,
    setModeLabel(label) {
      if (modeLabelEl && !drawerOpen) {
        modeLabelEl.textContent = label;
      }
    },
    showOsd(text) {
      applyOsd(text);
    },
    setScanlinesEnabled(enabled) {
      applyScanlines(enabled);
      bus.emit('sys:scanlines', { enabled });
    },
    getScanlinesEnabled() {
      return scanlinesEnabled;
    },
    getTapeState() {
      return tape.getState();
    },
    getTapeMeterLevels() {
      return tape.getMeterLevels();
    },
    toggleTape() {
      tape.toggle();
      proc.notify();
    },
    prevTape() {
      tape.prev();
      proc.notify();
    },
    nextTape() {
      tape.next();
      proc.notify();
    },
    focusChassis() {
      focusActiveHost();
    },
    getHomeSummary,
  };

  // Mount each controller at most once per engine. Reuse its view on later visits.
  const overlayAnchor =
    opts.appMenuEl && opts.appMenuEl.parentElement === opts.viewportEl
      ? opts.appMenuEl
      : null;

  const mountController = (ctrl: LizOsAppController) => {
    const viewEl = document.createElement('div');
    viewEl.className = 'lizos-app-view';
    viewEl.dataset.lizosAppView = ctrl.id;
    viewEl.dataset.active = String(ctrl.id === activeApp);

    if (overlayAnchor && overlayAnchor.parentElement === opts.viewportEl) {
      opts.viewportEl.insertBefore(viewEl, overlayAnchor);
    } else {
      opts.viewportEl.appendChild(viewEl);
    }

    try {
      ctrl.mount(viewEl, host);
    } catch (error) {
      viewEl.remove();
      // A controller may acquire subscriptions before mount itself throws.
      try { ctrl.destroy?.(); } catch {}
      throw error;
    }
    appMap.set(ctrl.id, ctrl);
    viewMap.set(ctrl.id, viewEl);
    cleanups.push(() => viewEl.remove(), () => ctrl.destroy?.(), () => ctrl.onDeactivate?.());
  };

  opts.apps.forEach(mountController);
  if (!appMap.has(activeApp)) {
    const first = opts.apps[0];
    if (first) activeApp = first.id;
  }

  const getDrawerMeta = (): LizOsAppMeta[] =>
    APP_META.filter((meta) => opts.loadApp || appMap.has(meta.id));

  const syncDrawerDom = () => {
    const menuEl = opts.appMenuEl;
    if (!menuEl) return;
    const appsList = getDrawerMeta();
    const listWrap =
      menuEl.querySelector<HTMLElement>('[data-lizos-app-list]') || menuEl.children[1];
    if (listWrap instanceof HTMLElement) {
      const summary = getHomeSummary();
      listWrap.innerHTML = appsList
        .map((meta, i) => {
          const isAct = i === drawerIdx;
          const badge = summary[meta.id] || meta.defaultBadge;
          const icon = getAppIconSvg(meta.id, 13);
          return `
            <button type="button" class="lizos-row" data-app-item="${i}" data-app-mode="${meta.id}" data-active="${isAct ? 'true' : 'false'}" style="padding:2.5px 6px;font-size:9px;">
              <span style="display:inline-flex;align-items:center;gap:5px;min-width:0;">
                <span style="color:${isAct ? '#E05320' : '#8E99A8'};">${meta.num}</span>
                <span style="display:inline-flex;flex-shrink:0;">${icon}</span>
                <span>${escHtml(meta.label)}</span>
              </span>
              <span style="font-size:8px;color:${isAct ? '#E05320' : '#8E99A8'};">${escHtml(badge)} · ${escHtml(meta.subtitle)}</span>
            </button>
          `;
        })
        .join('');
    }
    menuEl.dataset.open = String(drawerOpen);
    menuEl.setAttribute('aria-hidden', String(!drawerOpen));
  };

  const syncDrawerChrome = () => {
    if (drawerOpen) {
      if (modeLabelEl) modeLabelEl.textContent = 'APPS';
    } else if (modeLabelEl) {
      modeLabelEl.textContent = activeApp === 'home' ? 'MAIN' : activeApp.toUpperCase();
    }
  };

  // New navigation, Back, and teardown invalidate any outstanding module resolution.
  let pendingLaunch: symbol | null = null;
  const cancelLaunch = () => {
    if (!pendingLaunch) return false;
    pendingLaunch = null;
    opts.viewportEl.removeAttribute('aria-busy');
    return true;
  };
  cleanups.push(cancelLaunch);

  const setDrawerOpen = (open: boolean, withSound = false) => {
    if (signal.aborted) return;
    cancelLaunch();
    drawerOpen = open;
    if (open) {
      const appsList = getDrawerMeta();
      const idx = appsList.findIndex((m) => m.id === activeApp);
      drawerIdx = idx >= 0 ? idx : 0;
    }
    syncDrawerDom();
    syncDrawerChrome();
    if (!open) {
      const ctrl = appMap.get(activeApp);
      if (modeLabelEl && ctrl?.getBadgeText) {
        modeLabelEl.textContent = ctrl.getBadgeText();
      }
      ctrl?.onActivate?.(activeSubLaunch);
    }
    if (withSound) playSound('tick');
  };

  if (opts.appMenuEl) {
    opts.appMenuEl.addEventListener(
      'click',
      (e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) return;
        if (target.closest('[data-app-home]')) {
          playSound('click');
          emitAmbientPulse(0.75, 'click');
          setDrawerOpen(false, false);
          engineOpenApp('home', { pushHistory: false });
          focusActiveHost();
          return;
        }
        const itemBtn = target.closest<HTMLButtonElement>('[data-app-mode]');
        if (itemBtn?.dataset.appMode) {
          const targetApp = itemBtn.dataset.appMode as LizOsAppId;
          playSound('click');
          emitAmbientPulse(0.85, 'latch');
          setDrawerOpen(false, false);
          engineOpenApp(targetApp, { pushHistory: true });
          focusActiveHost();
        }
      },
      { signal }
    );
  }

  const triggerSnappyTransition = () => {
    clearTransitionTimer();
    if (prefersReducedMotion()) {
      delete opts.viewportEl.dataset.lizosTransition;
      return;
    }
    delete opts.viewportEl.dataset.lizosTransition;
    void opts.viewportEl.offsetWidth;
    opts.viewportEl.dataset.lizosTransition = 'active';
    transitionTimer = window.setTimeout(() => {
      transitionTimer = null;
      if (!signal.aborted) {
        delete opts.viewportEl.dataset.lizosTransition;
      }
    }, 120);
  };

  function engineOpenApp(
    nextApp: LizOsAppId,
    openOpts?: { pushHistory?: boolean; subLaunch?: string }
  ): void {
    if (signal.aborted) return;
    cancelLaunch();
    const nextCtrl = appMap.get(nextApp);
    if (!nextCtrl) {
      if (nextApp === 'home' || !opts.loadApp) return;
      const request = Symbol(nextApp);
      pendingLaunch = request;
      opts.viewportEl.setAttribute('aria-busy', 'true');
      void opts.loadApp(nextApp).then((factory) => {
        if (signal.aborted || pendingLaunch !== request) return;
        mountController(factory());
        engineOpenApp(nextApp, openOpts);
      }).catch((error) => {
        if (signal.aborted || pendingLaunch !== request) return;
        cancelLaunch();
        console.error('LizOS app load failed', nextApp, error);
        bus.toast(`${nextApp.toUpperCase()} · LOAD FAILED`, 'accent');
      });
      return;
    }

    const prevApp = activeApp;
    const prevCtrl = appMap.get(prevApp);
    const shouldPush = openOpts?.pushHistory !== false;

    if (drawerOpen) {
      drawerOpen = false;
      syncDrawerDom();
    }

    if (shouldPush && prevApp !== nextApp) {
      const top = navStack[navStack.length - 1];
      if (!top || top.app !== prevApp || top.subLaunch !== activeSubLaunch) {
        navStack.push({ app: prevApp, subLaunch: activeSubLaunch });
        if (navStack.length > 24) navStack.shift();
      }
    }

    if (prevApp !== nextApp) {
      prevCtrl?.onDeactivate?.();
      const prevView = viewMap.get(prevApp);
      if (prevView) prevView.dataset.active = 'false';
    }

    activeApp = nextApp;
    // A terminal macro is a one-shot command, not a location to replay from history.
    activeSubLaunch = nextApp === 'term' ? undefined : openOpts?.subLaunch;
    opts.screenEl.dataset.hhMode = nextApp;

    const nextView = viewMap.get(nextApp);
    if (nextView) nextView.dataset.active = 'true';

    proc.setForeground(nextApp);
    syncDrawerChrome();
    nextCtrl.onActivate?.(openOpts?.subLaunch);
    bus.emit('app:open', { app: nextApp, prevApp, subLaunch: openOpts?.subLaunch });

    if (prevApp !== nextApp) {
      triggerSnappyTransition();
    }
  }

  function engineGoBack(): void {
    if (signal.aborted || cancelLaunch()) return;
    if (drawerOpen) {
      setDrawerOpen(false, true);
      emitAmbientPulse(0.6, 'click');
      return;
    }

    const prev = navStack.pop();
    if (prev && appMap.has(prev.app) && prev.app !== activeApp) {
      playSound('tick');
      emitAmbientPulse(0.6, 'click');
      engineOpenApp(prev.app, { pushHistory: false, subLaunch: prev.subLaunch });
      return;
    }

    if (activeApp !== 'home' && appMap.has('home')) {
      playSound('tick');
      emitAmbientPulse(0.65, 'click');
      engineOpenApp('home', { pushHistory: false });
      return;
    }

    playSound('microTick');
  }

  // Activate initial app
  opts.screenEl.dataset.hhMode = activeApp;
  viewMap.forEach((el, id) => {
    el.dataset.active = String(id === activeApp);
  });
  proc.setForeground(activeApp);
  syncDaemonIndicators();
  syncDrawerDom();
  syncDrawerChrome();
  appMap.get(activeApp)?.onActivate?.(activeSubLaunch);
  if (bootEl) {
    bootSeq.play(false);
  }

  return {
    host,

    getActiveApp() {
      return activeApp;
    },

    getActiveController() {
      return appMap.get(activeApp);
    },

    openApp: engineOpenApp,

    goBack: engineGoBack,

    handleDpad(dir: LizOsDir) {
      if (signal.aborted) return;
      if (bootSeq.isPlaying()) {
        bootSeq.skip();
        return;
      }
      if (drawerOpen) {
        const appsList = getDrawerMeta();
        if (dir === 'left') {
          setDrawerOpen(false, true);
          emitAmbientPulse(0.6, 'click');
          return;
        }
        if (dir === 'right') {
          const targetMeta = appsList[drawerIdx];
          if (targetMeta) {
            playSound('latch');
            emitAmbientPulse(0.85, 'latch');
            engineOpenApp(targetMeta.id, { pushHistory: true });
          }
          return;
        }
        const delta = dir === 'up' ? -1 : 1;
        if (appsList.length > 0) {
          drawerIdx = (drawerIdx + delta + appsList.length) % appsList.length;
          syncDrawerDom();
          playSound('tick');
          emitAmbientPulse(0.45, 'tick');
        }
        return;
      }

      const ctrl = appMap.get(activeApp);
      const handled = ctrl?.onDpad?.(dir) ?? false;
      if (!handled && dir === 'left') {
        engineGoBack();
      }
    },

    handleDpadHold(dir: 'left' | 'right', held: boolean) {
      if (signal.aborted || drawerOpen || bootSeq.isPlaying()) return;
      appMap.get(activeApp)?.onDpadHold?.(dir, held);
    },

    handleConfirm() {
      if (signal.aborted) return;
      if (bootSeq.isPlaying()) {
        bootSeq.skip();
        return;
      }
      if (drawerOpen) {
        const targetMeta = getDrawerMeta()[drawerIdx];
        if (targetMeta) {
          playSound('latch');
          emitAmbientPulse(0.85, 'latch');
          engineOpenApp(targetMeta.id, { pushHistory: true });
        }
        return;
      }
      appMap.get(activeApp)?.onConfirm?.();
    },

    handleBack() {
      if (signal.aborted || cancelLaunch()) return;
      if (bootSeq.isPlaying()) {
        bootSeq.skip();
        return;
      }
      if (drawerOpen) {
        setDrawerOpen(false, true);
        emitAmbientPulse(0.6, 'click');
        return;
      }
      const handled = appMap.get(activeApp)?.onBack?.() ?? false;
      if (!handled) {
        engineGoBack();
      }
    },

    handleKeyDown(e: KeyboardEvent): boolean {
      if (signal.aborted) return false;
      if (bootSeq.isPlaying()) {
        e.preventDefault();
        e.stopPropagation();
        bootSeq.skip();
        return true;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return false;
      }

      if (!drawerOpen) {
        const handledByApp = appMap.get(activeApp)?.onKeyDown?.(e) ?? false;
        if (handledByApp) return true;
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.handleDpad('up');
        return true;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.handleDpad('down');
        return true;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.handleDpad('left');
        return true;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.handleDpad('right');
        return true;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        if (target?.tagName === 'BUTTON' || target?.tagName === 'A') return false;
        e.preventDefault();
        this.handleConfirm();
        return true;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        this.handleBack();
        return true;
      }
      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        if (drawerOpen) setDrawerOpen(false, false);
        if (activeApp === 'term') {
          engineGoBack();
        } else {
          playSound('tick');
          emitAmbientPulse(0.8, 'click');
          engineOpenApp('term', { pushHistory: true });
        }
        return true;
      }
      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        emitAmbientPulse(0.8, 'click');
        setDrawerOpen(!drawerOpen, true);
        return true;
      }

      return false;
    },

    handleKeyUp(e: KeyboardEvent) {
      if (signal.aborted || drawerOpen) return;
      appMap.get(activeApp)?.onKeyUp?.(e);
    },

    getOsd(action: string, fallback = ''): string {
      if (drawerOpen) {
        if (action === 'up' || action === 'down') return 'NAV ↑↓ · 选择应用模块';
        if (action === 'right' || action === 'exec') return 'ENT · 启动选中应用';
        if (action === 'left' || action === 'return' || action === 'menu') {
          return 'BACK · 关闭应用抽屉';
        }
        return fallback;
      }
      return appMap.get(activeApp)?.getOsd?.(action) ?? fallback;
    },

    showOsd: applyOsd,

    toggleDrawer(open?: boolean) {
      if (bootSeq.isPlaying()) {
        bootSeq.skip();
        return;
      }
      const next = open ?? !drawerOpen;
      setDrawerOpen(next, true);
    },

    isDrawerOpen() {
      return drawerOpen;
    },

    destroy,
  };
}
