import type { Collider } from '@arcade/core';
import type { Body } from '../world/body';

function overlap(a: Collider, b: Collider, dx: number, dy: number) {
  const [ax, ay, bx, by] = [a.size.x / 2, a.size.y / 2, b.size.x / 2, b.size.y / 2];
  if (a.shape === 'box' && b.shape === 'box') return Math.abs(dx) <= ax + bx && Math.abs(dy) <= ay + by;
  if (a.shape === 'circle' && b.shape === 'circle') return dx * dx + dy * dy <= (ax + bx) ** 2;
  const circle = a.shape === 'circle' ? ax : bx;
  const boxX = a.shape === 'box' ? ax : bx;
  const boxY = a.shape === 'box' ? ay : by;
  return Math.max(0, Math.abs(dx) - boxX) ** 2 + Math.max(0, Math.abs(dy) - boxY) ** 2 <= circle ** 2;
}

export function contact(a: Body, b: Body, first: Collider, second: Collider) {
  const ox = (first.offset?.x ?? 0) - (second.offset?.x ?? 0);
  const oy = (first.offset?.y ?? 0) - (second.offset?.y ?? 0);
  const x0 = a.previous.x - b.previous.x + ox;
  const y0 = a.previous.y - b.previous.y + oy;
  const x1 = a.x - b.x + ox;
  const y1 = a.y - b.y + oy;
  const touching = overlap(first, second, x1, y1);
  const steps = Math.min(16, Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4)));
  let crossed = touching;
  for (let i = 0; i < steps && !crossed; i++) {
    const t = i / steps;
    crossed = overlap(first, second, x0 + t * (x1 - x0), y0 + t * (y1 - y0));
  }
  return { touching, crossed };
}

// A conservative swept bound only removes pairs that cannot reach narrow phase.
export function collisionCandidates(bodies: readonly Body[]): number[][] {
  const padding = 1e-8;
  const rows: number[][] = bodies.map(() => []);
  const intervals = bodies.map((body, index) => {
    const { shape, size, offset } = body.actor!.collider!;
    const halfX = size.x / 2 + padding;
    const halfY = (shape === 'circle' ? size.x : size.y) / 2 + padding;
    const x = offset?.x ?? 0;
    const y = offset?.y ?? 0;
    return {
      index, left: Math.min(body.previous.x, body.x) + x - halfX,
      right: Math.max(body.previous.x, body.x) + x + halfX,
      top: Math.min(body.previous.y, body.y) + y - halfY,
      bottom: Math.max(body.previous.y, body.y) + y + halfY,
    };
  }).sort((a, b) => a.left - b.left);
  for (let i = 0; i < intervals.length; i++) {
    const a = intervals[i]!;
    for (let j = i + 1; j < intervals.length; j++) {
      const b = intervals[j]!;
      if (b.left > a.right) break;
      if (a.top > b.bottom || b.top > a.bottom) continue;
      rows[Math.min(a.index, b.index)]!.push(Math.max(a.index, b.index));
    }
  }
  for (const row of rows) row.sort((a, b) => a - b);
  return rows;
}

export function matchSides(layers: readonly [string, string], a: Collider, b: Collider): 'direct' | 'reverse' | undefined {
  if (layers[0] === a.layer && layers[1] === b.layer) return 'direct';
  if (layers[0] === b.layer && layers[1] === a.layer) return 'reverse';
  return undefined;
}
