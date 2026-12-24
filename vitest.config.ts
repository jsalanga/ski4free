import { defineConfig } from 'vitest/config';
// Agents work in copies of the project under .claude/worktrees, so keep their tests out of this run
export default defineConfig({ test: { include: ['tests/**/*.test.ts', 'tools/**/*.test.ts'], exclude: ['.claude/**', 'node_modules/**'] } });
