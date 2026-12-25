import { emitAmbientPulse } from '@/lib/ambient-canvas';
import { escHtml } from '@/lib/lizos/ui/primitives';
import { playSound } from '@/lib/sound';
import type {
  HandheldFrame,
  LizOsAppController,
  LizOsDir,
  LizOsHostApi,
} from '@/lib/lizos/types';

interface FieldEntry {
  badge: string;
  tag: string;
  title: string;
  meta: string;
  summary: string;
  url: string;
}

interface ExposureEntry {
  code: string;
  tag: string;
  title: string;
  meta: string;
  kind: 'metrics' | 'stack' | 'telemetry';
}

const ARCHIVE_STYLE_ID = 'lizos-archive-css';

function ensureArchiveStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(ARCHIVE_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = ARCHIVE_STYLE_ID;
  style.textContent = `
    .lizos-archive {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 100%;
      min-height: 0;
      width: 100%;
      background: #07080a;
      color: #ffffff;
    }
    .lizos-arch-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 2px 0 6px;
      border-bottom: 1px solid #171a21;
      font-size: 8.5px;
      font-weight: 600;
      letter-spacing: 0.12em;
      color: #6d7684;
      flex-shrink: 0;
    }
    .lizos-arch-head-accent {
      color: #e05320;
      font-variant-numeric: tabular-nums;
    }
    .lizos-arch-list {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 4px;
      padding: 4px 0;
    }
    .lizos-arch-item {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      width: 100%;
      padding: 5px 4px 5px 10px;
      border: 0;
      background: transparent;
      box-shadow: inset 3px 0 0 transparent;
      text-align: left;
      cursor: pointer;
      color: #6d7684;
      transition: color 100ms ease, box-shadow 100ms ease;
    }
    .lizos-arch-item:hover {
      color: #c7d0dc;
    }
    .lizos-arch-item[data-active="true"] {
      color: #ffffff;
      box-shadow: inset 3px 0 0 #e05320;
    }
    .lizos-arch-item:focus-visible,
    .lizos-arch-action:focus-visible {
      outline: 1px solid #e05320;
      outline-offset: -1px;
    }
    .lizos-arch-main {
      display: flex;
      align-items: baseline;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }
    .lizos-arch-code {
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 9px;
      font-weight: 600;
      letter-spacing: 0.08em;
      font-variant-numeric: tabular-nums;
      color: #525b69;
      flex-shrink: 0;
    }
    .lizos-arch-item[data-active="true"] .lizos-arch-code {
      color: #e05320;
    }
    .lizos-arch-name {
      font-size: 13px;
      font-weight: 600;
      line-height: 1.25;
      letter-spacing: 0.03em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .lizos-arch-item[data-level="1"] .lizos-arch-name {
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.01em;
    }
    .lizos-arch-item[data-active="true"] .lizos-arch-name {
      font-weight: 700;
      color: #ffffff;
    }
    .lizos-arch-meta {
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 8.5px;
      letter-spacing: 0.06em;
      font-variant-numeric: tabular-nums;
      color: #525b69;
      flex-shrink: 0;
    }
    .lizos-arch-item[data-active="true"] .lizos-arch-meta {
      color: #e05320;
    }
    .lizos-arch-detail {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 8px;
      padding: 6px 2px 6px 10px;
      box-shadow: inset 3px 0 0 #e05320;
    }
    .lizos-arch-detail-title {
      font-size: 13px;
      font-weight: 700;
      line-height: 1.28;
      color: #ffffff;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .lizos-arch-detail-summary {
      margin: 0;
      font-size: 9.5px;
      line-height: 1.48;
      color: #8e99a8;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .lizos-arch-stat-hero {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .lizos-arch-stat-num {
      font-size: 24px;
      font-weight: 700;
      line-height: 1;
      letter-spacing: -0.02em;
      color: #ffffff;
      font-variant-numeric: tabular-nums;
    }
    .lizos-arch-meter-row {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .lizos-arch-meter-head {
      display: flex;
      justify-content: space-between;
      font-size: 8.5px;
      letter-spacing: 0.08em;
      color: #8e99a8;
      font-variant-numeric: tabular-nums;
    }
    .lizos-arch-meter-track {
      width: 100%;
      height: 2px;
      background: #1a1e26;
      overflow: hidden;
    }
    .lizos-arch-meter-fill {
      display: block;
      height: 100%;
      background: #e05320;
    }
    .lizos-arch-kv {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: 9.5px;
      letter-spacing: 0.06em;
      font-variant-numeric: tabular-nums;
    }
    .lizos-arch-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 0 1px;
      border-top: 1px solid #171a21;
      font-size: 8.5px;
      letter-spacing: 0.08em;
      color: #525b69;
      flex-shrink: 0;
    }
    .lizos-arch-actions {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }
    .lizos-arch-action {
      background: transparent;
      border: 0;
      padding: 0;
      font: inherit;
      letter-spacing: inherit;
      color: #8e99a8;
      cursor: pointer;
    }
    .lizos-arch-action:hover {
      color: #ffffff;
    }
    .lizos-arch-action[data-primary="true"] {
      color: #e05320;
      font-weight: 700;
    }
    @media (prefers-reduced-motion: reduce) {
      .lizos-arch-item {
        transition: none;
      }
    }
  `;
  document.head.appendChild(style);
}

