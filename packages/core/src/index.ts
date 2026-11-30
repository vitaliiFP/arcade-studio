import type { TextComponent } from './text';
export * from './text';
export * from './breakout';
import { assertAnimation, type Animation } from './animation';
export * from './animation';
import { assertGraph, type LogicGraph } from './graph';
export * from './graph';
import { compose, identity, localFromWorld, type Matrix } from './geometry';
export * from './geometry';
import { assertGame, shooterDefinition, type GameDefinition } from './game';
export * from './game';
export interface Vector2 {
  readonly x: number;
  readonly y: number;
}

export interface Transform {
  readonly type: 'transform';
  readonly position: Vector2;
  readonly rotation: number;
  readonly scale: Vector2;
}

export const builtinAssets = ['ship', 'drone', 'beacon'] as const;
export type AssetId = string;

export interface Sprite {
  readonly type: 'sprite';
  readonly assetId: AssetId;
  readonly opacity: number;
  readonly size: Vector2;
}

export interface Entity {
  readonly id: string;
  readonly name: string;
  readonly enabled: boolean;
  readonly childrenIds: readonly string[];
  readonly components: readonly [Transform] | readonly [Transform, Sprite];
  readonly text?: TextComponent;
}

export interface Scene {
  readonly id: string;
  readonly name: string;
  readonly entities: Readonly<Record<string, Entity>>;
  readonly rootEntityIds: readonly string[];
}

export interface Project {
  readonly id: string;
  readonly name: string;
  readonly entrySceneId: string;
  readonly scenes: readonly [Scene];
  readonly assets: readonly AssetId[];
  readonly settings: { readonly width: number; readonly height: number };
  readonly game?: GameDefinition;
  readonly logic?: LogicGraph;
  readonly animation?: Animation;
  readonly audio?: AudioSettings;
  readonly images?: Readonly<Record<string, ImageAsset>>;
}

export interface AudioSettings {
  readonly sounds: Readonly<Record<string, { readonly name: string; readonly url: string }>>;
  readonly score?: string;
  readonly finish?: string;
}
export interface ImageAsset {
  readonly name: string;
  readonly url: string;
}

export type EditCommand =
  | { type: 'entity.create'; sceneId: string; entity: Entity }
  | { type: 'entity.move'; sceneId: string; entityId: string; position: Vector2 }
  | { type: 'entity.rename'; sceneId: string; entityId: string; name: string }
  | { type: 'entity.transform'; sceneId: string; entityId: string; transform: Transform }
  | { type: 'entity.delete'; sceneId: string; entityId: string }
  | { type: 'entity.duplicate'; sceneId: string; entityId: string; ids: Readonly<Record<string, string>> }
  | { type: 'entity.reorder'; sceneId: string; entityId: string; offset: -1 | 1 }
  | { type: 'entity.reparent'; sceneId: string; entityId: string; parentId: string | null }
  | { type: 'entity.text'; sceneId: string; entityId: string; text?: TextComponent }
  | { type: 'entity.sprite'; sceneId: string; entityId: string; assetId: AssetId }
  | { type: 'asset.add'; id: string; image: ImageAsset }
  | { type: 'asset.remove'; id: string }
  | { type: 'audio.update'; audio: AudioSettings }
  | { type: 'animation.update'; animation: Animation }
  | { type: 'graph.update'; graph: LogicGraph | undefined }
  | { type: 'game.update'; game: GameDefinition }
  | { type: 'batch'; commands: readonly EditCommand[] };

export class DomainError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export function getEntity(scene: Scene, id: string): Entity | undefined {
  return Object.hasOwn(scene.entities, id) ? scene.entities[id] : undefined;
}

function validId(id: string) {
  return /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id);
}

function inRange(value: number, min: number, max: number) {
  return Number.isFinite(value) && value >= min && value <= max;
}

function validVector(vector: Vector2, min: number, max: number) {
  return inRange(vector.x, min, max) && inRange(vector.y, min, max);
}

