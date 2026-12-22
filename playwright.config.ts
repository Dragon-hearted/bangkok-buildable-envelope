import { defineConfig, devices } from '@playwright/test';

// ponytail: declared here because @types/node is not an approved dependency.
declare const process: { env: Record<string, string | undefined> };

const baseURL = process.env.BASE_URL;
const PERF = /break-perf\.spec\.ts/;
const chromium = {
  ...devices['Desktop Chrome'],
  // MapLibre needs WebGL, which headless Chromium only gets through SwiftShader.
  launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
};

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: baseURL ?? 'http://localhost:5183',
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
        command: 'npm run dev -- --port 5183 --strictPort',
        url: 'http://localhost:5183',
        reuseExistingServer: true,
      },
});
