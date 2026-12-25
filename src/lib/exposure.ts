import type { ExposureRecord } from '@/data/telemetry';

export function initExposure(viewport: HTMLElement, signal: AbortSignal) {
  const scroll = viewport.querySelector<HTMLElement>('.exposure-scroll')!;
  const grid = viewport.querySelector<HTMLElement>('[data-exposure-grid]')!;
  const cells = [...grid.querySelectorAll<HTMLElement>('[data-date]')];
  const published = cells.filter((cell) => cell.dataset.published);
  const filters = [...viewport.querySelectorAll<HTMLButtonElement>('[data-exposure-view]')];
  const readout = viewport.querySelector<HTMLElement>('[data-exposure-readout]')!;
  const tip = viewport.querySelector<HTMLElement>('[data-exposure-tooltip]')!;
  const heading = tip.querySelector('strong')!;
  const links = tip.querySelector<HTMLElement>('[data-exposure-links]')!;
  const idle = readout.textContent;
  let pinned: HTMLElement | null = null;
  let preview: HTMLElement | null = null;
  let shown: HTMLElement | null = null;
  let tabStop = cells[cells.length - 1];

  const cellAt = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>('[data-exposure-grid] [data-date]') : null;

  const position = () => {
    if (!shown) return;
    const box = viewport.getBoundingClientRect();
    const rect = shown.getBoundingClientRect();
    const bounds = grid.getBoundingClientRect();
    const left = Math.max(bounds.left, scroll.getBoundingClientRect().left + grid.offsetLeft);
    if (rect.right <= left || rect.left >= scroll.getBoundingClientRect().right) {
      tip.hidden = true;
      return;
    }
    tip.hidden = false;
    const x = rect.left - box.left - viewport.clientLeft + (rect.width - tip.offsetWidth) / 2;
    const top = rect.top - box.top - viewport.clientTop;
    const above = top >= tip.offsetHeight + 14;
    const y = above ? top - tip.offsetHeight - 8 : top + rect.height + 8;
    tip.dataset.side = above ? 'above' : 'below';
    tip.style.left = `${Math.max(6, Math.min(x, viewport.clientWidth - tip.offsetWidth - 6))}px`;
    tip.style.top = `${Math.max(6, Math.min(y, viewport.clientHeight - tip.offsetHeight - 6))}px`;
  };

  // A pointer or keyboard preview is temporary. The pin survives until explicitly cleared.
  const show = (cell: HTMLElement | null) => {
    preview = cell;
    const next = preview ?? pinned;
    if (next === shown) return;
    shown = next;
    links.replaceChildren();
    if (!shown) {
      readout.textContent = idle;
      tip.hidden = true;
      return;
    }
    const { date, count, published } = shown.dataset;
    const weekday = shown.getAttribute('aria-label')?.split(' · ')[1];
    const text = `${date} · ${weekday} · ${count} ${count === '1' ? 'EVENT' : 'EVENTS'}`;
    heading.textContent = text;
    readout.textContent = text;
    if (published) {
      for (const record of JSON.parse(published) as ExposureRecord[]) {
        const link = document.createElement('a');
        link.href = record.url;
        link.textContent = `${record.kind.toUpperCase()} / ${record.title} ↗`;
        links.append(link);
      }
    }
    position();
  };

  const setPin = (cell: HTMLElement | null) => {
    pinned?.setAttribute('aria-pressed', 'false');
    pinned = cell;
    pinned?.setAttribute('aria-pressed', 'true');
    show(null);
  };

  const setTabStop = (cell: HTMLElement) => {
    tabStop.tabIndex = -1;
    tabStop = cell;
    cell.tabIndex = 0;
  };

  grid.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    const cell = cellAt(event.target);
    if (cell) show(cell);
  }, { signal });

  viewport.addEventListener('pointerout', (event) => {
    if (!preview || event.pointerType === 'touch') return;
    const target = event.relatedTarget;
    if (target instanceof Node && tip.contains(target)) return;
    if (!cellAt(target)) show(null);
  }, { signal });

  grid.addEventListener('click', (event) => {
    const cell = cellAt(event.target);
    if (!cell) return;
    setTabStop(cell);
    if (!cell.dataset.published) setPin(cell === pinned ? null : cell);
  }, { signal });

  grid.addEventListener('focusin', (event) => {
    const cell = cellAt(event.target);
    if (cell?.matches(':focus-visible')) show(cell);
  }, { signal });

  viewport.addEventListener('focusout', (event) => {
    const target = event.relatedTarget;
    if (target instanceof Node && (grid.contains(target) || tip.contains(target))) return;
    show(null);
  }, { signal });

  viewport.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (tip.contains(event.target as Node)) tabStop.focus({ preventScroll: true });
      setPin(null);
      return;
    }
    const cell = cellAt(event.target);
    if (!cell) return;
    const filtered = grid.dataset.view === 'published';
    const list = filtered ? published : cells;
    const index = list.indexOf(cell);
    const stride = filtered ? 1 : 7;
    const targets: Record<string, number> = {
      ArrowLeft: index - stride, ArrowRight: index + stride,
      ArrowUp: index - 1, ArrowDown: index + 1,
      Home: 0, End: list.length - 1,
    };
    const target = targets[event.key];
    if (typeof target !== 'number') return;
    event.preventDefault();
    const next = list[Math.max(0, Math.min(list.length - 1, target))];
    setTabStop(next);
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    show(next);
  }, { signal });

  for (const filter of filters) {
    filter.addEventListener('click', () => {
      setPin(null);
      const onlyPublished = filter.dataset.exposureView === 'published';
      grid.dataset.view = filter.dataset.exposureView;
      for (const btn of filters) btn.setAttribute('aria-pressed', String(btn === filter));
      for (const cell of cells) cell.inert = onlyPublished && !cell.dataset.published;
      const list = onlyPublished ? published : cells;
      if (list.length) setTabStop(list[list.length - 1]);
    }, { signal });
  }

  scroll.scrollLeft = scroll.scrollWidth;
  scroll.addEventListener('scroll', position, { signal, passive: true });
  window.addEventListener('resize', position, { signal });
}
