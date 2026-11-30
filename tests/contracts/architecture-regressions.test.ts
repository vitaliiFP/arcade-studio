import { describe, expect, it, vi } from 'vitest';
import { applyCommand, assertProject, createDemoProject, graphContextIssues, graphFromGame, type LogicGraph } from '../../packages/core/src';
import { EditorStore, StudioSession } from '../../packages/editor/src';
import { DocumentSession } from '../../packages/editor/src/documents/document-session';
import { FixedLoop, GameWorld, PlaybackController, transitionPlayback } from '../../packages/runtime/src';
import { resolveAction } from '../../packages/runtime/src/simulation/resolve-action';

function manualClock() {
  const queue = new Map<number, (time: number) => void>();
  let id = 0;
  return {
    queue,
    request(callback: (time: number) => void) { queue.set(++id, callback); return id; },
    cancel(handle: number) { queue.delete(handle); },
    at(timestamp: number) {
      const frames = [...queue.values()];
      queue.clear();
      for (const frame of frames) frame(timestamp);
    },
  };
}

const edge = (id: string, sourceNodeId: string, targetNodeId: string, sourcePortId = 'next') => ({
  id, sourceNodeId, sourcePortId, targetNodeId, targetPortId: 'in',
});

describe('document and playback lifecycle', () => {
  it('finishes a reload and notifies later document observers after an observer throws', async () => {
    const project = createDemoProject();
    const storage = { loadActive: vi.fn(), load: vi.fn(), save: vi.fn() };
    storage.loadActive.mockResolvedValue({ project, revision: 1 });
    storage.load.mockResolvedValue({ project, revision: 2 });
    const faults = vi.fn();
    const documents = new DocumentSession(new EditorStore(project), storage, faults);
    await documents.initialize();
    documents.subscribe(() => { throw Error('broken UI'); });
    const later = vi.fn();
    documents.subscribe(later);

    await expect(documents.reload()).resolves.toBe(true);
    expect(documents.busy).toBe(false);
    expect(storage.load).toHaveBeenCalledWith(project.id);
    expect(documents.getSnapshot().state).toBe('Saved');
    expect(faults).toHaveBeenCalledTimes(later.mock.calls.length);
    expect(later.mock.calls.length).toBeGreaterThan(0);
    documents.dispose();
  });

  it('keeps an upload version across edits and invalidates it when the same project reloads', async () => {
    const project = createDemoProject();
    const storage = {
      async loadActive() { return { project, revision: 1 }; },
      async load() { return { project, revision: 2 }; },
      async save() { return 2; },
    };
    const session = new StudioSession(new EditorStore(project), () => 'late-image', storage);
    await session.documents!.initialize();
    const version = session.documentVersion;
    session.move('player', { x: 510, y: 408 });
    expect(session.documentVersion).toBe(version);
    await expect(session.reload(false)).resolves.toBe(true);
    expect(session.getSnapshot().project.id).toBe(project.id);
    expect(session.addAsset({ name: 'late.png', url: 'data:image/png;base64,eA==' }, version))
      .toMatchObject({ ok: false, code: 'stale-document' });
    expect(session.getSnapshot().project.assets).not.toContain('late-image');
    session.dispose();
  });

  it('does not enqueue another frame if rendering stops the current run', () => {
    const clock = manualClock();
    const loop = new FixedLoop(clock, () => true, () => loop.stop());
    loop.start();
    clock.at(0);
    expect(clock.queue.size).toBe(0);
  });

  it('ignores an old callback after stop and restart', () => {
    const clock = manualClock();
    const draw = vi.fn();
    const loop = new FixedLoop(clock, () => true, draw);
    loop.start();
    const stale = [...clock.queue.values()][0]!;
    loop.stop();
    loop.start();
    stale(10);
    expect(draw).not.toHaveBeenCalled();
    expect(clock.queue.size).toBe(1);
    clock.at(20);
    expect(draw).toHaveBeenCalledOnce();
    loop.stop();
  });

  it('uses the same playback transitions for blur, pause, resume and restart', () => {
    expect(transitionPlayback('Playing', 'window-blur')).toEqual(transitionPlayback('Playing', 'hidden'));
    expect(transitionPlayback('Editing', 'resume')).toBeUndefined();
    const clock = manualClock();
    const playback = new PlaybackController(clock, () => {});
    playback.play(createDemoProject());
    const world = playback.view;
    playback.loseWindowFocus();
    expect(playback.getSnapshot().mode).toBe('Paused');
    expect(clock.queue.size).toBe(0);
    playback.resume();
    expect(playback.getSnapshot().mode).toBe('Playing');
    expect(playback.view).toBe(world);
    playback.restart();
    expect(playback.view).not.toBe(world);
    expect(clock.queue.size).toBe(1);
    playback.stop();
    expect(playback.editing).toBe(true);
    expect(clock.queue.size).toBe(0);
  });
});

describe('game action semantics', () => {
  it('rejects a shared action reached without collision participants while preserving legacy document access', () => {
    const project = createDemoProject();
    const graph: LogicGraph = { nodes: [
      { id: 'start', type: 'on-start' },
      { id: 'contact', type: 'on-collision', layers: ['player', 'enemy'] },
      { id: 'branch', type: 'if' },
      { id: 'destroy', type: 'action', action: { type: 'destroy', target: 'a' } },
    ], edges: [
      edge('entry', 'start', 'branch'),
      edge('collision', 'contact', 'branch'),
      edge('remove', 'branch', 'destroy', 'no'),
    ] };
    expect(graphContextIssues(graph)).toEqual([expect.objectContaining({ eventId: 'start', nodeId: 'destroy' })]);
    expect(() => applyCommand(project, { type: 'graph.update', graph })).toThrow(/needs collision participants/);
    const legacy = { ...project, logic: graph };
    expect(() => assertProject(legacy)).not.toThrow();
    const world = new GameWorld(legacy);
    expect(world.finished).toBe(true);
    expect(world.error).toContain('needs collision participants');
    const repaired: LogicGraph = { ...graph, edges: graph.edges.filter(({ id }) => id !== 'entry') };
    expect(applyCommand(legacy, { type: 'graph.update', graph: repaired }).logic).toEqual(repaired);
    expect(graphContextIssues(graphFromGame(project.game!))).toEqual([]);
  });

  it('returns effects from action inputs without mutating participants or variables', () => {
    const participants = Object.freeze({ a: Object.freeze({ id: 'ship', vx: 3, vy: 4 }), b: Object.freeze({ id: 'drone', vx: 1, vy: 2 }) });
    const values = Object.freeze({ score: 10 });
    expect(resolveAction({ type: 'reflect', target: 'a', axis: 'y' }, values, participants)).toEqual({
      kind: 'velocity', id: 'ship', vx: 3, vy: -4,
    });
    expect(resolveAction({ type: 'add', variable: 'score', value: 2 }, values)).toEqual({ kind: 'variable', id: 'score', value: 12 });
    expect(resolveAction({ type: 'destroy', target: 'a' }, values)).toMatchObject({ kind: 'error' });
    expect(values.score).toBe(10);
    expect(participants.a.vy).toBe(4);
  });
});
