import { allGameActors } from '../game/prefab';
import { DomainError } from '../project/error';
import type { Project } from '../project/model';
import { getEntity, type Entity, type Scene } from '../scene/model';
import type { TextComponent } from '../scene/text';
import { duplicateSubtree, removeSubtree, reorderEntity, reparentEntity } from './hierarchy';
import type { EntityCommand } from './types';

type PropertyCommand = Extract<EntityCommand, { type: 'entity.move' | 'entity.rename' | 'entity.transform' | 'entity.text' | 'entity.sprite' | 'entity.sprite-style' | 'entity.enabled' }>;

function sameText(a?: TextComponent, b?: TextComponent) {
  return a === b || Boolean(a && b && a.content === b.content && a.fontSize === b.fontSize && a.color === b.color &&
    a.opacity === b.opacity && a.align === b.align && a.variable === b.variable);
}

function editProperties(entity: Entity, command: PropertyCommand): Entity {
  const [previous, sprite] = entity.components;
  switch (command.type) {
    case 'entity.rename': {
      const name = command.name.trim();
      return name === entity.name ? entity : { ...entity, name };
    }
    case 'entity.text':
      return sameText(entity.text, command.text) ? entity : { ...entity, text: command.text ? { ...command.text } : undefined };
    case 'entity.enabled':
      return command.enabled === entity.enabled ? entity : { ...entity, enabled: command.enabled };
    case 'entity.sprite-style':
      if (!sprite) throw new DomainError('invalid-sprite', 'Apply a sprite before editing its appearance.');
      if (sprite.opacity === command.opacity && sprite.tint === command.tint &&
          sprite.size.x === command.size.x && sprite.size.y === command.size.y) return entity;
      return { ...entity, components: [previous, { ...sprite, opacity: command.opacity, size: { ...command.size }, tint: command.tint }] };
    case 'entity.sprite':
      return sprite?.assetId === command.assetId ? entity : { ...entity, components: [previous, sprite ? { ...sprite, assetId: command.assetId } : {
        type: 'sprite', assetId: command.assetId, opacity: 1, size: { x: 64, y: 64 },
      }] };
    case 'entity.move':
    case 'entity.transform': {
      const transform = command.type === 'entity.move'
        ? { ...previous, position: { ...command.position } } : structuredClone(command.transform);
      if (previous.position.x === transform.position.x && previous.position.y === transform.position.y &&
          previous.scale.x === transform.scale.x && previous.scale.y === transform.scale.y &&
          previous.rotation === transform.rotation) return entity;
      return { ...entity, components: sprite ? [transform, sprite] : [transform] };
    }
  }
}

function projectWithoutEntities(project: Project, scene: Scene): Project {
  const game = project.game;
  const animation = project.animation;
  let next: Project = { ...project, scenes: [scene] };
  if (game) {
    const actors = Object.fromEntries(Object.entries(game.actors).filter(([id]) => Object.hasOwn(scene.entities, id)));
    const layers = new Set(allGameActors({ ...game, actors }).map(({ collider }) => collider?.layer));
    next = { ...next, game: { ...game, actors, collisions: game.collisions.filter(({ layers: pair }) => pair.every((layer) => layers.has(layer))) } };
  }
  if (animation) {
    const clips = animation.clips.map((clip) => ({
      ...clip, tracks: clip.tracks.filter(({ entity }) => Object.hasOwn(scene.entities, entity)),
    }));
    next = { ...next, animation: { ...animation, clips } };
  }
  return next;
}

export function editEntities(project: Project, command: EntityCommand): Project {
  const [scene] = project.scenes;
  if (command.sceneId !== scene.id) throw new DomainError('unknown-scene', 'Scene does not exist.');

  if (command.type === 'entity.create') {
    if (getEntity(scene, command.entity.id)) throw new DomainError('duplicate-entity', 'Entity ID already exists.');
    const entity = structuredClone(command.entity);
    return { ...project, scenes: [{
      ...scene, entities: { ...scene.entities, [entity.id]: entity }, rootEntityIds: [...scene.rootEntityIds, entity.id],
    }] };
  }
  const entity = getEntity(scene, command.entityId);
  if (!entity) throw new DomainError('unknown-entity', 'Entity does not exist.');
  switch (command.type) {
    case 'entity.reorder': {
      const next = reorderEntity(scene, entity.id, command.offset);
      return next === scene ? project : { ...project, scenes: [next] };
    }
    case 'entity.reparent': {
      const next = reparentEntity(scene, entity, command.parentId);
      return next === scene ? project : { ...project, scenes: [next] };
    }
    case 'entity.delete': return projectWithoutEntities(project, removeSubtree(scene, entity.id));
    case 'entity.duplicate': {
      const { scene: next, duplicates } = duplicateSubtree(scene, entity.id, command.ids);
      if (!project.game) return { ...project, scenes: [next] };
      const actors = { ...project.game.actors };
      for (const [id, clone] of duplicates) if (Object.hasOwn(actors, id)) actors[clone] = actors[id]!;
      return { ...project, scenes: [next], game: { ...project.game, actors } };
    }
    default: {
      const changed = editProperties(entity, command);
      return changed === entity ? project : { ...project, scenes: [{
        ...scene, entities: { ...scene.entities, [changed.id]: changed },
      }] };
    }
  }
}
