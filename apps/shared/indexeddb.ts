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

  return {
    async loadActive() {
      const db = await open();
      return new Promise<StoredProject | undefined>((resolve, reject) => {
        const transaction = db.transaction([projects, metadata]);
        let stored: { revision: number; file: unknown } | undefined;
        const active = transaction.objectStore(metadata).get('active');
        active.onsuccess = () => {
          if (typeof active.result !== 'string') return;
          const request = transaction.objectStore(projects).get(active.result);
          request.onsuccess = () => { stored = request.result; };
        };
        transaction.onabort = () => reject(transaction.error);
        transaction.oncomplete = () => {
          try {
            if (!stored) { resolve(undefined); return; }
            if (!Number.isSafeInteger(stored.revision) || stored.revision < 1) throw new Error('Invalid saved revision.');
            resolve({ revision: stored.revision, project: decodeLocalProject(stored.file) });
          } catch (error) { reject(error); }
        };
      });
    },

    async save(project: Project, expected: number) {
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
          transaction.objectStore(metadata).put(project.id, 'active');
        };
        transaction.onabort = () => reject(conflict
          ? new StorageConflict('A newer revision was saved in another tab. Export your copy or reload the saved version.')
          : transaction.error ?? new Error('The save was aborted.'));
        transaction.oncomplete = () => resolve(expected + 1);
      });
    },
  };
}
