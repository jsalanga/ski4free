import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['tools/check/flow.test.ts'], testTimeout: 60000 } });
