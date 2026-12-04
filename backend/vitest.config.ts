import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./test/globalSetup.ts'],
    env: { NODE_ENV: 'test', DATABASE_URL: 'file:./test.db', JWT_SECRET: 'test-secret-0123456789-0123456789-0123456789', SMS_PROVIDER: 'none' },
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
