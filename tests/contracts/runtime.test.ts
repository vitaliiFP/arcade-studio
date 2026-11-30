import { describe, expect, it } from 'vitest';
import {
  applyCommand, assertProject, createBreakoutProject, createDemoProject, graphFromGame, makeEntity, sampleTrack, type Key, type LogicGraph, type Project,
} from '../../packages/core/src';
import { FixedLoop, GameWorld } from '../../packages/runtime/src';
import { EditorStore, StudioSession } from '../../packages/editor/src';

const shoot = new Set<Key>(['Space']);

function manualClock() {
  let next = 0;
  const frames = new Map<number, (time: number) => void>();
  return {
    frames,
    request(fn: (time: number) => void) { frames.set(++next, fn); return next; },
    cancel(id: number) { frames.delete(id); },
    at(time: number) { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach((fn) => fn(time)); },
  };
}

describe('game runtime', () => {
  it('shoots, scores once, resets with a new world, and honors authored speed', () => {
    const project = createDemoProject();
    const before = structuredClone(project);
    const world = new GameWorld(project);
    for (let i = 0; i < 100; i++) world.step(shoot);
    expect(world.hud?.value).toBe(100);
    expect(world.objects().some(({ id }) => id === 'drone-beta')).toBe(false);
    expect(project).toEqual(before);
    expect(new GameWorld(project).hud?.value).toBe(0);
    const game = project.game!;
    const player = game.actors.player!;
    const faster = new GameWorld({ ...project, game: { ...game, actors: { ...game.actors, player: {
      ...player, movement: { ...player.movement!, speed: 600 },
    } } } });
    faster.step(new Set<Key>(['ArrowRight']));
    expect(faster.objects().find(({ id }) => id === 'player')?.matrix[4]).toBe(485);
  });

  it('runs Breakout with unrelated IDs and collision logic', () => {
    const world = new GameWorld(createBreakoutProject());
    for (let step = 0; step < 155; step++) world.step(new Set());
    expect(world.hud?.value).toBeGreaterThan(0);
  });

  it('clamps catch-up and prevents editing while playing or paused', () => {
    const clock = manualClock();
    let ticks = 0;
    const loop = new FixedLoop(clock, () => { ticks++; return true; }, () => {});
    loop.start();
    clock.at(0);
    clock.at(10000);
    expect(ticks).toBe(8);
    loop.stop();
    expect(clock.frames.size).toBe(0);
    const session = new StudioSession(new EditorStore(createDemoProject()), () => 'generated', undefined, clock);
    const initial = session.getSnapshot();
    session.play();
    expect(session.undo()).toMatchObject({ code: 'playing' });
    session.playback?.pause();
    expect(session.add()).toMatchObject({ code: 'playing' });
    session.playback?.restart();
    session.playback?.stop();
    expect(session.getSnapshot()).toBe(initial);
    expect(clock.frames.size).toBe(0);
  });
});

describe('logic and animation', () => {
  it('recreates the Space Shooter fixture through data-driven graph execution', () => {
    const plain = createDemoProject();
    const graph = graphFromGame(plain.game!);
    const original = new GameWorld(plain);
    const scripted = new GameWorld({ ...plain, logic: graph });
    for (let i = 0; i < 690; i++) {
      const keys = i > 380 ? new Set<Key>(['ArrowRight', 'Space']) : shoot;
      original.step(keys);
      scripted.step(keys);
    }
    expect(scripted.variableValues).toEqual(original.variableValues);
    expect(scripted.objects()).toEqual(original.objects());
  });

  it('rejects missing, mismatched, and cyclic graph edges', () => {
    const project = createDemoProject();
    const nodes = [{ id: 'a', type: 'if' }, { id: 'b', type: 'if' }] as const;
    const edge = (id: string, from: string, to: string, port: string) => ({
      id, sourceNodeId: from, sourcePortId: 'yes', targetNodeId: to, targetPortId: port,
    });
    const valid = (edges: LogicGraph['edges']) => assertProject({ ...project, logic: { nodes, edges } });
    expect(() => valid([edge('e1', 'a', 'missing', 'in')])).toThrow('ports');
    expect(() => valid([edge('e1', 'a', 'b', 'condition')])).toThrow('ports');
    expect(() => valid([edge('e1', 'a', 'b', 'in'), edge('e2', 'b', 'a', 'in')])).toThrow('cycles');
  });

  it('samples exact keyframe boundaries, clamps, and isolates preview from document history', () => {
    const track = { entity: 'player', property: 'x', keys: [
      { time: 0, value: 100, easing: 'ease-in' }, { time: 2, value: 200, easing: 'linear' },
    ] } as const;
    expect(sampleTrack(track, -1)).toBe(100);
    expect(sampleTrack(track, 1)).toBe(125);
    expect(sampleTrack(track, 2)).toBe(200);
    expect(sampleTrack(track, 5)).toBe(200);
    const clip = { id: 'clip', name: 'Flight', duration: 2, loop: true, tracks: [track] };
    const project: Project = { ...createDemoProject(), animation: { active: 'clip', clips: [clip] } };
    const session = new StudioSession(new EditorStore(project), () => 'generated');
    const original = session.getSnapshot();
    let x = 0;
    session.attachRenderer({ present(frame) { x = frame.objects[0]!.matrix[4]; }, dispose() {} });
    session.scrub(clip, 1);
    expect(x).toBe(125);
    expect(session.getSnapshot()).toBe(original);
    session.scrub(undefined);
    expect(x).toBe(480);
  });
});

