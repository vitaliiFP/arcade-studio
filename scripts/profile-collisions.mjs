/* global console */
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { arch, platform, release } from 'node:os';
import { argv, cwd, env } from 'node:process';

const path = argv[2];
if (!path) throw new Error('Provide a destination JSON path.');
const baseline = argv[3];
if (baseline && !/^[0-9a-f]{7,40}$/.test(baseline)) throw new Error('Use a hexadecimal Git commit for the baseline.');
const gitSource = (file) => execFileSync('git', ['show', baseline + ':packages/runtime/src/' + file], { encoding: 'utf8' });
const previousRuntime = baseline ? gitSource('index.ts') : undefined;
if (previousRuntime && !previousRuntime.includes('export class GameWorld')) {
  throw new Error('Use a pre-refactor baseline commit containing the runtime implementation at its entry point.');
}
const { outputFiles } = await build({
  stdin: { contents: "export { profileCollisionSteps } from './scripts/collision-profile-fixture.ts';", resolveDir: cwd() },
  bundle: true, minify: true, write: false, platform: 'browser', globalName: 'ArcadeCollisionProfile', format: 'iife',
  plugins: previousRuntime ? [{
    name: 'baseline-runtime',
    setup(plugin) {
      plugin.onLoad({ filter: /packages\/runtime\/src\/index\.ts$/ }, ({ path }) => ({
        contents: previousRuntime.replace("from './logic'", "from './logic/interpreter'"), resolveDir: dirname(path), loader: 'ts',
      }));
      plugin.onLoad({ filter: /packages\/runtime\/src\/logic\/interpreter\.ts$/ }, ({ path }) => ({
        contents: gitSource('logic.ts'), resolveDir: dirname(path), loader: 'ts',
      }));
    },
  }] : [],
});
const browser = await chromium.launch({ channel: env.PLAYWRIGHT_USE_SYSTEM_CHROME === '1' ? 'chrome' : undefined });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: outputFiles[0].text });
  const samples = await page.evaluate('ArcadeCollisionProfile.profileCollisionSteps()');
  if (samples.contacts !== 200) throw new Error('Unexpected collision total: ' + samples.contacts);
  const ordered = [...samples.samplesMs].sort((a, b) => a - b);
  const metrics = {
    runtimeSource: baseline ?? 'working-tree',
    browser: browser.version(), host: { platform: platform(), release: release(), arch: arch() },
    ...samples, medianMs: ordered[Math.floor(ordered.length / 2)], p95Ms: ordered[Math.ceil(ordered.length * .95) - 1],
  };
  await writeFile(path, JSON.stringify(metrics, null, 2) + '\n');
  console.log({ medianMs: metrics.medianMs, p95Ms: metrics.p95Ms, contacts: metrics.contacts, samples: ordered.length });
} finally { await browser.close(); }
