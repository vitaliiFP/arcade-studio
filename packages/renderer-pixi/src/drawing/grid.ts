import type { Graphics } from 'pixi.js';

export function drawGrid(view: Graphics, width: number, height: number) {
  view.clear().rect(0, 0, width, height).fill(0x0f1821).stroke({ color: 0x425666, width: 1.5 });
  for (let x = 0; x <= width; x += 24) {
    view.moveTo(x, 0).lineTo(x, height).stroke({ color: 0x334654, alpha: x % 120 ? 0.28 : 0.54, width: 1 });
  }
  for (let y = 0; y <= height; y += 24) {
    view.moveTo(0, y).lineTo(width, y).stroke({ color: 0x334654, alpha: y % 120 ? 0.28 : 0.54, width: 1 });
  }
  for (let index = 0; index < 86; index += 1) {
    const x = (97 + index * 223) % width;
    const y = (74 + index * 113 + index * index * 7) % height;
    view.rect(x, y, index % 7 === 0 ? 2 : 1, index % 7 === 0 ? 2 : 1)
      .fill({ color: 0xa5c4d5, alpha: index % 7 === 0 ? 0.72 : 0.31 });
  }
}
