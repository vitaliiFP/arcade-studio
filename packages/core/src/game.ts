import { DomainError, getEntity, type Project, type Sprite, type Vector2 } from './index';

export type Variable = number | boolean;
export type Key = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Space' | 'KeyA' | 'KeyD' | 'KeyW' | 'KeyS';
export interface Collider {
  readonly shape: 'box' | 'circle';
  readonly size: Vector2;
  readonly layer: string;
  readonly mask: readonly string[];
  readonly offset?: Vector2;
}
export interface Actor {
  readonly collider?: Collider;
  readonly velocity?: Vector2;
  readonly gravity?: number;
  readonly movement?: { readonly keys: readonly [Key, Key, Key, Key]; readonly speed: number; readonly bounds: boolean };
  readonly shooting?: { readonly key: Key; readonly cooldown: number; readonly prefab: string; readonly offset: Vector2; readonly velocity: Vector2 };
  readonly spawn?: { readonly interval: number; readonly prefab: string; readonly min: Vector2; readonly max: Vector2; readonly velocity: Vector2 };
}
export interface Prefab {
  readonly sprite: Sprite;
  readonly actor: Actor;
}
export type Action =
  | { readonly type: 'reflect'; readonly target: 'a' | 'b'; readonly axis: 'x' | 'y' }
  | { readonly type: 'destroy'; readonly target: 'a' | 'b' }
  | { readonly type: 'add'; readonly variable: string; readonly value: number }
  | { readonly type: 'set'; readonly variable: string; readonly value: Variable }
  | { readonly type: 'spawn'; readonly prefab: string; readonly position: Vector2; readonly velocity: Vector2 }
  | { readonly type: 'finish' };
export interface CollisionRule {
  readonly layers: readonly [string, string];
  readonly actions: readonly Action[];
}
export interface GameDefinition {
  readonly actors: Readonly<Record<string, Actor>>;
  readonly prefabs: Readonly<Record<string, Prefab>>;
  readonly variables: Readonly<Record<string, Variable>>;
  readonly collisions: readonly CollisionRule[];
  readonly hud?: string;
  readonly seed: number;
}
export const gameKeys: readonly Key[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyA', 'KeyD', 'KeyW', 'KeyS'];

export function assertGame(project: Project) {
  const game = project.game;
  if (!game) return;
  const require = (valid: unknown, message: string) => { if (!valid) throw new DomainError('invalid-game', message); };
  const finite = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max;
  const vector = (value: Vector2, min: number, max: number) => finite(value.x, min, max) && finite(value.y, min, max);
  const identifier = (id: string) => /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id);
  const prefabExists = (id: string) => Object.hasOwn(game.prefabs, id);
  require(Number.isSafeInteger(game.seed) && game.seed >= 0 && game.seed <= 0xffffffff, 'Use a positive 32-bit seed.');
  require(Object.keys(game.prefabs).length <= 64 && Object.keys(game.variables).length <= 64 && game.collisions.length <= 128, 'Game configuration exceeds its limits.');

  const layers = new Set<string>();
  const actors = [...Object.entries(game.actors).map(([id, actor]) => {
    require(getEntity(project.scenes[0], id), `Missing actor entity ${id}.`);
    return actor;
  }), ...Object.values(game.prefabs).map(({ actor }) => actor)];
  for (const actor of actors) {
    const { movement, shooting, spawn, collider, velocity, gravity } = actor;
    if (velocity) require(vector(velocity, -1200, 1200), 'Invalid actor velocity.');
    if (gravity !== undefined) require(finite(gravity, -1200, 1200), 'Invalid gravity.');
    if (movement) require(movement.keys.length === 4 && movement.keys.every((key) => gameKeys.includes(key)) &&
      finite(movement.speed, 0, 1200) && typeof movement.bounds === 'boolean', 'Invalid movement behavior.');
    if (shooting) require(gameKeys.includes(shooting.key) && finite(shooting.cooldown, 0.05, 60) &&
      prefabExists(shooting.prefab) && vector(shooting.offset, -8192, 8192) &&
      vector(shooting.velocity, -1200, 1200), 'Invalid shooting behavior or prefab.');
    if (spawn) require(finite(spawn.interval, 0.05, 600) && prefabExists(spawn.prefab) &&
      vector(spawn.min, -8192, 8192) && vector(spawn.max, -8192, 8192) && spawn.min.x <= spawn.max.x &&
      spawn.min.y <= spawn.max.y && vector(spawn.velocity, -1200, 1200), 'Invalid timed spawn or prefab.');
    if (collider) {
      require(identifier(collider.layer) && collider.mask.every(identifier) && collider.mask.length <= 64 &&
        ['circle', 'box'].includes(collider.shape) && vector(collider.size, 8, 4096) &&
        (!collider.offset || vector(collider.offset, -8192, 8192)), 'Invalid collider.');
      layers.add(collider.layer);
    }
  }
  for (const [id, { sprite }] of Object.entries(game.prefabs)) {
    require(identifier(id) && sprite.type === 'sprite' && project.assets.includes(sprite.assetId) &&
      vector(sprite.size, 1, 4096) && finite(sprite.opacity, 0, 1), 'Invalid prefab sprite.');
  }
  for (const [id, value] of Object.entries(game.variables)) {
    require(identifier(id) && (typeof value === 'boolean' || Number.isFinite(value)), 'Invalid game variable.');
  }
  if (game.hud) require(Object.hasOwn(game.variables, game.hud), 'Missing HUD variable.');
  for (const rule of game.collisions) {
    require(rule.layers.length === 2 && rule.layers.every((layer) => layers.has(layer)) &&
      rule.actions.length <= 32, 'Invalid collision rule.');
    for (const action of rule.actions) {
      switch (action.type) {
        case 'reflect': require(['x', 'y'].includes(action.axis) && ['a', 'b'].includes(action.target), 'Invalid reflection.'); break;
        case 'destroy': require(action.target === 'a' || action.target === 'b', 'Invalid collision participant.'); break;
        case 'add': require(Object.hasOwn(game.variables, action.variable) && typeof game.variables[action.variable] === 'number' &&
          Number.isFinite(action.value), 'Add requires a declared numeric variable.'); break;
        case 'set': require(Object.hasOwn(game.variables, action.variable) && typeof game.variables[action.variable] === typeof action.value &&
          (typeof action.value === 'boolean' || Number.isFinite(action.value)), 'Invalid variable assignment.'); break;
        case 'spawn': require(prefabExists(action.prefab) && vector(action.position, -8192, 8192) &&
          vector(action.velocity, -1200, 1200), 'Invalid spawn action.'); break;
        case 'finish': break;
        default: require(false, 'Unknown game action.');
      }
    }
  }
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
