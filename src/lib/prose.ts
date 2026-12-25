import { playSound } from '@/lib/sound';

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok: boolean;
  try {
    ok = Boolean(document.execCommand('copy'));
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

/**
 * Enhances all `.prose-archive` containers within `root`:
 * 1. Wraps Shiki `pre.astro-code` blocks with language + filename header bar & COPY button
 * 2. Wraps wide tables in `.table-scroll`
 * 3. Promotes standalone `p > img[alt]` into `<figure class="prose-figure">` with `<figcaption>`
 * 4. Appends subtle `#` heading anchor copy buttons on `h2[id], h3[id]`
 */
export function enhanceProseContainers(root: ParentNode = document): void {
  const containers = [...root.querySelectorAll<HTMLElement>('.prose-archive')];
  if (containers.length === 0) return;

  let figIndex = 0;

  containers.forEach((prose) => {
    // 1. Code blocks: language + optional filename + one-click copy
    prose.querySelectorAll<HTMLPreElement>('pre.astro-code').forEach((pre) => {
      if (pre.parentElement?.classList.contains('code-frame')) return;

      const lang = (pre.getAttribute('data-language') || 'CODE').toUpperCase();
      const filename = pre.getAttribute('data-filename')?.trim() || '';

      const wrapper = document.createElement('div');
      wrapper.className = 'code-frame my-6';

      const bar = document.createElement('div');
      bar.className = 'code-frame-bar';

      const meta = document.createElement('div');
      meta.className = 'code-frame-meta';

      const langSpan = document.createElement('span');
      langSpan.className = 'font-medium text-ink-secondary tracking-[0.06em]';
      langSpan.textContent = lang;
      meta.appendChild(langSpan);

      if (filename) {
        const sep = document.createElement('span');
        sep.className = 'text-faint';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '/';
        meta.appendChild(sep);

        const fileSpan = document.createElement('span');
        fileSpan.className = 'code-frame-filename';
        fileSpan.textContent = filename;
        meta.appendChild(fileSpan);
      }

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className =
        'ui-btn ui-btn--sm ui-btn--mono shrink-0 !min-h-[24px] !px-2.5 !text-[10.5px]';
      copyBtn.setAttribute('aria-label', '复制代码');
      copyBtn.textContent = 'COPY';

      let resetTimer: number | null = null;
      copyBtn.addEventListener('click', async () => {
        const codeNode = pre.querySelector('code');
        const text = (codeNode?.textContent ?? pre.innerText ?? '').replace(/\n$/, '');
        await copyTextToClipboard(text);
        playSound('click');
        copyBtn.textContent = 'COPIED ✓';
        copyBtn.dataset.copied = 'true';
        if (resetTimer) window.clearTimeout(resetTimer);
        resetTimer = window.setTimeout(() => {
          copyBtn.textContent = 'COPY';
          delete copyBtn.dataset.copied;
        }, 1600);
      });

      bar.appendChild(meta);
      bar.appendChild(copyBtn);
      pre.parentNode?.insertBefore(wrapper, pre);
      wrapper.appendChild(bar);
      wrapper.appendChild(pre);
    });

    // 2. Wrap wide markdown tables in horizontal scroll container
    prose.querySelectorAll('table').forEach((table) => {
      if (table.parentElement?.classList.contains('table-scroll')) return;
      const box = document.createElement('div');
      box.className = 'table-scroll my-6';
      table.parentNode?.insertBefore(box, table);
      box.appendChild(table);
    });

    // 3. Auto-promote standalone `p > img[alt]` into <figure> with caption
    prose.querySelectorAll('p').forEach((p) => {
      if (p.closest('figure')) return;
      const meaningfulChildren = [...p.childNodes].filter(
        (node) => !(node.nodeType === Node.TEXT_NODE && !node.textContent?.trim())
      );
      if (meaningfulChildren.length !== 1) return;
      const only = meaningfulChildren[0];
      if (!(only instanceof HTMLImageElement)) return;
      const alt = only.alt.trim();
      if (!alt) return;

      figIndex += 1;
      const figure = document.createElement('figure');
      figure.className = 'prose-figure';

      const figcaption = document.createElement('figcaption');
      figcaption.className = 'prose-figcaption';
      figcaption.textContent = `FIG.${String(figIndex).padStart(2, '0')} · ${alt}`;

      p.parentNode?.insertBefore(figure, p);
      figure.appendChild(only);
      figure.appendChild(figcaption);
      p.remove();
    });

    // 4. Append subtle heading anchor link copy buttons
    prose.querySelectorAll<HTMLElement>('h2[id], h3[id]').forEach((heading) => {
      if (heading.querySelector('.heading-anchor-btn')) return;
      const id = heading.id;
      if (!id) return;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'heading-anchor-btn';
      btn.setAttribute('aria-label', '复制章节链接');
      btn.title = '复制章节链接';
      btn.textContent = '#';

      let anchorTimer: number | null = null;
      btn.addEventListener('click', async () => {
        const hash = `#${id}`;
        try {
          window.history.replaceState(window.history.state, '', hash);
        } catch {}
        const url = `${window.location.origin}${window.location.pathname}${hash}`;
        await copyTextToClipboard(url);
        playSound('tick');
        btn.textContent = '✓';
        btn.dataset.copied = 'true';
        if (anchorTimer) window.clearTimeout(anchorTimer);
        anchorTimer = window.setTimeout(() => {
          btn.textContent = '#';
          delete btn.dataset.copied;
        }, 1400);
      });

      heading.appendChild(btn);
    });
  });
}
