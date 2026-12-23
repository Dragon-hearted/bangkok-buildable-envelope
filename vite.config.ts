import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Two static pages: the landing page at / and the tool at /app/.
  build: { rolldownOptions: { input: ['index.html', 'app/index.html'] } },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['e2e/**', 'node_modules/**'],
    // One file at a time: the 16 ms compute timing tests measure about 8 ms alone, but run beside other files they
    // shared the CPU and failed at random (16.2 to 20 ms). The suite takes about 9 s this way.
    fileParallelism: false,
  },
});
