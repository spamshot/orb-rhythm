/** Bundles the game server and its one dependency into a single file, so the Pi only needs Node. */

import { defineConfig } from 'vite';

export default defineConfig({
  ssr: { noExternal: true },
  build: {
    ssr: 'server/server.ts',
    outDir: 'deploy/dist',
    emptyOutDir: true,
    target: 'node20',
    rollupOptions: { output: { entryFileNames: 'server.mjs' } },
  },
});
