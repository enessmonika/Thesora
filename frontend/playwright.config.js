import { defineConfig } from '@playwright/test';

const baseURL = process.env.PW_BASE_URL || 'http://127.0.0.1:5175';
const slowMo = Number(process.env.PW_SLOWMO || '0');
const headed = process.env.PW_HEADED === '1';

export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    channel: 'msedge',
    headless: !headed,
    launchOptions: { slowMo },
    screenshot: 'on',
    video: 'on',
    trace: 'retain-on-failure',
    viewport: { width: 1366, height: 768 },
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
  },
  outputDir: 'test-results',
});
