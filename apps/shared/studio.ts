import { indexedDBStorage } from './indexeddb';
import { gameKeys, type Key, createDemoProject, getEntity, type Entity, type Transform } from '@arcade/core';
import { EditorStore, StudioSession, type CommandResult, type EditorSnapshot } from '@arcade/editor';

export function makeStudio() {
  const session = new StudioSession(new EditorStore(createDemoProject()), () => crypto.randomUUID(), indexedDBStorage(window.indexedDB), {
    request: (callback) => requestAnimationFrame(callback), cancel: (handle) => cancelAnimationFrame(handle),
  });
  session.select('player');
  void session.documents?.initialize();
  return session;
}

export function connectViewport(host: HTMLElement, session: StudioSession, showError: (message: string) => void) {
  const playback = session.playback;
  const onKey = (event: KeyboardEvent) => {
    if (playback?.mode !== 'Playing' || !(event.target instanceof HTMLCanvasElement)) return;
    if (!gameKeys.includes(event.code as Key)) return;
    event.preventDefault();
    playback.key(event.code as Key, event.type === 'keydown');
  };
  const clear = () => playback?.clear();
  const onVisibility = () => { if (document.hidden) playback?.pause(); };
  host.addEventListener('keydown', onKey);
  host.addEventListener('keyup', onKey);
  host.addEventListener('focusout', clear);
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', onVisibility);
  let cancelled = false;
  let disconnect: (() => void) | undefined;
  void import('@arcade/renderer-pixi').then(async ({ mountPixi }) => {
    if (cancelled) return;
    const renderer = await mountPixi(host, {
      select: (id) => session.select(id),
      previewTransform: (id, transform) => session.previewTransform(id, transform),
      transform: (id, transform) => {
        const result = session.transform(id, transform);
        showError(result.ok ? '' : result.message);
      },
    });
    if (cancelled) renderer.dispose();
    else disconnect = session.attachRenderer(renderer);
  }).catch(() => {
    if (!cancelled) showError('The scene canvas could not start. Use the hierarchy and inspector to edit.');
  });
  return () => {
    cancelled = true;
    disconnect?.();
    host.removeEventListener('keydown', onKey);
    host.removeEventListener('keyup', onKey);
    host.removeEventListener('focusout', clear);
    window.removeEventListener('blur', clear);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export function sceneRows(snapshot: EditorSnapshot): { entity: Entity; depth: number }[] {
  const [scene] = snapshot.project.scenes;
  const rows: { entity: Entity; depth: number }[] = [];
  const pending = [...scene.rootEntityIds].reverse().map((id) => ({ id, depth: 0 }));
  while (pending.length) {
    const { id, depth } = pending.pop()!;
    const entity = getEntity(scene, id);
    if (!entity) continue;
    rows.push({ entity, depth });
    for (const childId of [...entity.childrenIds].reverse()) pending.push({ id: childId, depth: depth + 1 });
  }
  return rows;
}

export function selectedEntity(snapshot: EditorSnapshot) {
  const id = snapshot.selectedEntityIds[0];
  return id ? getEntity(snapshot.project.scenes[0], id) : undefined;
}

export const transformFields = [
  { key: 'x', label: 'Position X', unit: 'px' },
  { key: 'y', label: 'Position Y', unit: 'px' },
  { key: 'rotation', label: 'Rotation', unit: 'deg' },
  { key: 'scaleX', label: 'Scale X', unit: '×' },
  { key: 'scaleY', label: 'Scale Y', unit: '×' },
] as const;
type TransformField = (typeof transformFields)[number]['key'];

export function fieldValue(entity: Entity, field: TransformField) {
  const [transform] = entity.components;
  const values = {
    x: transform.position.x, y: transform.position.y, rotation: transform.rotation * 180 / Math.PI,
    scaleX: transform.scale.x, scaleY: transform.scale.y,
  };
  return String(Number(values[field].toFixed(6)));
}

export function commitNumber(session: StudioSession, entity: Entity, field: TransformField, input: HTMLInputElement): CommandResult {
  const raw = input.value.trim();
  if (raw === fieldValue(entity, field)) return { ok: true };
  if (!raw || !Number.isFinite(Number(raw))) {
    input.value = fieldValue(entity, field);
    return { ok: false, code: 'invalid-number', message: 'Enter a finite number.' };
  }
  const value = Number(raw);
  const [previous] = entity.components;
  const sceneId = session.getSnapshot().project.entrySceneId;
  let transform: Transform;
  switch (field) {
    case 'x':
    case 'y':
      transform = { ...previous, position: { ...previous.position, [field]: value } };
      break;
    case 'rotation':
      transform = { ...previous, rotation: value * Math.PI / 180 };
      break;
    case 'scaleX':
    case 'scaleY':
      transform = { ...previous, scale: { ...previous.scale, [field === 'scaleX' ? 'x' : 'y']: value } };
      break;
  }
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

export function shortcuts(session: StudioSession, event: KeyboardEvent) {
  if (event.target instanceof HTMLElement && (event.target.closest('input, textarea, select') || event.target.isContentEditable)) return;
  if (event.key === 'Delete' || event.key === 'Backspace') {
    const { selectedEntityIds, project } = session.getSnapshot();
    const entityId = selectedEntityIds[0];
    if (entityId && session.playback?.editing !== false) {
      event.preventDefault();
      session.dispatch({ type: 'entity.delete', sceneId: project.entrySceneId, entityId });
    }
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) session.redo();
    else session.undo();
  }
}
