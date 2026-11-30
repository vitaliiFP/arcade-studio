import type { Entity } from '@arcade/core';
import type { CommandResult, StudioSession } from '@arcade/editor';
import { fieldValue, updateTransformField, type TransformField } from './transform-fields';

export function commitNumber(session: StudioSession, entity: Entity, field: TransformField, input: HTMLInputElement): CommandResult {
  const raw = input.value.trim();
  if (raw === fieldValue(entity, field)) return { ok: true };
  if (!raw || !Number.isFinite(Number(raw))) {
    input.value = fieldValue(entity, field);
    return { ok: false, code: 'invalid-number', message: 'Enter a finite number.' };
  }
  const sceneId = session.getSnapshot().project.entrySceneId;
  const transform = updateTransformField(entity.components[0], field, Number(raw));
  const result = session.dispatch({ type: 'entity.transform', sceneId, entityId: entity.id, transform });
  if (!result.ok) input.value = fieldValue(entity, field);
  return result;
}

export function commitName(session: StudioSession, entity: Entity, input: HTMLInputElement) {
  const result = session.dispatch({
    type: 'entity.rename', sceneId: session.getSnapshot().project.entrySceneId,
    entityId: entity.id, name: input.value,
  });
  input.value = result.ok ? input.value.trim() : entity.name;
  return result;
}

export function editKey(key: string, input: HTMLInputElement) {
  if (key === 'Enter') input.blur();
}
