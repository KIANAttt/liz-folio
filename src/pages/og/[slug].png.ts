import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Resvg } from '@resvg/resvg-js';
import type { APIRoute } from 'astro';
import { getCollection, type CollectionEntry } from 'astro:content';
import satori, { type Font } from 'satori';
import { getWritingCategoryMeta, SITE } from '@/config/site';
import { estimateReadingMinutes } from '@/lib/reading-time';

export const prerender = true;

export async function getStaticPaths() {
  const entries = await getCollection('writing', ({ data }) => !data.draft);
  return entries.map((entry) => ({ params: { slug: entry.id }, props: { entry } }));
}

// Resolve installed WOFFs once per build, independent of network and system fonts.
const require = createRequire(import.meta.url);
function font(name: string, file: string, weight: Font['weight']): Font {
  const family = name.toLowerCase().replaceAll(' ', '-');
  const path = require.resolve(
    `@fontsource/${family}/files/${family}-${file}-${weight}-normal.woff`
  );
  return { name, weight, data: readFileSync(path) };
}
const fonts = [
  font('Instrument Sans', 'latin', 700),
  font('Instrument Sans', 'latin', 400),
  font('JetBrains Mono', 'latin', 500),
  font('Noto Sans SC', 'chinese-simplified', 700),
  font('Noto Sans SC', 'chinese-simplified', 400),
];

type Style = Record<string, string | number>;
interface Box {
  type: 'div';
  props: { style: Style; children?: string | Box[] };
}
function box(style: Style, children?: string | Box[]): Box {
  return {
    type: 'div',
    props: {
      style: { display: 'flex', boxSizing: 'border-box', minWidth: 0, minHeight: 0, ...style },
      children,
    },
  };
}

const ink = '#111315';
const accent = '#e05320';
const border = '1px solid #d6dde6';
const row = { alignItems: 'center', justifyContent: 'space-between' };
const singleLine = { overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' };

function card({ data, id, body }: CollectionEntry<'writing'>): Box {
  const track = data.trackId?.toUpperCase() || id.split('-')[0].toUpperCase();
  const side = /^[AB]/.test(track) ? track[0] : (data.side ?? 'A');
  const minutes = estimateReadingMinutes(body, data.readingMinutes);
  const category = getWritingCategoryMeta(data.category).shortLabel;
  // At 48px the card fits 21 full-width glyphs per line. Flex text ignores lineClamp.
  const chars = Array.from(data.title);
  const titleSize = chars.length > 36 ? 48 : 56;
  const title = chars.length > 63 ? chars.slice(0, 62).join('') + '…' : data.title;
  const summary = data.summary.split(/(?<=[。！？])/u, 1)[0].trim();
  const header = box({ ...row, height: 92 }, [
    box({ alignItems: 'center', gap: 16 }, [
      box({ width: 15, height: 15, borderRadius: 8, backgroundColor: accent }),
      box({ letterSpacing: 2 }, `LIZ FOLIO // SIDE ${side}`),
      box(
        {
          ...singleLine,
          maxWidth: 200,
          padding: '5px 13px',
          backgroundColor: ink,
          color: '#fafbfc',
          borderRadius: 5,
        },
        track
      ),
    ]),
    box({ alignItems: 'center', gap: 24 }, [
      box({ color: '#3f454f' }, `${minutes} MIN READ`),
      box({ width: 1, height: 20, backgroundColor: '#b4bdc9' }),
      box({ letterSpacing: 2 }, category),
    ]),
  ]);
  const ruler = box(
    { ...row, alignItems: 'flex-start', borderTop: border, height: 20 },
    Array.from({ length: 101 }, (_, i) =>
      box({
        width: i % 10 === 0 ? 2 : 1,
        height: i % 10 === 0 ? 18 : i % 5 === 0 ? 12 : 7,
        backgroundColor:
          i === (side === 'A' ? 0 : 100) ? accent : i % 10 === 0 ? '#656e7a' : '#b4bdc9',
      })
    )
  );
  const content = box(
    {
      flex: 1,
      flexDirection: 'column',
      justifyContent: 'center',
      gap: 24,
      fontFamily: 'Instrument Sans, Noto Sans SC',
    },
    [
      box(
        {
          fontSize: titleSize,
          fontWeight: 700,
          lineHeight: 1.28,
          maxHeight: Math.ceil(titleSize * 1.28 * 3),
          wordBreak: 'break-all',
          overflow: 'hidden',
        },
        title
      ),
      box({ ...singleLine, color: '#3f454f', fontWeight: 400, fontSize: 22 }, summary),
    ]
  );
  const footer = box({ ...row, borderTop: border, height: 78, fontSize: 17 }, [
    box({ alignItems: 'center', gap: 22 }, [
      box({}, new URL(SITE.url).hostname),
      box({ color: '#656e7a' }, data.pubDate.toISOString().slice(0, 10)),
    ]),
    box(
      { gap: 18, color: '#3f454f' },
      data.tags.slice(0, 3).map((tag) => box({ ...singleLine, maxWidth: 196 }, '#' + tag))
    ),
  ]);
  const film = box(
    { ...row, height: 40, borderTop: border },
    Array.from({ length: 40 }, () =>
      box({ width: 14, height: 9, borderRadius: 2, backgroundColor: '#d6dde6' })
    )
  );
  return box(
    {
      width: 1200,
      height: 630,
      backgroundColor: '#eaeef3',
      padding: 30,
      color: ink,
      fontFamily: 'JetBrains Mono, Noto Sans SC',
      fontSize: 19,
      fontWeight: 500,
    },
    [
      box(
        {
          width: '100%',
          height: '100%',
          flexDirection: 'column',
          padding: '0 48px',
          backgroundColor: '#fafbfc',
          border,
          borderRadius: 16,
        },
        [header, ruler, content, footer, film]
      ),
    ]
  );
}

export const GET: APIRoute<{ entry: CollectionEntry<'writing'> }> = async ({ props }) => {
  const svg = await satori(card(props.entry), {
    width: 1200,
    height: 630,
    fonts,
    onStyleError(error) {
      throw error;
    },
  });
  const png = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
};
