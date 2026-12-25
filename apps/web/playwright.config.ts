import path from 'node:path';
import { defineConfig } from '@playwright/test';

const PORT = 8899;
const ROOT = path.resolve(import.meta.dirname, '../..');
const DATA_DIR = path.join(ROOT, 'data', 'e2e');

export default defineConfig({
  testDir: './e2e',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1440, height: 960 },
  },
  webServer: {
    command: 'npx tsx ../server/src/index.ts',
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORT: String(PORT),
      DATA_DIR,
      HOTPULSE_MOCK_AI: '1',
      SILICONFLOW_API_KEY: 'test-key',
      FIRECRAWL_API_KEY: '',
      HOTPULSE_MAX_CANDIDATES: '8',
      HOTPULSE_AI_CONCURRENCY: '2',
    },
  },
});
