import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  test: { env: { APP_SECRET: 'test-secret-test-secret-test-secret', PGLITE_DIR: 'memory://', APP_URL: 'https://example.test' } },
});
