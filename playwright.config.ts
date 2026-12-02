import { defineConfig, devices } from '@playwright/test';

const port = 4175;
const baseURL = `http://localhost:${port}`;
const livePort = 4176;
export const liveBaseURL = `http://127.0.0.1:${livePort}`;

export default defineConfig({
  testDir: './tests/a11y',
  // Browser/page setup is the slow part on shared runners; keep it bounded.
  fullyParallel: false,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  reporter: 'list',
  use: { baseURL },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `npx vite preview --port ${port} --strictPort`,
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `npm run build:web:live -- ${livePort}`,
      url: liveBaseURL,
      timeout: 60_000,
    },
  ],
});
