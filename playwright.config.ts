import { defineConfig, devices } from '@playwright/test';

// ponytail: declared here because @types/node is not an approved dependency.
declare const process: { env: Record<string, string | undefined> };

const baseURL = process.env.BASE_URL;

export default defineConfig({
  testDir: 'e2e',
  use: {
    baseURL: baseURL ?? 'http://localhost:5183',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // MapLibre needs WebGL, which headless Chromium only gets through SwiftShader.
        launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
      },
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
