import type { ImageAsset } from '@arcade/core';

export const imageMimeTypes = ['image/png', 'image/jpeg', 'image/webp'];
const fileLimit = 2 * 1024 * 1024;
export async function readImageFile(file: File): Promise<ImageAsset> {
  if (!imageMimeTypes.includes(file.type) || file.size > fileLimit || file.size === 0) throw new Error('Choose a PNG, JPEG or WebP image under 2 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width > 4096 || bitmap.height > 4096) throw new Error('Image dimensions must be at most 4096 × 4096.');
  } finally { bitmap.close(); }
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  return { name: file.name.slice(0, 128), url };
}
