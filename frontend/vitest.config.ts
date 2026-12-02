import path from 'node:path'

import { defineConfig } from 'vitest/config'

// Unit tests cover plain TypeScript helpers, so no React or Tailwind plugins are needed.
// Run them with `npm test` (scripts/vitest.mjs works around a Windows drive-letter issue).
export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
