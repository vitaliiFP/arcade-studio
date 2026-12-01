import { describe, expect, it } from 'vitest';
import { capturePrefabParts, countSpriteUses, createDemoProject, makeEntity, type Project } from '../../packages/core/src';
import { EditorStore, projectFrame, StudioSession } from '../../packages/editor/src';
import { GameWorld } from '../../packages/runtime/src';
import { decodeLocalProject, encodeLocalProject } from '../../apps/shared/persistence/project-file';

describe('compound prefabs', () => {
  it('round-trips parts, remaps local parents on each spawn and preserves the authored document', () => {
    const demo = createDemoProject();
    const localRoot = makeEntity('root', 'Root', 90, 100, 'ship');
    const localChild = makeEntity('child', 'Child', 15, 0, 'beacon');
    const source = { ...demo.scenes[0], rootEntityIds: ['root'], entities: {
      root: { ...localRoot, childrenIds: ['child'] }, child: localChild,
    } };
    const parts = capturePrefabParts(source, 'root', { child: { velocity: { x: 12, y: 0 } } })!;
    const game = demo.game!;
    const prefab = { ...game.prefabs.bolt!, parts };
    const spawn = (x: number) => ({ type: 'spawn' as const, prefab: 'bolt', position: { x, y: 400 }, velocity: { x: 120, y: 0 } });
    const project: Project = {
      ...demo,
      game: { ...game, prefabs: { ...game.prefabs, bolt: prefab } },
      logic: { nodes: [{ id: 'start', type: 'on-start' }, { id: 'a', type: 'action', action: spawn(300) },
        { id: 'b', type: 'action', action: spawn(600) }],
      edges: ['a', 'b'].map((id) => ({ id: 'edge-' + id, sourceNodeId: 'start', sourcePortId: 'next', targetNodeId: id, targetPortId: 'in' })) },
    };
    const restored = decodeLocalProject(JSON.parse(JSON.stringify(encodeLocalProject(project))));
    expect(countSpriteUses(restored, 'beacon')).toBe(countSpriteUses(demo, 'beacon') + 1);
    const before = structuredClone(restored);
    const world = new GameWorld(restored);
    const spawned = () => world.objects().filter(({ id }) => id.startsWith('~'));
    world.step(new Set());
    expect(spawned().map(({ id, matrix }) => [id, matrix[4]])).toEqual([
      ['~1', 300], ['~1/root', 300], ['~1/child', 315], ['~2', 600], ['~2/root', 600], ['~2/child', 615],
    ]);
    world.step(new Set());
    const afterMotion = [301, 301, 316.1, 601, 601, 616.1];
    spawned().forEach(({ matrix }, index) => expect(matrix[4]).toBeCloseTo(afterMotion[index]!));
    expect(restored).toEqual(before);
    expect(() => encodeLocalProject({
      ...restored, game: { ...restored.game!, prefabs: { ...restored.game!.prefabs, bolt: { ...prefab, parts: { ...parts, actors: { missing: {} } } } } },
    })).toThrow('Missing prefab actor part missing');
  });
});

describe('scene view state and sprite appearance', () => {
  it('keeps view flags outside history and playback while verifying lock and style commands', () => {
    const demo = createDemoProject();
    const store = new EditorStore(demo);
    const session = new StudioSession(store, () => 'new');
    const sceneId = demo.entrySceneId;
    session.select('player');
    session.toggleEntityView('player', 'hidden');
    expect(projectFrame(session.getSnapshot()).objects.some(({ id }) => id === 'player')).toBe(false);
    expect(new GameWorld(session.getSnapshot().project).objects().some(({ id }) => id === 'player')).toBe(true);
    session.toggleEntityView('player', 'hidden');
    session.toggleEntityView('player', 'locked');
    expect(projectFrame(session.getSnapshot()).objects.find(({ id }) => id === 'player')?.transform).toBeUndefined();
    expect(session.move('player', { x: 600, y: 200 })).toMatchObject({ ok: false, code: 'locked-entity' });
    expect(session.getSnapshot()).toMatchObject({ revision: 0, canUndo: false });
    session.toggleEntityView('player', 'locked');
    const edit = { type: 'entity.sprite-style' as const, sceneId, entityId: 'player', size: { x: 90, y: 42 }, opacity: .65, tint: '#44ffaa' };
    expect(session.dispatch({ ...edit, opacity: NaN }).ok).toBe(false);
    expect(session.dispatch(edit).ok).toBe(true);
    expect(projectFrame(session.getSnapshot()).objects.find(({ id }) => id === 'player')?.sprite).toMatchObject({
      size: edit.size, opacity: edit.opacity, tint: edit.tint,
    });
    session.undo();
    expect(session.getSnapshot().project).toEqual(demo);
    session.redo();
    expect(session.getSnapshot().project.scenes[0].entities.player?.components[1]?.tint).toBe('#44ffaa');
    store.replace(demo);
    expect(session.getSnapshot().entityView).toEqual({ hidden: [], locked: [], collapsed: [] });
  });
});

describe('arcade body types', () => {
  it('preserves dynamic gravity, moves kinematic bodies without it and keeps static bodies in place', () => {
    const demo = createDemoProject();
    const game = demo.game!;
    const actors = { ...game.actors,
      'drone-alpha': { ...game.actors['drone-alpha'], bodyType: 'dynamic' as const, velocity: { x: 120, y: 0 }, gravity: 1200 },
      'drone-beta': { ...game.actors['drone-beta'], bodyType: 'kinematic' as const, velocity: { x: 120, y: 0 }, gravity: 1200 },
      'drone-gamma': { ...game.actors['drone-gamma'], bodyType: 'static' as const, velocity: { x: 120, y: 0 }, gravity: 1200 },
    };
    const world = new GameWorld({ ...demo, game: { ...game, actors } });
    const position = (id: string) => world.objects().find((object) => object.id === id)?.matrix.slice(4);
    world.step(new Set());
    expect(position('drone-alpha')?.[0]).toBe(333);
    expect(position('drone-alpha')?.[1]).toBeGreaterThan(173);
    expect(position('drone-beta')).toEqual([481, 130]);
    expect(position('drone-gamma')).toEqual([628, 173]);
  });
});
