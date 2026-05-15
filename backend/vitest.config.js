// Vitest config.
//
// Default run = unit tests (no DB). Integration tests yang butuh Postgres
// hanya jalan kalau env TEST_DATABASE_URL di-set.
//
// Pemakaian:
//   npm test           — unit tests saja
//   npm run test:int   — unit + integration (butuh TEST_DATABASE_URL)

import { defineConfig } from 'vitest/config';

const HAS_TEST_DB = Boolean(process.env.TEST_DATABASE_URL);

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    include: HAS_TEST_DB
      ? ['tests/unit/**/*.test.js', 'tests/integration/**/*.test.js']
      : ['tests/unit/**/*.test.js'],
    // Integration tests boot prisma client → butuh sequential supaya tidak race
    // bersaing untuk advisory lock & DB state.
    pool: HAS_TEST_DB ? 'forks' : 'threads',
    forks: { singleFork: true },
    testTimeout: 30000,
    hookTimeout: 30000,
    // Setup global yg load .env.test kalau ada.
    setupFiles: ['./tests/setup.js'],
  },
});
