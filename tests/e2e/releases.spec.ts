import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGN4+PHZf5FpTf8ZQASIAwBm+gvFsgZbtwAAAABJRU5ErkJggg==', 'base64');
const entity = (name: string) => ({ name, exact: true } as const);

test('saves, reloads and protects a newer commit from another tab', async ({ page, context }) => {
  await page.goto('/');
  const saveStatus = page.getByLabel('Save status');
  await expect(saveStatus).toHaveText('Unsaved');
  await page.getByRole('button', entity('Save')).click();
  await expect(saveStatus).toHaveText('Saved');
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByLabel('Save status')).toHaveText('Saved');
  await page.getByRole('button', entity('Player Ship')).click();
  await page.getByLabel('Name', { exact: true }).fill('Current ship');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await page.getByRole('button', entity('Save')).click();
  await expect(saveStatus).toHaveText('Saved');
  await other.getByRole('button', entity('Player Ship')).click();
  await other.getByLabel('Name', { exact: true }).fill('Stale tab ship');
  await other.getByLabel('Name', { exact: true }).press('Enter');
  await other.getByRole('button', entity('Save')).click();
  await expect(other.getByLabel('Save status')).toHaveText('Conflict');
  await expect(other.getByRole('button', entity('Stale tab ship'))).toBeVisible();
  await page.reload();
  await expect(saveStatus).toHaveText('Saved');
  await expect(page.getByRole('button', entity('Current ship'))).toBeVisible();
  await expect(page.getByRole('button', entity('Undo'))).toBeDisabled();
});

test('runs and restarts the graph-driven shooter with editing isolated', async ({ page }) => {
  await page.goto('/');
  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  await page.locator('summary').filter({ hasText: /^Visual logic$/ }).click();
  await page.getByRole('button', entity('Open logic editor')).click();
  await page.getByRole('button', entity('Create graph from gameplay')).click();
  await expect(page.getByText('Graph drives playback.', { exact: false })).toBeVisible();
  await expect(page.locator('.logic-card')).toHaveCount(10);
  await page.locator('.logic-card').filter({ hasText: /^movenode-/ }).click();
  const speed = page.getByLabel('Node movement speed');
  await expect(speed).toHaveValue('295');
  await speed.fill('400');
  await speed.press('Tab');
  await page.getByRole('button', entity('Apply node')).click();
  await expect(speed).toHaveValue('400');
  await page.getByRole('button', entity('Close logic editor')).click();
  await page.getByRole('button', entity('Play')).click();
  const hud = page.getByLabel('Game status');
  await expect(hud).toContainText('Playing');
  const score = page.getByLabel('Game status');
  await page.keyboard.down('Space');
  await expect(score).toContainText('score 100', { timeout: 5000 });
  await page.keyboard.up('Space');
  await page.getByRole('button', entity('Pause')).click();
  await expect(hud).toContainText('Paused');
  await page.getByRole('button', entity('Restart')).click();
  await expect(hud).toContainText('score 0');
  await page.getByRole('button', entity('Stop')).click();
  await expect(hud).toBeHidden();
  await expect(page.getByRole('button', entity('Drone Beta'))).toBeVisible();
  await expect(page.getByLabel('Position X')).toHaveValue('480');
});

test('round-trips graph, timeline and an image across frameworks, then exports a standalone player', async ({ page, context }, info) => {
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByText('Asset manager', { exact: true }).click();
  await page.getByLabel('Upload sprite image').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: png });
  const sprite = page.locator('.asset-result').filter({ hasText: 'test.png' });
  await expect(sprite).toBeVisible();
  await sprite.getByRole('button', entity('Apply sprite')).click();
  await page.locator('summary').filter({ hasText: /^Visual logic$/ }).click();
  await page.getByRole('button', entity('Open logic editor')).click();
  await page.getByRole('button', entity('Create graph from gameplay')).click();
  await page.getByRole('button', entity('Close logic editor')).click();
  await page.getByText('Timeline', { exact: true }).click();
  await page.getByRole('button', entity('Add clip')).click();
  await page.getByRole('button', entity('Add keyframe')).click();
  await expect(page.getByRole('button', entity('0s'))).toBeVisible();
  await page.getByRole('button', entity('New keyframe')).click();
  await page.getByLabel('Keyframe time').fill('1');
  await page.getByLabel('Keyframe value', { exact: true }).fill('555');
  await page.getByRole('button', entity('Add keyframe')).click();
  await expect(page.getByRole('button', entity('1s'))).toBeVisible();

  const exported = page.waitForEvent('download');
  await page.getByRole('button', entity('Export')).click();
  const file = await exported;
  const data = await readFile((await file.path())!);
  const other = await context.newPage();
  await other.goto(info.project.name === 'react' ? 'http://127.0.0.1:5174/' : 'http://127.0.0.1:5173/');
  await expect(other.locator('canvas')).toBeVisible();
  await other.getByLabel('Import project file').setInputFiles({ name: 'project.arcade.json', mimeType: 'application/json', buffer: data });
  await expect(other.getByLabel('Save status')).toHaveText('Saved');
  await expect(other.getByRole('button', entity('Undo'))).toBeDisabled();
  await other.getByRole('button', entity('Player Ship')).click();
  await other.getByText('Asset manager', { exact: true }).click();
  await expect(other.locator('.asset-result').filter({ hasText: 'test.png' }).locator('img')).toBeVisible();
  await other.getByText('Timeline', { exact: true }).click();
  await expect(other.getByRole('button', entity('1s'))).toBeVisible();
  await other.getByLabel('Import project file').setInputFiles({
    name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{"kind":"invalid"}'),
  });
  await expect(other.getByRole('status').filter({ hasText: 'Choose an Arcade Studio project file' })).toBeVisible();
  await expect(other.getByRole('button', entity('1s'))).toBeVisible();
  const playback = other.waitForEvent('download');
  await other.getByRole('button', entity('Export game HTML')).click();
  const html = await readFile((await (await playback).path())!, 'utf8');
  const player = await context.newPage();
  await player.route('**/standalone-test', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await player.goto('http://127.0.0.1:5173/standalone-test');
  await expect(player.getByRole('status')).toContainText('Ready');
  await player.getByRole('button', entity('Start game')).click();
  await expect(player.getByRole('status')).toContainText('Playing');
});

test('reloads its current document after a different project autosaves in another tab', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByLabel('Save status')).toHaveText('Unsaved');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByLabel('Save status')).toHaveText('Saved');

  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.getByLabel('Save status')).toHaveText('Saved');
  await second.getByLabel('Open example project').selectOption('breakout');
  const paddle = second.getByRole('button', { name: 'Paddle', exact: true });
  await expect(paddle).toBeVisible();
  await expect(second.getByLabel('Save status')).toHaveText('Saved');

  await page.getByRole('button', { name: 'Player Ship', exact: true }).click();
  await page.getByLabel('Name', { exact: true }).fill('Background edit');
  await page.getByLabel('Name', { exact: true }).press('Enter');
  await expect(page.getByLabel('Save status')).toHaveText('Saved');

  await second.getByRole('button', { name: 'Reload saved', exact: true }).click();
  await expect(second.getByLabel('Save status')).toHaveText('Saved');
  await expect(paddle).toBeVisible();

  const fresh = await context.newPage();
  await fresh.goto(page.url());
  await expect(fresh.getByRole('button', { name: 'Paddle', exact: true })).toBeVisible();
});
