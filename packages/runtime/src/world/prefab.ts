import { compose, getEntity, type Actor, type Matrix, type Prefab, type Sprite, type TextComponent, type Vector2 } from '@arcade/core';

interface InstancePart {
  readonly id: string;
  readonly parentId?: string;
  readonly matrix: Matrix;
  readonly actor?: Actor;
  readonly sprite?: Sprite;
  readonly text?: TextComponent;
  readonly velocity?: Vector2;
}

export function instantiatePrefab(prefab: Prefab, id: string, position: Vector2, velocity: Vector2): InstancePart[] {
  const matrix: Matrix = [1, 0, 0, 1, position.x, position.y];
  const parts: InstancePart[] = [{ id, matrix, actor: prefab.actor, sprite: prefab.sprite, velocity }];
  const definition = prefab.parts;
  if (!definition) return parts;
  const pending = [...definition.rootEntityIds].reverse().map((local) => ({ local, parentId: id, parentMatrix: matrix }));
  while (pending.length) {
    const { local, parentId, parentMatrix } = pending.pop()!;
    const entity = getEntity(definition, local);
    if (!entity?.enabled) continue;
    const [transform, sprite] = entity.components;
    const partId = id + '/' + local;
    const matrix = compose(parentMatrix, transform);
    const actor = Object.hasOwn(definition.actors, local) ? definition.actors[local] : undefined;
    parts.push({ id: partId, parentId, matrix, actor, sprite, text: entity.text, velocity: actor?.velocity });
    for (const child of [...entity.childrenIds].reverse()) pending.push({ local: child, parentId: partId, parentMatrix: matrix });
  }
  return parts;
}
