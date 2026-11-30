import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('discards an image decoded after the open document changes', async ({ page }) => {
  await page.addInitScript(() => {
    window.createImageBitmap = new Proxy(window.createImageBitmap, {
      apply(target, receiver, args) {
        return new Promise<ImageBitmap>((resolve, reject) => {
          document.addEventListener('finish-arcade-image', () => {
            (Reflect.apply(target, receiver, args) as Promise<ImageBitmap>).then(resolve, reject);
          }, { once: true });
          document.documentElement.dataset.arcadeImagePending = 'true';
        });
      },
    });
  });
  await page.goto('/');
  await expect(page.getByLabel('Save status')).toHaveText('Unsaved');
  await page.getByText('Asset manager', { exact: true }).click();
  const payload = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    canvas.getContext('2d')!.fillRect(0, 0, 2, 2);
    return canvas.toDataURL().split(',')[1]!;
  });
  await page.getByLabel('Upload sprite image').setInputFiles({
    name: 'old-document.png', mimeType: 'image/png', buffer: Buffer.from(payload, 'base64'),
  });
  await expect(page.locator('html')).toHaveAttribute('data-arcade-image-pending', 'true');
  await page.getByLabel('Open example project').selectOption('breakout');
  await expect(page.getByRole('button', { name: 'Paddle', exact: true })).toBeVisible();
  await expect(page.getByLabel('Save status')).toHaveText('Saved');
  await page.evaluate(() => {
    const reader = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (file) {
      this.addEventListener('loadend', () => { document.documentElement.dataset.arcadeImageFinished = 'true'; }, { once: true });
      reader.call(this, file);
    };
    document.dispatchEvent(new Event('finish-arcade-image'));
  });
  await expect(page.locator('html')).toHaveAttribute('data-arcade-image-finished', 'true');
  await expect(page.getByText('old-document.png', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Save status')).toHaveText('Saved');
});

test('pauses both the editor and exported game on window blur and resumes on demand', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const hud = page.getByLabel('Game status');
  await expect(hud).toContainText('Playing');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(hud).toContainText('Paused');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(hud).toContainText('Playing');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export game HTML', exact: true }).click();
  const html = await readFile((await (await download).path())!, 'utf8');
  const player = await context.newPage();
  await player.route('**/shared-playback-test', (route) => route.fulfill({ contentType: 'text/html', body: html }));
  await player.goto(new URL('shared-playback-test', page.url()).href);
  await player.getByRole('button', { name: 'Start game' }).click();
  const status = player.getByRole('status');
  await expect(status).toContainText('Playing');
  await player.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(status).toContainText('Paused');
  await player.getByRole('button', { name: 'Resume' }).click();
  await expect(status).toContainText('Playing');
});
