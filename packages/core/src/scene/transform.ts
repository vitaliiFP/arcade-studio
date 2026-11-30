export interface Vector2 {
  readonly x: number;
  readonly y: number;
}

export interface Transform {
  readonly type: 'transform';
  readonly position: Vector2;
  readonly rotation: number;
  readonly scale: Vector2;
}

// Column basis and translation in CSS-style, y-down scene coordinates.
export type Matrix = readonly [number, number, number, number, number, number];
export const identity: Matrix = [1, 0, 0, 1, 0, 0];

export function compose(parent: Matrix, transform: Transform): Matrix {
  const [a, b, c, d, x, y] = parent;
  const sin = Math.sin(transform.rotation);
  const cos = Math.cos(transform.rotation);
  const { position, scale } = transform;
  return [
    (a * cos + c * sin) * scale.x, (b * cos + d * sin) * scale.x,
    (-a * sin + c * cos) * scale.y, (-b * sin + d * cos) * scale.y,
    a * position.x + c * position.y + x, b * position.x + d * position.y + y,
  ];
}


export function localFromWorld(world: Matrix, parent: Matrix): Transform | undefined {
  const [a, b, c, d, x, y] = parent;
  const [wa, wb, wc, wd, wx, wy] = world;
  const det = a * d - b * c;
  const localX = (px: number, py: number) => (d * px - c * py) / det;
  const localY = (px: number, py: number) => (-b * px + a * py) / det;
  const u = { x: localX(wa, wb), y: localY(wa, wb) };
  const v = { x: localX(wc, wd), y: localY(wc, wd) };
  const scale = { x: Math.hypot(u.x, u.y), y: Math.hypot(v.x, v.y) };
  const dot = (u.x * v.x + u.y * v.y) / (scale.x * scale.y);
  if (!Number.isFinite(dot) || Math.abs(dot) > 1e-7 || u.x * v.y - u.y * v.x <= 0) return;
  return {
    type: 'transform', position: { x: localX(wx - x, wy - y), y: localY(wx - x, wy - y) },
    rotation: Math.atan2(u.y, u.x), scale,
  };
}
