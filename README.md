# Liz Folio

> AI Design Engineer personal site & modular digital archive — inspired by Teenage Engineering TP-7 & Hasselblad 907X.
>
> Live site / 在线访问：**https://lizfolio.dev**

---

## Highlights / 核心特性

- **Instant Dual-Material Skinning / 三层 Design Token 瞬时换肤**：Anodized Silver (TP-7) ↔ Matte Black (907X) with zero component invasion via CSS custom properties & Tailwind v4 `@theme inline`.
- **Zero-Asset Web Audio Deck / 纯代码 10 轨磁带合成器**：Synthesized ambient loops (`T01–T10`) and tactile UI detent clicks powered entirely by the Web Audio API — no external MP3 files.
- **Interactive Lab & Command Palette / 物理实验台与命令面板**：Spring-detent physics playground, live material token swatch, and `⌘K` keyboard navigation.
- **Engineering-First Static Pipeline / 静态发布与校验门禁**：Astro 5, TypeScript, MDX + KaTeX math, Shiki dual-theme code blocks, Satori dynamic Open Graph images, RSS, Sitemap, and Cloudflare Workers static assets.

## Tech Stack / 技术栈

- **Framework**: Astro 5 + MDX + TypeScript
- **Styling**: Tailwind CSS v4 + layered CSS Tokens
- **Audio & Graphics**: Web Audio API + Satori / Resvg (OG PNGs) + KaTeX
- **Deployment**: Cloudflare Workers (Static Assets via `cf` CLI)

## Quickstart / 本地运行

```bash
# Install dependencies
npm install

# Start local dev server
npm run dev

# Run typecheck, ESLint, production build, and dist verification
npm run verify

# Deploy static assets to Cloudflare Workers (requires cf auth)
npm run deploy:cf
```

## Open-Source Scope / 开源说明

This repository is shared as a **personal site source reference**, not a turnkey zero-config blog theme. If you adapt it for your own site:

1. Update site identity, canonical URL, and social links in `src/config/site.ts`, `astro.config.mjs`, `public/robots.txt`, and `cloudflare.config.ts`.
2. Replace or remove all personal content in `src/content/`, `src/data/profile.ts`, `public/images/`, and `public/og-default.png`.

本仓库作为**个人站点源码参考**公开，而非开箱即用的保姆级主题。如需基于此代码搭建你自己的网站，请替换 `src/config/site.ts` 中的站点信息，并清空/替换个人文章、履历与图片资源。

## License / 协议说明

- **Source Code（源码）**：MIT License — see [`LICENSE`](./LICENSE).
- **Content & Personal Assets（文章与个人素材）**：All Rights Reserved — `src/content/`, `src/data/profile.ts`, `public/images/`, and `public/og-default.png` are **not** licensed under MIT.
