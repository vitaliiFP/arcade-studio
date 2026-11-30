import { describe, expect, it } from 'vitest';
import { createDemoProject, type Project } from '../../packages/core/src';
import { EditorStore, StorageConflict, StudioSession, type PersistencePort, type StoredProject } from '../../packages/editor/src';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((accept, fail) => { resolve = accept; reject = fail; });
  return { promise, resolve, reject };
}

function setup(port: PersistencePort) {
  const project = createDemoProject();
  const studio = new StudioSession(new EditorStore(project), () => 'imported', port);
  const rename = (name: string) => studio.dispatch({ type: 'entity.rename', sceneId: project.entrySceneId, entityId: 'player', name });
  return { project, studio, rename, documents: studio.documents! };
}

describe('versioned document session', () => {
  it('keeps newer edits unsaved when an older write completes, then flushes in order', async () => {
    const wait = deferred<number>();
    const writes: number[] = [];
    const { studio, documents, rename } = setup({
      async loadActive() { return undefined; },
      async load() { return undefined; },
      async save(_project, expected) {
        writes.push(expected);
        return writes.length === 1 ? wait.promise : expected + 1;
      },
    });

    await documents.initialize();
    rename('First');
    const first = studio.save();
    await Promise.resolve();
    rename('Second');
    wait.resolve(1);
    expect(await first).toBe(true);
    expect(documents.getSnapshot().state).toBe('Unsaved');
    expect(await studio.save()).toBe(true);
    expect(writes).toEqual([0, 1]);
    expect(documents.getSnapshot().state).toBe('Saved');
    studio.dispose();
  });

  it('preserves the document and history if a flush or import fails', async () => {
    let record: StoredProject | undefined;
    let fail = true;
    const { studio, documents, rename, project } = setup({
      async loadActive() { return record; },
      async load() { return record; },
      async save(project, expected) {
        if (fail) throw new Error('Quota exceeded.');
        record = { project, revision: expected + 1 };
        return record.revision;
      },
    });
    await documents.initialize();
    rename('Draft');
    const original = studio.getSnapshot();
    expect(await studio.importProject({ ...project, name: 'Another game' })).toBe(false);
    expect(studio.getSnapshot()).toBe(original);
    expect(documents.getSnapshot().state).toBe('Error');
    fail = false;
    expect(await studio.importProject({ ...project, name: 'Another game' })).toBe(true);
    const newDoc = studio.getSnapshot();
    expect(newDoc.project.id).toBe('imported');
    expect(newDoc.canUndo).toBe(false);
    expect(newDoc.selectedEntityIds).toEqual([]);
    studio.dispose();
  });

  it('retains changes after a conflict until an explicit discard', async () => {
    const project = createDemoProject();
    const record = { project, revision: 3 };
    const { studio, documents, rename } = setup({
      async loadActive() { return record; },
      async load() { return record; },
      async save() { throw new StorageConflict('A newer revision exists.'); },
    });
    await documents.initialize();
    rename('Unpublished edit');
    const draft: Project = studio.getSnapshot().project;
    expect(await studio.save()).toBe(false);
    expect(documents.getSnapshot().state).toBe('Conflict');
    expect(await studio.reload(false)).toBe(false);
    expect(studio.getSnapshot().project).toBe(draft);
    expect(await studio.reload(true)).toBe(true);
    expect(studio.getSnapshot().project).toEqual(project);
    studio.dispose();
  });
});
