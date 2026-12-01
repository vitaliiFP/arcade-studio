import { compose, getEntity, identity, resolveText, sampleEntity, type Clip, type Matrix, type Transform, type Vector2 } from '@arcade/core';
import type { EditorSnapshot } from '../store/editor-store';
import type { RenderFrame, RenderLabel, RenderObject } from './render-port';

export function positionAfterDrag(parentMatrix: Matrix, start: Vector2, end: Vector2, initial: Vector2): Vector2 {
  const [a, b, c, d] = parentMatrix;
  const determinant = a * d - b * c;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return {
    x: initial.x + (d * dx - c * dy) / determinant,
    y: initial.y + (a * dy - b * dx) / determinant,
  };
}

export function projectFrame(snapshot: EditorSnapshot, preview?: { id: string; transform: Transform }, animation?: { clip: Clip; time: number }): RenderFrame {
  const scene = snapshot.project.scenes[0];
  const objects: RenderObject[] = [];
  const labels: RenderLabel[] = [];
  const hidden = new Set(snapshot.entityView.hidden);
  const lockedIds = new Set(snapshot.entityView.locked);
  const pending = scene.rootEntityIds.map((id) => ({ id, parentMatrix: identity, inheritedLock: false })).reverse();
  while (pending.length) {
    const { id, parentMatrix, inheritedLock } = pending.pop()!;
    const entity = getEntity(scene, id);
    if (!entity || hidden.has(id)) continue;
    const locked = inheritedLock || lockedIds.has(id);
    const sampled = animation ? sampleEntity(entity, animation.clip.tracks.filter((track) => track.entity === id), animation.time) : undefined;
    const transform = preview?.id === id ? preview.transform : sampled?.transform ?? entity.components[0];
    const sprite = sampled?.sprite ?? entity.components[1];
    const matrix = compose(parentMatrix, transform);
    const view = { id, matrix, parentMatrix, transform: locked ? undefined : transform, selected: snapshot.selectedEntityIds.includes(id) };
    if (sprite) objects.push({ ...view, sprite });
    if (entity.text) labels.push({ ...view, text: resolveText(entity.text, snapshot.project.game?.variables) });
    for (const childId of [...entity.childrenIds].reverse()) pending.push({ id: childId, parentMatrix: matrix, inheritedLock: locked });
  }
  return { source: 'editor', scrubbing: Boolean(animation), settings: snapshot.project.settings, images: snapshot.project.images, objects, labels };
}
