/* global console, document, fetch, performance, requestAnimationFrame */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { arch, platform, release } from 'node:os';
import { resolve } from 'node:path';
import { cwd, env, execPath } from 'node:process';
import { setTimeout } from 'node:timers/promises';
import { gzipSync } from 'node:zlib';

const builds = [{ name: 'react', port: 4173 }, { name: 'vue', port: 4174 }];
const servers = [];
const root = cwd();
const channel = env.PLAYWRIGHT_USE_SYSTEM_CHROME === '1' ? 'chrome' : undefined;

async function preview({ name, port }) {
  const url = `http://127.0.0.1:${port}/`;
  const server = spawn(execPath, [resolve(root, 'node_modules/vite/bin/vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: resolve(root, 'apps', `studio-${name}`), stdio: 'ignore' });
  servers.push(server);
  for (let attempt = 0; attempt < 150; attempt++) {
    if (server.exitCode !== null) throw new Error(`Preview failed for ${name}.`);
    try { if ((await fetch(url)).ok) return url; } catch { /* Wait for Vite. */ }
    await setTimeout(100);
  }
  throw new Error(`Preview timed out for ${name}.`);
}

async function measure(page, event, interaction, target) {
  await page.evaluate((type) => {
    document.documentElement.removeAttribute('data-benchmark-ms');
    document.addEventListener(type, () => {
      const start = performance.now();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.documentElement.dataset.benchmarkMs = String(performance.now() - start);
      }));
    }, { capture: true, once: true });
  }, event);
  await interaction();
  await target();
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-benchmark-ms'));
  return Number(await page.locator('html').getAttribute('data-benchmark-ms'));
}

async function workload(page, url) {
  await page.goto(url);
  await page.locator('canvas').waitFor();
  const samples = { selection: [], inspector: [] };
  for (let index = 0; index < 35; index++) {
    const name = index % 2 ? 'Drone Beta' : 'Player Ship';
    const entity = page.getByRole('button', { name, exact: true });
    const selection = await measure(page, 'click', () => entity.click(),
      () => page.waitForFunction((name) => document.querySelector('.selection strong')?.textContent === name, name));
    const input = page.getByLabel('Position X');
    const x = String(500 + index);
    await input.fill(x);
    const inspector = await measure(page, 'keydown', () => input.press('Enter'),
      () => page.waitForFunction((value) => document.querySelector('.statusbar span:last-child')?.textContent === value, `Revision ${index + 1}`));
    if (index >= 5) {
      samples.selection.push(selection);
      samples.inspector.push(inspector);
    }
  }
  return samples;
}

const summarize = (samples) => {
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return { median: (sorted[Math.floor(middle)] + sorted[Math.ceil(middle) - 1]) / 2, p95: sorted[Math.ceil(sorted.length * .95) - 1], n: sorted.length };
};

async function bundle(name) {
  const directory = resolve('apps', `studio-${name}`, 'dist', 'assets');
  const files = (await readdir(directory)).filter((name) => name.endsWith('.js') || name.endsWith('.css'));
  const sizes = await Promise.all(files.map(async (name) => {
    const data = await readFile(resolve(directory, name));
    return { name, bytes: data.length, gzip: gzipSync(data).length };
  }));
  return {
    bytes: sizes.reduce((sum, item) => sum + item.bytes, 0),
    gzip: sizes.reduce((sum, item) => sum + item.gzip, 0),
    files: sizes,
  };
}

const active = await Promise.all(builds.map(preview));
const browser = await chromium.launch({ channel });
try {
  const metrics = {};
  for (let round = 0; round < 3; round++) {
    for (const index of round % 2 ? [1, 0] : [0, 1]) {
      const { name } = builds[index];
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
      try {
        const page = await context.newPage();
        const values = await workload(page, active[index]);
        (metrics[name] ??= []).push(values);
      } finally { await context.close(); }
    }
  }
  const data = { browser: browser.version(), host: { platform: platform(), release: release(), arch: arch() }, viewport: [1440, 900], roundSamples: metrics, summary: {} };
  for (const { name } of builds) data.summary[name] = {
    selection: summarize(metrics[name].flatMap(({ selection }) => selection)),
    inspector: summarize(metrics[name].flatMap(({ inspector }) => inspector)),
    bundle: await bundle(name),
  };
  await mkdir('docs', { recursive: true });
  await writeFile('docs/performance-results.json', JSON.stringify(data, null, 2) + '\n');
  for (const [name, result] of Object.entries(data.summary)) {
    console.log(name, result.selection, result.inspector, { bytes: result.bundle.bytes, gzip: result.bundle.gzip });
  }
} finally {
  await browser.close();
  for (const server of servers) server.kill();
}
