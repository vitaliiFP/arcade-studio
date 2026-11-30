import { requiresCollisionParticipant, type Action, type Variable } from '@arcade/core';
import type { Body, PendingSpawn } from '../world/body';

type Participant = Readonly<Pick<Body, 'id' | 'vx' | 'vy'>>;
export type Participants = Readonly<{ a: Participant; b: Participant }>;

export type ActionEffect =
  | { kind: 'velocity'; id: string; vx: number; vy: number }
  | { kind: 'remove'; id: string }
  | { kind: 'variable'; id: string; value: Variable }
  | { kind: 'spawn'; request: PendingSpawn }
  | { kind: 'finish' }
  | { kind: 'error'; message: string };

export function resolveAction(
  action: Action, values: Readonly<Record<string, Variable>>, participants?: Participants,
): ActionEffect {
  if (requiresCollisionParticipant(action)) {
    const body = participants?.[action.target];
    if (!body) return { kind: 'error', message: `Action ${action.type} requires collision participant ${action.target}.` };
    if (action.type === 'destroy') return { kind: 'remove', id: body.id };
    return {
      kind: 'velocity', id: body.id,
      vx: action.axis === 'x' ? -body.vx : body.vx,
      vy: action.axis === 'y' ? -body.vy : body.vy,
    };
  }
  switch (action.type) {
    case 'add': {
      const current = values[action.variable];
      const next = typeof current === 'number' ? current + action.value : NaN;
      return Number.isFinite(next)
        ? { kind: 'variable', id: action.variable, value: next }
        : { kind: 'error', message: 'Variable exceeded its numeric range.' };
    }
    case 'set': return { kind: 'variable', id: action.variable, value: action.value };
    case 'spawn': return { kind: 'spawn', request: { prefab: action.prefab, position: action.position, velocity: action.velocity } };
    case 'finish': return { kind: 'finish' };
  }
}
