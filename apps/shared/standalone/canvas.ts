import { tintedImages } from './tinted-images';
import type { Project } from '@arcade/core';
import type { GameWorld } from '@arcade/runtime';
import { art, palettes, tintColor } from '@arcade/renderer-pixi/art';

export function createCanvasRenderer(canvas: HTMLCanvasElement, project: Project) {
  const context = canvas.getContext('2d')!;
  const tinted = tintedImages();
  const images = new Map<string, HTMLImageElement>();
  for (const [id, resource] of Object.entries(project.images ?? {})) {
    const image = new Image();
    image.src = resource.url;
    images.set(id, image);
  }
  canvas.width = project.settings.width;
  canvas.height = project.settings.height;
  context.imageSmoothingEnabled = false;
  return (frame: ReturnType<GameWorld['view']>) => {
    context.resetTransform();
    context.fillStyle = '#0e1822';
    context.fillRect(0, 0, canvas.width, canvas.height);
    for (let index = 0; index < 80; index++) {
      context.fillStyle = index % 7 ? '#273e53' : '#7094b2';
      context.fillRect((index * 223 + 97) % canvas.width, (index * 113 + index * index * 7) % canvas.height, 1, 1);
    }
    for (const object of frame.objects) {
      context.setTransform(...object.matrix);
      const { size, opacity, assetId, tint } = object.sprite;
      context.globalAlpha = opacity;
      const image = images.get(assetId);
      if (image?.complete && image.naturalWidth) {
        context.drawImage(tinted(assetId, image, tint), -size.x / 2, -size.y / 2, size.x, size.y);
      } else {
        const builtIn = Object.hasOwn(art, assetId) ? assetId as keyof typeof art : 'beacon';
        const rows = art[builtIn];
        const multiplier = tint ? Number.parseInt(tint.slice(1), 16) : 0xffffff;
        const colors: Readonly<Record<string, number>> = palettes[builtIn];
        const pixelWidth = size.x / rows[0]!.length;
        const pixelHeight = size.y / rows.length;
        rows.forEach((row, y) => [...row].forEach((pixel, x) => {
          const color = colors[pixel];
          if (color === undefined) return;
          context.fillStyle = '#' + tintColor(color, multiplier).toString(16).padStart(6, '0');
          context.fillRect(x * pixelWidth - size.x / 2, y * pixelHeight - size.y / 2, pixelWidth + .02, pixelHeight + .02);
        }));
      }
      context.globalAlpha = 1;
    }
    for (const { matrix, text } of frame.labels) {
      context.setTransform(...matrix);
      context.font = `${text.fontSize}px system-ui, sans-serif`;
      context.textAlign = text.align;
      context.textBaseline = 'middle';
      context.fillStyle = text.color;
      context.globalAlpha = text.opacity;
      const lines = text.content.split('\n');
      lines.forEach((line, index) => context.fillText(line, 0, (index - (lines.length - 1) / 2) * text.fontSize * 1.25));
      context.globalAlpha = 1;
    }
  };
}
