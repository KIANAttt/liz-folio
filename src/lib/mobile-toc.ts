export interface MobileTocOptions {
  triggerId: string;
  drawerId: string;
  closeId: string;
  linkSelector: string;
}

export type TocVisibilityState = 'visible' | 'hidden' | 'footer';

export function initMobileTocController(opts: MobileTocOptions): () => void {
  const trigger = document.getElementById(opts.triggerId) as HTMLButtonElement | null;
  const drawer = document.getElementById(opts.drawerId) as HTMLElement | null;
  const closeBtn = document.getElementById(opts.closeId) as HTMLButtonElement | null;
  if (!trigger || !drawer) return () => {};

  const ac = new AbortController();
  const { signal } = ac;
  const footer = document.querySelector<HTMLElement>('[data-site-footer]');

  let rafId = 0;
  let lastScrollY = window.scrollY;
  let scrollAccum = 0;
  let isOpen = drawer.classList.contains('flex');

  const setState = (next: TocVisibilityState) => {
    if (trigger.dataset.tocState !== next) {
      trigger.dataset.tocState = next;
    }
  };

  const isInFooterZone = (): boolean => {
    if (!footer) return false;
    const rect = footer.getBoundingClientRect();
    return rect.top <= window.innerHeight + 20;
  };

  const closeDrawer = (restoreFocus = false) => {
    drawer.classList.add('hidden');
    drawer.classList.remove('flex');
    trigger.setAttribute('aria-expanded', 'false');
    isOpen = false;
    if (isInFooterZone()) {
      setState('footer');
    } else {
      setState('visible');
    }
    if (restoreFocus) {
      trigger.focus({ preventScroll: true });
    }
  };

  const openDrawer = () => {
    isOpen = true;
    setState('visible');
    drawer.classList.remove('hidden');
    drawer.classList.add('flex');
    trigger.setAttribute('aria-expanded', 'true');
  };

  const evaluateScroll = () => {
    rafId = 0;
    const y = window.scrollY;
    const delta = y - lastScrollY;
    lastScrollY = y;

    if (isOpen) {
      scrollAccum = 0;
      setState('visible');
      return;
    }

    if (isInFooterZone()) {
      scrollAccum = 0;
      setState('footer');
      return;
    }

    if (y <= 88) {
      scrollAccum = 0;
      setState('visible');
      return;
    }

    if (delta !== 0) {
      if (scrollAccum !== 0 && Math.sign(delta) !== Math.sign(scrollAccum)) {
        scrollAccum = 0;
      }
      scrollAccum += delta;
    }

    if (scrollAccum >= 8) {
      setState('hidden');
      scrollAccum = 0;
    } else if (scrollAccum <= -6) {
      setState('visible');
      scrollAccum = 0;
    } else if (trigger.dataset.tocState === 'footer') {
      // Scrolled back up out of footer zone cleanly
      setState('visible');
    }
  };

  const scheduleEval = () => {
    if (!rafId) {
      rafId = window.requestAnimationFrame(evaluateScroll);
    }
  };

  // Initial state sync
  setState(isInFooterZone() ? 'footer' : 'visible');

  trigger.addEventListener(
    'click',
    () => {
      if (isOpen) closeDrawer(true);
      else openDrawer();
    },
    { signal }
  );

  trigger.addEventListener(
    'focusin',
    () => {
      setState('visible');
    },
    { signal }
  );

  closeBtn?.addEventListener('click', () => closeDrawer(true), { signal });

  drawer.addEventListener(
    'click',
    (e) => {
      if (e.target === drawer) closeDrawer(true);
    },
    { signal }
  );

  drawer.querySelectorAll(opts.linkSelector).forEach((link) => {
    link.addEventListener(
      'click',
      () => {
        closeDrawer(false);
      },
      { signal }
    );
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !isOpen || e.defaultPrevented) return;
      const palette = document.getElementById('cmd-palette');
      const lightbox = document.getElementById('field-lightbox');
      const boot = document.getElementById('boot-deck-overlay');
      if (
        (palette && !palette.classList.contains('hidden')) ||
        (lightbox && !lightbox.classList.contains('hidden')) ||
        (boot && !boot.classList.contains('hidden'))
      ) {
        return;
      }
      e.preventDefault();
      closeDrawer(true);
    },
    { signal }
  );

  window.addEventListener('scroll', scheduleEval, { passive: true, signal });
  window.addEventListener('resize', scheduleEval, { passive: true, signal });

  return () => {
    ac.abort();
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };
}
