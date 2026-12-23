import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['frontend/src/nimi/**/*.test.ts', 'scripts/**/*.test.mjs'],
  },
});
