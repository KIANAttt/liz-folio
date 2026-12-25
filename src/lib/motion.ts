// Zero-dependency high-craft motion runtime for FIELD.07 / TP-7 × 907X.
// Strictly preserves prefers-reduced-motion accessibility and Astro ClientRouter safety.

export interface SearchIndexEntry {
  type: 'writing' | 'daily' | 'lab' | 'photo' | 'project' | 'link' | 'page' | 'action';
  title: string;
  subtitle?: string;
  summary?: string;
  meta?: string;
  badge: string;
  url?: string;
  actionId?: string;
  keywords: string;
}

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Radial aperture clip-path wipe when toggling light/dark chassis or skin.
 * Strictly scopes `.vt-aperture` to the active ViewTransition so ClientRouter navigation keeps clean morphs.
 */
export function runApertureTransition(
  mutateDom: () => void,
  origin?: HTMLElement | { x: number; y: number } | null
): void {
  if (typeof document === 'undefined') {
    mutateDom();
    return;
  }

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => ViewTransitionLike;
  };

  if (!doc.startViewTransition || prefersReducedMotion()) {
    mutateDom();
    return;
  }

  let x = window.innerWidth - 72;
  let y = 32;
  if (origin instanceof HTMLElement) {
    const rect = origin.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      x = rect.left + rect.width / 2;
      y = rect.top + rect.height / 2;
    }
  } else if (origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
    x = origin.x;
    y = origin.y;
  }

  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const root = document.documentElement;
  root.classList.add('vt-aperture');

  let vt: ViewTransitionLike;
  try {
    vt = doc.startViewTransition.call(document, mutateDom);
  } catch {
    root.classList.remove('vt-aperture');
    mutateDom();
    return;
  }

  vt.ready
    .then(() => {
      root.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 440,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    })
    .catch(() => {});

  const cleanup = () => root.classList.remove('vt-aperture');
  vt.finished.then(cleanup, cleanup);
}

export interface Spring1DOptions {
  value?: number;
  stiffness?: number;
  damping?: number;
  mass?: number;
  precision?: number;
  onUpdate: (value: number, velocity: number) => void;
  onRest?: (value: number) => void;
}

/**
 * Interruptible damped 1D spring solver.
 * Retains velocity across mid-flight target changes so rapid reversals never snap.
 */
export class Spring1D {
  private value: number;
  private target: number;
  private velocity = 0;
  private stiffness: number;
  private damping: number;
  private mass: number;
  private precision: number;
  private onUpdate: (value: number, velocity: number) => void;
  private onRest?: (value: number) => void;
  private rafId: number | null = null;
  private lastTime = 0;

  constructor(opts: Spring1DOptions) {
    this.value = opts.value ?? 0;
    this.target = this.value;
    this.stiffness = opts.stiffness ?? 195;
    this.damping = opts.damping ?? 26;
    this.mass = opts.mass ?? 1;
    this.precision = opts.precision ?? 0.0008;
    this.onUpdate = opts.onUpdate;
    this.onRest = opts.onRest;
  }

  setTarget(target: number, impulseVelocity?: number): void {
    this.target = target;
    if (typeof impulseVelocity === 'number') {
      this.velocity += impulseVelocity;
    }
    this.ensureLoop();
  }

  snapTo(value: number): void {
    this.stop();
    this.value = value;
    this.target = value;
    this.velocity = 0;
    this.onUpdate(value, 0);
  }

  getValue(): number {
    return this.value;
  }

  getTarget(): number {
    return this.target;
  }

  getVelocity(): number {
    return this.velocity;
  }

  isMoving(): boolean {
    return (
      this.rafId !== null ||
      Math.abs(this.target - this.value) > this.precision ||
      Math.abs(this.velocity) > this.precision
    );
  }

  stop(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
    this.lastTime = 0;
  }

