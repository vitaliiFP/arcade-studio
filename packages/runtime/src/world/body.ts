import type { Actor, Matrix, Sprite, TextComponent, Vector2 } from '@arcade/core';

export interface Body {
  id: string;
  parentId?: string;
  matrix: Matrix;
  x: number;
  y: number;
  previous: Vector2;
  vx: number;
  vy: number;
  cooldown: number;
  inputDriven?: boolean;
  timer?: number;
  actor?: Actor;
  sprite?: Sprite;
  text?: TextComponent;
  spawned: boolean;
}
export interface PendingSpawn {
  prefab: string;
  position: Vector2;
  velocity: Vector2;
}
