import { art, palettes } from '@arcade/renderer-pixi/art';
import { element } from '../../ui/widgets';

const thumbnails = new Map<string, string>();

function thumbnailUrl(id: string) {
  const cached = thumbnails.get(id);
  if (cached) return cached;
  if (!Object.hasOwn(art, id)) return undefined;
  const asset = id as keyof typeof art;
  const rows = art[asset];
  const colors: Readonly<Record<string, number>> = palettes[asset];
  const canvas = element('canvas');
  canvas.width = rows[0]!.length;
  canvas.height = rows.length;
  const drawing = canvas.getContext('2d');
  if (!drawing) return undefined;
  rows.forEach((row, y) => [...row].forEach((pixel, x) => {
    const color = colors[pixel];
    if (color === undefined) return;
    drawing.fillStyle = '#' + color.toString(16).padStart(6, '0');
    drawing.fillRect(x, y, 1, 1);
  }));
  const url = canvas.toDataURL();
  thumbnails.set(id, url);
  return url;
}

export function builtinThumbnail(id: string) {
  const url = thumbnailUrl(id);
  if (!url) return undefined;
  const thumbnail = element('img');
  thumbnail.className = 'asset-thumbnail';
  thumbnail.alt = '';
  thumbnail.src = url;
  return thumbnail;
}
