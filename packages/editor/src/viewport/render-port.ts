import type { Matrix, Project, ResolvedText, Sprite, Transform } from '@arcade/core';

export interface SceneView {
  readonly id: string;
  readonly matrix: Matrix;
  readonly parentMatrix: Matrix;
  readonly selected: boolean;
  readonly transform?: Transform;
}

export interface RenderObject extends SceneView { readonly sprite: Sprite }
export interface RenderLabel extends SceneView { readonly text: ResolvedText }

export interface RenderFrame {
  readonly source: 'editor' | 'runtime';
  readonly scrubbing?: boolean;
  readonly settings: Project['settings'];
  readonly objects: readonly RenderObject[];
  readonly labels: readonly RenderLabel[];
  readonly images?: Project['images'];
}

export interface RendererPort {
  present(frame: RenderFrame): void;
  dispose(): void;
}
