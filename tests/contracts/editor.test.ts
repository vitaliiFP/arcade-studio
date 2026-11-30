import { describe, expect, it, vi } from 'vitest';
import { applyCommand, assertProject, createDemoProject, makeEntity, type Project, type Scene } from '../../packages/core/src';
import { EditorStore, StudioSession, positionAfterDrag, projectFrame } from '../../packages/editor/src';

const sceneId = 'flight-deck';
const shipId = 'player';
const childId = 'drone-alpha';

function withChild(transform?: Scene['entities'][string]['components'][0]) {
  const project = createDemoProject();
  const [scene] = project.scenes;
  const player = scene.entities[shipId]!;
  const [previous, sprite] = player.components;
  const next: Project = { ...project, scenes: [{
    ...scene,
    entities: { ...scene.entities, [shipId]: { ...player, childrenIds: [childId], components: sprite ? [transform ?? previous, sprite] : [transform ?? previous] } },
    rootEntityIds: scene.rootEntityIds.filter((id) => id !== childId),
  }] };
  return next;
}

describe('project invariants', () => {
  it('rejects multiple scenes, missing roots, and duplicate ownership', () => {
    const project = createDemoProject();
    const [scene] = project.scenes;
    expect(() => assertProject({ ...project, scenes: [scene, scene] } as unknown as Project)).toThrow('exactly one');
    expect(() => assertProject({ ...project, scenes: [{ ...scene, rootEntityIds: ['missing'] }] })).toThrow('missing');
    expect(() => assertProject({ ...project, scenes: [{ ...scene, rootEntityIds: [...scene.rootEntityIds, shipId] }] })).toThrow('duplicate');
  });

  it('rejects a hierarchy cycle even when rooted', () => {
    const project = withChild();
    const [scene] = project.scenes;
    const child = scene.entities[childId]!;
    const invalid: Scene = { ...scene, entities: { ...scene.entities, [childId]: { ...child, childrenIds: [shipId] } } };
    expect(() => assertProject({ ...project, scenes: [invalid] })).toThrow('cycle');
  });

  it('rejects missing asset references and invalid transforms', () => {
    const project = createDemoProject();
    expect(() => assertProject({ ...project, assets: ['drone', 'beacon'] })).toThrow('missing asset');
    const store = new EditorStore(project);
    expect(store.dispatch({ type: 'entity.move', sceneId, entityId: shipId, position: { x: Infinity, y: 0 } })).toMatchObject({ ok: false, code: 'invalid-transform' });
  });
});

describe('editor contracts', () => {
  it('commits batches atomically and publishes stable immutable snapshots', () => {
    const store = new EditorStore(createDemoProject());
    const initial = store.getSnapshot();
    const observer = vi.fn();
    const unsubscribe = store.subscribe(observer);
    const rename = { type: 'entity.rename', sceneId, entityId: shipId, name: 'Explorer' } as const;
    expect(store.dispatch({ type: 'batch', commands: [
      rename, { type: 'entity.move', sceneId, entityId: 'missing', position: { x: 0, y: 0 } },
    ] })).toMatchObject({ ok: false, code: 'unknown-entity' });
    expect(store.getSnapshot()).toBe(initial);
    expect(observer).not.toHaveBeenCalled();
    expect(store.dispatch({ type: 'batch', commands: [
      rename, { type: 'entity.move', sceneId, entityId: shipId, position: { x: 500, y: 408 } },
    ] })).toEqual({ ok: true });
    const edited = store.getSnapshot();
    expect(edited.revision).toBe(1);
    expect(Object.isFrozen(edited.project.scenes[0].entities[shipId]?.components[0].position)).toBe(true);
    expect(observer).toHaveBeenCalledTimes(1);
    store.dispatch(rename);
    expect(store.getSnapshot()).toBe(edited);
    store.undo();
    expect(store.getSnapshot().project).toBe(initial.project);
    store.redo();
    expect(store.getSnapshot().project).toBe(edited.project);
    unsubscribe();
    store.undo();
    store.dispatch({ ...rename, name: 'Voyager' });
    expect(store.getSnapshot().canRedo).toBe(false);
    expect(observer).toHaveBeenCalledTimes(3);
  });

  it('deletes an entire subtree and reconciles selection through undo and redo', () => {
    const store = new EditorStore(withChild());
    store.select(childId);
    expect(store.dispatch({ type: 'entity.delete', sceneId, entityId: shipId })).toEqual({ ok: true });
    expect(store.getSnapshot().selectedEntityIds).toEqual([]);
    expect(store.getSnapshot().project.scenes[0].entities[childId]).toBeUndefined();
    store.undo();
    expect(store.getSnapshot().project.scenes[0].entities[shipId]?.childrenIds).toEqual([childId]);
    store.select(childId);
    store.redo();
    expect(store.getSnapshot().selectedEntityIds).toEqual([]);
  });

  it('limits history and rejects duplicate entities and foreign scenes', () => {
    const store = new EditorStore(createDemoProject());
    const entity = makeEntity(shipId, 'Duplicate', 0, 0, 'ship');
    expect(store.dispatch({ type: 'entity.create', sceneId: 'elsewhere', entity })).toMatchObject({ code: 'unknown-scene' });
    expect(store.dispatch({ type: 'entity.create', sceneId, entity })).toMatchObject({ code: 'duplicate-entity' });
    for (let x = 1; x <= 101; x += 1) store.dispatch({ type: 'entity.move', sceneId, entityId: shipId, position: { x, y: 0 } });
    for (let step = 0; step < 101; step += 1) store.undo();
    expect(store.getSnapshot().canUndo).toBe(false);
    expect(store.getSnapshot().project.scenes[0].entities[shipId]?.components[0].position.x).toBe(1);
  });
});

