import {
  cycleFxMode,
  emitAmbientPulse,
  FX_MODES,
  getFxMode,
  setFxMode,
  type FxMode,
} from '@/lib/ambient-canvas';
import { escHtml } from '@/lib/lizos/ui/primitives';
import { prefersReducedMotion } from '@/lib/motion';
import {
  getMasterVolume,
  playSound,
  setMasterVolume,
  setSoundEnabled,
  stepMasterVolume,
  toggleSound,
} from '@/lib/sound';
import { formatTimecode } from '@/lib/tape-player';
import type {
  LizOsAppController,
  LizOsDir,
  LizOsHostApi,
} from '@/lib/lizos/types';

const TERM_STYLE_ID = 'lizos-term-css';

const PRESET_COMMANDS = [
  'ps',
  'top',
  'kill',
  'ls',
  'cd',
  'pwd',
  'cat',
  'echo',
  'rm',
  'pet',
  'stats',
  'gh',
  'reboot',
  'open',
  'play',
  'pause',
  'prev',
  'next',
  'theme',
  'fx',
  'vol',
  'sound',
  'neofetch',
  'tetris',
  'mario',
  'arcade',
  'sys',
  'archive',
  'clear',
  'home',
  'exit',
  'help',
] as const;

function ensureTermStyles(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(TERM_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = TERM_STYLE_ID;
  style.textContent = `
    .lizos-term {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      height: 100%;
      min-height: 0;
      width: 100%;
      background: #07080a;
      color: #f5f7fa;
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    }
    .lizos-term-body {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex: 1;
      min-height: 0;
      padding: 2px 0;
      font-size: 11px;
      line-height: 1.38;
      font-variant-numeric: tabular-nums;
      overflow-y: auto;
      overflow-x: hidden;
      scrollbar-width: none;
      -ms-overflow-style: none;
    }
    .lizos-term-body::-webkit-scrollbar {
      display: none;
    }
    .lizos-term-line {
      white-space: pre-wrap;
      word-break: break-word;
      color: #d6dde6;
    }
    .lizos-term-prompt {
      color: #6d7684;
      flex-shrink: 0;
    }
    .lizos-term-path {
      color: #9aa5b4;
    }
    .lizos-term-cmd {
      color: #ffffff;
      font-weight: 600;
    }
    .lizos-term-ok {
      color: #ffffff;
      font-weight: 600;
    }
    .lizos-term-dim {
      color: #6d7684;
    }
    .lizos-term-accent {
      color: #e05320;
      font-weight: 600;
    }
    .lizos-term-err {
      color: #e05320;
    }
    .lizos-term-form {
      display: flex;
      align-items: center;
      gap: 5px;
      padding-top: 5px;
      margin-top: 3px;
      border-top: 1px solid #171a21;
      font-size: 11px;
      line-height: 1.3;
      flex-shrink: 0;
    }
    .lizos-term-input {
      width: 100%;
      min-width: 0;
      background: transparent;
      border: 0;
      outline: none;
      color: #ffffff;
      font-family: inherit;
      font-size: 11px;
      line-height: 1.3;
      caret-color: #e05320;
    }
    .lizos-term-input::placeholder {
      color: #525b69;
    }
    .lizos-term-cursor {
      display: inline-block;
      width: 6px;
      height: 11px;
      border-radius: 1px;
      background: #e05320;
      vertical-align: middle;
      flex-shrink: 0;
      animation: lizos-term-blink 1.05s steps(1) infinite;
    }
    @keyframes lizos-term-blink {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .lizos-term-cursor {
        animation: none;
      }
    }
  `;
  document.head.appendChild(style);
}

function formatCwdLabel(cwd: string): string {
  return cwd === '/' ? '~' : cwd;
}

function promptHtml(cwd: string, cmd: string): string {
  return `<div class="lizos-term-line"><span class="lizos-term-prompt">liz07:<span class="lizos-term-path">${escHtml(formatCwdLabel(cwd))}</span>$</span> <span class="lizos-term-cmd">${escHtml(cmd)}</span></div>`;
}

function getFxLabel(mode: FxMode = getFxMode()): string {
  return FX_MODES.find((m) => m.id === mode)?.label ?? mode.toUpperCase();
}

function stripOuterQuotes(raw: string): string {
  if (
    raw.length >= 2 &&
    ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))
  ) {
    return raw.slice(1, -1);
  }
  return raw;
}

