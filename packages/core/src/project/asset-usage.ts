import { prefabSprites } from '../game/prefab';
import type { Project } from './model';

export function countSpriteUses(project: Project, assetId: string) {
  const scene = project.scenes[0];
  const entities = Object.values(scene.entities).filter(({ components }) => components[1]?.assetId === assetId).length;
  const prefabs = Object.values(project.game?.prefabs ?? {}).flatMap(prefabSprites).filter((sprite) => sprite.assetId === assetId).length;
  return entities + prefabs;
}
