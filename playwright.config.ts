import { defineConfig, devices } from '@playwright/test';

// Tests marked @everywhere also run in Firefox, Safari's engine, on a phone and on a tablet.
const everywhere = { grep: /@everywhere/ };
// Where Windows refuses to start Playwright's Firefox, it can run in a container. See documentation/TESTING/README.md.
const inDocker = (address: string | undefined) => address ? { connectOptions: { wsEndpoint: address, exposeNetwork: '<loopback>' } } : {};
const firefoxInDocker = inDocker(process.env.QA_FIREFOX), webkitInDocker = inDocker(process.env.QA_WEBKIT);
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '**/*.spec.ts',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  // Two at a time: more starve a computer with 16 GB, and everything then times out.
  workers: 2,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]],
  use: { baseURL: 'http://localhost:4000', screenshot: 'only-on-failure',
    // Recording every test is slow. To film a failure: QA_VIDEO=1 npm run test:qa -- --last-failed
    video: process.env.QA_VIDEO ? 'retain-on-failure' : 'off', trace: 'retain-on-failure', contextOptions: { reducedMotion: 'reduce' } },
  webServer: { command: 'node --env-file=.env tests/e2e/helpers/server.ts', url: 'http://127.0.0.1:4001', timeout: 180_000, reuseExistingServer: false },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 } } },
    { name: 'firefox', ...everywhere, use: { ...devices['Desktop Firefox'], viewport: { width: 1366, height: 768 }, ...firefoxInDocker } },
    { name: 'webkit', ...everywhere, use: { ...devices['Desktop Safari'], viewport: { width: 1366, height: 768 }, ...webkitInDocker } },
    { name: 'phone', ...everywhere, use: { ...devices['Pixel 7'] } },
    { name: 'iphone', ...everywhere, use: { ...devices['iPhone 14'], ...webkitInDocker } },
    { name: 'tablet', ...everywhere, use: { ...devices['iPad Mini'], ...webkitInDocker } },
  ],
});
