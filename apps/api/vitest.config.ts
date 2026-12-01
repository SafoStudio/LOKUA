import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    env: {
      NODE_ENV: 'test'
    },
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    isolate: false,
    restoreMocks: true,
    unstubGlobals: true,
    globalSetup: ['tests/integration/helpers/global-setup.ts']
  }
});
