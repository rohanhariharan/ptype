import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 180_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://localhost:4173',
  },
  webServer: [
    {
      command: 'npm run serve',
      url: 'http://localhost:4173/emulator/index.html',
      reuseExistingServer: true,
      timeout: 30_000,
    },
    {
      command: 'npm run api',
      url: 'http://localhost:8787/api/health',
      reuseExistingServer: true,
      timeout: 30_000,
    },
  ],
});