export function assertProject(project: Project): void {
  if (project.scenes.length !== 1 || project.scenes[0].id !== project.entrySceneId) {
    throw new DomainError('unsupported-scene', 'A project must contain exactly one entry scene.');
  }

  const [scene] = project.scenes;
  if (!validId(project.id) || !validId(scene.id) || !project.name.trim() || !scene.name.trim() ||
    !inRange(project.settings.width, 1, 8192) || !inRange(project.settings.height, 1, 8192)) {
    throw new DomainError('invalid-project', 'Invalid project or scene metadata.');
  }
  const assets = new Set(project.assets);
  const images = project.images ?? {};
  if (assets.size !== project.assets.length || assets.size > 30 || project.assets.some((id) =>
    !builtinAssets.some((builtin) => builtin === id) && !Object.hasOwn(images, id))) {
    throw new DomainError('invalid-asset', 'Unknown, duplicate or excessive assets.');
  }
  let bytes = 0;
  for (const [id, image] of Object.entries(images)) {
    bytes += image.url.length;
    if (!validId(id) || !assets.has(id) || builtinAssets.some((builtin) => builtin === id) ||
      !image.name.trim() || image.name.length > 128 || image.url.length > 2_800_000 ||
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.url) || bytes > 10_000_000) {
      throw new DomainError('invalid-asset', 'Use PNG, JPEG or WebP images under 2 MB and a project image budget under 7 MB.');
    }
  }

  const audio = project.audio;
  if (audio) {
    const sounds = Object.entries(audio.sounds);
    if (sounds.length > 12 || [audio.score, audio.finish].some((id) => id !== undefined && !Object.hasOwn(audio.sounds, id))) {
      throw new DomainError('invalid-audio', 'Missing sound or too many audio assets.');
    }
    for (const [id, sound] of sounds) {
      bytes += sound.url.length;
      if (!validId(id) || !sound.name.trim() || sound.name.length > 128 || sound.url.length > 2_800_000 ||
        !/^data:audio\/(mpeg|wav|x-wav|ogg);base64,[A-Za-z0-9+/]+={0,2}$/.test(sound.url) || bytes > 11_500_000) {
        throw new DomainError('invalid-audio', 'Use MP3, WAV or Ogg under 2 MB and keep the total asset budget under 8 MB.');
      }
    }
  }

  for (const [id, entity] of Object.entries(scene.entities)) {
    if (entity.id !== id || !validId(id) || !entity.name.trim() || entity.name.length > 80) {
      throw new DomainError('invalid-entity', 'Entity ID or name is invalid.');
    }
    const text = entity.text;
    if (text && (text.type !== 'text' || !text.content.trim() || text.content.length > 240 ||
      text.content.split('\n').length > 8 || !inRange(text.fontSize, 6, 192) || !inRange(text.opacity, 0, 1) ||
      !/^#[0-9a-f]{6}$/i.test(text.color) || !['left', 'center', 'right'].includes(text.align) ||
      (text.variable !== undefined && !Object.hasOwn(project.game?.variables ?? {}, text.variable)))) {
      throw new DomainError('invalid-text', 'Use 1–240 characters, up to eight lines, a valid style and a declared game variable.');
    }
    const [transform, sprite] = entity.components;
    if (transform?.type !== 'transform' || !validVector(transform.position, -100000, 100000) ||
      !Number.isFinite(transform.rotation) || !validVector(transform.scale, 0.05, 64)) {
      throw new DomainError('invalid-transform', 'Use finite coordinates and scales from 0.05 to 64.');
    }
    if (entity.components.length > 2 || (entity.components.length === 2 &&
      (sprite?.type !== 'sprite' || !assets.has(sprite.assetId) ||
        !inRange(sprite.opacity, 0, 1) || !validVector(sprite.size, 1, 4096)))) {
      throw new DomainError('invalid-sprite', 'Invalid sprite or missing asset.');
    }
  }

  const visited = new Set<string>();
  const pending = [...scene.rootEntityIds];
  for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
    const entity = getEntity(scene, id);
    if (!entity || visited.has(id)) {
      throw new DomainError('invalid-hierarchy', 'Hierarchy contains a cycle, duplicate or missing entity.');
    }
    visited.add(id);
    pending.push(...entity.childrenIds);
  }
  if (Object.keys(scene.entities).length !== visited.size) {
    throw new DomainError('invalid-hierarchy', 'Every entity must be reachable from a root.');
  }
  assertGame(project);
  assertGraph(project);
  assertAnimation(project);
}

export function freezeDocument<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeDocument(child);
    Object.freeze(value);
  }
  return value;
}

