import type { Vector2 } from '@arcade/core';
import type { Body } from './body';

const origin: Vector2 = Object.freeze({ x: 0, y: 0 });

export function inheritedDisplacement(body: Readonly<Body>, bodies: ReadonlyMap<string, Body>): Vector2 {
  const parent = body.parentId ? bodies.get(body.parentId) : undefined;
  return parent ? { x: parent.x - parent.previous.x, y: parent.y - parent.previous.y } : origin;
}

export function* descendantsOf(id: string, children: ReadonlyMap<string, readonly string[]>, bodies: ReadonlyMap<string, Body>) {
  const pending = [...(children.get(id) ?? [])];
  while (pending.length) {
    const child = bodies.get(pending.pop()!);
    if (!child) continue;
    yield child;
    for (const descendant of children.get(child.id) ?? []) pending.push(descendant);
  }
}
