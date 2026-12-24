import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const configDir = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(configDir, '../..');
const sdkHarnessPath = resolve(configDir, 'helpers/tgcloud-sdk-harness.ts');

export default defineConfig({
  root: rootDir,
  resolve: {
    alias: {
      'sdk/db': sdkHarnessPath,
      sdk: sdkHarnessPath,
    },
  },
  test: {
    include: ['tests/tgcloud/**/*.test.ts'],
  },
});
