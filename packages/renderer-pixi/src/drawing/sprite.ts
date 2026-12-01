import type { RenderObject } from '@arcade/editor';
import type { Graphics } from 'pixi.js';
import { art, palettes, tintColor } from '../sprites/art';

export function drawObject(view: Graphics, object: RenderObject, showPixels = true) {
  const { assetId, size, opacity, tint } = object.sprite;
  const builtIn = Object.hasOwn(art, assetId) ? assetId as keyof typeof art : 'beacon';
  const rows = art[builtIn];
  const colors: Readonly<Record<string, number>> = palettes[builtIn];
  const unitX = size.x / (rows[0]?.length ?? 1);
  const unitY = size.y / rows.length;
  const multiplier = tint ? Number.parseInt(tint.slice(1), 16) : 0xffffff;
  view.clear();
  if (showPixels) rows.forEach((row, y) => {
    [...row].forEach((pixel, x) => {
      const color = colors[pixel];
      if (color !== undefined) view.rect(x * unitX - size.x / 2, y * unitY - size.y / 2, unitX + 0.02, unitY + 0.02).fill(tintColor(color, multiplier));
    });
  });
  if (object.selected) {
    const x = size.x / 2 + 9;
    const y = size.y / 2 + 9;
    view.rect(-x, -y, 2 * x, 2 * y).stroke({ color: 0x65e6c4, alpha: 0.6, width: 1 });
    for (const cornerX of [-x, x]) {
      for (const cornerY of [-y, y]) view.rect(cornerX - 2, cornerY - 2, 4, 4).fill(0x9affde);
    }
  }
  view.alpha = opacity;
}
