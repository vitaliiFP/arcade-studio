import type { Actor, GameDefinition, Prefab } from './rules';
import { getEntity, type Entity, type Scene } from '../scene/model';

export interface PrefabParts {
  readonly rootEntityIds: readonly string[];
  readonly entities: Readonly<Record<string, Entity>>;
  readonly actors: Readonly<Record<string, Actor>>;
}

export function allGameActors(game: GameDefinition): Actor[] {
  return [...Object.values(game.actors), ...Object.values(game.prefabs).flatMap(({ actor, parts }) =>
    [actor, ...Object.values(parts?.actors ?? {})])];
}

export function capturePrefabParts(scene: Scene, id: string, actors: GameDefinition['actors']): PrefabParts | undefined {
  const root = getEntity(scene, id);
  if (!root) return undefined;
  const entries: [string, Entity][] = [];
  const pending = [id];
  while (pending.length) {
    const entity = getEntity(scene, pending.pop()!)!;
    const [transform, sprite] = entity.components;
    const origin = { ...transform, position: { x: 0, y: 0 } };
    entries.push([entity.id, entity === root ? { ...entity, components: sprite ? [origin, sprite] : [origin] } : entity]);
    pending.push(...entity.childrenIds);
  }
  return { rootEntityIds: [id], entities: Object.fromEntries(entries),
    actors: Object.fromEntries(entries.flatMap(([id]) => Object.hasOwn(actors, id) ? [[id, actors[id]!]] : [])) };
}

export function prefabSprites(prefab: Prefab) {
  return [prefab.sprite, ...Object.values(prefab.parts?.entities ?? {}).flatMap(({ components }) => components[1] ? [components[1]] : [])];
}
