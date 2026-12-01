import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('edits a sprite, navigates hierarchy controls by keyboard and transfers a compound prefab', async ({ page, context }, info) => {
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(page.getByLabel('Scene canvas')).toBeVisible();
  await button('Drone Beta').click();
  await page.getByText('Entity actions', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Parent', exact: true }).selectOption({ label: 'Player Ship' });

  const branch = button('Toggle Player Ship branch');
  await branch.focus();
  await page.keyboard.press('Enter');
  await expect(branch).toHaveAttribute('aria-expanded', 'false');
  await expect(button('Drone Beta')).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(button('Drone Beta')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(button('Player Ship')).toBeFocused();
  await button('Drone Beta').click();

  const hide = button('Hide in editor');
  await hide.focus();
  await page.keyboard.press('Space');
  await expect(hide).toBeFocused();
  await expect(hide).toHaveAttribute('aria-pressed', 'true');
  const lock = button('Lock in editor');
  await page.keyboard.press('Tab');
  await expect(lock).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByLabel('Position X')).toBeDisabled();
  await expect(page.getByLabel('Sprite width')).toBeDisabled();
  await page.keyboard.press('Space');
  await expect(page.getByLabel('Position X')).toBeEnabled();
  await page.getByLabel('Sprite width').fill('84');
  await page.getByLabel('Sprite width').press('Tab');
  await page.getByLabel('Sprite opacity', { exact: true }).fill('.64');
  await page.getByLabel('Sprite opacity', { exact: true }).press('Tab');
  await page.getByLabel('Sprite tint').fill('#22cc88');
  await expect(page.getByLabel('Sprite tint')).toHaveValue('#22cc88');

  await page.getByText('Game configuration', { exact: true }).click();
  await button('Open gameplay editor').click();
  const dialog = page.getByRole('dialog', { name: 'Gameplay editor' });
  await dialog.getByLabel('Gameplay section').selectOption('prefabs');
  await dialog.getByLabel('Prefab to edit').selectOption('bolt');
  await dialog.getByLabel('Prefab branch source').selectOption({ label: 'Player Ship' });
  await dialog.getByRole('button', { name: 'Copy scene branch into prefab' }).click();
  await expect(dialog.getByText('2 prefab parts')).toBeVisible();
  await button('Apply gameplay').click();
  await expect(dialog).toBeHidden();

  const pending = page.waitForEvent('download');
  await button('Export').click();
  const portable = await readFile((await (await pending).path())!);
  const project = JSON.parse(portable.toString()).project;
  expect(project.scenes[0].entities['drone-beta'].components[1]).toMatchObject({ size: { x: 84 }, opacity: .64, tint: '#22cc88' });
  expect(project.scenes[0].entities['drone-beta'].enabled).toBe(true);
  expect(project.game.prefabs.bolt.parts.entities.player.childrenIds).toEqual(['drone-beta']);
  expect(project).not.toHaveProperty('entityView');

  const other = await context.newPage();
  await other.goto(info.project.name === 'react' ? 'http://127.0.0.1:5174/' : 'http://127.0.0.1:5173/');
  await other.getByLabel('Import project file').setInputFiles({ name: 'stage.arcade.json', mimeType: 'application/json', buffer: portable });
  await expect(other.getByLabel('Save status')).toHaveText('Saved');
  await other.getByRole('button', { name: 'Drone Beta', exact: true }).click();
  await expect(other.getByLabel('Sprite width')).toHaveValue('84');
  await expect(other.getByLabel('Sprite tint')).toHaveValue('#22cc88');
  await other.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(other.getByLabel('Game status')).toContainText('Playing');
  await other.keyboard.press('Space');
  await expect(other.getByLabel('Game status')).toContainText('Playing');
});

test('preserves the last IndexedDB commit if a browser transaction aborts', async ({ page, context }) => {
  await page.goto('/');
  const status = page.getByLabel('Save status');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(status).toHaveText('Saved');
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      const request = original.call(this, value, key);
      if (this.name === 'projects') {
        const transaction = this.transaction;
        IDBObjectStore.prototype.put = original;
        request.addEventListener('success', () => transaction.abort(), { once: true });
      }
      return request;
    };
  });
  await page.getByRole('button', { name: 'Player Ship', exact: true }).click();
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('Unsaved after aborted write');
  await name.press('Enter');
  await save.click();
  await expect(status).toHaveText('Error');
  await expect(page.getByRole('button', { name: 'Unsaved after aborted write', exact: true })).toBeVisible();

  const other = await context.newPage();
  await other.goto(page.url());
  await expect(other.getByLabel('Save status')).toHaveText('Saved');
  await expect(other.getByRole('button', { name: 'Player Ship', exact: true })).toBeVisible();
  await other.close();

  await save.click();
  await expect(status).toHaveText('Saved');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Unsaved after aborted write', exact: true })).toBeVisible();
});

test('finishes the Space Shooter through an authored collision and restores the scene', async ({ page }) => {
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(page.getByLabel('Scene canvas')).toBeVisible();
  await button('Drone Beta').click();
  const y = page.getByLabel('Position Y');
  await y.fill('340');
  await y.press('Enter');
  await button('Play').click();
  const status = page.getByLabel('Game status');
  await expect(status).toContainText('Playing');
  await expect(status).toContainText('Finished');
  await expect(button('Play again')).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Scene hierarchy' })).toHaveJSProperty('inert', true);
  await button('Play again').click();
  await expect(status).toContainText('Playing');
  await button('Stop').click();
  await expect(status).toBeHidden();
  await expect(y).toHaveValue('340');
});

test('scrubs an inactive animation clip without editing the base pose or game clip', async ({ page }) => {
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(page.getByLabel('Scene canvas')).toBeVisible();
  await page.getByText('Timeline', { exact: true }).click();
  await button('Add clip').click();
  await button('Add keyframe').click();
  await button('Add clip').click();
  const clip = page.getByRole('combobox', { name: 'Clip', exact: true });
  const active = page.getByRole('checkbox', { name: 'Play clip in game' });
  const revision = page.getByText(/^Revision \d+$/);
  const original = await revision.textContent();

  await clip.selectOption({ label: 'Clip 1' });
  await expect(active).not.toBeChecked();
  await expect(button('0s')).toBeVisible();
  await page.getByRole('slider', { name: 'Scrub time' }).press('End');
  await expect(revision).toHaveText(original!);
  await expect(page.getByLabel('Position X')).toHaveValue('480');
  await clip.selectOption({ label: 'Clip 2' });
  await expect(active).toBeChecked();
  await expect(revision).toHaveText(original!);
});
