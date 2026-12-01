import { getEntity, type Scene } from '@arcade/core';

export type EntityViewFlag = 'collapsed' | 'hidden' | 'locked';
export type EntityViewState = Readonly<Record<EntityViewFlag, readonly string[]>>;

export const emptyEntityView: EntityViewState = { collapsed: [], hidden: [], locked: [] };

export function toggleEntityView(state: EntityViewState, flag: EntityViewFlag, id: string): EntityViewState {
  const ids = state[flag];
  return { ...state, [flag]: ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id] };
}

export function reconcileEntityView(state: EntityViewState, scene: Scene): EntityViewState {
  const existing = (id: string) => Boolean(getEntity(scene, id));
  const retain = (ids: readonly string[]) => ids.every(existing) ? ids : ids.filter(existing);
  const collapsed = retain(state.collapsed);
  const hidden = retain(state.hidden);
  const locked = retain(state.locked);
  return collapsed === state.collapsed && hidden === state.hidden && locked === state.locked
    ? state : { collapsed, hidden, locked };
}

export function isEntityLocked(scene: Scene, locked: readonly string[], id: string): boolean {
  if (!locked.length) return false;
  const parents = new Map(Object.values(scene.entities).flatMap((entity) => entity.childrenIds.map((child) => [child, entity.id] as const)));
  for (let current: string | undefined = id; current; current = parents.get(current)) {
    if (locked.includes(current)) return true;
  }
  return false;
}

export function branchHasLock(scene: Scene, locked: readonly string[], id: string): boolean {
  if (!locked.length) return false;
  const pending = [id];
  while (pending.length) {
    const current = pending.pop()!;
    if (locked.includes(current)) return true;
    pending.push(...(getEntity(scene, current)?.childrenIds ?? []));
  }
  return false;
}