export function applyCommand(project: Project, command: EditCommand): Project {
  if (command.type === 'batch') return command.commands.reduce(applyCommand, project);

  if (command.type === 'asset.add' || command.type === 'asset.remove') {
    const images = { ...project.images };
    if (command.type === 'asset.add') {
      if (project.assets.includes(command.id)) throw new DomainError('duplicate-asset', 'Asset ID already exists.');
      images[command.id] = { ...command.image };
    } else {
      if (!Object.hasOwn(images, command.id)) return project;
      delete images[command.id];
    }
    const assets = command.type === 'asset.add' ? [...project.assets, command.id] : project.assets.filter((id) => id !== command.id);
    const result = { ...project, assets, images };
    assertProject(result);
    return freezeDocument(result);
  }

  if (command.type === 'audio.update') {
    const result = { ...project, audio: structuredClone(command.audio) };
    assertProject(result);
    return freezeDocument(result);
  }

  if (command.type === 'animation.update') {
    const result = { ...project, animation: structuredClone(command.animation) };
    assertProject(result);
    return freezeDocument(result);
  }

  if (command.type === 'graph.update') {
    const result = { ...project, logic: structuredClone(command.graph) };
    assertProject(result);
    return freezeDocument(result);
  }

  if (command.type === 'game.update') {
    const result = { ...project, game: structuredClone(command.game) };
    assertProject(result);
    return freezeDocument(result);
  }

  const [scene] = project.scenes;
  let game = project.game;
  let animation = project.animation;
  if (scene.id !== command.sceneId) throw new DomainError('unknown-scene', 'Scene does not exist.');

  let next: Scene;
  if (command.type === 'entity.create') {
    if (getEntity(scene, command.entity.id)) throw new DomainError('duplicate-entity', 'Entity ID already exists.');
    const entity = structuredClone(command.entity);
    next = { ...scene, entities: { ...scene.entities, [entity.id]: entity }, rootEntityIds: [...scene.rootEntityIds, entity.id] };
  } else {
    const entity = getEntity(scene, command.entityId);
    if (!entity) throw new DomainError('unknown-entity', 'Entity does not exist.');
    if (command.type === 'entity.reorder' || command.type === 'entity.reparent' || command.type === 'entity.duplicate') {
      const parentByChild = new Map<string, string>();
      for (const item of Object.values(scene.entities)) for (const child of item.childrenIds) parentByChild.set(child, item.id);
      const parent = parentByChild.get(entity.id);
      const siblings = (id: string | undefined) => id ? getEntity(scene, id)!.childrenIds : scene.rootEntityIds;
      const entities = { ...scene.entities };
      let roots = scene.rootEntityIds;
      const setOrder = (id: string | undefined, order: readonly string[]) => {
        if (id) entities[id] = { ...entities[id]!, childrenIds: order };
        else roots = order;
      };
      const original = siblings(parent);
      if (command.type === 'entity.reorder') {
        const index = original.indexOf(entity.id);
        const destination = index + command.offset;
        if (destination < 0 || destination >= original.length) return project;
        const order = [...original];
        order[index] = order[destination]!;
        order[destination] = entity.id;
        setOrder(parent, order);
      } else if (command.type === 'entity.reparent') {
        const destination = command.parentId ?? undefined;
        if (destination === parent) return project;
        if (destination && !getEntity(scene, destination)) throw new DomainError('unknown-parent', 'The destination parent was removed.');
        for (let cursor = destination; cursor; cursor = parentByChild.get(cursor)) {
          if (cursor === entity.id) throw new DomainError('invalid-hierarchy', 'Cannot move an entity below itself.');
        }
        const fromWorld = (id: string | undefined): Matrix => {
          const lineage: Entity[] = [];
          for (let cursor = id; cursor; cursor = parentByChild.get(cursor)) lineage.push(getEntity(scene, cursor)!);
          return lineage.reverse().reduce((matrix, item) => compose(matrix, item.components[0]), identity);
        };
        const transform = localFromWorld(fromWorld(entity.id), fromWorld(destination));
        if (!transform) throw new DomainError('shear', 'This reparent would shear the entity.');
        const sprite = entity.components[1];
        entities[entity.id] = { ...entity, components: sprite ? [transform, sprite] : [transform] };
        setOrder(parent, original.filter((id) => id !== entity.id));
        setOrder(destination, [...siblings(destination), entity.id]);
      } else {
        const pending = [entity.id];
        const duplicates = new Map<string, string>();
        for (let id = pending.pop(); id; id = pending.pop()) {
          const item = getEntity(scene, id)!;
          const cloneId = command.ids[id];
          if (!cloneId || Object.hasOwn(entities, cloneId)) throw new DomainError('duplicate-entity', 'Invalid duplicate entity ID.');
          duplicates.set(id, cloneId);
          entities[cloneId] = {
            ...item, id: cloneId, name: id === entity.id ? (item.name + ' copy').slice(0, 80) : item.name,
            childrenIds: item.childrenIds.map((child) => command.ids[child] ?? ''),
          };
          pending.push(...item.childrenIds);
        }
        const root = duplicates.get(entity.id)!;
        const index = original.indexOf(entity.id) + 1;
        setOrder(parent, [...original.slice(0, index), root, ...original.slice(index)]);
        if (game) {
          const actors = { ...game.actors };
          for (const [id, clone] of duplicates) if (Object.hasOwn(actors, id)) actors[clone] = actors[id]!;
          game = { ...game, actors };
        }
      }
      next = { ...scene, entities, rootEntityIds: roots };
    } else if (command.type === 'entity.delete') {
      const entities = { ...scene.entities };
      const pending = [entity.id];
      for (let id = pending.pop(); id !== undefined; id = pending.pop()) {
        const descendant = getEntity(scene, id);
        if (descendant) pending.push(...descendant.childrenIds);
        delete entities[id];
      }
      if (game) {
        const actors = Object.fromEntries(Object.entries(game.actors).filter(([id]) => Object.hasOwn(entities, id)));
        const layers = new Set([...Object.values(actors), ...Object.values(game.prefabs).map(({ actor }) => actor)].map(({ collider }) => collider?.layer));
        game = { ...game, actors, collisions: game.collisions.filter(({ layers: pair }) => pair.every((layer) => layers.has(layer))) };
      }
      if (animation) animation = { ...animation, clips: animation.clips.map((clip) => ({
        ...clip, tracks: clip.tracks.filter(({ entity }) => Object.hasOwn(entities, entity)),
      })) };
      const parent = Object.values(entities).find((item) => item.childrenIds.includes(entity.id));
      if (parent) entities[parent.id] = { ...parent, childrenIds: parent.childrenIds.filter((id) => id !== entity.id) };
      next = { ...scene, entities, rootEntityIds: parent ? scene.rootEntityIds : scene.rootEntityIds.filter((id) => id !== entity.id) };
    } else {
      let changed: Entity;
      if (command.type === 'entity.rename') {
        const name = command.name.trim();
        if (name === entity.name) return project;
        changed = { ...entity, name };
      } else if (command.type === 'entity.text') {
        const next = command.text;
        const current = entity.text;
        if ((next === undefined && current === undefined) || (next && current && next.content === current.content &&
          next.fontSize === current.fontSize && next.color === current.color && next.opacity === current.opacity &&
          next.align === current.align && next.variable === current.variable)) return project;
        changed = { ...entity, text: next ? { ...next } : undefined };
      } else if (command.type === 'entity.sprite') {
        const [transform, sprite] = entity.components;
        if (sprite?.assetId === command.assetId) return project;
        changed = { ...entity, components: [transform, sprite ? { ...sprite, assetId: command.assetId } : {
          type: 'sprite', assetId: command.assetId, opacity: 1, size: { x: 64, y: 64 },
        }] };
      } else {
        const [previous, sprite] = entity.components;
        const transform = command.type === 'entity.move'
          ? { ...previous, position: { ...command.position } }
          : structuredClone(command.transform);
        if (previous.position.x === transform.position.x && previous.position.y === transform.position.y &&
          previous.scale.x === transform.scale.x && previous.scale.y === transform.scale.y &&
          previous.rotation === transform.rotation) return project;
        changed = { ...entity, components: sprite ? [transform, sprite] : [transform] };
      }
      next = { ...scene, entities: { ...scene.entities, [changed.id]: changed } };
    }
  }
  const result: Project = { ...project, ...(game ? { game } : {}), ...(animation ? { animation } : {}), scenes: [next] };
  assertProject(result);
  return freezeDocument(result);
}

