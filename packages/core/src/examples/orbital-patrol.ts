import { builtinAssets } from '../project/assets';
import type { Project } from '../project/model';
import { makeEntity } from '../scene/model';
import type { Collider, GameDefinition } from '../game/rules';
import type { Sprite } from '../scene/model';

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

const collider = (layer: string, mask: string[], x: number, y: number): Collider => ({ layer, mask, shape: 'box', size: { x, y } });
const sprite = (assetId: string, x: number, y: number): Sprite => ({ type: 'sprite', assetId, opacity: 1, size: { x, y } });
export function shooterDefinition(player: string, spawner: string, enemyIds: readonly string[]): GameDefinition {
  const enemy = { collider: collider('enemy', ['player', 'shot'], 44, 33) };
  return {
    seed: 5581, hud: 'score', variables: { score: 0 },
    actors: {
      ...Object.fromEntries(enemyIds.map((id) => [id, { ...enemy, velocity: { x: 0, y: 58 } }])),
      [player]: {
        movement: { keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'], speed: 295, bounds: true },
        shooting: { key: 'Space', cooldown: 0.19, prefab: 'bolt', offset: { x: 0, y: -43 }, velocity: { x: 0, y: -660 } },
        collider: collider('player', ['enemy'], 51, 55),
      },
      [spawner]: { spawn: { interval: 1.2, prefab: 'drone', min: { x: 100, y: -10 }, max: { x: 860, y: -10 }, velocity: { x: 0, y: 110 } } },
    },
    prefabs: {
      bolt: { sprite: sprite('beacon', 11, 19), actor: { collider: collider('shot', ['enemy'], 12, 20) } },
      drone: { sprite: sprite('drone', 50, 50), actor: enemy },
    },
    collisions: [
      { layers: ['shot', 'enemy'], actions: [{ type: 'destroy', target: 'a' }, { type: 'destroy', target: 'b' }, { type: 'add', variable: 'score', value: 100 }] },
      { layers: ['player', 'enemy'], actions: [{ type: 'finish' }] },
    ],
  };
}
