import { createDemoProject } from '@arcade/core';
import { EditorStore, StudioSession } from '@arcade/editor';
import { indexedDBStorage } from '../persistence/indexeddb';

export function makeStudio() {
  const session = new StudioSession(new EditorStore(createDemoProject()), () => crypto.randomUUID(), indexedDBStorage(window.indexedDB), {
    request: (callback) => requestAnimationFrame(callback), cancel: (handle) => cancelAnimationFrame(handle),
  });
  session.select('player');
  void session.documents?.initialize();
  return session;
}
