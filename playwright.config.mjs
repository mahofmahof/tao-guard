import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './browser',
  timeout: 30_000,
  reporter: 'list',
  use: { browserName: 'chromium', headless: true, serviceWorkers: 'block' },
});
