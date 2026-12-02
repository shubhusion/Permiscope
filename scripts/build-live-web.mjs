import express from 'express';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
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

const previewPort = process.argv[2];
if (previewPort) {
  const require = createRequire(import.meta.url);
  const staticDir = resolve('dist/web-live');
  const dataDir = mkdtempSync(join(tmpdir(), 'permiscope-live-console-'));
  process.once('exit', () => rmSync(dataDir, { recursive: true, force: true }));
  process.once('SIGTERM', () => process.exit(0));
  process.env.TS_NODE_PROJECT = resolve('tsconfig.json');
  process.env.PERMISCOPE_DASHBOARD_TOKEN = 'browser-test-token';
  process.env.PERMISCOPE_AUDIT_SECRET = 'local-browser-test-signing-key';
  process.env.PERMISCOPE_DASHBOARD_DATA_DIR = join(dataDir, 'data');
  process.chdir(dataDir);

  require('ts-node/register');
  const { app: dashboard } = require('../src/dashboard/server.ts');
  const app = express();
  app.use(express.static(staticDir));
  app.use(dashboard);
  app.listen(Number(previewPort), '127.0.0.1');
}
