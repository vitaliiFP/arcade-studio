import { branchHasLock, isEntityLocked, type EntityViewFlag } from '../store/entity-view-state';
import { assertProject, defaultText, getEntity, identity, makeEntity, type AssetId, type Clip, type EditCommand, type Project, type Transform, type Vector2 } from '@arcade/core';
import type { ClockPort, GameWorld } from '@arcade/runtime';
import { DocumentSession, type PersistencePort } from '../documents/document-session';
import { Playback } from './playback';
import type { CommandResult, EditorStore } from '../store/editor-store';
import { projectFrame } from '../viewport/project-frame';
import type { RenderFrame, RendererPort } from '../viewport/render-port';

const success = { ok: true } as const;

export class StudioSession {
  private disconnect?: () => void;
  private present?: (frame: RenderFrame) => void;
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

  attachRenderer(
    renderer: RendererPort,
    onFailure: (error: unknown) => void = (error) => console.error('Arcade Studio renderer failed', error),
  ): () => void {
    const reportFailure = (error: unknown) => {
      try { onFailure(error); } catch { /* The editor stays usable if the error view fails. */ }
    };
    const release = () => {
      try { renderer.dispose(); } catch (error) { reportFailure(error); }
    };
    if (this.disposed) {
      release();
      return () => {};
    }
    this.disconnect?.();
    const update = () => {
      const active = this.animationPreview;
      const clip = active && this.getSnapshot().project.animation?.clips.find(({ id }) => id === active.clip.id);
      if (clip && active) this.animationPreview = { ...active, clip };
      else this.animationPreview = undefined;
      this.paint(this.playback?.view);
    };
    const unsubscribe = this.subscribe(update);
    const disconnect = () => {
      if (this.disconnect !== disconnect) return;
      this.disconnect = undefined;
      this.present = undefined;
      unsubscribe();
      release();
    };
    this.disconnect = disconnect;
    this.present = (frame) => {
      try { renderer.present(frame); }
      catch (error) {
        disconnect();
        reportFailure(error);
      }
    };
    update();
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

  get documentVersion() { return this.documents?.version ?? 0; }

  addAsset(image: { name: string; url: string }, expectedVersion = this.documentVersion): CommandResult {
    if (expectedVersion !== this.documentVersion) {
      return { ok: false, code: 'stale-document', message: 'The open document changed during the upload.' };
    }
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

  toggleEntityView(id: string, flag: EntityViewFlag) {
    return this.run(() => { this.store.toggleView(id, flag); return success; });
  }

  isLocked(id: string) {
    const { project, entityView } = this.getSnapshot();
    return isEntityLocked(project.scenes[0], entityView.locked, id);
  }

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
  dispatch(command: EditCommand) {
    return this.run(() => this.touchesLock(command)
      ? { ok: false, code: 'locked-entity', message: 'Unlock the entity in the hierarchy before editing it.' }
      : this.store.dispatch(command));
  }

  private touchesLock(command: EditCommand): boolean {
    if (command.type === 'batch') return command.commands.some((item) => this.touchesLock(item));
    if (!('entityId' in command)) return false;
    if (this.isLocked(command.entityId)) return true;
    if (command.type === 'entity.reparent' && command.parentId && this.isLocked(command.parentId)) return true;
    if (['entity.delete', 'entity.reparent', 'entity.transform', 'entity.move', 'entity.enabled'].includes(command.type)) {
      const { project, entityView } = this.getSnapshot();
      return branchHasLock(project.scenes[0], entityView.locked, command.entityId);
    }
    return false;
  }
  undo() { return this.run(() => this.store.undo()); }
  redo() { return this.run(() => this.store.redo()); }

  dispose() {
    this.disposed = true;
    this.disconnect?.();
    this.documents?.dispose();
    this.playback?.dispose();
  }

  private paint(world?: GameWorld) {
    const present = this.present;
    if (!present) return;
    const snapshot = this.getSnapshot();
    if (!world) {
      present(projectFrame(snapshot, undefined, this.animationPreview));
      return;
    }
    const view = world.view();
    present({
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