describe('studio session', () => {
  it('projects world transforms in draw order', () => {
    const store = new EditorStore(withChild({
      type: 'transform', position: { x: 10, y: 20 }, rotation: Math.PI / 2, scale: { x: 2, y: 1 },
    }));
    const frame = projectFrame(store.getSnapshot());
    expect(frame.objects.slice(0, 2).map(({ id }) => id)).toEqual([shipId, childId]);
    const position = frame.objects[1]!.matrix.slice(4);
    expect(position[0]).toBeCloseTo(10 - 173);
    expect(position[1]).toBeCloseTo(20 + 2 * 332);
  });

  it('converts drag deltas through a rotated parent and keeps previews out of history', () => {
    const project = withChild({
      type: 'transform', position: { x: 10, y: 20 }, rotation: Math.PI / 2, scale: { x: 2, y: 1 },
    });
    const session = new StudioSession(new EditorStore(project), () => 'new-entity');
    const start = session.getSnapshot();
    const child = projectFrame(start).objects.find(({ id }) => id === childId)!;
    const position = positionAfterDrag(child.parentMatrix, { x: -163, y: 684 }, { x: -183, y: 724 }, { x: 332, y: 173 });
    expect(position.x).toBeCloseTo(352);
    expect(position.y).toBeCloseTo(193);
    const preview = session.previewMove(childId, position);
    const moved = preview.objects.find(({ id }) => id === childId)!;
    expect(moved.matrix[4]).toBeCloseTo(-183);
    expect(moved.matrix[5]).toBeCloseTo(724);
    expect(session.getSnapshot()).toBe(start);
    session.move(childId, position);
    expect(session.getSnapshot().revision).toBe(1);
    session.undo();
    expect(session.getSnapshot().project).toBe(start.project);
  });

  it('renders committed state and releases the adapter once per attachment', () => {
    const session = new StudioSession(new EditorStore(createDemoProject()), () => 'new-entity');
    const first = { present: vi.fn(), dispose: vi.fn() };
    const second = { present: vi.fn(), dispose: vi.fn() };
    const disconnect = session.attachRenderer(first);
    session.attachRenderer(second);
    expect(session.add()).toEqual({ ok: true });
    expect(second.present.mock.lastCall?.[0].objects.at(-1)).toMatchObject({ id: 'new-entity', selected: true });
    disconnect();
    session.dispose();
    session.dispose();
    expect(first.present).toHaveBeenCalledTimes(1);
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(second.dispose).toHaveBeenCalledTimes(1);
    expect(session.undo()).toMatchObject({ ok: false, code: 'disposed' });
  });
});

describe('pure commands and observer isolation', () => {
  it('returns a new document without freezing or changing the input project', () => {
    const original = createDemoProject();
    const next = applyCommand(original, { type: 'entity.move', sceneId, entityId: shipId, position: { x: 500, y: 408 } });
    expect(original.scenes[0].entities[shipId]!.components[0].position.x).toBe(480);
    expect(next.scenes[0].entities[shipId]!.components[0].position.x).toBe(500);
    expect(Object.isFrozen(original.assets)).toBe(false);
    expect(next.assets).toBe(original.assets);
  });

  it('keeps the commit and notifies later observers after renderer and subscriber failures', () => {
    const observerError = vi.fn();
    const store = new EditorStore(createDemoProject(), observerError);
    const studio = new StudioSession(store, () => 'new-id');
    const draw = vi.fn().mockImplementationOnce(() => {}).mockImplementation(() => { throw new Error('render failed'); });
    const dispose = vi.fn();
    const renderError = vi.fn();
    studio.attachRenderer({ present: draw, dispose }, renderError);
    studio.subscribe(() => { throw new Error('subscriber failed'); });
    const later = vi.fn();
    studio.subscribe(later);
    expect(studio.move(shipId, { x: 500, y: 408 })).toEqual({ ok: true });
    expect(studio.getSnapshot().revision).toBe(1);
    expect(studio.getSnapshot().canUndo).toBe(true);
    expect(renderError).toHaveBeenCalledTimes(1);
    expect(observerError).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(later).toHaveBeenCalledTimes(1);
    expect(studio.undo()).toEqual({ ok: true });
    expect(draw).toHaveBeenCalledTimes(2);
    expect(later).toHaveBeenCalledTimes(2);
  });
});
