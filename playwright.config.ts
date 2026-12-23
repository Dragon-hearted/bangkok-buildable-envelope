import { defineConfig, devices } from '@playwright/test';

// ponytail: declared here because @types/node is not an approved dependency.
declare const process: { env: Record<string, string | undefined> };

const baseURL = process.env.BASE_URL;
// Parallel checkouts each set their own dev port, so they never reuse another checkout's server.
const devPort = process.env.PW_DEV_PORT ?? '5183';
const PERF = /break-perf\.spec\.ts/;
const chromium = {
  ...devices['Desktop Chrome'],
  // MapLibre needs WebGL, which headless Chromium only gets through SwiftShader.
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
};

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: baseURL ?? `http://localhost:${devPort}`,
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: PERF,
      use: chromium,
    },
    // The drag performance spec counts frames and computes, so it runs alone, after the rest: with other
    // software-rendered browsers on the CPU its 40-corner drag fell under 20 computes (S11 full-suite runs: 19, 15;
    // alone: 46).
    {
      name: 'perf',
      testMatch: PERF,
      dependencies: ['chromium'],
      use: chromium,
    },
  ],
  webServer: baseURL
    ? undefined
    : {
        command: `npm run dev -- --port ${devPort} --strictPort`,
        url: `http://localhost:${devPort}`,
        reuseExistingServer: true,
      },
});
