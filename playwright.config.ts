import { defineConfig } from '@playwright/test';
import { env } from 'node:process';

const targets = [{ name: 'react', port: 5173 }, { name: 'vue', port: 5174 }] as const;
const baseURL = (port: number) => `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  workers: 2,
  use: {
    browserName: 'chromium',
    channel: env.PLAYWRIGHT_USE_SYSTEM_CHROME === '1' ? 'chrome' : undefined,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: targets.map(({ name, port }) => ({
    command: `pnpm dev:${name} --host 127.0.0.1`,
    url: baseURL(port),
  })),
  projects: targets.map(({ name, port }) => ({ name, use: { baseURL: baseURL(port) } })),
});