export function createTermApp(): LizOsAppController {
  let host: LizOsHostApi | null = null;
  let rootEl: HTMLElement | null = null;
  let outputEl: HTMLElement | null = null;
  let cwdEl: HTMLElement | null = null;
  let formEl: HTMLFormElement | null = null;
  let inputEl: HTMLInputElement | null = null;

  let active = false;
  let cwd = '/';
  const history: string[] = ['neofetch', 'ps', 'ls', 'help'];
  let histCursor = history.length;
  let presetIdx = 0;
  const streamTimers = new Set<number>();
  let unsubTermExec: (() => void) | null = null;

  const clearStream = () => {
    streamTimers.forEach((id) => window.clearTimeout(id));
    streamTimers.clear();
  };

  const setCwd = (next: string) => {
    cwd = next;
    if (cwdEl) cwdEl.textContent = formatCwdLabel(next);
  };

  const appendLines = (lines: string[]) => {
    if (!outputEl) return;
    clearStream();
    outputEl.insertAdjacentHTML('beforeend', lines.join(''));
    while (outputEl.children.length > 64) {
      outputEl.firstElementChild?.remove();
    }
    outputEl.scrollTop = outputEl.scrollHeight;
  };

  const renderBootBanner = (animate = false) => {
    if (!outputEl) return;
    clearStream();
    const p = host?.payload;
    const pet = host?.pet.getState();
    const lines = [
      promptHtml(cwd, 'uname -a'),
      `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> Liz Folio v2.0 microkernel · ${p?.frames?.length ?? 6} frames</div>`,
      `<div class="lizos-term-line"><span class="lizos-term-accent">&gt;</span> UNIT-07 L${pet?.level ?? 1} ${escHtml(pet?.mood ?? 'IDLE')} · VFS mounted</div>`,
      `<div class="lizos-term-line lizos-term-dim">↑↓ hist · Tab/→ complete · 'help'</div>`,
    ];

    if (!animate || prefersReducedMotion()) {
      outputEl.innerHTML = lines.join('');
      outputEl.scrollTop = outputEl.scrollHeight;
      return;
    }

    outputEl.innerHTML = '';
    lines.forEach((html, idx) => {
      const tid = window.setTimeout(() => {
        streamTimers.delete(tid);
        if (host?.signal.aborted || !outputEl) return;
        outputEl.insertAdjacentHTML('beforeend', html);
        outputEl.scrollTop = outputEl.scrollHeight;
      }, idx * 20);
      streamTimers.add(tid);
    });
  };

  const resolveDirTarget = (target: string): string | null => {
    if (!host) return null;
    const raw = target.trim();
    if (!raw || raw === '~' || raw === '/home/liz07') return '/';
    const resolved = host.vfs.resolve(cwd, raw);
    const st = host.vfs.stat(resolved);
    if (st?.kind === 'dir') return st.path;

    if (cwd === '/' && !raw.startsWith('/')) {
      const archiveSub = host.vfs.resolve('/archive', raw);
      const subStat = host.vfs.stat(archiveSub);
      if (subStat?.kind === 'dir') return subStat.path;
    }
    return null;
  };

  const findCodeMatch = (token: string) => {
    const q = token.trim().toLowerCase();
    const p = host?.payload;
    if (!p || !q) return null;

    const frame = p.frames.find((f) => f.code.toLowerCase() === q);
    if (frame) {
      return {
        code: frame.code,
        title: frame.title,
        meta: frame.meta || frame.kind,
        summary: frame.summary,
        url: frame.url,
      };
    }

    const essay = p.essays.find((e) => e.code.toLowerCase() === q);
    if (essay) {
      return {
        code: essay.code,
        title: essay.title,
        meta: essay.meta,
        summary: essay.summary || essay.url,
        url: essay.url,
      };
    }

    if (p.dailyCode.toLowerCase() === q || q === 'daily') {
      return {
        code: p.dailyCode,
        title: p.dailyTitle,
        meta: `${p.dailyFullDate || p.dailyDate} · ${p.dailyMood}`,
        summary: p.dailyTitle,
        url: `/daily#${p.dailyCode.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
      };
    }

    const lab = p.labs.find((l) => l.code.toLowerCase() === q) || (q === 'lab' ? p.labs[0] : undefined);
    if (lab) {
      return {
        code: lab.code,
        title: lab.title,
        meta: lab.meta,
        summary: lab.summary,
        url: lab.url,
      };
    }

    const proj =
      p.projects.find((pr) => pr.vol.toLowerCase() === q) ||
      (q === 'project' ? p.projects[0] : undefined);
    if (proj) {
      return {
        code: proj.vol,
        title: proj.title,
        meta: proj.status,
        summary: proj.tagline,
        url: proj.url,
      };
    }

    return null;
  };

  const getAutocompleteCandidates = (raw: string): string[] => {
    const p = host?.payload;
    const codes = [
      ...(p?.frames.map((f) => f.code) ?? []),
      ...(p?.essays.map((e) => e.code) ?? []),
      ...(p?.labs.map((l) => l.code) ?? []),
      ...(p?.dailyCode ? [p.dailyCode] : []),
    ];
    const vfsEntries = host ? host.vfs.ls(cwd) : [];
    const vfsNames = vfsEntries.map((e) => (e.kind === 'dir' ? `${e.name}/` : e.name));
    const vfsDirs = vfsEntries.filter((e) => e.kind === 'dir').map((e) => e.name);
    const parts = raw.split(/\s+/);

    if (parts.length <= 1) {
      const prefix = (parts[0] || '').toLowerCase();
      if (!prefix) return [...PRESET_COMMANDS];
      return PRESET_COMMANDS.filter((c) => c.startsWith(prefix));
    }

    const cmd = parts[0]?.toLowerCase() || '';
    const last = (parts[parts.length - 1] || '').toLowerCase();
    let pool: string[];

    if (cmd === 'cd') {
      pool = [...vfsDirs, '..', '~', '/archive', '/lab', '/notes', '/sys', '/arcade'];
    } else if (cmd === 'ls') {
      pool = [...vfsNames, '/', '/archive', '/lab', '/notes', '/sys'];
    } else if (cmd === 'cat' || cmd === 'rm') {
      pool = [...vfsNames, ...codes, '/sys/stats.json', '/notes/readme.txt', '/sys/info', '/sys/pet.json'];
    } else if (cmd === 'kill') {
      pool = ['2', '3', '4', 'tape', 'stats', 'pet'];
    } else if (cmd === 'pet') {
      pool = ['feed', 'ping', 'sleep', 'wake', 'status', 'open'];
    } else if (cmd === 'stats') {
      pool = ['act', 'stack', 'repos', 'status', 'open'];
    } else if (cmd === 'gh') {
      pool = ['reset'];
    } else if (cmd === 'fx') {
      pool = FX_MODES.map((m) => m.id);
    } else if (cmd === 'vol' || cmd === 'sound') {
      pool = ['+', '-', 'mute', 'on', '25', '50', '75', '100'];
    } else if (cmd === 'open') {
      pool = [...codes, 'slide0', 'slide1', 'slide2', 'slide3', 'slide4'];
    } else {
      pool = [...vfsNames, ...codes];
    }

    return pool.filter((item) => item.toLowerCase().startsWith(last));
  };

  const runAutocomplete = () => {
    if (!inputEl) return;
    const val = inputEl.value;
    const trimmedStart = val.trimStart();

    if (!trimmedStart) {
      inputEl.value = PRESET_COMMANDS[presetIdx % PRESET_COMMANDS.length] || 'neofetch';
      presetIdx = (presetIdx + 1) % PRESET_COMMANDS.length;
      inputEl.focus();
      playSound('tick');
      return;
    }

    const parts = trimmedStart.split(/\s+/);
    const candidates = getAutocompleteCandidates(trimmedStart);
    if (candidates.length === 0) {
      playSound('microTick');
      return;
    }

    if (parts.length === 1) {
      const exactIdx = candidates.findIndex((c) => c.toLowerCase() === parts[0]?.toLowerCase());
      const next = exactIdx >= 0 ? candidates[(exactIdx + 1) % candidates.length] : candidates[0];
      if (next) inputEl.value = next;
    } else {
      const last = parts[parts.length - 1] || '';
      const exactIdx = candidates.findIndex((c) => c.toLowerCase() === last.toLowerCase());
      const next = exactIdx >= 0 ? candidates[(exactIdx + 1) % candidates.length] : candidates[0];
      if (next) {
        parts[parts.length - 1] = next;
        inputEl.value = parts.join(' ');
      }
    }
    inputEl.focus();
    playSound('tick');
  };

  const renderPsLines = (header: string, includeStats: boolean): string[] => {
    if (!host) return [header];
    const procs = host.proc.list();
    const lines = [header];
    if (includeStats) {
      const pet = host.pet.getState();
      const stats = host.stats.getState();
      const running = procs.filter((pr) => pr.state === 'RUNNING').length;
      lines.push(
        `<div class="lizos-term-line"><span class="lizos-term-accent">TOP</span> ${running}/${procs.length} RUN · PET L${pet.level} ${pet.energy}% · STATS ${stats.source === 'github' && stats.handle ? `@${escHtml(stats.handle)}` : `${stats.events}E`}</div>`
      );
    }
    lines.push(`<div class="lizos-term-line lizos-term-dim">PID  NAME            STATE    DETAIL</div>`);
    procs.forEach((pr) => {
      const stateCls =
        pr.state === 'RUNNING'
          ? 'lizos-term-accent'
          : pr.state === 'IDLE'
            ? 'lizos-term-ok'
            : 'lizos-term-dim';
      const pidCol = String(pr.pid).padEnd(4, ' ');
      const nameCol = pr.name.padEnd(15, ' ');
      const stCol = pr.state.padEnd(8, ' ');
      lines.push(
        `<div class="lizos-term-line">${escHtml(pidCol)} ${escHtml(nameCol)} <span class="${stateCls}">${escHtml(stCol)}</span> ${escHtml(pr.detail || '')}</div>`
      );
    });
    return lines;
  };

  const runCommand = (rawCmd: string) => {
    if (!host) return;
    const trimmed = rawCmd.trim();
    if (!trimmed) {
      renderBootBanner(false);
      return;
    }

    if (history[history.length - 1] !== trimmed) {
      history.push(trimmed);
      if (history.length > 32) history.shift();
    }
    histCursor = history.length;

    // Emit term:cmd so UNIT-07 earns +5 XP per executed command
    host.bus.emit('term:cmd', { cmd: trimmed });

    const parts = trimmed.split(/\s+/);
    const base = (parts[0] || '').toLowerCase();
    const args = parts.slice(1);
    const arg = args.join(' ').trim();
    const argLower = arg.toLowerCase();
    const header = promptHtml(cwd, trimmed);

    if (base === 'clear') {
      if (outputEl) outputEl.innerHTML = '';
      playSound('tick');
      return;
    }

    if (base === 'home' || base === 'exit' || base === 'back') {
      inputEl?.blur();
      playSound('tick');
      emitAmbientPulse(0.75, 'click');
      if (base === 'home') {
        host.openApp('home', { pushHistory: false });
      } else {
        host.goBack();
      }
      return;
    }

    if (base === 'archive') {
      inputEl?.blur();
      playSound('latch');
      host.openApp('archive', { pushHistory: true });
      return;
    }
    if (base === 'arcade') {
      inputEl?.blur();
      playSound('latch');
      host.openApp('arcade', { pushHistory: true });
      return;
    }
    if (base === 'tetris') {
      inputEl?.blur();
      playSound('latch');
      host.openApp('arcade', { pushHistory: true, subLaunch: 'tetris' });
      return;
    }
    if (base === 'mario') {
      inputEl?.blur();
      playSound('latch');
      host.openApp('arcade', { pushHistory: true, subLaunch: 'mario' });
      return;
    }
    if (base === 'sys') {
      inputEl?.blur();
      playSound('latch');
      host.openApp('sys', { pushHistory: true });
      return;
    }
    if (base === 'boot' || base === 'tp7') {
      playSound('click');
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="lizos-term-accent">→</span> opening TP-7 standby deck...</div>`,
      ]);
      host.openBootDeck();
      return;
    }

    if (base === 'ps' || base === 'top') {
      appendLines(renderPsLines(header, base === 'top'));
      playSound('tick');
      return;
    }

    if (base === 'kill') {
      if (!arg) {
        appendLines([
          header,
          `<div class="lizos-term-line lizos-term-dim">usage: kill &lt;pid|name&gt; (2:tape 3:stats 4:pet)</div>`,
        ]);
        playSound('tick');
        return;
      }
      const res = host.proc.kill(arg);
      playSound(res.ok ? 'latch' : 'tick');
      if (res.ok) emitAmbientPulse(0.8, 'latch');
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="${res.ok ? 'lizos-term-ok' : 'lizos-term-err'}">[${res.ok ? 'OK' : 'ERR'}]</span> ${escHtml(res.msg)}</div>`,
      ]);
      return;
    }

    if (base === 'pwd') {
      appendLines([header, `<div class="lizos-term-line"><span class="lizos-term-ok">${escHtml(cwd)}</span></div>`]);
      playSound('tick');
      return;
    }

    if (base === 'cd') {
      const next = resolveDirTarget(arg);
      if (!next) {
        appendLines([
          header,
          `<div class="lizos-term-line lizos-term-err">cd: no such directory: ${escHtml(arg)}</div>`,
        ]);
        playSound('tick');
        return;
      }
      setCwd(next);
      appendLines([header, `<div class="lizos-term-line lizos-term-dim">cwd → ${escHtml(next)}</div>`]);
      playSound('tick');
      return;
    }

    if (base === 'ls') {
      const targetPath = arg ? host.vfs.resolve(cwd, arg) : cwd;
      const st = host.vfs.stat(targetPath);
      if (!st) {
        appendLines([
          header,
          `<div class="lizos-term-line lizos-term-err">ls: cannot access '${escHtml(arg)}': No such path</div>`,
        ]);
        playSound('tick');
        return;
      }
      if (st.kind === 'file') {
        appendLines([
          header,
          `<div class="lizos-term-line">${escHtml(st.name)} <span class="lizos-term-dim">${st.size}B ${st.readonly ? 'RO' : 'RW'}</span></div>`,
        ]);
        playSound('tick');
        return;
      }
      const entries = host.vfs.ls(st.path);
      if (entries.length === 0) {
        appendLines([header, `<div class="lizos-term-line lizos-term-dim">(empty)</div>`]);
        playSound('tick');
        return;
      }
      const tokens = entries.map((e) =>
        e.kind === 'dir'
          ? `<span class="lizos-term-accent">${escHtml(e.name)}/</span>`
          : `<span class="lizos-term-cmd">${escHtml(e.name)}</span>`
      );
      appendLines([header, `<div class="lizos-term-line">${tokens.join('  ')}</div>`]);
      playSound('tick');
      return;
    }

    if (base === 'cat') {
      if (!arg) {
        appendLines([header, `<div class="lizos-term-line lizos-term-dim">usage: cat &lt;file|code&gt;</div>`]);
        playSound('tick');
        return;
      }
      const vfsTarget =
        argLower === 'readme' || argLower === 'readme.md'
          ? '/notes/readme.txt'
          : host.vfs.resolve(cwd, arg);
      const content = host.vfs.read(vfsTarget);
      if (content !== null) {
        const lines = content.split('\n').slice(0, 28);
        appendLines([
          header,
          ...lines.map((line) => `<div class="lizos-term-line">${escHtml(line || ' ')}</div>`),
        ]);
        playSound('tick');
        return;
      }

      const match = findCodeMatch(argLower);
      if (match) {
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-accent">[${escHtml(match.code)}]</span> ${escHtml(match.title)}</div>`,
          `<div class="lizos-term-line lizos-term-dim">${escHtml(match.meta)} · 'open ${escHtml(match.code)}'</div>`,
        ]);
        playSound('tick');
        return;
      }

      appendLines([
        header,
        `<div class="lizos-term-line lizos-term-err">cat: ${escHtml(arg)}: No such file or code</div>`,
      ]);
      playSound('tick');
      return;
    }

    if (base === 'echo') {
      const redir = /^(.*?)\s*(>>?)\s*(\S+)\s*$/.exec(arg);
      if (!redir) {
        appendLines([header, `<div class="lizos-term-line">${escHtml(stripOuterQuotes(arg))}</div>`]);
        playSound('tick');
        return;
      }
      const text = stripOuterQuotes((redir[1] ?? '').trim());
      const op = redir[2];
      const targetRaw = redir[3] ?? '';
      const resolved = host.vfs.resolve(cwd, targetRaw);
      const ok = op === '>>' ? host.vfs.append(resolved, text) : host.vfs.write(resolved, text);
      playSound(ok ? 'click' : 'tick');
      appendLines([
        header,
        ok
          ? `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> ${op === '>>' ? 'appended' : 'wrote'} ${text.length}B → ${escHtml(resolved)}</div>`
          : `<div class="lizos-term-line lizos-term-err">[ERR] vfs: read-only or invalid path: ${escHtml(resolved)}</div>`,
      ]);
      return;
    }

    if (base === 'rm') {
      if (!arg) {
        appendLines([header, `<div class="lizos-term-line lizos-term-dim">usage: rm &lt;path&gt;</div>`]);
        playSound('tick');
        return;
      }
      const resolved = host.vfs.resolve(cwd, arg);
      const ok = host.vfs.rm(resolved);
      if (ok) {
        playSound('click');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> removed ${escHtml(resolved)}</div>`,
        ]);
        return;
      }
      const st = host.vfs.stat(resolved);
      playSound('tick');
      appendLines([
        header,
        `<div class="lizos-term-line lizos-term-err">rm: ${st?.readonly ? 'read-only' : 'cannot remove'} '${escHtml(resolved)}'</div>`,
      ]);
      return;
    }

    if (base === 'pet') {
      const sub = (args[0] || 'status').toLowerCase();
      if (sub === 'open') {
        inputEl?.blur();
        playSound('latch');
        host.openApp('pet', { pushHistory: true });
        return;
      }
      if (sub === 'feed') {
        const s = host.pet.feed();
        playSound('latch');
        emitAmbientPulse(0.75, 'latch');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-accent">[PET]</span> +15 XP · L${s.level} (${s.xp}/${s.xpMax}) · EN ${s.energy}% · ${s.mood}</div>`,
        ]);
        return;
      }
      if (sub === 'ping') {
        const s = host.pet.ping();
        playSound('click');
        emitAmbientPulse(0.6, 'click');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-accent">[PET]</span> +10 XP · L${s.level} (${s.xp}/${s.xpMax}) · ${s.mood}</div>`,
        ]);
        return;
      }
      if (sub === 'sleep' || sub === 'wake') {
        const cur = host.pet.getState();
        const shouldToggle =
          (sub === 'sleep' && !cur.sleeping) ||
          (sub === 'wake' && cur.sleeping) ||
          sub === 'sleep';
        const s = shouldToggle ? host.pet.toggleSleep() : cur;
        playSound('toggle');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[PET]</span> ${s.sleeping ? 'SLEEPING' : 'AWAKE'} · EN ${s.energy}% · ${s.mood}</div>`,
        ]);
        return;
      }
      if (sub === 'status') {
        const s = host.pet.getState();
        playSound('tick');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-accent">${escHtml(s.name)}</span> LVL ${s.level} (${s.xp}/${s.xpMax} XP) · EN ${s.energy}% · ${s.mood}</div>`,
        ]);
        return;
      }
      appendLines([
        header,
        `<div class="lizos-term-line lizos-term-dim">usage: pet [feed|ping|sleep|wake|status|open]</div>`,
      ]);
      playSound('tick');
      return;
    }

    if (base === 'stats') {
      const sub = (args[0] || '').toLowerCase();
      if (!sub || sub === 'open') {
        inputEl?.blur();
        playSound('latch');
        host.openApp('stats', { pushHistory: true });
        return;
      }
      if (sub === 'act' || sub === 'activity') {
        host.stats.setLens('activity');
        inputEl?.blur();
        playSound('latch');
        host.openApp('stats', { pushHistory: true });
        return;
      }
      if (sub === 'stack' || sub === 'lang' || sub === 'languages') {
        host.stats.setLens('languages');
        inputEl?.blur();
        playSound('latch');
        host.openApp('stats', { pushHistory: true });
        return;
      }
      if (sub === 'repos' || sub === 'repo') {
        host.stats.setLens('repos');
        inputEl?.blur();
        playSound('latch');
        host.openApp('stats', { pushHistory: true });
        return;
      }
      if (sub === 'status') {
        const st = host.stats.getState();
        const topLang = st.languages[0];
        playSound('tick');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-accent">[STATS]</span> ${st.source === 'github' && st.handle ? `@${escHtml(st.handle)}` : 'LOCAL'} · ${st.events} EVENTS · ${topLang ? `${escHtml(topLang.name)} ${topLang.pct}%` : ''} · LENS ${st.lens.toUpperCase()}</div>`,
        ]);
        return;
      }
      appendLines([
        header,
        `<div class="lizos-term-line lizos-term-dim">usage: stats [act|stack|repos|status|open]</div>`,
      ]);
      playSound('tick');
      return;
    }

    if (base === 'gh') {
      const sub = (args[0] || '').trim();
      if (sub.toLowerCase() === 'reset') {
        host.stats.resetLocal();
        playSound('toggle');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[GH]</span> reset to LOCAL telemetry</div>`,
        ]);
        return;
      }
      if (!sub && !host.stats.getState().handle) {
        appendLines([
          header,
          `<div class="lizos-term-line lizos-term-dim">usage: gh &lt;username|reset&gt;</div>`,
        ]);
        playSound('tick');
        return;
      }
      playSound('tick');
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="lizos-term-accent">[GH]</span> syncing ${sub ? `@${escHtml(sub.replace(/^@+/, ''))}` : 'stored handle'}...</div>`,
      ]);
      void host.stats.syncGithub(sub || undefined).then((st) => {
        if (!host || host.signal.aborted) return;
        if (st.error) {
          appendLines([
            `<div class="lizos-term-line lizos-term-err">[GH] ${escHtml(st.error)} (fallback LOCAL)</div>`,
          ]);
        } else {
          appendLines([
            `<div class="lizos-term-line"><span class="lizos-term-ok">[GH]</span> @${escHtml(st.handle)} · ${st.publicRepos} repos · ${st.totalStars}★ · ${st.events} events</div>`,
          ]);
        }
      });
      return;
    }

    if (base === 'reboot') {
      inputEl?.blur();
      host.focusChassis();
      playSound('latch');
      emitAmbientPulse(0.9, 'latch');
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="lizos-term-accent">[SYS]</span> rebooting Liz Folio...</div>`,
      ]);
      host.openApp('home', { pushHistory: false });
      host.bus.emit('ui:reboot', { force: true });
      return;
    }

    if (base === 'open') {
      if (!argLower) {
        const slideIdx = cwd.startsWith('/archive/selected')
          ? 1
          : cwd.startsWith('/archive/writing')
            ? 2
            : cwd.startsWith('/archive/field')
              ? 3
              : cwd.startsWith('/sys')
                ? 4
                : 0;
        playSound('click');
        host.scrollToSlide(slideIdx);
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> slide → 0${slideIdx + 1}</div>`,
        ]);
        return;
      }

      const slideMatch = /^(?:slide)?([0-4])$/.exec(argLower);
      if (slideMatch) {
        const idx = Number(slideMatch[1]);
        playSound('click');
        host.scrollToSlide(idx);
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> scrolling to slide ${idx}</div>`,
        ]);
        return;
      }

      const sectionSlides: Record<string, number> = {
        hub: 0,
        selected: 1,
        writing: 2,
        field: 3,
        exposure: 4,
      };
      if (argLower in sectionSlides) {
        const idx = sectionSlides[argLower]!;
        playSound('click');
        host.scrollToSlide(idx);
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> slide → ${argLower}</div>`,
        ]);
        return;
      }

      if (argLower === 'shelf' || argLower === 'uses') {
        playSound('click');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> opening /shelf</div>`,
        ]);
        host.navigate('/shelf');
        return;
      }

      const match = findCodeMatch(argLower);
      if (match) {
        playSound('click');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> opening ${escHtml(match.code)} → ${escHtml(match.url)}</div>`,
        ]);
        host.navigate(match.url);
        return;
      }

      appendLines([
        header,
        `<div class="lizos-term-line lizos-term-err">open: target '${escHtml(arg)}' not found</div>`,
      ]);
      playSound('tick');
      return;
    }

    if (base === 'play' || base === 'pause') {
      const state = host.getTapeState();
      if ((base === 'play' && !state.playing) || (base === 'pause' && state.playing)) {
        host.toggleTape();
      }
      const nextState = host.getTapeState();
      playSound('latch');
      emitAmbientPulse(0.75, 'latch');
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="lizos-term-ok">[TAPE]</span> ${nextState.playing ? 'PLAYING' : 'PAUSED'} · ${escHtml(nextState.track.code)} ${formatTimecode(nextState.currentTime)}</div>`,
      ]);
      return;
    }

    if (base === 'prev' || base === 'next') {
      if (base === 'prev') host.prevTape();
      else host.nextTape();
      const st = host.getTapeState();
      playSound('tick');
      emitAmbientPulse(0.55, 'tick');
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="lizos-term-ok">[TAPE]</span> ${escHtml(st.track.code)} ${escHtml(st.track.title)}</div>`,
      ]);
      return;
    }

    if (base === 'theme') {
      const toggleBtn = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
      if (toggleBtn) {
        toggleBtn.click();
      } else {
        document.documentElement.classList.toggle('dark');
        window.dispatchEvent(new CustomEvent('archive:theme-change'));
      }
      playSound('toggle');
      emitAmbientPulse(0.85, 'latch');
      window.setTimeout(() => {
        if (host?.signal.aborted) return;
        const isDark = document.documentElement.classList.contains('dark');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> chassis → ${isDark ? '907X DARK' : 'TP-7 SILVER'}</div>`,
        ]);
      }, 35);
      return;
    }

    if (base === 'fx') {
      const matched = argLower
        ? FX_MODES.find((m) => m.id === argLower || m.label.toLowerCase() === argLower)
        : undefined;
      if (argLower && !matched) {
        appendLines([
          header,
          `<div class="lizos-term-line lizos-term-dim">usage: fx [wave|hybrid|sweep|radar]</div>`,
        ]);
        playSound('tick');
        return;
      }
      const next = matched ? setFxMode(matched.id) : cycleFxMode();
      playSound('tick');
      emitAmbientPulse(1.0, 'shutter');
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="lizos-term-ok">[OK]</span> fx → <span class="lizos-term-cmd">${getFxLabel(next)}</span></div>`,
      ]);
      return;
    }

    if (base === 'vol' || base === 'sound') {
      if (!argLower) {
        if (base === 'sound') {
          const enabled = toggleSound();
          const pct = Math.round(getMasterVolume() * 100);
          appendLines([
            header,
            `<div class="lizos-term-line"><span class="lizos-term-ok">[VOL]</span> ${enabled ? `${pct}%` : 'MUTE'}</div>`,
          ]);
          return;
        }
        const pct = Math.round(getMasterVolume() * 100);
        playSound('tick');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[VOL]</span> ${pct > 0 ? `${pct}%` : 'MUTE'} · vol &lt;0-100|+|-|mute&gt;</div>`,
        ]);
        return;
      }
      if (argLower === '+' || argLower === 'up') {
        const v = stepMasterVolume(1);
        if (v > 0) playSound('tick');
        appendLines([header, `<div class="lizos-term-line"><span class="lizos-term-ok">[VOL]</span> ${Math.round(v * 100)}%</div>`]);
        return;
      }
      if (argLower === '-' || argLower === 'down') {
        const v = stepMasterVolume(-1);
        if (v > 0) playSound('tick');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[VOL]</span> ${v > 0 ? `${Math.round(v * 100)}%` : 'MUTE'}</div>`,
        ]);
        return;
      }
      if (argLower === 'mute' || argLower === 'off') {
        setMasterVolume(0);
        appendLines([header, `<div class="lizos-term-line"><span class="lizos-term-ok">[VOL]</span> MUTE</div>`]);
        return;
      }
      if (argLower === 'on') {
        setSoundEnabled(true);
        playSound('toggle');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[VOL]</span> ${Math.round(getMasterVolume() * 100)}%</div>`,
        ]);
        return;
      }
      const num = Number(argLower);
      if (Number.isFinite(num) && num >= 0 && num <= 100) {
        const v = setMasterVolume(num / 100);
        if (v > 0) playSound('tick');
        appendLines([
          header,
          `<div class="lizos-term-line"><span class="lizos-term-ok">[VOL]</span> ${v > 0 ? `${Math.round(v * 100)}%` : 'MUTE'}</div>`,
        ]);
        return;
      }
      appendLines([
        header,
        `<div class="lizos-term-line lizos-term-dim">usage: vol &lt;0-100|+|-|mute|on&gt;</div>`,
      ]);
      return;
    }

    if (base === 'neofetch') {
      const isDark = document.documentElement.classList.contains('dark');
      const volPct = Math.round(getMasterVolume() * 100);
      const pet = host.pet.getState();
      const stats = host.stats.getState();
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="lizos-term-accent">█▀█</span> <span class="lizos-term-cmd">Liz Folio v3.0</span> · ${isDark ? '907X DARK' : 'TP-7 SILVER'}</div>`,
        `<div class="lizos-term-line"><span class="lizos-term-accent">█▄█</span> fx:${getFxLabel()} · vol:${volPct > 0 ? `${volPct}%` : 'MUTE'} · scan:${host.getScanlinesEnabled() ? 'ON' : 'OFF'}</div>`,
        `<div class="lizos-term-line lizos-term-dim">pet:L${pet.level} ${pet.mood} · stats:${stats.source === 'github' && stats.handle ? `@${escHtml(stats.handle)}` : 'LOCAL'} ${stats.events}E · ${stats.activeDays}d act</div>`,
      ]);
      playSound('click');
      return;
    }

    if (base === 'help' || base === '?') {
      appendLines([
        header,
        `<div class="lizos-term-line"><span class="lizos-term-cmd">ps top kill</span> &lt;pid|name&gt; · <span class="lizos-term-cmd">ls cd pwd cat echo rm</span></div>`,
        `<div class="lizos-term-line"><span class="lizos-term-cmd">stats</span> [act|stack|repos] · <span class="lizos-term-cmd">gh</span> [user|reset] · <span class="lizos-term-cmd">pet</span> [feed|ping|sleep]</div>`,
        `<div class="lizos-term-line"><span class="lizos-term-cmd">open play pause prev next vol fx theme reboot neofetch</span></div>`,
        `<div class="lizos-term-line lizos-term-dim">apps: archive stats arcade tetris mario sys home clear</div>`,
      ]);
      playSound('tick');
      return;
    }

    playSound('tick');
    appendLines([
      header,
      `<div class="lizos-term-line lizos-term-err">zsh: not found: ${escHtml(base)} (try 'help')</div>`,
    ]);
  };

  const stepHistory = (dir: 'up' | 'down') => {
    if (!inputEl || history.length === 0) return;
    if (dir === 'up') histCursor = Math.max(0, histCursor - 1);
    else histCursor = Math.min(history.length, histCursor + 1);
    inputEl.value = histCursor < history.length ? history[histCursor] || '' : '';
    inputEl.focus();
    playSound('tick');
  };

  return {
    id: 'term',

    mount(container, hostApi) {
      ensureTermStyles();
      host = hostApi;
      rootEl = container;
      container.className = 'lizos-app-view lizos-term';
      container.removeAttribute('style');

      container.innerHTML = `
        <div class="lizos-term-body" data-term-output data-scroll-lock></div>
        <form class="lizos-term-form" data-term-form>
          <span class="lizos-term-prompt" aria-hidden="true">
            liz07:<span class="lizos-term-path" data-term-cwd>~</span>$
          </span>
          <input
            type="text"
            class="lizos-term-input"
            data-term-input
            autocomplete="off"
            autocorrect="off"
            autocapitalize="off"
            spellcheck="false"
            aria-label="Liz Folio terminal command input"
            placeholder="help / ps / stats / gh / ls"
          />
          <span class="lizos-term-cursor" aria-hidden="true"></span>
        </form>
      `;

      outputEl = container.querySelector<HTMLElement>('[data-term-output]');
      cwdEl = container.querySelector<HTMLElement>('[data-term-cwd]');
      formEl = container.querySelector<HTMLFormElement>('[data-term-form]');
      inputEl = container.querySelector<HTMLInputElement>('[data-term-input]');

      container.addEventListener(
        'click',
        () => {
          const sel = window.getSelection()?.toString();
          if (!sel) inputEl?.focus();
        },
        { signal: hostApi.signal }
      );

      formEl?.addEventListener(
        'submit',
        (e) => {
          e.preventDefault();
          if (!inputEl) return;
          const val = inputEl.value;
          inputEl.value = '';
          emitAmbientPulse(0.95, 'latch');
          runCommand(val);
        },
        { signal: hostApi.signal }
      );

      inputEl?.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            inputEl?.blur();
            host?.focusChassis();
            playSound('tick');
            host?.goBack();
            return;
          }
          if (e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            runAutocomplete();
            return;
          }
          if (e.key === 'ArrowRight') {
            const atEnd =
              inputEl &&
              inputEl.selectionStart === inputEl.value.length &&
              inputEl.selectionEnd === inputEl.value.length;
            if (atEnd) {
              e.preventDefault();
              e.stopPropagation();
              runAutocomplete();
              return;
            }
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            stepHistory('up');
            return;
          }
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            stepHistory('down');
            return;
          }
          e.stopPropagation();
        },
        { signal: hostApi.signal }
      );

      unsubTermExec = hostApi.bus.on('term:exec', ({ cmd }) => {
        if (!host || !outputEl) return;
        if (host.getActiveApp() !== 'term') {
          host.openApp('term', { pushHistory: true });
        }
        runCommand(cmd);
      });

      renderBootBanner(false);
    },

    onActivate(subLaunch?: string) {
      active = true;
      if (host) {
        host.setModeLabel('TERM');
      }
      if (subLaunch) {
        const dir = resolveDirTarget(subLaunch);
        if (dir) setCwd(dir);
        else runCommand(subLaunch);
      }
      window.requestAnimationFrame(() => {
        if (active && !host?.signal.aborted) inputEl?.focus();
      });
    },

    onDeactivate() {
      active = false;
      clearStream();
      inputEl?.blur();
    },

    onDpad(dir: LizOsDir): boolean {
      if (dir === 'up' || dir === 'down') {
        stepHistory(dir);
        return true;
      }
      if (dir === 'right') {
        runAutocomplete();
        return true;
      }
      if (dir === 'left') {
        inputEl?.blur();
        return false;
      }
      return false;
    },

    onConfirm(): boolean {
      if (!inputEl) return false;
      const val = inputEl.value.trim() || 'neofetch';
      inputEl.value = '';
      emitAmbientPulse(0.95, 'latch');
      runCommand(val);
      return true;
    },

    onBack(): boolean {
      inputEl?.blur();
      return false;
    },

    getOsd(action: string): string | null {
      if (action === 'up' || action === 'down') return 'NAV ↑↓ · 浏览历史命令';
      if (action === 'right') return 'NAV → · 自动补全命令/路径';
      if (action === 'exec') return 'ENT · 执行当前终端命令';
      if (action === 'left' || action === 'return') return 'BACK · 退出终端并返回';
      if (action === 'focus-term') return 'TERM · 返回上一模块';
      return null;
    },

    getBadgeText(): string {
      return 'ZSH';
    },

    destroy() {
      active = false;
      clearStream();
      unsubTermExec?.();
      unsubTermExec = null;
      if (rootEl) rootEl.innerHTML = '';
      rootEl = null;
      outputEl = null;
      cwdEl = null;
      formEl = null;
      inputEl = null;
      host = null;
    },
  };
}
