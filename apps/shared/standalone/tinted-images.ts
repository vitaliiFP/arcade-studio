export function tintedImages() {
  const cache = new Map<string, HTMLCanvasElement>();
  let retainedPixels = 0;
  return (id: string, image: HTMLImageElement, tint: string | undefined): CanvasImageSource => {
    if (!tint || tint === '#ffffff') return image;
    const key = id + '/' + tint;
    const existing = cache.get(key);
    if (existing) return existing;
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const color = Number.parseInt(tint.slice(1), 16);
    for (let index = 0; index < pixels.data.length; index += 4) {
      pixels.data[index] = pixels.data[index]! * ((color >> 16) & 255) / 255;
      pixels.data[index + 1] = pixels.data[index + 1]! * ((color >> 8) & 255) / 255;
      pixels.data[index + 2] = pixels.data[index + 2]! * (color & 255) / 255;
    }
    context.putImageData(pixels, 0, 0);
    const size = canvas.width * canvas.height;
    while (retainedPixels + size > 16_777_216 && cache.size) {
      const [oldKey, oldest] = cache.entries().next().value!;
      retainedPixels -= oldest.width * oldest.height;
      cache.delete(oldKey);
    }
    retainedPixels += size;
    cache.set(key, canvas);
    return canvas;
  };
}
