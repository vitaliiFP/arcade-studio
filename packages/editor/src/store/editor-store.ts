import { emptyEntityView, reconcileEntityView, toggleEntityView, type EntityViewFlag, type EntityViewState } from './entity-view-state';
import { freezeDocument } from './freeze-snapshot';
import { notifyObservers } from './notify-observers';
import { applyCommand, assertProject, DomainError, getEntity, type EditCommand, type Project } from '@arcade/core';

export type CommandResult = { ok: true } | { ok: false; code: string; message: string };

export interface EditorSnapshot {
  readonly project: Project;
  readonly entityView: EntityViewState;
  readonly selectedEntityIds: readonly string[];
  readonly revision: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

const success = { ok: true } as const;
const historyLimit = 100;

export class EditorStore {
  private snapshot: EditorSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly past: Project[] = [];
  private readonly future: Project[] = [];

  constructor(
    project: Project,
    private readonly onObserverError: (error: unknown) => void = (error) => console.error('Arcade Studio store observer failed', error),
  ) {
    assertProject(project);
    this.snapshot = freezeDocument({
      project: structuredClone(project), entityView: emptyEntityView, selectedEntityIds: [], revision: 0, canUndo: false, canRedo: false,
    });
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  select(id: string | null): void {
    const entityId = id && getEntity(this.snapshot.project.scenes[0], id) ? id : undefined;
    if (entityId !== this.snapshot.selectedEntityIds[0]) {
      this.publish(this.snapshot.project, entityId ? [entityId] : []);
    }
  }

  toggleView(id: string, flag: EntityViewFlag) {
    if (!getEntity(this.snapshot.project.scenes[0], id)) return;
    this.publish(this.snapshot.project, this.snapshot.selectedEntityIds, toggleEntityView(this.snapshot.entityView, flag, id));
  }

  dispatch(command: EditCommand): CommandResult {
    let next: Project;
    try {
      next = applyCommand(this.snapshot.project, command);
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      return { ok: false, code: error.code, message: error.message };
    }
    if (next === this.snapshot.project) return success;
    this.past.push(this.snapshot.project);
    if (this.past.length > historyLimit) this.past.shift();
    this.future.length = 0;
    this.publish(next, this.snapshot.selectedEntityIds);
    return success;
  }

  undo(): CommandResult {
    const previous = this.past.pop();
    if (previous) {
      this.future.push(this.snapshot.project);
      this.publish(previous, this.snapshot.selectedEntityIds);
    }
    return success;
  }

  redo(): CommandResult {
    const next = this.future.pop();
    if (next) {
      this.past.push(this.snapshot.project);
      this.publish(next, this.snapshot.selectedEntityIds);
    }
    return success;
  }

  replace(project: Project) {
    assertProject(project);
    this.past.length = 0;
    this.future.length = 0;
    this.publish(freezeDocument(structuredClone(project)), [], emptyEntityView);
  }

  private publish(project: Project, selection: readonly string[], view = this.snapshot.entityView) {
    this.snapshot = freezeDocument({
      project,
      entityView: project === this.snapshot.project ? view : reconcileEntityView(view, project.scenes[0]),
      selectedEntityIds: selection.filter((id) => getEntity(project.scenes[0], id)),
      revision: this.snapshot.revision + Number(project !== this.snapshot.project),
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
    });
    notifyObservers(this.listeners, this.onObserverError);
  }
}
