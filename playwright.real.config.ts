import { defineConfig, devices } from '@playwright/test'

/**
 * Real-database E2E: built API (against DATABASE_URL, a test database)
 * plus serve-web with SSR, no stubs. CI provides PostgreSQL as a
 * service container; locally, point DATABASE_URL at a disposable
 * test database and run `npm run test:e2e:real`.
 */
const databaseUrl = process.env.DATABASE_URL ?? ''

export default defineConfig({
  testDir: './e2e',
  testMatch: 'real-db.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run build:api && npm run start:api',
      url: 'http://127.0.0.1:3100/openapi.json',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        NODE_ENV: 'test',
        DEV_ADMIN_ENABLED: 'true',
        API_HOST: '127.0.0.1',
        API_PORT: '3100',
        DATABASE_URL: databaseUrl,
        // Storage is not exercised here; health is not asserted.
        S3_ENDPOINT: 'http://127.0.0.1:9',
        S3_REGION: 'us-east-1',
        S3_BUCKET: 'catalog-test',
        S3_ACCESS_KEY_ID: 'test',
        S3_SECRET_ACCESS_KEY: 'test',
      },
    },
    {
      command: 'npm run build && node scripts/serve-web.mjs',
      url: 'http://127.0.0.1:4174/items',
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        WEB_HOST: '127.0.0.1',
        WEB_PORT: '4174',
        API_UPSTREAM: 'http://127.0.0.1:3100',
      },
    },
  ],
})
