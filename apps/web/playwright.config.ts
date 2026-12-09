import { defineConfig, devices } from '@playwright/test';

/**
 * E2E runs against a production build served by `vite preview`, which executes the real Worker
 * (workerd) with a local D1 that is migrated and seeded with the demo data first.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'he-IL',
    timezoneId: 'Asia/Jerusalem',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    {
      name: 'mobile',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 1,
      },
    },
  ],
  webServer: {
    command: 'pnpm build && pnpm db:migrate && pnpm db:seed && pnpm preview',
    url: 'http://localhost:4173/api/v1/health',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
