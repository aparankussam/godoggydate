import { defineConfig } from '@playwright/test';

// Starts the Firebase emulators (Java needed) and `npm run dev:emulators` on :3002.
// Locally an already-running pair is reused; the ones we start are killed afterwards.
export default defineConfig({
  testDir: './e2e',
  workers: 1, // tests share one Auth emulator
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: 'http://localhost:3002', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    {
      name: 'emulators',
      command: 'npx --yes firebase-tools@13 emulators:start --only auth,firestore,storage --project demo-godoggydate',
      cwd: '..',
      url: 'http://127.0.0.1:9099',
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 },
    },
    {
      name: 'web',
      command: 'npm run dev:emulators',
      url: 'http://localhost:3002',
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    },
  ],
});
