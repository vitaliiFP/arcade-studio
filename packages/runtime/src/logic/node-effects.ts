import type { Action, Actor, LogicNode, Variable, Vector2 } from '@arcade/core';

export type LogicData = boolean | Vector2 | undefined;

type NodeEffect =
  | { kind: 'behavior'; id: string; behavior: Actor }
  | { kind: 'action'; action: Action }
  | { kind: 'position'; id: string; position: Vector2 }
  | { kind: 'branch'; port: 'yes' | 'no' };

export function readNodeValue(
  node: LogicNode, values: Readonly<Record<string, Variable>>,
  bodies: ReadonlyMap<string, Readonly<Vector2>>,
): LogicData {
  if (node.type === 'variable') {
    const value = values[node.variable];
    return typeof value === 'boolean' ? value : undefined;
  }
  if (node.type === 'get-position') {
    const actor = bodies.get(node.actor);
    if (actor) return { x: actor.x, y: actor.y };
  }
}

export function resolveNode(node: LogicNode, data: LogicData): NodeEffect | undefined {
  switch (node.type) {
    case 'move': return { kind: 'behavior', id: node.actor, behavior: { movement: node.options } };
    case 'shoot': return { kind: 'behavior', id: node.actor, behavior: { shooting: node.options } };
    case 'timed-spawn': return { kind: 'behavior', id: node.actor, behavior: { spawn: node.options } };
    case 'action': return { kind: 'action', action: node.action };
    case 'if': return { kind: 'branch', port: data === true ? 'yes' : 'no' };
    case 'set-position': return { kind: 'position', id: node.actor, position: typeof data === 'object' ? data : node.fallback };
    default: return undefined;
  }
}
