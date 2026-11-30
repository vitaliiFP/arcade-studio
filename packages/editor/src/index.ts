import { Playback } from './playback';
import type { ClockPort, GameWorld } from '@arcade/runtime';
import { DocumentSession, type PersistencePort } from './persistence';
export { StorageConflict, type PersistencePort, type StoredProject } from './persistence';
import {
  applyCommand, assertProject, compose, identity, sampleEntity, defaultText, resolveText, type Clip, type ResolvedText, DomainError, freezeDocument, getEntity, makeEntity,
  type Matrix, type AssetId, type EditCommand, type Project, type Sprite, type Transform, type Vector2,
} from '@arcade/core';

export type CommandResult = { ok: true } | { ok: false; code: string; message: string };

export interface EditorSnapshot {
  readonly project: Project;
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

  constructor(project: Project) {
    assertProject(project);
    this.snapshot = freezeDocument({
      project: structuredClone(project), selectedEntityIds: [], revision: 0, canUndo: false, canRedo: false,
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
    this.publish(freezeDocument(structuredClone(project)), []);
  }

  private publish(project: Project, selection: readonly string[]) {
    this.snapshot = freezeDocument({
      project,
      selectedEntityIds: selection.filter((id) => getEntity(project.scenes[0], id)),
      revision: this.snapshot.revision + Number(project !== this.snapshot.project),
      canUndo: this.past.length > 0,
      canRedo: this.future.length > 0,
    });
    for (const listener of [...this.listeners]) listener();
  }
}

export interface SceneView {
  readonly id: string;
  readonly matrix: Matrix;
  readonly parentMatrix: Matrix;
  readonly selected: boolean;
  readonly transform?: Transform;
}

export interface RenderObject extends SceneView { readonly sprite: Sprite }
export interface RenderLabel extends SceneView { readonly text: ResolvedText }

export interface RenderFrame {
  readonly source: 'editor' | 'runtime';
  readonly scrubbing?: boolean;
  readonly settings: Project['settings'];
  readonly objects: readonly RenderObject[];
  readonly labels: readonly RenderLabel[];
  readonly images?: Project['images'];
}

export interface RendererPort {
  present(frame: RenderFrame): void;
  dispose(): void;
}

export function positionAfterDrag(parentMatrix: Matrix, start: Vector2, end: Vector2, initial: Vector2): Vector2 {
  const [a, b, c, d] = parentMatrix;
  const determinant = a * d - b * c;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  return {
    x: initial.x + (d * dx - c * dy) / determinant,
    y: initial.y + (a * dy - b * dx) / determinant,
  };
}

export function projectFrame(snapshot: EditorSnapshot, preview?: { id: string; transform: Transform }, animation?: { clip: Clip; time: number }): RenderFrame {
  const scene = snapshot.project.scenes[0];
  const objects: RenderObject[] = [];
  const labels: RenderLabel[] = [];
  const pending = scene.rootEntityIds.map((id) => ({ id, parentMatrix: identity })).reverse();
  while (pending.length) {
    const { id, parentMatrix } = pending.pop()!;
    const entity = getEntity(scene, id);
    if (!entity?.enabled) continue;
    const sampled = animation ? sampleEntity(entity, animation.clip.tracks.filter((track) => track.entity === id), animation.time) : undefined;
    const transform = preview?.id === id ? preview.transform : sampled?.transform ?? entity.components[0];
    const sprite = sampled?.sprite ?? entity.components[1];
    const matrix = compose(parentMatrix, transform);
    const view = { id, matrix, parentMatrix, transform, selected: snapshot.selectedEntityIds.includes(id) };
    if (sprite) objects.push({ ...view, sprite });
    if (entity.text) labels.push({ ...view, text: resolveText(entity.text, snapshot.project.game?.variables) });
    for (const childId of [...entity.childrenIds].reverse()) pending.push({ id: childId, parentMatrix: matrix });
  }
  return { source: 'editor', scrubbing: Boolean(animation), settings: snapshot.project.settings, images: snapshot.project.images, objects, labels };
}

export class StudioSession {
  private disconnect?: () => void;
  private renderer?: RendererPort;
  private animationPreview?: { clip: Clip; time: number };
  private disposed = false;

  readonly documents?: DocumentSession;
  readonly playback?: Playback;

  constructor(private readonly store: EditorStore, private readonly newId: () => string, persistence?: PersistencePort, clock?: ClockPort) {
    if (persistence) this.documents = new DocumentSession(store, persistence);
    if (clock) this.playback = new Playback(clock, (world) => this.paint(world));
  }

  getSnapshot = () => this.store.getSnapshot();
  subscribe = (listener: () => void) => this.disposed ? () => {} : this.store.subscribe(listener);

  attachRenderer(renderer: RendererPort): () => void {
    if (this.disposed) {
      renderer.dispose();
      return () => {};
    }
    this.disconnect?.();
    this.renderer = renderer;
    const update = () => {
      const active = this.animationPreview;
      const clip = active && this.getSnapshot().project.animation?.clips.find(({ id }) => id === active.clip.id);
      if (clip && active) this.animationPreview = { ...active, clip };
      else this.animationPreview = undefined;
      this.paint(this.playback?.view);
    };
    try { update(); } catch (error) { this.renderer = undefined; renderer.dispose(); throw error; }
    const unsubscribe = this.subscribe(update);
    const disconnect = () => {
      if (this.disconnect !== disconnect) return;
      this.disconnect = undefined;
      this.renderer = undefined;
      unsubscribe();
      renderer.dispose();
    };
    this.disconnect = disconnect;
    return disconnect;
  }

  add(assetId: AssetId = 'drone'): CommandResult {
    const snapshot = this.getSnapshot();
    const { settings, entrySceneId: sceneId } = snapshot.project;
    const id = this.newId();
    const names: Readonly<Record<string, string>> = { ship: 'Ship', drone: 'Drone', beacon: 'Beacon' };
    const result = this.dispatch({
      type: 'entity.create', sceneId,
      entity: makeEntity(id, names[assetId] ?? snapshot.project.images?.[assetId]?.name.slice(0, 80) ?? 'Sprite', settings.width / 2, settings.height / 2, assetId),
    });
    if (result.ok) this.select(id);
    return result;
  }

  addText(): CommandResult {
    const { entrySceneId: sceneId, settings } = this.getSnapshot().project;
    const id = this.newId();
    const result = this.dispatch({ type: 'entity.create', sceneId, entity: {
      id, name: 'Text', enabled: true, childrenIds: [], text: defaultText,
      components: [{ type: 'transform', position: { x: settings.width / 2, y: settings.height / 2 },
        rotation: 0, scale: { x: 1, y: 1 } }],
    } });
    if (result.ok) this.select(id);
    return result;
  }

  duplicate(id: string): CommandResult {
    const scene = this.getSnapshot().project.scenes[0];
    const pending = [id];
    const ids: Record<string, string> = Object.create(null);
    for (let original = pending.pop(); original; original = pending.pop()) {
      const entity = getEntity(scene, original);
      if (!entity) break;
      ids[original] = this.newId();
      pending.push(...entity.childrenIds);
    }
    const result = this.dispatch({ type: 'entity.duplicate', sceneId: scene.id, entityId: id, ids });
    if (result.ok) this.select(ids[id] ?? null);
    return result;
  }

  addAsset(image: { name: string; url: string }) {
    return this.dispatch({ type: 'asset.add', id: this.newId(), image });
  }

  previewMove(id: string, position: Vector2) {
    const snapshot = this.getSnapshot();
    const entity = getEntity(snapshot.project.scenes[0], id);
    return entity ? this.previewTransform(id, { ...entity.components[0], position }) : projectFrame(snapshot);
  }

  previewTransform(id: string, transform: Transform) {
    return projectFrame(this.getSnapshot(), { id, transform }, this.animationPreview);
  }

  transform(id: string, transform: Transform) {
    return this.dispatch({
      type: 'entity.transform', sceneId: this.getSnapshot().project.entrySceneId, entityId: id, transform,
    });
  }

  move(id: string, position: Vector2) {
    return this.dispatch({
      type: 'entity.move', sceneId: this.getSnapshot().project.entrySceneId, entityId: id, position,
    });
  }

  select(id: string | null) { if (!this.disposed && this.playback?.editing !== false) this.store.select(id); }

  scrub(clip: Clip | undefined, time = 0) {
    if (this.disposed || this.playback?.editing === false) return;
    this.animationPreview = clip ? { clip, time } : undefined;
    this.paint();
  }

  play() { return this.run(() => {
    this.animationPreview = undefined;
    this.playback?.play(this.getSnapshot().project);
    return success;
  }); }
  save() { return this.documents?.save() ?? Promise.resolve(false); }
  reload(discard: boolean) { return this.playback?.editing === false ? Promise.resolve(false) : this.documents?.reload(discard) ?? Promise.resolve(false); }
  importProject(project: Project) {
    if (this.disposed || this.playback?.editing === false) return Promise.resolve(false);
    try {
      assertProject(project);
      return this.documents?.replace({ ...project, id: this.newId() }) ?? Promise.resolve(false);
    } catch { return Promise.resolve(false); }
  }
  dispatch(command: EditCommand) { return this.run(() => this.store.dispatch(command)); }
  undo() { return this.run(() => this.store.undo()); }
  redo() { return this.run(() => this.store.redo()); }

  dispose() {
    this.disposed = true;
    this.disconnect?.();
    this.documents?.dispose();
    this.playback?.dispose();
  }

  private paint(world?: GameWorld) {
    if (!this.renderer) return;
    const snapshot = this.getSnapshot();
    if (!world) {
      this.renderer.present(projectFrame(snapshot, undefined, this.animationPreview));
      return;
    }
    const view = world.view();
    this.renderer.present({
      source: 'runtime', settings: snapshot.project.settings, images: snapshot.project.images,
      objects: view.objects.map((item) => ({ ...item, parentMatrix: identity, selected: false })),
      labels: view.labels.map((item) => ({ ...item, parentMatrix: identity, selected: false })),
    });
  }

  private run(operation: () => CommandResult): CommandResult {
    if (this.disposed) return { ok: false, code: 'disposed', message: 'This studio session is closed.' };
    if (this.documents?.busy) return { ok: false, code: 'busy', message: 'Wait for the document to finish loading.' };
    if (this.playback?.editing === false) return { ok: false, code: 'playing', message: 'Stop the game before editing.' };
    return operation();
  }
}
