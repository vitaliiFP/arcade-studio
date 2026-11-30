import { clipTime, compose, getEntity, identity, resolveText, sampleEntity, type Clip, type Matrix, type Project, type ResolvedText, type Sprite, type Variable } from '@arcade/core';
import type { Body } from './body';

export interface WorldObject {
  readonly id: string;
  readonly matrix: Matrix;
  readonly sprite: Sprite;
}
export interface WorldLabel {
  readonly id: string;
  readonly matrix: Matrix;
  readonly text: ResolvedText;
}
export function projectWorld(
  scene: Project['scenes'][number], bodies: Iterable<Body>, variables: Readonly<Record<string, Variable>>,
  clip: Clip | undefined, elapsed: number,
): { objects: WorldObject[]; labels: WorldLabel[] } {
  const objects: WorldObject[] = [];
  const labels: WorldLabel[] = [];
  const poses = new Map<string, { matrix: Matrix; sprite?: Sprite }>();
  if (clip) {
    const pending = scene.rootEntityIds.map((id) => ({ id, parent: identity })).reverse();
    while (pending.length) {
      const { id, parent } = pending.pop()!;
      const entity = getEntity(scene, id);
      if (!entity?.enabled) continue;
      const { transform, sprite } = sampleEntity(entity, clip.tracks.filter((track) => track.entity === id), clipTime(clip, elapsed));
      const matrix = compose(parent, transform);
      poses.set(id, { matrix, sprite });
      for (const child of [...entity.childrenIds].reverse()) pending.push({ id: child, parent: matrix });
    }
  }
  for (const body of bodies) {
    const pose = poses.get(body.id);
    const matrix = pose?.matrix ?? body.matrix;
    const placed: Matrix = [matrix[0], matrix[1], matrix[2], matrix[3], body.x + matrix[4] - body.matrix[4], body.y + matrix[5] - body.matrix[5]];
    if (body.sprite) objects.push({ id: body.id, matrix: placed, sprite: pose?.sprite ?? body.sprite });
    if (body.text) labels.push({ id: body.id, matrix: placed, text: resolveText(body.text, variables) });
  }
  return { objects, labels };
}
