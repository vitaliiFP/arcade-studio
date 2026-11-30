import { Matrix } from 'pixi.js';
import { positionAfterDrag, type SceneView } from '@arcade/editor';
import type { Point } from './coordinates';

export type Transform = NonNullable<SceneView['transform']>;
export type Tool = 'move' | 'rotate' | 'scale';

export function projectGesture(
  mode: Tool, initial: Transform, parentMatrix: SceneView['parentMatrix'], start: Point, current: Point,
): Transform | undefined {
  if (mode === 'move') {
    const { x, y } = positionAfterDrag(parentMatrix, start, current, initial.position);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    return { ...initial, position: { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 } };
  }
  const parent = new Matrix(...parentMatrix);
  const a = parent.applyInverse(start);
  const b = parent.applyInverse(current);
  const center = initial.position;
  const dx = a.x - center.x;
  const dy = a.y - center.y;
  const distance = Math.hypot(dx, dy);
  if (mode === 'rotate') {
    const angle = distance < 1 ? (b.x - a.x) * .01 : Math.atan2(b.y - center.y, b.x - center.x) - Math.atan2(dy, dx);
    return { ...initial, rotation: initial.rotation + Math.atan2(Math.sin(angle), Math.cos(angle)) };
  }
  const currentDistance = Math.hypot(b.x - center.x, b.y - center.y);
  const multiplier = distance < 1 ? Math.exp((b.x - a.x) * .01) : currentDistance / distance;
  const sized = (scale: number) => Math.max(.05, Math.min(64, scale * multiplier));
  return { ...initial, scale: { x: sized(initial.scale.x), y: sized(initial.scale.y) } };
}