export function createArchiveApp(): LizOsAppController {
  let host: LizOsHostApi | null = null;
  let rootEl: HTMLElement | null = null;
  let active = false;
  let level: 0 | 1 | 2 = 0;
  let activeCh = 0;
  const chCursor = [0, 0, 0, 0];

  const getFrames = (): HandheldFrame[] => {
    const p = host?.payload;
    if (!p) return [];
    if (p.frames && p.frames.length > 0) return p.frames;
    return [
      {
        code: p.selectedCode,
        title: p.selectedTitle,
        summary: p.selectedSummary,
        meta: p.selectedMeta,
        url: p.selectedUrl || '/writing',
        kind: '6×6 FRAME',
      },
    ];
  };

  const getFieldEntries = (): FieldEntry[] => {
    const p = host?.payload;
    if (!p) return [];
    const lab0 = p.labs?.[0];
    const proj0 = p.projects?.[0];
    return [
      {
        badge: p.dailyCode,
        tag: 'LOG',
        title: p.dailyTitle,
        meta: `${p.dailyFullDate || p.dailyDate} · ${p.dailyMood || 'FOCUSED'}`,
        summary: `随笔日志 · ${p.dailyFullDate || p.dailyDate}`,
        url: `/daily#${p.dailyCode.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
      },
      {
        badge: lab0?.code || 'EXP. 01',
        tag: 'LAB',
        title: lab0?.title || '阻尼弹簧与机械棘轮实验台',
        meta: `${lab0?.meta || 'INTERACTION'} · SPECIMEN`,
        summary: lab0?.summary || '阻尼物理与触觉交互实验台',
        url: lab0?.url || '/lab',
      },
      {
        badge: proj0?.vol || p.projectVol,
        tag: proj0?.status || p.projectStatus,
        title: proj0?.title || p.projectTitle,
        meta: `PROJECT · ${proj0?.status || p.projectStatus}`,
        summary: proj0?.tagline || '模块化工程实践',
        url: proj0?.url || '/projects',
      },
    ];
  };

  const getExposureEntries = (): ExposureEntry[] => {
    const p = host?.payload;
    const ev = p?.exposure.events.toLocaleString('en-US') ?? '0';
    const activeDays = p?.exposure.activeDays ?? 0;
    const streak = p?.exposure.streak ?? 0;
    const records = p?.exposure.records ?? 0;
    const langs =
      p?.exposure.languages && p.exposure.languages.length > 0
        ? p.exposure.languages
        : [
            { name: 'Python', pct: 44 },
            { name: 'TypeScript', pct: 32 },
            { name: 'PySpark / SQL', pct: 14 },
          ];
    const topLang = langs[0];
    const langSummary = langs
      .slice(0, 3)
      .map((l) => `${l.name.toUpperCase()} ${l.pct}%`)
      .join(' · ');
    return [
      {
        code: 'METR',
        tag: `${streak}D`,
        title: '年度活跃度统计',
        meta: `${ev} EVENTS · ${activeDays}/${p?.exposure.totalDays ?? 0} DAYS`,
        kind: 'metrics',
      },
      {
        code: 'STCK',
        tag: `${topLang.name.toUpperCase().slice(0, 6)} ${topLang.pct}%`,
        title: '技术栈分布光谱',
        meta: langSummary,
        kind: 'stack',
      },
      {
        code: 'TELE',
        tag: `${records} REC`,
        title: '站点档案遥测',
        meta: `${activeDays}D ACTIVE · ${p?.coords || 'UTC+8 · NODE-07'}`,
        kind: 'telemetry',
      },
    ];
  };

  const getItemCount = (ch: number): number => {
    if (ch === 0) return getFrames().length;
    if (ch === 1) return Math.min(4, host?.payload?.essays.length ?? 0);
    if (ch === 2) return getFieldEntries().length;
    return getExposureEntries().length;
  };

  const syncChromeAndWing = () => {
    if (!host || !active) return;
    const itemIdx = chCursor[activeCh] ?? 0;

    if (level === 0) {
      host.setModeLabel('ARCHIVE');
    } else if (level === 1) {
      host.setModeLabel(`CH·0${activeCh + 1}`);
    } else {
      const focusedCode =
        activeCh === 0
          ? getFrames()[itemIdx]?.code || '01'
          : activeCh === 1
            ? host.payload?.essays[itemIdx]?.code || '02'
            : activeCh === 2
              ? getFieldEntries()[itemIdx]?.badge || '03'
              : getExposureEntries()[itemIdx]?.code || 'STAT';

      host.setModeLabel(`CH·0${activeCh + 1} › ${focusedCode}`);
    }
  };

  const render = () => {
    if (!rootEl || !host) return;
    const p = host.payload;
    if (!p) {
      rootEl.innerHTML = `<div class="lizos-arch-list" style="align-items:center;font-size:9.5px;color:#6d7684;">NO ARCHIVE PAYLOAD</div>`;
      return;
    }

    if (level === 0) {
      const frames = getFrames();
      const essayCount = p.essayCount ?? p.essays.length;
      const rootRows = [
        { code: '01', name: 'SELECTED', meta: `${frames.length} FRM` },
        { code: '02', name: 'WRITING', meta: `${essayCount} ESS` },
        { code: '03', name: 'FIELD', meta: `${getFieldEntries().length} LOG` },
        { code: '04', name: 'EXPOSURE', meta: `${p.exposure.records ?? 0} REC` },
      ];
      rootEl.innerHTML = `
        <div class="lizos-arch-head">
          <span>ARCHIVE // CHANNELS</span>
          <span class="lizos-arch-head-accent">04 CH</span>
        </div>
        <div class="lizos-arch-list" role="listbox" aria-label="Archive channels">
          ${rootRows
            .map((r, i) => {
              const isAct = i === activeCh;
              return `
                <button type="button" role="option" class="lizos-arch-item" data-level="0" data-arch-ch="${i}" data-active="${isAct}" aria-selected="${isAct}">
                  <span class="lizos-arch-main">
                    <span class="lizos-arch-code">${r.code}</span>
                    <span class="lizos-arch-name">${r.name}</span>
                  </span>
                  <span class="lizos-arch-meta">${r.meta}</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <div class="lizos-arch-foot">
          <span>L0 · ROOT</span>
          <span>SYNC: RIGHT WING</span>
        </div>
      `;
      return;
    }

    if (activeCh === 0) {
      const frames = getFrames();
      const safeRow = Math.max(0, Math.min(frames.length - 1, chCursor[0] ?? 0));
      chCursor[0] = safeRow;
      const frame = frames[safeRow];
      if (!frame) return;

      if (level === 2) {
        rootEl.innerHTML = `
          <div class="lizos-arch-head">
            <span>SPEC · ${escHtml(frame.code)}</span>
            <span class="lizos-arch-head-accent">0${safeRow + 1}/0${frames.length}</span>
          </div>
          <div class="lizos-arch-detail">
            <div class="lizos-arch-detail-title">${escHtml(frame.title)}</div>
            <p class="lizos-arch-detail-summary">${escHtml(frame.summary || frame.meta)}</p>
          </div>
          <div class="lizos-arch-foot">
            <button type="button" class="lizos-arch-action" data-arch-back>← LIST</button>
            <span class="lizos-arch-actions">
              <button type="button" class="lizos-arch-action" data-arch-slide="1">SLIDE ↓</button>
              <button type="button" class="lizos-arch-action" data-primary="true" data-arch-open="${escHtml(frame.url)}">OPEN ↗</button>
            </span>
          </div>
        `;
        return;
      }

      const maxVisible = 4;
      const startOffset = safeRow >= maxVisible ? safeRow - maxVisible + 1 : 0;
      const visible = frames.slice(startOffset, startOffset + maxVisible);
      rootEl.innerHTML = `
        <div class="lizos-arch-head">
          <span>01 / SELECTED</span>
          <span class="lizos-arch-head-accent">0${safeRow + 1}/0${frames.length}</span>
        </div>
        <div class="lizos-arch-list" role="listbox" aria-label="Selected frames">
          ${visible
            .map((f, offset) => {
              const realIdx = startOffset + offset;
              const isAct = realIdx === safeRow;
              return `
                <button type="button" role="option" class="lizos-arch-item" data-level="1" data-arch-row="${realIdx}" data-active="${isAct}" aria-selected="${isAct}">
                  <span class="lizos-arch-main">
                    <span class="lizos-arch-code">${escHtml(f.code)}</span>
                    <span class="lizos-arch-name">${escHtml(f.title)}</span>
                  </span>
                  <span class="lizos-arch-meta">→</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <div class="lizos-arch-foot">
          <button type="button" class="lizos-arch-action" data-arch-back>← CHANNELS</button>
          <span>6×6 VIEWFINDER</span>
        </div>
      `;
      return;
    }

    if (activeCh === 1) {
      const list = p.essays.slice(0, 4);
      const essayCount = p.essayCount ?? p.essays.length;
      const safeRow = Math.max(0, Math.min(list.length - 1, chCursor[1] ?? 0));
      chCursor[1] = safeRow;
      const essay = list[safeRow];

      if (level === 2 && essay) {
        rootEl.innerHTML = `
          <div class="lizos-arch-head">
            <span>SPEC · ${escHtml(essay.code)}</span>
            <span class="lizos-arch-head-accent">${escHtml(essay.meta)}</span>
          </div>
          <div class="lizos-arch-detail">
            <div class="lizos-arch-detail-title">${escHtml(essay.title)}</div>
            <p class="lizos-arch-detail-summary">${escHtml(essay.summary || essay.url)}</p>
          </div>
          <div class="lizos-arch-foot">
            <button type="button" class="lizos-arch-action" data-arch-back>← LIST</button>
            <span class="lizos-arch-actions">
              <button type="button" class="lizos-arch-action" data-arch-slide="2">SLIDE ↓</button>
              <button type="button" class="lizos-arch-action" data-primary="true" data-arch-open="${escHtml(essay.url)}">READ ↗</button>
            </span>
          </div>
        `;
        return;
      }

      rootEl.innerHTML = `
        <div class="lizos-arch-head">
          <span>02 / WRITING</span>
          <span class="lizos-arch-head-accent">${essayCount} FILES</span>
        </div>
        <div class="lizos-arch-list" role="listbox" aria-label="Writing essays">
          ${list
            .map((e, i) => {
              const isAct = i === safeRow;
              const dur = escHtml((e.meta || '').trim().replace(/\s*MIN$/i, 'm') || '12m');
              return `
                <button type="button" role="option" class="lizos-arch-item" data-level="1" data-arch-row="${i}" data-active="${isAct}" aria-selected="${isAct}">
                  <span class="lizos-arch-main">
                    <span class="lizos-arch-code">${escHtml(e.code)}</span>
                    <span class="lizos-arch-name">${escHtml(e.title)}</span>
                  </span>
                  <span class="lizos-arch-meta">${dur}</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <div class="lizos-arch-foot">
          <button type="button" class="lizos-arch-action" data-arch-back>← CHANNELS</button>
          <button type="button" class="lizos-arch-action" data-arch-open="/writing">ALL ↗</button>
        </div>
      `;
      return;
    }

    if (activeCh === 2) {
      const entries = getFieldEntries();
      const safeRow = Math.max(0, Math.min(entries.length - 1, chCursor[2] ?? 0));
      chCursor[2] = safeRow;
      const entry = entries[safeRow];

      if (level === 2 && entry) {
        rootEl.innerHTML = `
          <div class="lizos-arch-head">
            <span>SPEC · ${escHtml(entry.badge)}</span>
            <span class="lizos-arch-head-accent">${escHtml(entry.tag)}</span>
          </div>
          <div class="lizos-arch-detail">
            <div class="lizos-arch-detail-title">${escHtml(entry.title)}</div>
            <p class="lizos-arch-detail-summary">${escHtml(entry.summary)}</p>
          </div>
          <div class="lizos-arch-foot">
            <button type="button" class="lizos-arch-action" data-arch-back>← LIST</button>
            <span class="lizos-arch-actions">
              <button type="button" class="lizos-arch-action" data-arch-slide="3">SLIDE ↓</button>
              <button type="button" class="lizos-arch-action" data-primary="true" data-arch-open="${escHtml(entry.url)}">OPEN ↗</button>
            </span>
          </div>
        `;
        return;
      }

      rootEl.innerHTML = `
        <div class="lizos-arch-head">
          <span>03 / FIELD</span>
          <span class="lizos-arch-head-accent">3 LOGS</span>
        </div>
        <div class="lizos-arch-list" role="listbox" aria-label="Field entries">
          ${entries
            .map((e, i) => {
              const isAct = i === safeRow;
              return `
                <button type="button" role="option" class="lizos-arch-item" data-level="1" data-arch-row="${i}" data-active="${isAct}" aria-selected="${isAct}">
                  <span class="lizos-arch-main">
                    <span class="lizos-arch-code">${escHtml(e.badge)}</span>
                    <span class="lizos-arch-name">${escHtml(e.title)}</span>
                  </span>
                  <span class="lizos-arch-meta">${escHtml(e.tag)}</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <div class="lizos-arch-foot">
          <button type="button" class="lizos-arch-action" data-arch-back>← CHANNELS</button>
          <span>LOG · LAB · PROJ</span>
        </div>
      `;
      return;
    }

    // Channel 3: 04 / EXPOSURE
    const expEntries = getExposureEntries();
    const safeRow = Math.max(0, Math.min(expEntries.length - 1, chCursor[3] ?? 0));
    chCursor[3] = safeRow;
    const activeExp = expEntries[safeRow];

    if (level === 2 && activeExp) {
      const eventsFmt = p.exposure.events.toLocaleString('en-US');
      if (activeExp.kind === 'stack') {
        const langs =
          p.exposure.languages && p.exposure.languages.length > 0
            ? p.exposure.languages
            : [
                { name: 'Python', pct: 44 },
                { name: 'TypeScript', pct: 32 },
                { name: 'PySpark / SQL', pct: 14 },
              ];
        const barColors = ['#e05320', '#ffffff', '#6d7684', '#4b5563'];
        const rowsHtml = langs
          .slice(0, 3)
          .map((l, idx) => {
            const bg = barColors[idx] ?? '#6d7684';
            return `
            <div class="lizos-arch-meter-row">
              <div class="lizos-arch-meter-head"><span>${escHtml(l.name.toUpperCase())}</span><span style="color:#ffffff;">${l.pct}%</span></div>
              <div class="lizos-arch-meter-track"><span class="lizos-arch-meter-fill" style="width:${l.pct}%;background:${bg}"></span></div>
            </div>`;
          })
          .join('');
        rootEl.innerHTML = `
          <div class="lizos-arch-head">
            <span>SPEC · STACK MIX</span>
            <span class="lizos-arch-head-accent">52W</span>
          </div>
          <div class="lizos-arch-detail">
            ${rowsHtml}
          </div>
          <div class="lizos-arch-foot">
            <button type="button" class="lizos-arch-action" data-arch-back>← LIST</button>
            <button type="button" class="lizos-arch-action" data-primary="true" data-arch-slide="4">SLIDE 05 ↓</button>
          </div>
        `;
        return;
      }
      if (activeExp.kind === 'telemetry') {
        rootEl.innerHTML = `
          <div class="lizos-arch-head">
            <span>SPEC · TELEMETRY</span>
            <span class="lizos-arch-head-accent">ONLINE</span>
          </div>
          <div class="lizos-arch-detail">
            <div class="lizos-arch-kv"><span style="color:#6d7684;">ACTIVE</span><span style="color:#ffffff;">${p.exposure.activeDays} DAYS</span></div>
            <div class="lizos-arch-kv"><span style="color:#6d7684;">COORDS</span><span style="color:#ffffff;">${escHtml(p.coords)}</span></div>
            <div class="lizos-arch-kv"><span style="color:#6d7684;">RECORDS</span><span style="color:#e05320;">${p.exposure.records ?? 0} ENTRIES</span></div>
          </div>
          <div class="lizos-arch-foot">
            <button type="button" class="lizos-arch-action" data-arch-back>← LIST</button>
            <button type="button" class="lizos-arch-action" data-primary="true" data-arch-slide="4">SLIDE 05 ↓</button>
          </div>
        `;
        return;
      }

      rootEl.innerHTML = `
        <div class="lizos-arch-head">
          <span>SPEC · METRICS</span>
          <span class="lizos-arch-head-accent">${p.exposure.streak}D STREAK</span>
        </div>
        <div class="lizos-arch-detail">
          <div class="lizos-arch-stat-hero">
            <span class="lizos-arch-stat-num">${eventsFmt}</span>
            <span style="font-size:8.5px;color:#8e99a8;font-variant-numeric:tabular-nums;">${p.exposure.activeDays} / ${p.exposure.totalDays} DAYS</span>
          </div>
          <div class="lizos-arch-meter-track"><span class="lizos-arch-meter-fill" style="width:${Math.min(100, Math.round((p.exposure.activeDays / p.exposure.totalDays) * 100))}%"></span></div>
        </div>
        <div class="lizos-arch-foot">
          <button type="button" class="lizos-arch-action" data-arch-back>← LIST</button>
          <button type="button" class="lizos-arch-action" data-primary="true" data-arch-slide="4">SLIDE 05 ↓</button>
        </div>
      `;
      return;
    }

    rootEl.innerHTML = `
      <div class="lizos-arch-head">
        <span>04 / EXPOSURE</span>
        <span class="lizos-arch-head-accent">3 ITEMS</span>
      </div>
      <div class="lizos-arch-list" role="listbox" aria-label="Exposure telemetry">
        ${expEntries
          .map((e, i) => {
            const isAct = i === safeRow;
            return `
              <button type="button" role="option" class="lizos-arch-item" data-level="1" data-arch-row="${i}" data-active="${isAct}" aria-selected="${isAct}">
                <span class="lizos-arch-main">
                  <span class="lizos-arch-code">${e.code}</span>
                  <span class="lizos-arch-name">${e.title}</span>
                </span>
                <span class="lizos-arch-meta">${e.tag}</span>
              </button>
            `;
          })
          .join('')}
      </div>
      <div class="lizos-arch-foot">
        <button type="button" class="lizos-arch-action" data-arch-back>← CHANNELS</button>
        <span>LIVE TELEMETRY</span>
      </div>
    `;
  };

  const executeDetailCta = () => {
    if (!host) return;
    const itemIdx = chCursor[activeCh] ?? 0;
    playSound('click');
    emitAmbientPulse(1.0, 'latch');
    if (activeCh === 0) {
      const frame = getFrames()[itemIdx];
      if (frame?.url) host.navigate(frame.url);
      else host.scrollToSlide(1);
    } else if (activeCh === 1) {
      const essay = host.payload?.essays[itemIdx];
      if (essay?.url) host.navigate(essay.url);
      else host.scrollToSlide(2);
    } else if (activeCh === 2) {
      const entry = getFieldEntries()[itemIdx];
      if (entry?.url) host.navigate(entry.url);
      else host.scrollToSlide(3);
    } else {
      host.scrollToSlide(4);
    }
  };

  const stepDownTree = (): boolean => {
    if (level === 2) {
      level = 1;
      playSound('tick');
      emitAmbientPulse(0.55, 'click');
      syncChromeAndWing();
      render();
      return true;
    }
    if (level === 1) {
      level = 0;
      playSound('tick');
      emitAmbientPulse(0.55, 'click');
      syncChromeAndWing();
      render();
      return true;
    }
    return false;
  };

  const stepUpTree = () => {
    if (level === 0) {
      level = 1;
      playSound('click');
      emitAmbientPulse(0.75, 'latch');
      syncChromeAndWing();
      render();
      return;
    }
    if (level === 1) {
      level = 2;
      playSound('click');
      emitAmbientPulse(0.85, 'latch');
      syncChromeAndWing();
      render();
      return;
    }
    playSound('microTick');
  };

  return {
    id: 'archive',

    mount(container, hostApi) {
      ensureArchiveStyles();
      host = hostApi;
      rootEl = container;
      container.className = 'lizos-app-view lizos-archive';
      container.removeAttribute('style');

      container.addEventListener(
        'click',
        (e) => {
          if (!host) return;
          const target = e.target instanceof Element ? e.target : null;
          if (!target) return;

          const slideBtn = target.closest<HTMLElement>('[data-arch-slide]');
          if (slideBtn) {
            playSound('click');
            emitAmbientPulse(0.9, 'latch');
            host.scrollToSlide(Number(slideBtn.dataset.archSlide || 1));
            host.focusChassis();
            return;
          }

          const openBtn = target.closest<HTMLElement>('[data-arch-open]');
          if (openBtn?.dataset.archOpen) {
            playSound('click');
            emitAmbientPulse(1.0, 'latch');
            host.navigate(openBtn.dataset.archOpen);
            return;
          }

          if (target.closest('[data-arch-back]')) {
            if (!stepDownTree()) host.goBack();
            host.focusChassis();
            return;
          }

          const chBtn = target.closest<HTMLButtonElement>('[data-arch-ch]');
          if (chBtn) {
            activeCh = Number(chBtn.dataset.archCh || 0);
            level = 1;
            playSound('click');
            emitAmbientPulse(0.75, 'latch');
            syncChromeAndWing();
            render();
            host.focusChassis();
            return;
          }

          const rowBtn = target.closest<HTMLButtonElement>('[data-arch-row]');
          if (rowBtn) {
            const rowIdx = Number(rowBtn.dataset.archRow || 0);
            if (rowIdx === (chCursor[activeCh] ?? 0)) {
              level = 2;
              playSound('click');
              emitAmbientPulse(0.85, 'latch');
            } else {
              chCursor[activeCh] = rowIdx;
              playSound('tick');
              emitAmbientPulse(0.45, 'tick');
            }
            syncChromeAndWing();
            render();
            host.focusChassis();
          }
        },
        { signal: hostApi.signal }
      );

      render();
    },

    onActivate(subLaunch?: string) {
      active = true;
      if (subLaunch) {
        const chMatch = /^ch:([0-3])(?::(\d+))?$/.exec(subLaunch.trim());
        const viewMatch = /^view:([0-2])$/.exec(subLaunch.trim());
        if (chMatch) {
          activeCh = Number(chMatch[1]);
          level = 1;
          if (chMatch[2] !== undefined) {
            const count = getItemCount(activeCh);
            const idx = Number(chMatch[2]);
            chCursor[activeCh] = count > 0 ? Math.max(0, Math.min(count - 1, idx)) : 0;
          }
        } else if (viewMatch) {
          level = Number(viewMatch[1]) as 0 | 1 | 2;
        }
      } else {
        level = 0;
      }
      syncChromeAndWing();
      render();
    },

    onDeactivate() {
      active = false;
    },

    onDpad(dir: LizOsDir): boolean {
      if (dir === 'left') {
        return stepDownTree();
      }
      if (dir === 'right') {
        stepUpTree();
        return true;
      }
      const delta = dir === 'up' ? -1 : 1;
      if (level === 0) {
        activeCh = (activeCh + delta + 4) % 4;
        playSound('tick');
        emitAmbientPulse(0.45, 'tick');
        syncChromeAndWing();
        render();
        return true;
      }
      const count = getItemCount(activeCh);
      if (count <= 0) return true;
      chCursor[activeCh] = ((chCursor[activeCh] ?? 0) + delta + count) % count;
      playSound('tick');
      emitAmbientPulse(0.45, 'tick');
      syncChromeAndWing();
      render();
      return true;
    },

    onConfirm(): boolean {
      if (level < 2) {
        stepUpTree();
        return true;
      }
      executeDetailCta();
      return true;
    },

    onBack(): boolean {
      return stepDownTree();
    },

    getOsd(action: string): string | null {
      if (level === 0) {
        if (action === 'up' || action === 'down') return 'NAV ↑↓ · 选择内容频道';
        if (action === 'right' || action === 'exec') return 'ENT / → · 进入频道列表';
        if (action === 'left' || action === 'return') return 'BACK · 返回 MAIN 主屏';
      } else if (level === 1) {
        if (action === 'up' || action === 'down') return 'NAV ↑↓ · 切换条目并同步右翼';
        if (action === 'right' || action === 'exec') return 'ENT / → · 检视规格详情';
        if (action === 'left' || action === 'return') return 'BACK · 返回频道目录';
      } else {
        if (action === 'up' || action === 'down') return 'NAV ↑↓ · 切换上一条/下一条';
        if (action === 'exec') return activeCh === 3 ? 'ENT · 滑入统计展柜' : 'ENT · 打开完整页面';
        if (action === 'left' || action === 'return') return 'BACK · 返回条目列表';
      }
      return null;
    },

    getBadgeText(): string {
      const count = host?.payload?.frames?.length || 4;
      return `${String(count).padStart(2, '0')} CH`;
    },

    destroy() {
      active = false;
      if (rootEl) rootEl.innerHTML = '';
      rootEl = null;
      host = null;
    },
  };
}
