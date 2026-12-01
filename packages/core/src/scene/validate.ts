import type { Variable } from '../game/rules';
import { getEntity, type Scene } from './model';
import { validId } from '../project/identity';
import { DomainError } from '../project/error';

function inRange(value: number, min: number, max: number) {
  return Number.isFinite(value) && min <= value && value <= max;
}

export function assertSceneEntities(scene: Pick<Scene, 'entities' | 'rootEntityIds'>, assets: ReadonlySet<string>, variables?: Readonly<Record<string, Variable>>) {
  const vector = ({ x, y }: { x: number; y: number }, min: number, max: number) => inRange(x, min, max) && inRange(y, min, max);
  for (const [id, entity] of Object.entries(scene.entities)) {
    if (entity.id !== id || !validId(id) || typeof entity.enabled !== 'boolean' || !entity.name.trim() || entity.name.length > 80) {
      throw new DomainError('invalid-entity', 'Entity ID or name is invalid.');
    }
    const text = entity.text;
    if (text && (text.type !== 'text' || !text.content.trim() || text.content.length > 240 ||
      text.content.split('\n').length > 8 || !inRange(text.fontSize, 6, 192) || !inRange(text.opacity, 0, 1) ||
      !/^#[0-9a-f]{6}$/i.test(text.color) || !['left', 'center', 'right'].includes(text.align) ||
      (text.variable !== undefined && !Object.hasOwn(variables ?? {}, text.variable)))) {
      throw new DomainError('invalid-text', 'Use 1–240 characters, up to eight lines, a valid style and a declared game variable.');
    }
    const [transform, sprite] = entity.components;
    if (transform?.type !== 'transform' || !vector(transform.position, -100000, 100000) ||
      !Number.isFinite(transform.rotation) || !vector(transform.scale, 0.05, 64)) {
      throw new DomainError('invalid-transform', 'Use finite coordinates and scales from 0.05 to 64.');
    }
    if (entity.components.length > 2 || (entity.components.length === 2 &&
      (sprite?.type !== 'sprite' || !assets.has(sprite.assetId) ||
        (sprite.tint !== undefined && !/^#[0-9a-f]{6}$/i.test(sprite.tint)) || !inRange(sprite.opacity, 0, 1) || !vector(sprite.size, 1, 4096)))) {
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
}
