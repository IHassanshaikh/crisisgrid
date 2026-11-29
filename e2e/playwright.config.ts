import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the real running app (web + API + agents).
 * Start the three services first (start-all.bat, or pnpm dev:api / dev:agents / dev:web), then:
 *   pnpm test:e2e
 * Uses the locally installed Chrome (PW_CHANNEL=msedge for Edge, or PW_CHANNEL= for Playwright's own Chromium).
 * Tests create their own uniquely named accounts and records; run them against a local/demo database only.
 */
export default defineConfig({
  testDir: '.',
  globalTeardown: './teardown.ts',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_WEB_URL ?? 'http://localhost:3005',
    channel: process.env.PW_CHANNEL === '' ? undefined : (process.env.PW_CHANNEL ?? 'chrome'),
    headless: true,
    trace: 'off',
    viewport: { width: 1366, height: 860 },
  },
});