describe('scene text and swept collision broad phase', () => {
  it('resolves a scene label against authored and live variables and preserves undo and portable data', async () => {
    const { defaultText } = await import('../../packages/core/src');
    const { decodeLocalProject, encodeLocalProject } = await import('../../apps/shared/persistence/project-file');
    const session = new StudioSession(new EditorStore(createDemoProject()), () => 'counter-label');
    expect(session.addText()).toEqual({ ok: true });
    const original = session.getSnapshot();
    expect(session.dispatch({ type: 'entity.text', sceneId: 'flight-deck', entityId: 'counter-label',
      text: { ...defaultText, content: 'Score: {value}', variable: 'missing' } })).toMatchObject({ code: 'invalid-text' });
    expect(session.getSnapshot()).toBe(original);
    expect(session.dispatch({ type: 'entity.text', sceneId: 'flight-deck', entityId: 'counter-label',
      text: { ...defaultText, content: 'Score: {value}', variable: 'score' } })).toEqual({ ok: true });
    const project = decodeLocalProject(structuredClone(encodeLocalProject(session.getSnapshot().project)));
    const world = new GameWorld(project);
    expect(world.view().labels[0]).toMatchObject({ id: 'counter-label', text: { content: 'Score: 0' } });
    for (let step = 0; step < 100; step++) world.step(shoot);
    expect(world.view().labels[0]?.text.content).toBe('Score: 100');
    expect(session.getSnapshot().project.scenes[0].entities['counter-label']?.text?.content).toBe('Score: {value}');
    session.undo();
    expect(session.getSnapshot().project.scenes[0].entities['counter-label']?.text?.content).toBe('New text');
    session.redo();
    expect(session.getSnapshot().project.scenes[0].entities['counter-label']?.text?.content).toBe('Score: {value}');
  });

  it('preserves swept contacts, removal order and collision exits with and without candidate pruning', () => {
    const project = createBreakoutProject();
    const baseGraph = graphFromGame(project.game!);
    const optimized = new GameWorld({ ...project, logic: baseGraph });
    const fallback = new GameWorld({ ...project, logic: {
      ...baseGraph, nodes: [...baseGraph.nodes, { id: 'unused-position', type: 'set-position', actor: 'paddle', fallback: { x: 0, y: 0 } }],
    } });
    const none = new Set<Key>();
    const move = new Set<Key>(['ArrowRight']);
    for (let step = 0; step < 480; step++) {
      const input = step > 220 && step < 255 ? move : none;
      optimized.step(input);
      fallback.step(input);
      expect(optimized.variableValues).toEqual(fallback.variableValues);
      expect(optimized.collisionExits).toEqual(fallback.collisionExits);
      expect(optimized.finished).toBe(fallback.finished);
    }
    expect(optimized.variableValues.score).toBeGreaterThan(0);
    expect(optimized.objects()).toEqual(fallback.objects());
  });
});

