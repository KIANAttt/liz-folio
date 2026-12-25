import { emitAmbientPulse } from '@/lib/ambient-canvas';
import { isSafeStatsUrl } from '@/lib/lizos/daemons/statsDaemon';
import { escHtml } from '@/lib/lizos/ui/primitives';
import { playSound } from '@/lib/sound';
import type {
  LizOsAppController,
  LizOsDir,
  LizOsHostApi,
  StatsLens,
  StatsState,
} from '@/lib/lizos/types';

const STATS_STYLE_ID = 'lizos-stats-css';

const LENS_ITEMS: ReadonlyArray<{ id: StatsLens; num: string; label: string }> = [
  { id: 'activity', num: '01', label: 'ACT' },
  { id: 'languages', num: '02', label: 'STK' },
  { id: 'repos', num: '03', label: 'REP' },
] as const;

const LANG_COLORS: readonly string[] = ['#E05320', '#F5F7FA', '#8E99A8', '#394150'] as const;

function ensureStatsStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STATS_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STATS_STYLE_ID;
  style.textContent = `
    .lizos-stats {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 6px;
      flex: 1 1 auto;
      min-height: 0;
      height: 100%;
      width: 100%;
      background: #07080A;
      color: #F5F7FA;
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-variant-numeric: tabular-nums;
      user-select: none;
    }
    .lizos-stats-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      height: 18px;
      padding-bottom: 4px;
      border-bottom: 1px solid #171A21;
      flex-shrink: 0;
    }
    .lizos-stats-tabs {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-width: 0;
    }
    .lizos-stats-tab {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      height: 15px;
      padding: 0 5px;
      border-radius: 999px;
      border: 1px solid rgba(109, 118, 132, 0.28);
      background: transparent;
      color: #6D7684;
      font-family: inherit;
      font-size: 7.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      line-height: 1;
      cursor: pointer;
      transition: border-color 100ms ease, color 100ms ease;
    }
    .lizos-stats-tab:hover {
      border-color: #9AA5B4;
      color: #F5F7FA;
    }
    .lizos-stats-tab[data-active="true"] {
      border-color: #E05320;
      color: #FFFFFF;
    }
    .lizos-stats-tab[data-active="true"] .lizos-stats-tab-num {
      color: #E05320;
    }
    .lizos-stats-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 15px;
      padding: 0 6px;
      border-radius: 999px;
      border: 1px solid rgba(109, 118, 132, 0.3);
      background: transparent;
      color: #8E99A8;
      font-family: inherit;
      font-size: 7.5px;
      font-weight: 700;
      letter-spacing: 0.08em;
      line-height: 1;
      max-width: 82px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
      flex-shrink: 0;
    }
    .lizos-stats-badge[data-live="true"] {
      border-color: #E05320;
      color: #E05320;
    }
    .lizos-stats-badge-dot {
      width: 4px;
      height: 4px;
      border-radius: 999px;
      background: #525B69;
      flex-shrink: 0;
    }
    .lizos-stats-badge[data-live="true"] .lizos-stats-badge-dot {
      background: #E05320;
      box-shadow: 0 0 5px #E05320;
    }
    .lizos-stats-stage {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
    }
    .lizos-stats-panel {
      display: none;
      flex: 1 1 auto;
      min-height: 0;
      flex-direction: column;
      justify-content: space-between;
      gap: 5px;
    }
    .lizos-stats-panel[data-active="true"] {
      display: flex;
    }
    .lizos-stats-hero {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex-shrink: 0;
    }
    .lizos-stats-hero-row {
      display: flex;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
    }
    .lizos-stats-num {
      font-size: 24px;
      font-weight: 700;
      line-height: 0.98;
      letter-spacing: -0.02em;
      color: #FFFFFF;
    }
    .lizos-stats-unit {
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 0.12em;
      color: #E05320;
    }
    .lizos-stats-sub {
      font-size: 8px;
      font-weight: 600;
      letter-spacing: 0.08em;
      color: #8E99A8;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lizos-stats-canvas-wrap {
      position: relative;
      flex: 1 1 auto;
      min-height: 0;
      width: 100%;
      border: 1px solid #14171D;
      border-radius: 3px;
      background: #07080A;
      overflow: hidden;
    }
    .lizos-stats-canvas {
      display: block;
      width: 100%;
      height: 100%;
    }
    .lizos-stats-segbar {
      display: flex;
      width: 100%;
      height: 6px;
      border-radius: 2px;
      overflow: hidden;
      gap: 1.5px;
      background: #07080A;
      flex-shrink: 0;
    }
    .lizos-stats-seg {
      display: block;
      height: 100%;
      border-radius: 1px;
    }
    .lizos-stats-lang-list {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 5px;
    }
    .lizos-stats-lang-row {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 9.5px;
      line-height: 1.2;
    }
    .lizos-stats-lang-rank {
      font-size: 8px;
      font-weight: 600;
      color: #525B69;
      flex-shrink: 0;
    }
    .lizos-stats-lang-row[data-top="true"] .lizos-stats-lang-rank {
      color: #E05320;
    }
    .lizos-stats-lang-name {
      width: 44px;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: #F5F7FA;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 0;
    }
    .lizos-stats-lang-track {
      flex: 1 1 auto;
      height: 4px;
      border-radius: 999px;
      background: #14171D;
      overflow: hidden;
    }
    .lizos-stats-lang-fill {
      display: block;
      height: 100%;
      border-radius: 999px;
    }
    .lizos-stats-lang-pct {
      width: 30px;
      text-align: right;
      font-weight: 700;
      color: #9AA5B4;
      flex-shrink: 0;
    }
    .lizos-stats-lang-row[data-top="true"] .lizos-stats-lang-pct {
      color: #FFFFFF;
    }
    .lizos-stats-repo-list {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 3px;
    }
    .lizos-stats-repo-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      width: 100%;
      padding: 5px 4px 5px 9px;
      border: 0;
      background: transparent;
      box-shadow: inset 3px 0 0 transparent;
      color: #6D7684;
      font-family: inherit;
      text-align: left;
      cursor: pointer;
      transition: color 100ms ease, box-shadow 100ms ease;
    }
    .lizos-stats-repo-row:hover {
      color: #C7D0DC;
    }
    .lizos-stats-repo-row[data-active="true"] {
      color: #FFFFFF;
      box-shadow: inset 3px 0 0 #E05320;
    }
    .lizos-stats-repo-main {
      display: flex;
      flex-direction: column;
      gap: 1px;
      min-width: 0;
      flex: 1 1 auto;
    }
    .lizos-stats-repo-name {
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.04em;
      line-height: 1.15;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lizos-stats-repo-desc {
      font-size: 7.5px;
      color: #525B69;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lizos-stats-repo-row[data-active="true"] .lizos-stats-repo-desc {
      color: #8E99A8;
    }
    .lizos-stats-repo-meta {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 8px;
      font-weight: 700;
      letter-spacing: 0.06em;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .lizos-stats-repo-star {
      color: #8E99A8;
    }
    .lizos-stats-repo-row[data-active="true"] .lizos-stats-repo-star {
      color: #E05320;
    }
    .lizos-stats-repo-lang {
      padding: 1px 4px;
      border: 1px solid #1E222B;
      border-radius: 2px;
      color: #8E99A8;
      font-size: 7px;
    }
    .lizos-stats-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding-top: 3px;
      border-top: 1px solid #171A21;
      font-size: 7.5px;
      letter-spacing: 0.08em;
      color: #525B69;
      flex-shrink: 0;
    }
    .lizos-stats button:focus-visible {
      outline: 1px solid #E05320;
      outline-offset: -1px;
    }
    @media (prefers-reduced-motion: reduce) {
      .lizos-stats-tab,
      .lizos-stats-repo-row {
        transition: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function formatNumber(n: number): string {
  try {
    return Math.round(n).toLocaleString('en-US');
  } catch {
    return String(Math.round(n));
  }
}

export function createStatsApp(): LizOsAppController {
  let host: LizOsHostApi | null = null;
  let rootEl: HTMLElement | null = null;
  let active = false;
  let destroyed = false;
  let repoIdx = 0;

  let tabBtns: HTMLButtonElement[] = [];
  let badgeBtn: HTMLButtonElement | null = null;
  let badgeTextEl: HTMLElement | null = null;
  let panelEls: Record<StatsLens, HTMLElement | null> = {
    activity: null,
    languages: null,
    repos: null,
  };
  let heroNumEl: HTMLElement | null = null;
  let heroUnitEl: HTMLElement | null = null;
  let heroSubEl: HTMLElement | null = null;
  let canvasEl: HTMLCanvasElement | null = null;
  let langHeroEl: HTMLElement | null = null;
  let langPctEl: HTMLElement | null = null;
  let langSubEl: HTMLElement | null = null;
  let segBarEl: HTMLElement | null = null;
  let langListEl: HTMLElement | null = null;
  let repoListEl: HTMLElement | null = null;
  let footLeftEl: HTMLElement | null = null;
  let footRightEl: HTMLElement | null = null;

  let unsubStats: (() => void) | null = null;
  let resizeObs: ResizeObserver | null = null;
  let drawRaf: number | null = null;

  function drawActivityCanvas(st: StatsState): void {
    if (!canvasEl || destroyed) return;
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
    ctx.clearRect(0, 0, w, h);

    const padX = 6;
    const padY = 5;
    const innerW = Math.max(40, w - padX * 2);
    const barSectionH = Math.max(18, Math.floor((h - padY * 2) * 0.34));
    const gridTop = padY + barSectionH + 6;
    const gridH = Math.max(20, h - gridTop - padY);

    // 1. Top monthly bar chart
    const months = st.monthlyActivity;
    const maxMonth = Math.max(1, ...months);
    let peakMonthIdx = 0;
    months.forEach((v, i) => {
      if (v >= (months[peakMonthIdx] ?? 0)) peakMonthIdx = i;
    });

    const barSlot = innerW / months.length;
    const barW = Math.max(3, Math.floor(barSlot * 0.62));
    const barBaseY = padY + barSectionH;

    // Subtle baseline rule
    ctx.fillStyle = '#171A21';
    ctx.fillRect(padX, barBaseY, innerW, 1);

    months.forEach((val, i) => {
      const ratio = val > 0 ? Math.max(0.12, val / maxMonth) : 0.06;
      const bh = Math.max(2, Math.round((barSectionH - 2) * ratio));
      const bx = Math.round(padX + i * barSlot + (barSlot - barW) * 0.5);
      const by = barBaseY - bh;
      ctx.fillStyle =
        val <= 0 ? '#14171D' : i === peakMonthIdx ? '#E05320' : '#F5F7FA';
      ctx.fillRect(bx, by, barW, bh);
    });

    // 2. Bottom 24×7 dot-matrix contribution grid
    const weeks = st.recentWeeks.slice(-24);
    const cols = 24;
    const rows = 7;
    const pitchX = innerW / cols;
    const pitchY = gridH / rows;
    const dotSize = Math.max(2, Math.min(4.8, Math.min(pitchX, pitchY) * 0.68));
    const startX = padX + (innerW - cols * pitchX) * 0.5 + (pitchX - dotSize) * 0.5;
    const startY = gridTop + (gridH - rows * pitchY) * 0.5 + (pitchY - dotSize) * 0.5;

    const dotPalette: readonly string[] = ['#14171D', '#272D38', '#6D7684', '#F5F7FA', '#E05320'];

    for (let c = 0; c < cols; c++) {
      const col = weeks[c] ?? [0, 0, 0, 0, 0, 0, 0];
      for (let r = 0; r < rows; r++) {
        const level = Math.max(0, Math.min(4, Math.round(col[r] ?? 0)));
        ctx.fillStyle = dotPalette[level] ?? '#14171D';
        const dx = Math.round(startX + c * pitchX);
        const dy = Math.round(startY + r * pitchY);
        ctx.fillRect(dx, dy, Math.round(dotSize), Math.round(dotSize));
      }
    }

    ctx.restore();
  }

  function scheduleCanvasDraw(): void {
    if (destroyed || !active || !host || typeof window === 'undefined') return;
    if (drawRaf !== null) return;
    drawRaf = window.requestAnimationFrame(() => {
      drawRaf = null;
      if (!destroyed && active && host) {
        const st = host.stats.getState();
        if (st.lens === 'activity') {
          drawActivityCanvas(st);
        }
      }
    });
  }

  function syncChrome(st: StatsState): void {
    if (!host || !active) return;
    const lensTag = st.lens === 'activity' ? 'ACT' : st.lens === 'languages' ? 'STK' : 'REP';
    host.setModeLabel(`STATS · ${lensTag}`);
  }

  function render(): void {
    if (!host || destroyed) return;
    const st = host.stats.getState();

    tabBtns.forEach((btn) => {
      const isAct = btn.dataset.statsLens === st.lens;
      btn.dataset.active = String(isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });

    if (badgeBtn && badgeTextEl) {
      badgeBtn.dataset.live = String(st.source === 'github' || st.syncing);
      badgeTextEl.textContent = st.syncing
        ? 'SYNC...'
        : st.source === 'github' && st.handle
          ? `@${st.handle}`
          : 'LOCAL';
    }

    (['activity', 'languages', 'repos'] as const).forEach((lens) => {
      const el = panelEls[lens];
      if (el) el.dataset.active = String(st.lens === lens);
    });

    // Activity view
    if (heroNumEl) heroNumEl.textContent = formatNumber(st.events);
    if (heroUnitEl) heroUnitEl.textContent = st.source === 'github' ? 'GH EVENTS' : 'EVENTS';
    if (heroSubEl) {
      heroSubEl.textContent =
        st.source === 'github'
          ? `${st.recentCommits} COMMITS · ${st.publicRepos} REPOS · ${st.totalStars}★`
          : `${st.streak}D STREAK · ${st.activeDays}D ACTIVE · ${host?.payload?.exposure.records ?? 0} REC`;
    }
    if (st.lens === 'activity') {
      scheduleCanvasDraw();
    }

    // Languages view
    const topLang = st.languages[0] ?? { name: 'Python', pct: 44 };
    if (langHeroEl) langHeroEl.textContent = topLang.name;
    if (langPctEl) langPctEl.textContent = `${topLang.pct}%`;
    if (langSubEl) {
      langSubEl.textContent =
        st.source === 'github'
          ? `@${st.handle} · ${st.publicRepos} REPOS`
          : `PRIMARY STACK · ${st.languages.length} LANGS`;
    }
    if (segBarEl) {
      segBarEl.innerHTML = st.languages
        .map((l, i) => {
          const color = LANG_COLORS[i] ?? '#394150';
          return `<span class="lizos-stats-seg" style="width:${Math.max(4, l.pct)}%;background:${color};"></span>`;
        })
        .join('');
    }
    if (langListEl) {
      langListEl.innerHTML = st.languages
        .map((l, i) => {
          const color = LANG_COLORS[i] ?? '#394150';
          return `
            <div class="lizos-stats-lang-row" data-top="${i === 0 ? 'true' : 'false'}">
              <span class="lizos-stats-lang-rank">0${i + 1}</span>
              <span class="lizos-stats-lang-name">${escHtml(l.name)}</span>
              <span class="lizos-stats-lang-track">
                <span class="lizos-stats-lang-fill" style="width:${Math.min(100, Math.max(4, l.pct))}%;background:${color};"></span>
              </span>
              <span class="lizos-stats-lang-pct">${l.pct}%</span>
            </div>
          `;
        })
        .join('');
    }

    // Repos view
    const repos = st.repos.slice(0, 4);
    if (repos.length > 0) {
      repoIdx = Math.max(0, Math.min(repos.length - 1, repoIdx));
    } else {
      repoIdx = 0;
    }
    if (repoListEl) {
      repoListEl.innerHTML = repos
        .map((r, i) => {
          const isAct = i === repoIdx;
          const rightBadge =
            st.source === 'github' || r.stars > 0
              ? `★ ${r.stars}`
              : r.status || 'OPEN';
          return `
            <button
              type="button"
              role="option"
              class="lizos-stats-repo-row"
              data-stats-repo="${i}"
              data-active="${isAct ? 'true' : 'false'}"
              aria-selected="${isAct ? 'true' : 'false'}"
            >
              <span class="lizos-stats-repo-main">
                <span class="lizos-stats-repo-name">${escHtml(r.name)}</span>
                <span class="lizos-stats-repo-desc">${escHtml(r.desc)}</span>
              </span>
              <span class="lizos-stats-repo-meta">
                <span class="lizos-stats-repo-star">${escHtml(rightBadge)}</span>
                <span class="lizos-stats-repo-lang">${escHtml(r.lang)}</span>
              </span>
            </button>
          `;
        })
        .join('');
    }

    if (footLeftEl && footRightEl) {
      if (st.error) {
        footLeftEl.textContent = st.error;
      } else if (st.lens === 'repos') {
        footLeftEl.textContent = '↑↓ SELECT · ENT OPEN';
      } else {
        footLeftEl.textContent = st.source === 'github' ? `GH · ${st.followers} FOLLOWERS` : '←→ LENS · ENT SYNC';
      }
      footRightEl.textContent = st.source === 'github' ? 'LIVE CACHE 15M' : 'TELEMETRY V2';
    }

    syncChrome(st);
  }

  function openRepoAt(idx: number): void {
    if (!host) return;
    const st = host.stats.getState();
    const repo = st.repos[idx];
    if (!repo || !isSafeStatsUrl(repo.url)) return;
    playSound('latch');
    emitAmbientPulse(0.85, 'latch');
    if (repo.url.startsWith('/')) {
      host.navigate(repo.url);
    } else {
      window.open(repo.url, '_blank', 'noopener,noreferrer');
    }
  }

  return {
    id: 'stats',

    mount(container, hostApi) {
      ensureStatsStyles();
      host = hostApi;
      rootEl = container;
      container.className = 'lizos-app-view lizos-stats';
      container.removeAttribute('style');

      container.innerHTML = `
        <div class="lizos-stats-bar">
          <div class="lizos-stats-tabs" role="tablist" aria-label="Stats lenses">
            ${LENS_ITEMS.map(
              (item) => `
                <button
                  type="button"
                  role="tab"
                  class="lizos-stats-tab"
                  data-stats-lens="${item.id}"
                  data-active="false"
                  aria-selected="false"
                >
                  <span class="lizos-stats-tab-num">${item.num}</span>
                  <span>${item.label}</span>
                </button>
              `
            ).join('')}
          </div>
          <button type="button" class="lizos-stats-badge" data-stats-sync data-live="false" title="Sync GitHub telemetry">
            <span class="lizos-stats-badge-dot" aria-hidden="true"></span>
            <span data-stats-badge-text>LOCAL</span>
          </button>
        </div>

        <div class="lizos-stats-stage">
          <div class="lizos-stats-panel" data-stats-panel="activity" data-active="true">
            <div class="lizos-stats-hero">
              <div class="lizos-stats-hero-row">
                <span class="lizos-stats-num" data-stats-hero-num>1,842</span>
                <span class="lizos-stats-unit" data-stats-hero-unit>EVENTS</span>
              </div>
              <div class="lizos-stats-sub" data-stats-hero-sub>44D STREAK · 268D ACTIVE</div>
            </div>
            <div class="lizos-stats-canvas-wrap">
              <canvas class="lizos-stats-canvas" data-stats-canvas aria-label="12个月柱状图与24周贡献矩阵"></canvas>
            </div>
          </div>

          <div class="lizos-stats-panel" data-stats-panel="languages" data-active="false">
            <div class="lizos-stats-hero">
              <div class="lizos-stats-hero-row">
                <span class="lizos-stats-num" data-stats-lang-hero>TS</span>
                <span class="lizos-stats-num" style="color:#E05320;" data-stats-lang-pct>44%</span>
              </div>
              <div class="lizos-stats-sub" data-stats-lang-sub>PRIMARY STACK · 4 LANGS</div>
            </div>
            <div class="lizos-stats-segbar" data-stats-segbar aria-hidden="true"></div>
            <div class="lizos-stats-lang-list" data-stats-lang-list></div>
          </div>

          <div class="lizos-stats-panel" data-stats-panel="repos" data-active="false">
            <div class="lizos-stats-repo-list" role="listbox" aria-label="Repositories" data-stats-repo-list></div>
          </div>
        </div>

        <div class="lizos-stats-foot">
          <span data-stats-foot-left>←→ LENS · ENT SYNC</span>
          <span data-stats-foot-right>TELEMETRY V2</span>
        </div>
      `;

      tabBtns = [...container.querySelectorAll<HTMLButtonElement>('[data-stats-lens]')];
      badgeBtn = container.querySelector<HTMLButtonElement>('[data-stats-sync]');
      badgeTextEl = container.querySelector<HTMLElement>('[data-stats-badge-text]');
      panelEls = {
        activity: container.querySelector<HTMLElement>('[data-stats-panel="activity"]'),
        languages: container.querySelector<HTMLElement>('[data-stats-panel="languages"]'),
        repos: container.querySelector<HTMLElement>('[data-stats-panel="repos"]'),
      };
      heroNumEl = container.querySelector<HTMLElement>('[data-stats-hero-num]');
      heroUnitEl = container.querySelector<HTMLElement>('[data-stats-hero-unit]');
      heroSubEl = container.querySelector<HTMLElement>('[data-stats-hero-sub]');
      canvasEl = container.querySelector<HTMLCanvasElement>('[data-stats-canvas]');
      langHeroEl = container.querySelector<HTMLElement>('[data-stats-lang-hero]');
      langPctEl = container.querySelector<HTMLElement>('[data-stats-lang-pct]');
      langSubEl = container.querySelector<HTMLElement>('[data-stats-lang-sub]');
      segBarEl = container.querySelector<HTMLElement>('[data-stats-segbar]');
      langListEl = container.querySelector<HTMLElement>('[data-stats-lang-list]');
      repoListEl = container.querySelector<HTMLElement>('[data-stats-repo-list]');
      footLeftEl = container.querySelector<HTMLElement>('[data-stats-foot-left]');
      footRightEl = container.querySelector<HTMLElement>('[data-stats-foot-right]');

      tabBtns.forEach((btn) => {
        btn.addEventListener(
          'click',
          () => {
            const lens = btn.dataset.statsLens as StatsLens | undefined;
            if (!lens) return;
            hostApi.stats.setLens(lens);
            playSound('tick');
            emitAmbientPulse(0.45, 'tick');
            hostApi.focusChassis();
          },
          { signal: hostApi.signal }
        );
      });

      badgeBtn?.addEventListener(
        'click',
        () => {
          playSound('latch');
          emitAmbientPulse(0.75, 'latch');
          void hostApi.stats.syncGithub();
          hostApi.focusChassis();
        },
        { signal: hostApi.signal }
      );

      repoListEl?.addEventListener(
        'click',
        (e) => {
          const btn = (e.target as Element | null)?.closest<HTMLButtonElement>('[data-stats-repo]');
          if (!btn) return;
          const idx = Number(btn.dataset.statsRepo);
          if (Number.isFinite(idx)) {
            repoIdx = idx;
            render();
            openRepoAt(idx);
            hostApi.focusChassis();
          }
        },
        { signal: hostApi.signal }
      );

      if (typeof ResizeObserver !== 'undefined' && canvasEl) {
        resizeObs = new ResizeObserver(() => {
          if (active && !destroyed) scheduleCanvasDraw();
        });
        resizeObs.observe(canvasEl);
      }

      unsubStats = hostApi.stats.subscribe(() => {
        if (!destroyed) render();
      });

      render();
    },

    onActivate() {
      active = true;
      render();
      scheduleCanvasDraw();
    },

    onDeactivate() {
      active = false;
      if (drawRaf !== null) {
        window.cancelAnimationFrame(drawRaf);
        drawRaf = null;
      }
    },

    onDpad(dir: LizOsDir): boolean {
      if (!host) return false;
      if (dir === 'left' || dir === 'right') {
        host.stats.cycleLens(dir === 'left' ? -1 : 1);
        playSound('tick');
        emitAmbientPulse(0.45, 'tick');
        return true;
      }
      if (dir === 'up' || dir === 'down') {
        const st = host.stats.getState();
        if (st.lens === 'repos' && st.repos.length > 0) {
          const delta = dir === 'up' ? -1 : 1;
          repoIdx = (repoIdx + delta + st.repos.length) % st.repos.length;
          render();
          playSound('tick');
          emitAmbientPulse(0.35, 'tick');
          return true;
        }
      }
      return false;
    },

    onConfirm(): boolean {
      if (!host) return false;
      const st = host.stats.getState();
      if (st.lens === 'repos') {
        openRepoAt(repoIdx);
        return true;
      }
      playSound('latch');
      emitAmbientPulse(0.75, 'latch');
      void host.stats.syncGithub();
      return true;
    },

    onBack(): boolean {
      return false;
    },

    getOsd(action: string): string | null {
      const st = host?.stats.getState();
      if (action === 'left' || action === 'right') return 'NAV ←→ · 切换统计视图 (ACT/STK/REP)';
      if (action === 'up' || action === 'down') {
        return st?.lens === 'repos' ? 'NAV ↑↓ · 选择仓库项目' : 'NAV ←→ · 切换统计维度';
      }
      if (action === 'exec') {
        return st?.lens === 'repos' ? 'ENT · 打开选中仓库' : 'ENT · 同步 GitHub 遥测';
      }
      if (action === 'return') return 'BACK · 返回 MAIN 主屏';
      return null;
    },

    getBadgeText(): string {
      if (!host) return '1.8K';
      const st = host.stats.getState();
      if (st.source === 'github' && st.handle) return `@${st.handle}`;
      if (st.events >= 1000) return `${(st.events / 1000).toFixed(1)}K`;
      return String(st.events);
    },

    destroy() {
      destroyed = true;
      active = false;
      if (drawRaf !== null) {
        window.cancelAnimationFrame(drawRaf);
        drawRaf = null;
      }
      resizeObs?.disconnect();
      resizeObs = null;
      unsubStats?.();
      unsubStats = null;
      if (rootEl) rootEl.innerHTML = '';
      rootEl = null;
      tabBtns = [];
      badgeBtn = null;
      badgeTextEl = null;
      panelEls = { activity: null, languages: null, repos: null };
      heroNumEl = null;
      heroUnitEl = null;
      heroSubEl = null;
      canvasEl = null;
      langHeroEl = null;
      langPctEl = null;
      langSubEl = null;
      segBarEl = null;
      langListEl = null;
      repoListEl = null;
      footLeftEl = null;
      footRightEl = null;
      host = null;
    },
  };
}
