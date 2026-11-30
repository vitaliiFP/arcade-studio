import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('edits actors, prefabs, variables and ordered rules through forms', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByText('Game configuration', { exact: true }).click();
  await page.getByRole('button', { name: 'Open gameplay editor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Gameplay editor' });
  const section = dialog.getByLabel('Gameplay section');
  await expect(dialog.getByLabel('Movement speed')).toHaveValue('295');
  await dialog.getByLabel('Movement speed').fill('425');

  await section.selectOption('prefabs');
  await dialog.getByLabel('Prefab to edit').selectOption('bolt');
  await dialog.getByLabel('Sprite opacity').fill('.65');
  await section.selectOption('variables');
  await dialog.getByLabel('Variable ID').fill('shield');
  await dialog.getByRole('button', { name: 'Add variable' }).click();
  await dialog.getByLabel('Variable type').selectOption('boolean');
  await dialog.getByLabel('Initial value').check();

  await section.selectOption('collisions');
  await expect(dialog.getByLabel('Amount to add')).toHaveValue('100');
  await dialog.getByLabel('Amount to add').fill('140');
  await dialog.getByRole('group', { name: 'Action 3' }).getByRole('button', { name: 'Move action earlier' }).click();
  await expect(dialog.getByRole('group', { name: 'Action 2' }).getByLabel('Amount to add')).toHaveValue('140');
  await dialog.getByRole('button', { name: 'Apply gameplay' }).click();
  await expect(dialog).toBeHidden();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const saved = JSON.parse(await readFile((await (await download).path())!, 'utf8'));
  expect(saved.project.game.variables.shield).toBe(true);
  expect(saved.project.game.prefabs.bolt.sprite.opacity).toBe(.65);
  expect(saved.project.game.actors.player.movement.speed).toBe(425);
  expect(saved.project.game.collisions[0].actions[1]).toEqual({ type: 'add', variable: 'score', value: 140 });

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.keyboard.down('Space');
  await expect(page.getByLabel('Game status')).toContainText('score 140');
  await page.keyboard.up('Space');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
});

test('adds, selects and saves styled variable-bound scene text with standalone rendering', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  const canvas = page.locator('canvas[aria-label="Scene canvas"]');
  await expect(canvas).toBeVisible();
  await page.getByText('Scene text', { exact: true }).click();
  await page.getByRole('button', { name: 'Add text object' }).click();
  const entity = page.getByRole('button', { name: 'Text', exact: true });
  await expect(entity).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Text content').fill('Score: {value}');
  await page.getByLabel('Text size').fill('36');
  await page.getByLabel('Text color').fill('#ff22cc');
  await page.getByLabel('Bind variable').selectOption('score');
  await page.getByRole('button', { name: 'Apply text' }).click();

  await page.getByRole('button', { name: 'Beacon', exact: true }).click();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing canvas geometry.');
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 } });
  await expect(entity).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByLabel('Save status')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByLabel('Save status')).toHaveText('Saved');
  await entity.click();
  await page.getByText('Scene text', { exact: true }).click();
  await expect(page.getByLabel('Text content')).toHaveValue('Score: {value}');

  const exported = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export game HTML' }).click();
  const player = await context.newPage();
  const source = await readFile((await (await exported).path())!, 'utf8');
  await player.route('**/text-player-test', (route) => route.fulfill({ contentType: 'text/html', body: source }));
  await player.goto('http://127.0.0.1:5173/text-player-test');
  const coloredPixels = await player.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    const data = canvas.getContext('2d')!.getImageData(360, 225, 240, 90).data;
    let hits = 0;
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      if (data[pixel]! > 200 && data[pixel + 1]! < 80 && data[pixel + 2]! > 150) hits++;
    }
    return hits;
  });
  expect(coloredPixels).toBeGreaterThan(50);
  expect(errors).toEqual([]);
});
