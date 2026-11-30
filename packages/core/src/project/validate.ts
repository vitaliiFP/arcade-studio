import { assertAnimation } from '../animation/timeline';
import { assertGame } from '../game/rules';
import { assertGraph } from '../logic/graph';
import { getEntity } from '../scene/model';
import type { Vector2 } from '../scene/transform';
import { assertAssets } from './assets';
import { validId } from './identity';
import { DomainError } from './error';
import type { Project } from './model';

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
  const assets = assertAssets(project);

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
