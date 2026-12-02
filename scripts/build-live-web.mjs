import { build } from 'vite';

// Build the authenticated console against a real API, not the demo fixture.
// The analytics endpoint is deliberately set so the browser test can prove the
// live build never contacts it.
process.env.VITE_DEMO_MODE = 'false';
process.env.VITE_ANALYTICS_URL = 'https://analytics.invalid/permiscope-test';

await build({
  configFile: 'vite.config.mts',
  build: {
    outDir: '../dist/web-live',
    emptyOutDir: true,
  },
});
