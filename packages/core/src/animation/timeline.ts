import { DomainError } from '../project/error';
import type { Project } from '../project/model';
import { getEntity, type Entity, type Sprite } from '../scene/model';
import type { Transform } from '../scene/transform';

export const animatedProperties = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity'] as const;
export type AnimatedProperty = (typeof animatedProperties)[number];
export const easings = ['linear', 'ease-in', 'ease-out', 'ease-in-out'] as const;
export type Easing = (typeof easings)[number];
export interface Keyframe {
  readonly time: number;
  readonly value: number;
  readonly easing: Easing;
}
export interface Track {
  readonly entity: string;
  readonly property: AnimatedProperty;
  readonly keys: readonly Keyframe[];
}
export interface Clip {
  readonly id: string;
  readonly name: string;
  readonly duration: number;
  readonly loop: boolean;
  readonly tracks: readonly Track[];
}
export interface Animation {
  readonly clips: readonly Clip[];
  readonly active?: string;
}

export function assertAnimation(project: Project) {
  const animation = project.animation;
  if (!animation) return;
  const invalid = (message: string): never => { throw new DomainError('invalid-animation', message); };
  const ids = new Set<string>();
  if (animation.clips.length > 32) invalid('A project can contain up to 32 clips.');
  for (const clip of animation.clips) {
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(clip.id) || ids.has(clip.id) ||
      !clip.name.trim() || clip.name.length > 80 || !Number.isFinite(clip.duration) || clip.duration <= 0 ||
      clip.duration > 600 || clip.tracks.length > 256 || typeof clip.loop !== 'boolean') invalid('Invalid animation clip.');
    ids.add(clip.id);
    const targets = new Set<string>();
    for (const track of clip.tracks) {
      const entity = getEntity(project.scenes[0], track.entity);
      const id = `${track.entity}/${track.property}`;
      if (!entity || !animatedProperties.includes(track.property) || targets.has(id) ||
        track.keys.length > 600 || (track.property === 'opacity' && !entity.components[1])) invalid('Invalid or duplicate animation target.');
      targets.add(id);
      let previous = -1;
      for (const key of track.keys) {
        if (!Number.isFinite(key.time) || key.time <= previous || key.time < 0 || key.time > clip.duration ||
          !Number.isFinite(key.value) || !easings.includes(key.easing)) invalid('Keyframe times must be finite, unique and ordered.');
        if ((track.property === 'opacity' && (key.value < 0 || key.value > 1)) ||
          ((track.property === 'scaleX' || track.property === 'scaleY') && (key.value < .05 || key.value > 64)) ||
          ((track.property === 'x' || track.property === 'y') && Math.abs(key.value) > 100000)) invalid('A keyframe value is outside its property range.');
        previous = key.time;
      }
    }
  }
  if (animation.active && !ids.has(animation.active)) invalid('The active clip is missing.');
}

export function sampleTrack(track: Track, time: number): number | undefined {
  const first = track.keys[0];
  if (!first || !Number.isFinite(time)) return undefined;
  if (time <= first.time) return first.value;
  for (let i = 1; i < track.keys.length; i++) {
    const next = track.keys[i]!;
    if (next.time < time) continue;
    const previous = track.keys[i - 1]!;
    const t = (time - previous.time) / (next.time - previous.time);
    let ratio = t;
    if (previous.easing === 'ease-in') ratio = t * t;
    if (previous.easing === 'ease-out') ratio = 1 - (1 - t) ** 2;
    if (previous.easing === 'ease-in-out') ratio = t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    return previous.value + (next.value - previous.value) * ratio;
  }
  return track.keys.at(-1)?.value;
}

export function clipTime(clip: Clip, seconds: number) {
  if (clip.loop && seconds > clip.duration) return seconds % clip.duration;
  return Math.min(clip.duration, Math.max(0, seconds));
}

export function sampleEntity(entity: Entity, tracks: readonly Track[], time: number): { transform: Transform; sprite?: Sprite } {
  let [transform, sprite] = entity.components;
  for (const track of tracks) {
    const value = sampleTrack(track, time);
    if (value === undefined) continue;
    switch (track.property) {
      case 'x':
      case 'y': transform = { ...transform, position: { ...transform.position, [track.property]: value } }; break;
      case 'rotation': transform = { ...transform, rotation: value }; break;
      case 'scaleX':
      case 'scaleY': transform = { ...transform, scale: { ...transform.scale, [track.property === 'scaleX' ? 'x' : 'y']: value } }; break;
      case 'opacity': if (sprite) sprite = { ...sprite, opacity: value }; break;
    }
  }
  return { transform, sprite };
}

export function readAnimatedProperty(entity: Entity, property: AnimatedProperty) {
  const [transform, sprite] = entity.components;
  return ({
    x: transform.position.x, y: transform.position.y, rotation: transform.rotation,
    scaleX: transform.scale.x, scaleY: transform.scale.y, opacity: sprite?.opacity ?? 1,
  })[property];
}
