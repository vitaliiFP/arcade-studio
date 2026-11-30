import type { Animation } from '../animation/timeline';
import type { GameDefinition } from '../game/rules';
import type { LogicGraph } from '../logic/graph';
import type { Scene } from '../scene/model';
import type { AssetId } from './assets';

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
