import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import type { Plugin } from 'vite';

const name = 'virtual:arcade-player';
const entry = fileURLToPath(new URL('./player.ts', import.meta.url));

export function standalonePlayer(): Plugin {
  return {
    name: 'arcade-standalone',
    resolveId(id) { if (id === name) return '\0' + name; },
    async load(id) {
      if (id !== '\0' + name) return;
      for (const file of [entry]) this.addWatchFile(file);
      const bundle = await build({ entryPoints: [entry], platform: 'browser', target: 'es2022', bundle: true, minify: true, write: false });
      return 'export default ' + JSON.stringify(bundle.outputFiles[0]!.text);
    },
  };
}
