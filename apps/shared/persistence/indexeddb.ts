import type { Project } from '@arcade/core';
import { StorageConflict, type PersistencePort, type StoredProject } from '@arcade/editor';
import { decodeLocalProject, encodeLocalProject } from './project-file';

const projects = 'projects';
const metadata = 'metadata';

export function indexedDBStorage(factory: IDBFactory): PersistencePort {
  let database: Promise<IDBDatabase> | undefined;
  const open = () => {
    database ??= new Promise((resolve, reject) => {
      const request = factory.open('arcade-studio', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(projects);
        request.result.createObjectStore(metadata);
      };
      request.onerror = () => { database = undefined; reject(request.error); };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
    });
    return database;
  };

  async function read(projectId?: string): Promise<StoredProject | undefined> {
    const db = await open();
    return new Promise<StoredProject | undefined>((resolve, reject) => {
      const transaction = db.transaction([projects, metadata]);
      let stored: { revision: number; file: unknown } | undefined;
      const readProject = (id: string) => {
        const request = transaction.objectStore(projects).get(id);
        request.onsuccess = () => { stored = request.result; };
      };
      if (projectId !== undefined) readProject(projectId);
      else {
        const active = transaction.objectStore(metadata).get('active');
        active.onsuccess = () => { if (typeof active.result === 'string') readProject(active.result); };
      }
      transaction.onabort = () => reject(transaction.error);
      transaction.oncomplete = () => {
        try {
          if (!stored) { resolve(undefined); return; }
          if (!Number.isSafeInteger(stored.revision) || stored.revision < 1) throw new Error('Invalid saved revision.');
          resolve({ revision: stored.revision, project: decodeLocalProject(stored.file) });
        } catch (error) { reject(error); }
      };
    });
  }

  return {
    loadActive: () => read(),
    load: (projectId) => read(projectId),
    async save(project: Project, expected: number, makeActive = false) {
      const file = encodeLocalProject(project);
      const db = await open();
      return new Promise<number>((resolve, reject) => {
        const transaction = db.transaction([projects, metadata], 'readwrite');
        const store = transaction.objectStore(projects);
        const current = store.get(project.id);
        let conflict = false;
        current.onsuccess = () => {
          if ((current.result?.revision ?? 0) !== expected) {
            conflict = true;
            transaction.abort();
            return;
          }
          store.put({ revision: expected + 1, file }, project.id);
          const markers = transaction.objectStore(metadata);
          if (makeActive) markers.put(project.id, 'active');
          else {
            const active = markers.get('active');
            active.onsuccess = () => { if (active.result === undefined) markers.put(project.id, 'active'); };
          }
        };
        transaction.onabort = () => reject(conflict
          ? new StorageConflict('A newer revision was saved in another tab. Export your copy or reload the saved version.')
          : transaction.error ?? new Error('The save was aborted.'));
        transaction.oncomplete = () => resolve(expected + 1);
      });
    },
  };
}
