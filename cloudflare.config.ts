import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'liz-folio',
    compatibilityDate: '2026-12-25',
    domains: ['lizfolio.dev', 'www.lizfolio.dev'],
    workersDev: false,
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
