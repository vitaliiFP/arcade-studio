/* global console, window */
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { writeFile } from 'node:fs/promises';
import { arch, cpus, platform, release } from 'node:os';
import { dirname, join } from 'node:path';
import { argv, env } from 'node:process';

const output = argv[2] ?? 'docs/profiles/rendering.json';
const rendererRef = argv[3];
const counts = [100, 1000, 5000, 10000];
const repeats = 3;
const warmupMs = 1000;
const durationMs = 2400;
const viewport = { width: 1440, height: 900 };
const fixture = await build({
  entryPoints: ['scripts/render-profile-fixture.ts'], bundle: true, minify: true, write: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: rendererRef ? [{
    name: 'renderer-reference',
    setup(builder) {
      builder.onLoad({ filter: /mount\.ts$/ }, ({ path }) => {
        if (!path.endsWith(join('renderer-pixi', 'src', 'viewport', 'mount.ts'))) return undefined;
        return {
          contents: execFileSync('git', ['show', rendererRef + ':packages/renderer-pixi/src/viewport/mount.ts'], { encoding: 'utf8' }),
          loader: 'ts', resolveDir: dirname(path),
        };
      });
    },
  }] : [],
});
const browser = await chromium.launch({ channel: env.PLAYWRIGHT_USE_SYSTEM_CHROME === '1' ? 'chrome' : undefined });
const trials = [];

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return {
    median: (sorted[mid] + sorted[Math.ceil(sorted.length / 2) - 1]) / 2,
    p95: sorted[Math.ceil(sorted.length * .95) - 1],
  };
}

try {
  for (let round = 0; round < repeats; round++) {
    const order = round % 2 ? [...counts].reverse() : counts;
    for (const count of order) {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      try {
        await page.setContent('<style>body{margin:0;width:100vw;height:100vh;overflow:hidden}</style>');
        await page.addScriptTag({ content: fixture.outputFiles[0].text });
        const result = await page.evaluate(([count, warmup, duration]) => window.profileSprites(count, warmup, duration),
          [count, warmupMs, durationMs]);
        trials.push({ round: round + 1, ...result });
      } finally { await page.close(); }
    }
  }
  const results = counts.map((count) => {
    const matching = trials.filter((trial) => trial.count === count);
    const frames = matching.flatMap((trial) => trial.frameMs);
    const fps = 1000 * frames.length / frames.reduce((sum, frame) => sum + frame, 0);
    return { count, fps, frameMs: stats(frames), submitMs: stats(matching.flatMap((trial) => trial.submitMs)) };
  });
  const report = {
    browser: browser.version(), rendererRef: rendererRef ?? 'working tree',
    device: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model },
    viewport, repeats, warmupMs, durationMs, results, trials,
  };
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  for (const result of results) console.log(result);
} finally { await browser.close(); }
