import { expect, test } from '@playwright/test';

test('creates and edits the same scene using the shared history controls', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByText(testInfo.project.name === 'react' ? 'React editor' : 'Vue editor', { exact: true })).toBeVisible();
  const canvas = page.locator('canvas[aria-label="Scene canvas"]');
  await expect(canvas).toBeVisible();
  await expect(page.getByRole('button', { name: 'Player Ship' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Add entity' }).click();
  const drone = page.getByRole('button', { name: 'Drone', exact: true });
  await expect(drone).toHaveAttribute('aria-pressed', 'true');

  const x = page.getByLabel('Position X');
  await expect(x).toHaveValue('480');
  await x.fill('550');
  await x.press('Enter');
  await expect(x).toHaveValue('550');
  await expect(page.getByText('Revision 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(x).toHaveValue('480');
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(x).toHaveValue('550');

  await x.fill('Infinity');
  await x.press('Enter');
  await expect(page.getByRole('status')).toContainText('Enter a finite number');
  await expect(x).toHaveValue('550');
  await expect(page.getByText('Revision 4', { exact: true })).toBeVisible();

  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing canvas geometry');
  const scale = Math.min((bounds.width - 48) / 960, (bounds.height - 60) / 540, 1.5);
  await canvas.click({ position: { x: bounds.width / 2, y: bounds.height / 2 + 138 * scale } });
  await expect(page.getByRole('button', { name: 'Player Ship' })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('previews a drag, commits it once, and cancels another with Escape', async ({ page }) => {
  await page.goto('/');
  const canvas = page.locator('canvas[aria-label="Scene canvas"]');
  await expect(canvas).toBeVisible();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing canvas geometry');

  const scale = Math.min((bounds.width - 48) / 960, (bounds.height - 60) / 540, 1.5);
  const startX = bounds.x + bounds.width / 2;
  const startY = bounds.y + bounds.height / 2 + 138 * scale;
  const x = page.getByLabel('Position X');

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 80, startY, { steps: 5 });
  await expect(x).toHaveValue('480');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(x).toHaveValue('480');
  await expect(page.getByText('Revision 0', { exact: true })).toBeVisible();

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX + 80, startY, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Number(await x.inputValue())).toBeGreaterThan(550);
  await expect(page.getByText('Revision 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(x).toHaveValue('480');
});

test('keeps the pointer anchor during zoom and hit-tests after panning', async ({ page }) => {
  await page.goto('/');
  const canvas = page.locator('canvas[aria-label="Scene canvas"]');
  await expect(canvas).toBeVisible();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing canvas geometry');

  const scale = Math.min((bounds.width - 48) / 960, (bounds.height - 60) / 540, 1.5);
  const startX = bounds.x + bounds.width / 2;
  const startY = bounds.y + bounds.height / 2 + 138 * scale;
  const ship = page.getByRole('button', { name: 'Player Ship' });
  const beacon = page.getByRole('button', { name: 'Beacon', exact: true });

  await beacon.click();
  await page.mouse.move(startX, startY);
  await page.mouse.wheel(0, -250);
  await page.mouse.click(startX, startY);
  await expect(ship).toHaveAttribute('aria-pressed', 'true');

  await page.mouse.move(startX, startY);
  await page.keyboard.down('Alt');
  await page.mouse.down();
  await page.mouse.move(startX + 115, startY - 45, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.up('Alt');

  await beacon.click();
  await page.mouse.click(startX, startY);
  await expect(ship).toHaveAttribute('aria-pressed', 'false');
  await page.mouse.click(startX + 115, startY - 45);
  await expect(ship).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Revision 0', { exact: true })).toBeVisible();
});

test('rotates and scales on Canvas with one edit per gesture', async ({ page }) => {
  await page.goto('/');
  const canvas = page.locator('canvas[aria-label="Scene canvas"]');
  await expect(canvas).toBeVisible();
  const bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing canvas geometry');
  const scale = Math.min((bounds.width - 48) / 960, (bounds.height - 60) / 540, 1.5);
  const centerX = bounds.x + bounds.width / 2;
  const centerY = bounds.y + bounds.height / 2 + 138 * scale;
  const movePointer = async () => {
    await page.mouse.move(centerX, centerY);
    await page.mouse.down();
    await page.mouse.move(centerX + 56, centerY, { steps: 5 });
    await page.mouse.up();
  };
  const tool = page.getByLabel('Canvas tool');
  await tool.selectOption('rotate');
  await movePointer();
  await expect.poll(async () => Math.abs(Number(await page.getByLabel('Rotation').inputValue()))).toBeGreaterThan(10);
  await expect(page.getByText('Revision 1', { exact: true })).toBeVisible();
  await tool.selectOption('scale');
  await movePointer();
  await expect.poll(async () => Number(await page.getByLabel('Scale X').inputValue())).toBeGreaterThan(1);
  await expect(page.getByText('Revision 2', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByLabel('Scale X')).toHaveValue('1');
});