  private ensureLoop(): void {
    if (typeof window === 'undefined' || this.rafId !== null) return;
    if (
      Math.abs(this.target - this.value) <= this.precision &&
      Math.abs(this.velocity) <= this.precision
    ) {
      this.value = this.target;
      this.velocity = 0;
      this.onUpdate(this.value, 0);
      this.onRest?.(this.value);
      return;
    }

    this.lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      // Two semi-implicit Euler substeps for crisp high-stiffness stability
      const subDt = dt / 2;
      for (let s = 0; s < 2; s++) {
        const displacement = this.value - this.target;
        const springForce = -this.stiffness * displacement;
        const dampingForce = -this.damping * this.velocity;
        const accel = (springForce + dampingForce) / this.mass;
        this.velocity += accel * subDt;
        this.value += this.velocity * subDt;
      }

      if (
        Math.abs(this.target - this.value) <= this.precision &&
        Math.abs(this.velocity) <= this.precision
      ) {
        this.value = this.target;
        this.velocity = 0;
        this.rafId = null;
        this.lastTime = 0;
        this.onUpdate(this.value, 0);
        this.onRest?.(this.value);
        return;
      }

      this.onUpdate(this.value, this.velocity);
      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }
}

const odometerTimers = new WeakMap<HTMLElement, number>();
const ALPHANUM_RE = /^[0-9A-Za-z]$/;
const DIGITS = '0123456789';
const UPPERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function getIntermediateChar(fromCh: string, toCh: string, dir: 1 | -1): string {
  if (/^[0-9]$/.test(toCh)) {
    const num = (Number(toCh) - dir + 10) % 10;
    return DIGITS[num];
  }
  if (/^[A-Z]$/.test(toCh)) {
    const idx = UPPERS.indexOf(toCh);
    return UPPERS[(idx - dir + 26) % 26];
  }
  if (/^[a-z]$/.test(toCh)) {
    const idx = UPPERS.indexOf(toCh.toUpperCase());
    return UPPERS[(idx - dir + 26) % 26].toLowerCase();
  }
  return fromCh === toCh ? toCh : '·';
}

export interface OdometerOptions {
  direction?: 1 | -1;
  force?: boolean;
  staggerMs?: number;
  durationMs?: number;
}

/**
 * Mechanical split-flap / drum odometer readout roll.
 * Initial load sets text immediately unless `force: true`; settles back to clean text after animation.
 */
