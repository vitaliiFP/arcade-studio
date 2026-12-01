import type { TextComponent } from './text';
import type { AssetId } from '../project/assets';
import type { Transform, Vector2 } from './transform';

export interface Sprite {
  readonly type: 'sprite';
  readonly assetId: AssetId;
  readonly opacity: number;
  readonly tint?: string;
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

export function getEntity(scene: Pick<Scene, 'entities'>, id: string): Entity | undefined {
  return Object.hasOwn(scene.entities, id) ? scene.entities[id] : undefined;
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
