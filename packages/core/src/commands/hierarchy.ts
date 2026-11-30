import { DomainError } from '../project/error';
import { getEntity, type Entity, type Scene } from '../scene/model';
import { compose, identity, localFromWorld, type Matrix } from '../scene/transform';

function parentsOf(scene: Scene): ReadonlyMap<string, string> {
  const parents = new Map<string, string>();
  for (const entity of Object.values(scene.entities)) {
    for (const child of entity.childrenIds) parents.set(child, entity.id);
  }
  return parents;
}

function siblingsOf(scene: Scene, parentId?: string): readonly string[] {
  return parentId ? getEntity(scene, parentId)!.childrenIds : scene.rootEntityIds;
}

function withSiblings(scene: Scene, ids: readonly string[], parentId?: string): Scene {
  if (!parentId) return { ...scene, rootEntityIds: ids };
  const parent = getEntity(scene, parentId)!;
  return { ...scene, entities: { ...scene.entities, [parentId]: { ...parent, childrenIds: ids } } };
}

function worldTransform(scene: Scene, parents: ReadonlyMap<string, string>, id?: string): Matrix {
  const lineage: Entity[] = [];
  for (let current = id; current; current = parents.get(current)) lineage.push(getEntity(scene, current)!);
  return lineage.reverse().reduce((matrix, entity) => compose(matrix, entity.components[0]), identity);
}

export function reorderEntity(scene: Scene, id: string, offset: -1 | 1): Scene {
  const parent = parentsOf(scene).get(id);
  const siblings = [...siblingsOf(scene, parent)];
  const current = siblings.indexOf(id);
  const next = current + offset;
  if (next < 0 || next >= siblings.length) return scene;
  [siblings[current], siblings[next]] = [siblings[next]!, siblings[current]!];
  return withSiblings(scene, siblings, parent);
}

export function reparentEntity(scene: Scene, entity: Entity, requestedParent: string | null): Scene {
  const parents = parentsOf(scene);
  const current = parents.get(entity.id);
  const next = requestedParent ?? undefined;
  if (current === next) return scene;
  if (next && !getEntity(scene, next)) throw new DomainError('unknown-parent', 'The destination parent was removed.');
  for (let id = next; id; id = parents.get(id)) {
    if (id === entity.id) throw new DomainError('invalid-hierarchy', 'Cannot move an entity below itself.');
  }
  const transform = localFromWorld(worldTransform(scene, parents, entity.id), worldTransform(scene, parents, next));
  if (!transform) throw new DomainError('shear', 'This reparent would shear the entity.');
  const sprite = entity.components[1];
  const changed: Entity = { ...entity, components: sprite ? [transform, sprite] : [transform] };
  const detached = withSiblings(scene, siblingsOf(scene, current).filter((id) => id !== entity.id), current);
  const attached = withSiblings(detached, [...siblingsOf(detached, next), entity.id], next);
  return { ...attached, entities: { ...attached.entities, [entity.id]: changed } };
}

export function duplicateSubtree(scene: Scene, entityId: string, ids: Readonly<Record<string, string>>) {
  const entities = { ...scene.entities };
  const duplicates = new Map<string, string>();
  const pending = [entityId];
  for (let id = pending.pop(); id; id = pending.pop()) {
    const entity = getEntity(scene, id)!;
    const cloneId = Object.hasOwn(ids, id) ? ids[id] : undefined;
    if (!cloneId || Object.hasOwn(entities, cloneId)) throw new DomainError('duplicate-entity', 'Invalid duplicate entity ID.');
    duplicates.set(id, cloneId);
    entities[cloneId] = {
      ...entity, id: cloneId, name: id === entityId ? (entity.name + ' copy').slice(0, 80) : entity.name,
      childrenIds: entity.childrenIds.map((child) => ids[child] ?? ''),
    };
    for (const child of entity.childrenIds) pending.push(child);
  }
  const parent = parentsOf(scene).get(entityId);
  const siblings = [...siblingsOf(scene, parent)];
  siblings.splice(siblings.indexOf(entityId) + 1, 0, duplicates.get(entityId)!);
  return { scene: withSiblings({ ...scene, entities }, siblings, parent), duplicates };
}

export function removeSubtree(scene: Scene, entityId: string): Scene {
  const parent = parentsOf(scene).get(entityId);
  const entities = { ...scene.entities };
  const pending = [entityId];
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    const entity = getEntity(scene, id);
    for (const child of entity?.childrenIds ?? []) pending.push(child);
    delete entities[id];
  }
  return withSiblings({ ...scene, entities }, siblingsOf(scene, parent).filter((id) => id !== entityId), parent);
}
