import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Stamps sw.js with a build id so each deploy gets a fresh app-shell cache. */
function serviceWorkerBuildId(): Plugin {
  let outDir = 'dist';
  return {
    name: 'service-worker-build-id',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async writeBundle() {
      const file = join(outDir, 'sw.js');
      const source = await readFile(file, 'utf8');
      await writeFile(file, source.replaceAll('__BUILD_ID__', Date.now().toString(36)));
    },
  };
}

// Served from https://<user>.github.io/<repo>/ — relative URLs keep the build
// working under any sub-path.
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0 },
  plugins: [serviceWorkerBuildId()],
  test: { include: ['test/**/*.test.ts'] },
});
