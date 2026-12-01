import { getEntity, type Entity } from '@arcade/core';
import type { EditorSnapshot } from '@arcade/editor';

export function sceneRows(snapshot: EditorSnapshot): { entity: Entity; depth: number }[] {
  const [scene] = snapshot.project.scenes;
  const rows: { entity: Entity; depth: number }[] = [];
  const pending = [...scene.rootEntityIds].reverse().map((id) => ({ id, depth: 0 }));
  while (pending.length) {
    const { id, depth } = pending.pop()!;
    const entity = getEntity(scene, id);
    if (!entity) continue;
    rows.push({ entity, depth });
    if (snapshot.entityView.collapsed.includes(id)) continue;
    for (const childId of [...entity.childrenIds].reverse()) pending.push({ id: childId, depth: depth + 1 });
  }
  return rows;
}

export function selectedEntity(snapshot: EditorSnapshot) {
  const id = snapshot.selectedEntityIds[0];
  return id ? getEntity(snapshot.project.scenes[0], id) : undefined;
}