describe('runtime phase and hierarchy contracts', () => {
  const right = new Set<Key>(['ArrowRight']);
  const edge = (id: string, sourceNodeId: string, targetNodeId: string) => ({
    id, sourceNodeId, targetNodeId, sourcePortId: 'next', targetPortId: 'in',
  });

  function overlappingShip() {
    return applyCommand(createDemoProject(), {
      type: 'entity.move', sceneId: 'flight-deck', entityId: 'player', position: { x: 480, y: 130 },
    });
  }

  it('starts continuous behavior from a collision on the following simulation step', () => {
    const project = overlappingShip();
    const world = new GameWorld({ ...project, logic: { nodes: [
      { id: 'contact', type: 'on-collision', layers: ['player', 'enemy'] },
      { id: 'enabled-move', type: 'move', actor: 'player', options: project.game!.actors.player!.movement! },
    ], edges: [edge('enable', 'contact', 'enabled-move')] } });
    const x = () => world.objects().find(({ id }) => id === 'player')!.matrix[4];
    world.step(right);
    expect(x()).toBe(480);
    world.step(right);
    expect(x()).toBeGreaterThan(480);
    world.step(new Set());
    const stopped = x();
    world.step(new Set());
    expect(x()).toBe(stopped);
  });

  it('preserves authored collision rule order across both layer orientations', () => {
    const project = overlappingShip();
    const game: NonNullable<Project['game']> = {
      ...project.game!, collisions: [
        { layers: ['enemy', 'player'], actions: [{ type: 'destroy', target: 'a' }] },
        { layers: ['player', 'enemy'], actions: [{ type: 'add', variable: 'score', value: 50 }] },
      ],
    };
    const worlds = [new GameWorld({ ...project, game }), new GameWorld({ ...project, game, logic: graphFromGame(game) })];
    for (const world of worlds) {
      world.step(new Set());
      expect(world.hud?.value).toBe(0);
      expect(world.objects().some(({ id }) => id === 'drone-beta')).toBe(false);
    }
  });

  it('preserves authored prefab behavior in a world using a graph', () => {
    const { game: original, ...demo } = createDemoProject();
    const bolt = original!.prefabs.bolt!;
    const game: NonNullable<Project['game']> = { ...original!, prefabs: { ...original!.prefabs, bolt: {
      ...bolt, actor: { ...bolt.actor, spawn: { prefab: 'drone', interval: .05,
        min: { x: 100, y: 100 }, max: { x: 100, y: 100 }, velocity: { x: 0, y: 0 },
      } },
    } } };
    const worlds = [new GameWorld({ ...demo, game }), new GameWorld({ ...demo, game, logic: graphFromGame(game) })];
    for (const world of worlds) {
      for (let i = 0; i < 20; i++) world.step(shoot);
      expect(world.objects().filter(({ sprite }) => sprite.assetId === 'drone')).toHaveLength(6);
    }
    expect(worlds[0]!.objects()).toEqual(worlds[1]!.objects());
  });

  it('uses parent movement for both a descendant sprite and its collider', () => {
    const project = createDemoProject();
    const [original] = project.scenes;
    const scene = { ...original, rootEntityIds: [...original.rootEntityIds, 'trigger'], entities: {
      ...original.entities,
      player: { ...original.entities.player!, childrenIds: ['cargo'] },
      cargo: makeEntity('cargo', 'Cargo', 40, 0, 'beacon'),
      trigger: makeEntity('trigger', 'Trigger', 550, 408, 'beacon'),
    } };
    const game: NonNullable<Project['game']> = { ...project.game!, actors: {
      ...project.game!.actors,
      cargo: { collider: { shape: 'box', size: { x: 10, y: 10 }, layer: 'cargo', mask: ['trigger'] } },
      trigger: { collider: { shape: 'box', size: { x: 10, y: 10 }, layer: 'trigger', mask: ['cargo'] } },
    }, collisions: [...project.game!.collisions, { layers: ['cargo', 'trigger'], actions: [{ type: 'add', variable: 'score', value: 1 }] }] };
    const world = new GameWorld({ ...project, scenes: [scene], game });
    for (let step = 0; step < 12; step++) world.step(right);
    const x = (id: string) => world.objects().find((item) => item.id === id)!.matrix[4];
    expect(x('cargo') - x('player')).toBeCloseTo(40);
    expect(world.hud?.value).toBe(1);
  });
});