export function rollOdometer(
  el: HTMLElement | null,
  nextText: string,
  opts: OdometerOptions = {}
): void {
  if (!el) return;

  const existingTimer = odometerTimers.get(el);
  if (existingTimer) {
    window.clearTimeout(existingTimer);
    odometerTimers.delete(el);
  }

  const prev = el.dataset.odoValue;
  const { direction = 1, force = false, staggerMs = 18, durationMs = 210 } = opts;

  if (prefersReducedMotion() || (!force && prev === undefined) || (!force && prev === nextText)) {
    el.dataset.odoValue = nextText;
    el.textContent = nextText;
    return;
  }

  const prevStr = prev ?? '';
  el.dataset.odoValue = nextText;
  el.textContent = '';

  const frag = document.createDocumentFragment();
  const inlineWrap = document.createElement('span');
  inlineWrap.className = 'odo-inline';
  const reels: Array<{ reel: HTMLElement; targetTransform: string; delay: number }> = [];

  for (let i = 0; i < nextText.length; i++) {
    const toCh = nextText[i];
    const fromCh = prevStr[i] ?? ' ';

    if (!ALPHANUM_RE.test(toCh) || (!force && fromCh === toCh)) {
      const staticSpan = document.createElement('span');
      staticSpan.textContent = toCh === ' ' ? '\u00A0' : toCh;
      inlineWrap.appendChild(staticSpan);
      continue;
    }

    const slot = document.createElement('span');
    slot.className = 'odo-slot';
    slot.setAttribute('aria-hidden', 'true');

    const reel = document.createElement('span');
    reel.className = 'odo-reel';

    const midCh = getIntermediateChar(fromCh.trim() || '0', toCh, direction);
    const fromGlyph = fromCh.trim() || '\u00A0';
    const stops = direction >= 0 ? [fromGlyph, midCh, toCh] : [toCh, midCh, fromGlyph];

    stops.forEach((ch) => {
      const stopEl = document.createElement('span');
      stopEl.className = 'odo-stop';
      stopEl.textContent = ch;
      reel.appendChild(stopEl);
    });

    const startTransform = direction >= 0 ? 'translate3d(0, 0, 0)' : 'translate3d(0, -66.6667%, 0)';
    const endTransform = direction >= 0 ? 'translate3d(0, -66.6667%, 0)' : 'translate3d(0, 0, 0)';
    reel.style.transform = startTransform;

    slot.appendChild(reel);
    inlineWrap.appendChild(slot);

    reels.push({
      reel,
      targetTransform: endTransform,
      delay: i * staggerMs,
    });
  }

  frag.appendChild(inlineWrap);

  // Keep clean accessible text for screen readers
  const srOnly = document.createElement('span');
  srOnly.className = 'sr-only';
  srOnly.textContent = nextText;
  frag.appendChild(srOnly);

  el.appendChild(frag);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      reels.forEach(({ reel, targetTransform, delay }) => {
        reel.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`;
        reel.style.transform = targetTransform;
      });
    });
  });

  const settleDelay = durationMs + nextText.length * staggerMs + 60;
  const timerId = window.setTimeout(() => {
    odometerTimers.delete(el);
    if (el.dataset.odoValue === nextText) {
      el.textContent = nextText;
    }
  }, settleDelay);
  odometerTimers.set(el, timerId);
}

/**
 * Dynamically arms shared-element `viewTransitionName` on only the clicked card
 * so duplicate track codes/titles across Carousel + Index rows never collide during Astro transitions.
 */
export function armEssaySharedTransition(container: HTMLElement | null, slug: string): void {
  if (typeof document === 'undefined') return;

  document.querySelectorAll<HTMLElement>('[data-vt-essay] [data-vt-role]').forEach((node) => {
    node.style.viewTransitionName = '';
  });

  if (!container || !slug || prefersReducedMotion()) return;

  const codeEl = container.querySelector<HTMLElement>('[data-vt-role="code"]');
  const titleEl = container.querySelector<HTMLElement>('[data-vt-role="title"]');
  if (codeEl) codeEl.style.viewTransitionName = `essay-code-${slug}`;
  if (titleEl) titleEl.style.viewTransitionName = `essay-title-${slug}`;
}

/**
 * Caliper-style shared sliding highlight pill for vertical lists & CommandPalette.
 */
export function initSlidingHighlightLists(): () => void {
  if (typeof document === 'undefined') return () => {};
  const ac = new AbortController();
  const { signal } = ac;
  const isCoarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const reduced = prefersReducedMotion();

  document.querySelectorAll<HTMLElement>('[data-hover-pill-list]').forEach((list) => {
    const sticky = list.dataset.pillSticky === 'true';
    if (isCoarse && !sticky) return;

    if (getComputedStyle(list).position === 'static') {
      list.style.position = 'relative';
    }

    let pill = list.querySelector<HTMLElement>(':scope > .hover-caliper-pill');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'hover-caliper-pill';
      pill.setAttribute('aria-hidden', 'true');
      list.prepend(pill);
    }

    if (reduced) {
      pill.style.transition = 'none';
    }

    const moveTo = (item: HTMLElement | null) => {
      if (!pill || !item || item.classList.contains('hidden')) {
        if (pill) pill.style.opacity = '0';
        return;
      }
      pill.style.height = `${item.offsetHeight}px`;
      pill.style.transform = `translate3d(0, ${item.offsetTop}px, 0)`;
      pill.style.opacity = '1';
    };

    const hide = () => {
      if (pill) pill.style.opacity = '0';
    };

    if (!isCoarse) {
      list.addEventListener(
        'pointerover',
        (e) => {
          const item = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-hover-pill-item]');
          if (item && list.contains(item)) moveTo(item);
        },
        { signal }
      );

      list.addEventListener(
        'focusin',
        (e) => {
          const item = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-hover-pill-item]');
          if (item && list.contains(item)) moveTo(item);
        },
        { signal }
      );

      if (!sticky) {
        list.addEventListener('pointerleave', hide, { signal });
      }
    }

    list.addEventListener(
      'caliper:sync',
      (e) => {
        const detail = (e as CustomEvent<{ item?: HTMLElement | null }>).detail;
        moveTo(detail?.item ?? null);
      },
      { signal }
    );

    list.addEventListener('caliper:hide', hide, { signal });
  });

  return () => ac.abort();
}

/**
 * Restrained CNC anodized metallic specular sheen tracking cursor over hardware cards.
 */
export function initSpecularSurfaces(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (prefersReducedMotion()) return () => {};
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return () => {};

  const ac = new AbortController();
  const { signal } = ac;

  document.querySelectorAll<HTMLElement>('[data-specular-surface]').forEach((surface) => {
    let raf = 0;
    let nextX = 0;
    let nextY = 0;

    surface.addEventListener(
      'pointermove',
      (e) => {
        const rect = surface.getBoundingClientRect();
        nextX = e.clientX - rect.left;
        nextY = e.clientY - rect.top;
        if (raf) return;
        raf = window.requestAnimationFrame(() => {
          raf = 0;
          surface.style.setProperty('--spec-x', `${nextX.toFixed(1)}px`);
          surface.style.setProperty('--spec-y', `${nextY.toFixed(1)}px`);
          surface.style.setProperty('--spec-opacity', '1');
        });
      },
      { passive: true, signal }
    );

    surface.addEventListener(
      'pointerleave',
      () => {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
        surface.style.setProperty('--spec-opacity', '0');
      },
      { passive: true, signal }
    );

    signal.addEventListener(
      'abort',
      () => {
        if (raf) {
          window.cancelAnimationFrame(raf);
          raf = 0;
        }
      },
      { once: true }
    );
  });

  return () => ac.abort();
}

function resolveRevealDelay(el: HTMLElement, fallbackMs: number): string {
  const raw = el.dataset.revealDelay?.trim();
  if (raw) {
    if (/^\d+(\.\d+)?(ms|s)$/.test(raw)) return raw;
    const numeric = Number(raw);
    if (Number.isFinite(numeric) && numeric >= 0) return `${Math.round(numeric)}ms`;
  }
  return `${Math.max(0, Math.round(fallbackMs))}ms`;
}

/**
 * Editorial scroll-linked reveal engine for `[data-reveal]` elements.
 * Reveals above-the-fold and reduced-motion elements immediately so nothing ever stalls invisible.
 */
export function initEditorialReveals(): () => void {
  if (typeof document === 'undefined') return () => {};

  const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
  if (nodes.length === 0) return () => {};

  const revealNow = (el: HTMLElement, delayMs: number) => {
    if (el.dataset.revealed === 'true') return;
    el.style.setProperty('--reveal-delay', resolveRevealDelay(el, delayMs));
    el.dataset.revealed = 'true';
  };

  if (prefersReducedMotion() || typeof window === 'undefined' || !('IntersectionObserver' in window)) {
    nodes.forEach((el) => revealNow(el, 0));
    return () => {};
  }

  const ac = new AbortController();
  const { signal } = ac;
  const pending = new Set<HTMLElement>();
  const rafIds = new Set<number>();

  const scheduleRaf = (cb: () => void) => {
    const id = window.requestAnimationFrame(() => {
      rafIds.delete(id);
      if (!signal.aborted) cb();
    });
    rafIds.add(id);
  };

  const vh = window.innerHeight || document.documentElement.clientHeight || 800;
  const aboveFold: HTMLElement[] = [];

  nodes.forEach((el) => {
    if (el.dataset.revealed === 'true') return;
    const rect = el.getBoundingClientRect();

    // Already scrolled past (e.g. browser back/forward restoration) -> reveal synchronously
    if (rect.height > 0 && rect.bottom <= 0) {
      revealNow(el, 0);
      return;
    }

    // Above the fold on initial paint -> reveal immediately on first frame with tight optical stagger
    if (rect.height > 0 && rect.top < vh * 0.96 && rect.bottom > 0) {
      if (el.dataset.reveal === 'instant') {
        revealNow(el, 0);
      } else {
        aboveFold.push(el);
      }
      return;
    }

    pending.add(el);
  });

  if (aboveFold.length > 0) {
    aboveFold.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      return Math.abs(ra.top - rb.top) > 12 ? ra.top - rb.top : ra.left - rb.left;
    });

    scheduleRaf(() => {
      aboveFold.forEach((el, idx) => {
        revealNow(el, Math.min(idx * 38, 190));
      });
    });
  }

  if (pending.size === 0) {
    return () => {
      ac.abort();
      rafIds.forEach((id) => window.cancelAnimationFrame(id));
      rafIds.clear();
    };
  }

  const io = new IntersectionObserver(
    (entries) => {
      const currentVh = window.innerHeight || 800;
      const entering: HTMLElement[] = [];

      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target as HTMLElement;
        if (!pending.has(el)) return;

        const isTall = entry.boundingClientRect.height > currentVh * 0.72;
        if (entry.intersectionRatio >= 0.06 || isTall || entry.boundingClientRect.top < currentVh * 0.92) {
          entering.push(el);
        }
      });

      if (entering.length === 0) return;

      entering.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return Math.abs(ra.top - rb.top) > 12 ? ra.top - rb.top : ra.left - rb.left;
      });

      entering.forEach((el, idx) => {
        revealNow(el, Math.min(idx * 45, 225));
        pending.delete(el);
        io.unobserve(el);
      });
    },
    {
      rootMargin: '0px 0px -6% 0px',
      threshold: [0.01, 0.06],
    }
  );

  pending.forEach((el) => io.observe(el));

  // Safety sweep for fast fling scrolls or short/bottom-of-page sections
  let scrollSweepRaf = 0;
  const sweepVisibleOrPassed = () => {
    scrollSweepRaf = 0;
    if (signal.aborted || pending.size === 0) return;

    const currentVh = window.innerHeight || 800;
    const nearBottom =
      window.scrollY + currentVh >= document.documentElement.scrollHeight - 48;
    const ready: HTMLElement[] = [];

    pending.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.height === 0) return;
      if (rect.bottom <= 24 || (nearBottom && rect.top < currentVh + 32)) {
        ready.push(el);
      }
    });

    if (ready.length === 0) return;

    ready.forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      const delay = rect.bottom <= 24 ? 0 : Math.min(idx * 36, 144);
      revealNow(el, delay);
      pending.delete(el);
      io.unobserve(el);
    });
  };

  const onScrollOrResize = () => {
    if (scrollSweepRaf || pending.size === 0) return;
    scrollSweepRaf = window.requestAnimationFrame(sweepVisibleOrPassed);
  };

  window.addEventListener('scroll', onScrollOrResize, { passive: true, signal });
  window.addEventListener('resize', onScrollOrResize, { passive: true, signal });

  return () => {
    ac.abort();
    io.disconnect();
    pending.clear();
    rafIds.forEach((id) => window.cancelAnimationFrame(id));
    rafIds.clear();
    if (scrollSweepRaf) {
      window.cancelAnimationFrame(scrollSweepRaf);
      scrollSweepRaf = 0;
    }
  };
}

/**
 * Smooth in-page hash anchor scrolling without interfering with native wheel inertia.
 */
export function initSmoothAnchorScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  const ac = new AbortController();
  const { signal } = ac;

  document.addEventListener(
    'click',
    (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }

      const anchor = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || anchor.hasAttribute('data-no-smooth-scroll')) return;

      const rawHref = anchor.getAttribute('href') || '';
      if (!rawHref.startsWith('#') || rawHref === '#') return;

      let id: string;
      try {
        id = decodeURIComponent(rawHref.slice(1));
      } catch {
        id = rawHref.slice(1);
      }
      if (!id) return;

      const target = document.getElementById(id);
      if (!target) return;

      e.preventDefault();
      target.scrollIntoView({
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        block: 'start',
      });

      if (window.location.hash !== rawHref) {
        try {
          window.history.replaceState(window.history.state, '', rawHref);
        } catch {
          // Ignore restricted history contexts
        }
      }
    },
    { signal }
  );

  return () => ac.abort();
}

export async function getSharedSearchIndex(): Promise<SearchIndexEntry[]> {
  if (typeof window === 'undefined') return [];
  const win = window as unknown as { __field07SearchPromise?: Promise<SearchIndexEntry[]> };
  if (!win.__field07SearchPromise) {
    win.__field07SearchPromise = fetch('/search-index.json')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load search index');
        return res.json() as Promise<SearchIndexEntry[]>;
      })
      .catch(() => {
        delete win.__field07SearchPromise;
        return [] as SearchIndexEntry[];
      });
  }
  return win.__field07SearchPromise;
}
