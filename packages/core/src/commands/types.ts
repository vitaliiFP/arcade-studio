import type { Animation } from '../animation/timeline';
import type { GameDefinition } from '../game/rules';
import type { LogicGraph } from '../logic/graph';
import type { AssetId } from '../project/assets';
import type { AudioSettings, ImageAsset } from '../project/model';
import type { Entity } from '../scene/model';
import type { TextComponent } from '../scene/text';
import type { Transform, Vector2 } from '../scene/transform';

export type EntityCommand =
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
  | { type: 'entity.sprite-style'; sceneId: string; entityId: string; size: Vector2; opacity: number; tint?: string }
  | { type: 'entity.enabled'; sceneId: string; entityId: string; enabled: boolean };

export type AssetCommand =
  | { type: 'asset.add'; id: string; image: ImageAsset }
  | { type: 'asset.remove'; id: string };

export type EditCommand = EntityCommand | AssetCommand
  | { type: 'audio.update'; audio: AudioSettings }
  | { type: 'animation.update'; animation: Animation }
  | { type: 'graph.update'; graph: LogicGraph | undefined }
  | { type: 'game.update'; game: GameDefinition }
  | { type: 'batch'; commands: readonly EditCommand[] };
