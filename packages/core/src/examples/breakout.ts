import { makeEntity, type Entity } from '../scene/model';
import type { Vector2 } from '../scene/transform';
import type { Actor, GameDefinition } from '../game/rules';
import type { Project } from '../project/model';

export function createBreakoutProject(): Project {
  const width = 960;
  const height = 540;
  const actors: Record<string, Actor> = {};
  const entities: Entity[] = [];
  const add = (id: string, name: string, position: Vector2, size: Vector2, layer: string, mask: string[], velocity?: Vector2, visible = true) => {
    const entity = makeEntity(id, name, position.x, position.y, layer === 'ball' ? 'beacon' : 'drone');
    const [transform, sprite] = entity.components;
    entities.push({ ...entity, components: visible && sprite ? [transform, { ...sprite, size }] : [transform] });
    actors[id] = { collider: { shape: layer === 'ball' ? 'circle' : 'box', size, layer, mask }, velocity };
  };
  add('paddle', 'Paddle', { x: 480, y: 485 }, { x: 136, y: 23 }, 'paddle', ['ball']);
  actors.paddle = { ...actors.paddle, movement: { keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowUp'], speed: 530, bounds: true } };
  add('ball', 'Ball', { x: 460, y: 365 }, { x: 20, y: 20 }, 'ball', ['paddle', 'side', 'ceiling', 'floor', 'brick'], { x: 175, y: -314 });
  add('left-wall', 'Left wall', { x: -7, y: 270 }, { x: 14, y: 560 }, 'side', ['ball'], undefined, false);
  add('right-wall', 'Right wall', { x: width + 7, y: 270 }, { x: 14, y: 560 }, 'side', ['ball'], undefined, false);
  add('ceiling', 'Ceiling', { x: 480, y: -10 }, { x: width, y: 20 }, 'ceiling', ['ball'], undefined, false);
  add('floor', 'Floor', { x: 480, y: height + 10 }, { x: width, y: 20 }, 'floor', ['ball'], undefined, false);
  for (let row = 0; row < 3; row++) for (let col = 0; col < 8; col++) {
    add(`brick-${row}-${col}`, `Brick ${row + 1}.${col + 1}`, { x: 118 + col * 103, y: 82 + row * 40 }, { x: 86, y: 29 }, 'brick', ['ball']);
  }
  const game: GameDefinition = {
    seed: 42, actors, variables: { score: 0 }, hud: 'score', prefabs: {},
    collisions: [
      { layers: ['ball', 'side'], actions: [{ type: 'reflect', target: 'a', axis: 'x' }] },
      { layers: ['ball', 'paddle'], actions: [{ type: 'reflect', target: 'a', axis: 'y' }] },
      { layers: ['ball', 'ceiling'], actions: [{ type: 'reflect', target: 'a', axis: 'y' }] },
      { layers: ['ball', 'floor'], actions: [{ type: 'finish' }] },
      { layers: ['ball', 'brick'], actions: [{ type: 'reflect', target: 'a', axis: 'y' }, { type: 'destroy', target: 'b' }, { type: 'add', variable: 'score', value: 10 }] },
    ],
  };
  return {
    id: 'breakout', name: 'Breakout', entrySceneId: 'arena', settings: { width, height }, assets: ['ship', 'drone', 'beacon'], game,
    scenes: [{ id: 'arena', name: 'Arena', entities: Object.fromEntries(entities.map((entity) => [entity.id, entity])), rootEntityIds: entities.map(({ id }) => id) }],
  };
}
