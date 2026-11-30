import { describe, expect, it } from 'vitest';
import {
  assertProject, createBreakoutProject, createDemoProject, graphFromGame, sampleTrack, type Key, type LogicGraph, type Project,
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
