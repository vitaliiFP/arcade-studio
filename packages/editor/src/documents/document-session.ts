import { notifyObservers } from '../store/notify-observers';
import type { Project } from '@arcade/core';
import type { EditorStore } from '../store/editor-store';

export interface StoredProject {
  readonly project: Project;
  readonly revision: number;
}
export interface PersistencePort {
  loadActive(): Promise<StoredProject | undefined>;
  load(projectId: string): Promise<StoredProject | undefined>;
  save(project: Project, expected: number, makeActive?: boolean): Promise<number>;
}
export class StorageConflict extends Error {}
export type SaveState = 'Loading' | 'Unsaved' | 'Saving' | 'Saved' | 'Conflict' | 'Error';
export interface DocumentStatus {
  readonly state: SaveState;
  readonly message: string;
}

export class DocumentSession {
  private status: DocumentStatus = { state: 'Loading', message: '' };
  private listeners = new Set<() => void>();
  private current: Project;
  private persisted: Project | undefined;
  private revision = 0;
  private generation = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private tail = Promise.resolve();
  private disposed = false;
  private changing = false;
  private readonly unsubscribe: () => void;

  constructor(
    private readonly store: EditorStore,
    private readonly storage: PersistencePort,
    private readonly onObserverError?: (error: unknown) => void,
  ) {
    this.current = store.getSnapshot().project;
    this.unsubscribe = store.subscribe(() => {
      const { project } = store.getSnapshot();
      if (project === this.current) return;
      this.current = project;
      if (this.changing || this.status.state === 'Conflict') return;
      this.set('Unsaved');
      this.schedule();
    });
  }

  getSnapshot = () => this.status;
  get version() { return this.generation; }
  get busy() { return this.changing || this.status.state === 'Loading'; }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  async initialize() {
    this.changing = true;
    try {
      const saved = await this.storage.loadActive();
      if (this.disposed) return;
      if (saved) this.install(saved);
      else this.set('Unsaved');
    } catch (error) {
      this.report(error);
    } finally {
      this.changing = false;
      this.emit();
    }
  }

  save(): Promise<boolean> {
    clearTimeout(this.timer);
    const generation = this.generation;
    return this.enqueue(async () => {
      if (this.disposed || generation !== this.generation || this.status.state === 'Conflict') return false;
      return this.flush(generation);
    });
  }

  replace(project: Project): Promise<boolean> {
    return this.switchDocument(async () => {
      if (!await this.flush(this.generation)) return;
      const revision = await this.storage.save(project, 0, true);
      return { project, revision };
    });
  }

  reload(discard = false): Promise<boolean> {
    return this.switchDocument(async () => {
      // A deliberate discard bypasses the failed or conflicting pending write.
      if (!discard && !await this.flush(this.generation)) return;
      const saved = await this.storage.load(this.current.id);
      if (!saved) throw new Error('There is no saved project to reload.');
      return saved;
    });
  }

  dispose() {
    this.disposed = true;
    this.generation++;
    clearTimeout(this.timer);
    this.unsubscribe();
    this.listeners.clear();
  }

  private switchDocument(load: () => Promise<StoredProject | undefined>): Promise<boolean> {
    if (this.busy || this.disposed) return Promise.resolve(false);
    this.changing = true;
    clearTimeout(this.timer);
    this.emit();
    return this.enqueue(async () => {
      try {
        if (this.disposed) return false;
        const saved = await load();
        if (!saved || this.disposed) return false;
        this.install(saved);
        return true;
      } catch (error) {
        this.report(error);
        return false;
      } finally {
        this.changing = false;
        this.emit();
      }
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const queued = this.tail.then(task);
    this.tail = queued.then(() => {}, () => {});
    return queued;
  }

  private install(saved: StoredProject) {
    this.generation++;
    this.revision = saved.revision;
    this.store.replace(saved.project);
    this.current = this.store.getSnapshot().project;
    this.persisted = this.current;
    this.set('Saved');
  }

  private async flush(generation: number): Promise<boolean> {
    if (this.status.state === 'Conflict') return false;
    const project = this.current;
    if (project === this.persisted) return true;
    this.set('Saving');
    try {
      const revision = await this.storage.save(project, this.revision);
      if (this.disposed || generation !== this.generation) return false;
      this.revision = revision;
      this.persisted = project;
      this.set(project === this.current ? 'Saved' : 'Unsaved');
      if (project !== this.current) this.schedule();
      return true;
    } catch (error) {
      if (generation === this.generation) this.report(error);
      return false;
    }
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.save(); }, 480);
  }

  private report(error: unknown) {
    this.set(error instanceof StorageConflict ? 'Conflict' : 'Error',
      error instanceof Error ? error.message : 'Local storage failed.');
  }

  private emit() {
    if (!this.disposed) notifyObservers(this.listeners, this.onObserverError);
  }

  private set(state: SaveState, message = '') {
    if (this.disposed) return;
    this.status = { state, message };
    this.emit();
  }
}
