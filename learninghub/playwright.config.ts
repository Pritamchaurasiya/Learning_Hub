import { defineConfig, devices } from '@playwright/test'

/**
 * Playwright E2E Testing Configuration for LearningHub
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './e2e',

  /* Run tests in files in parallel */
  fullyParallel: true,

  /* Fail the build on CI if you accidentally left test.only in the source code */
  forbidOnly: !!process.env.CI,

  /* Retry on CI (2x) and locally (1x) to handle Vite cold-start flakiness */
  retries: process.env.CI ? 2 : 1,

  /* Run tests sequentially to avoid DB lock collisions */
  workers: 1,

  /* Reporter to use */
  reporter: 'html',

  /* Global test timeout — increased for Vite cold-start module compilation */
  timeout: 60000,

  /* Shared settings for all the projects below */
  use: {
    /* Base URL to use in actions like `await page.goto('/')` */
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',

    /*
     * Shared E2E state models a returning visitor who already answered the
     * location-consent prompt. First-visit consent behavior is covered by
     * country-consent.spec.ts with an isolated empty storage state.
     */
    storageState: {
      cookies: [],
      origins: [
        {
          origin: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
          localStorage: [
            { name: 'lh_location_permission_requested', value: 'true' },
            { name: 'cookieConsent', value: 'accepted' },
          ],
        },
      ],
    },

    /* Navigation timeout — Vite cold-starts can take 30s+ on first load */
    navigationTimeout: 45000,

    /* Collect trace when retrying the failed test */
    trace: 'on-first-retry',

    /* Screenshot on failure */
    screenshot: 'only-on-failure',

    /* Video recording on failure */
    video: 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      // Run the cookie-backed student flow before tests using simulated sessions.
      // Those sessions must not consume the real fixture's authentication budget.
      name: 'student-api',
      testMatch: '**/student-integration.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'chromium',
      dependencies: ['student-api'],
      testIgnore: '**/student-integration.spec.ts',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  /* Run local Vite dev server before starting the tests.
   * The backend should be started separately if running live-backend E2E tests.
   * Mocked tests (problems, tests-a) use page.route() and don't need a backend. */
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      NODE_ENV: 'test',
      VITE_API_URL: 'http://localhost:5000/api/v1',
    },
  },
})
