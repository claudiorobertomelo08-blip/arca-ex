import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'tests/stage1/**/*.test.ts',
      'tests/stage2/**/*.test.ts',
      'tests/stage2b/**/*.test.ts',
      'tests/stage3/**/*.test.ts',
    ],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
