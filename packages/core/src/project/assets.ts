import { validId } from './identity';
import { DomainError } from './error';
import type { Project } from './model';

export const builtinAssets = ['ship', 'drone', 'beacon'] as const;
export type AssetId = string;


export function assertAssets(project: Project): ReadonlySet<AssetId> {
  const assets = new Set(project.assets);
  const images = project.images ?? {};
  if (assets.size !== project.assets.length || assets.size > 30 || project.assets.some((id) =>
    !builtinAssets.some((builtin) => builtin === id) && !Object.hasOwn(images, id))) {
    throw new DomainError('invalid-asset', 'Unknown, duplicate or excessive assets.');
  }
  let bytes = 0;
  for (const [id, image] of Object.entries(images)) {
    bytes += image.url.length;
    if (!validId(id) || !assets.has(id) || builtinAssets.some((builtin) => builtin === id) ||
      !image.name.trim() || image.name.length > 128 || image.url.length > 2_800_000 ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.url) || bytes > 10_000_000) {
      throw new DomainError('invalid-asset', 'Use PNG, JPEG or WebP images under 2 MB and a project image budget under 7 MB.');
    }
  }

  const audio = project.audio;
  if (audio) {
    const sounds = Object.entries(audio.sounds);
    if (sounds.length > 12 || [audio.score, audio.finish].some((id) => id !== undefined && !Object.hasOwn(audio.sounds, id))) {
      throw new DomainError('invalid-audio', 'Missing sound or too many audio assets.');
    }
    for (const [id, sound] of sounds) {
      bytes += sound.url.length;
      if (!validId(id) || !sound.name.trim() || sound.name.length > 128 || sound.url.length > 2_800_000 ||
        !/^data:audio\/(mpeg|wav|x-wav|ogg);base64,[A-Za-z0-9+/]+={0,2}$/.test(sound.url) || bytes > 11_500_000) {
        throw new DomainError('invalid-audio', 'Use MP3, WAV or Ogg under 2 MB and keep the total asset budget under 8 MB.');
      }
    }
  }

  return assets;
}
