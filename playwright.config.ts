import dotenv from 'dotenv';
import { defineConfig, devices } from '@playwright/test';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });

const STUDIO_DEFAULT_URL =
  'https://studio--studio-8389574161-3faaf.us-central1.hosted.app';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: 'test-results/playwright-report.json' }],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['./tests/reporters/supabase-qa-reporter.ts'],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL || STUDIO_DEFAULT_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