export function makeEntity(id: string, name: string, x: number, y: number, assetId: AssetId): Entity {
  const size = assetId === 'ship' ? 70 : assetId === 'drone' ? 50 : 35;
  return {
    id, name, enabled: true, childrenIds: [],
    components: [
      { type: 'transform', position: { x, y }, rotation: 0, scale: { x: 1, y: 1 } },
      { type: 'sprite', assetId, opacity: 1, size: { x: size, y: size } },
    ],
  };
}

export function createDemoProject(): Project {
  const entities = [
    makeEntity('player', 'Player Ship', 480, 408, 'ship'),
    makeEntity('drone-alpha', 'Drone Alpha', 332, 173, 'drone'),
    makeEntity('drone-beta', 'Drone Beta', 480, 130, 'drone'),
    makeEntity('drone-gamma', 'Drone Gamma', 628, 173, 'drone'),
    makeEntity('beacon', 'Beacon', 704, 385, 'beacon'),
  ];
  return {
    id: 'orbital-patrol', name: 'Orbital Patrol', entrySceneId: 'flight-deck',
    scenes: [{ id: 'flight-deck', name: 'Flight Deck', entities: Object.fromEntries(entities.map((item) => [item.id, item])), rootEntityIds: entities.map(({ id }) => id) }],
    assets: [...builtinAssets], settings: { width: 960, height: 540 },
    game: shooterDefinition('player', 'beacon', ['drone-alpha', 'drone-beta', 'drone-gamma']),
  };
}
